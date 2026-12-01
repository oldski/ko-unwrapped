import { db } from '@/db';
import { tracks } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { fetchReccoBeats, type MixValues } from './reccobeats';
import { fillBlanks } from './fillBlanks';
import { fillBlanksSet } from './mixWrite';

const SELECT_CHUNK = 500;

export interface FillResult {
  /** Tracks asked about (those missing a tempo or a key). */
  considered: number;
  /** Tracks that gained a tempo, a key, or both. */
  filled: number;
  rateLimited: boolean;
  /** Set when the service failed partway; everything before it was written. */
  error?: string;
  /** Track ids whose lookup finished, in the order they were passed in. */
  completedTrackIds: string[];
  /** Tempo and key now stored, for every requested track that has either. */
  values: Map<string, MixValues>;
}

/**
 * Fill missing tempo and key for these tracks from ReccoBeats. Stored
 * values are never replaced. Throws when the service fails outright;
 * callers decide whether that matters.
 */
export async function fillFromReccoBeats(
  trackIds: string[],
  opts: { signal?: AbortSignal; pauseMs?: number } = {}
): Promise<FillResult> {
  const ids = [...new Set(trackIds)];
  const result: FillResult = {
    considered: 0,
    filled: 0,
    rateLimited: false,
    completedTrackIds: [],
    values: new Map(),
  };
  if (ids.length === 0) return result;

  type Row = {
    id: string;
    spotifyTrackId: string;
    bpm: number | null;
    camelotKey: string | null;
    mixSource: string | null;
  };
  const rowById = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += SELECT_CHUNK) {
    const rows = await db
      .select({
        id: tracks.id,
        spotifyTrackId: tracks.spotifyTrackId,
        bpm: tracks.bpm,
        camelotKey: tracks.camelotKey,
        mixSource: tracks.mixSource,
      })
      .from(tracks)
      .where(inArray(tracks.id, ids.slice(i, i + SELECT_CHUNK)));
    for (const row of rows) rowById.set(row.id, row);
  }

  const setValues = (id: string, v: MixValues) => {
    if (v.bpm !== null || v.camelotKey !== null) {
      result.values.set(id, { bpm: v.bpm, camelotKey: v.camelotKey });
    }
  };
  for (const row of rowById.values()) setValues(row.id, row);

  const incomplete = ids
    .map((id) => rowById.get(id))
    .filter((row): row is Row => !!row && (row.bpm === null || row.camelotKey === null));
  result.considered = incomplete.length;

  const rowBySpotifyId = new Map(incomplete.map((row) => [row.spotifyTrackId, row]));

  // Each chunk is written as soon as it arrives, so a failure or a timeout
  // later in the run loses nothing that already finished.
  const fetched = await fetchReccoBeats(
    incomplete.map((row) => row.spotifyTrackId),
    {
      signal: opts.signal,
      pauseMs: opts.pauseMs,
      onChunk: async (found) => {
        for (const [spotifyId, values] of found) {
          const row = rowBySpotifyId.get(spotifyId);
          if (!row) continue;
          const set = fillBlanksSet(values, 'reccobeats', 'whenComplete');
          if (!set) continue;
          // The database keeps any value stored since we read the row.
          const [after] = await db
            .update(tracks)
            .set(set)
            .where(eq(tracks.id, row.id))
            .returning({ bpm: tracks.bpm, camelotKey: tracks.camelotKey });
          if (!after) continue;
          if (fillBlanks(row, values, 'reccobeats').changed) result.filled++;
          setValues(row.id, after);
        }
      },
    }
  );
  result.rateLimited = fetched.rateLimited;
  if (fetched.error) result.error = fetched.error;
  const completedSpotifyIds = new Set(fetched.completedIds);

  result.completedTrackIds = ids.filter((id) => {
    const row = rowById.get(id);
    if (!row) return true; // unknown id: nothing to look up
    if (row.bpm !== null && row.camelotKey !== null) return true;
    return completedSpotifyIds.has(row.spotifyTrackId);
  });
  return result;
}
