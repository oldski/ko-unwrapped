import { db } from '@/db';
import { tracks } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { fetchReccoBeats, type MixValues } from './reccobeats';
import { fillBlanks } from './fillBlanks';

const SELECT_CHUNK = 500;

export interface FillResult {
  /** Tracks asked about (those missing a tempo or a key). */
  considered: number;
  /** Tracks that gained a tempo, a key, or both. */
  filled: number;
  rateLimited: boolean;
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

  const fetched = await fetchReccoBeats(
    incomplete.map((row) => row.spotifyTrackId),
    { signal: opts.signal, pauseMs: opts.pauseMs }
  );
  result.rateLimited = fetched.rateLimited;
  const completedSpotifyIds = new Set(fetched.completedIds);

  for (const row of incomplete) {
    if (!completedSpotifyIds.has(row.spotifyTrackId)) continue;
    const found = fetched.found.get(row.spotifyTrackId);
    if (!found) continue;
    const merged = fillBlanks(row, found, 'reccobeats');
    if (!merged.changed) continue;
    const complete = merged.bpm !== null && merged.camelotKey !== null;
    await db
      .update(tracks)
      .set({
        bpm: merged.bpm,
        camelotKey: merged.camelotKey,
        mixSource: merged.mixSource,
        // Left unstamped when still incomplete, so the other sources try it.
        ...(complete ? { mixCheckedAt: new Date() } : {}),
      })
      .where(eq(tracks.id, row.id));
    result.filled++;
    setValues(row.id, merged);
  }

  result.completedTrackIds = ids.filter((id) => {
    const row = rowById.get(id);
    if (!row) return true; // unknown id: nothing to look up
    if (row.bpm !== null && row.camelotKey !== null) return true;
    return completedSpotifyIds.has(row.spotifyTrackId);
  });
  return result;
}
