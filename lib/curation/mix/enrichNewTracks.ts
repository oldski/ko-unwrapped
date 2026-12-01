import { db } from '@/db';
import { tracks } from '@/db/schema';
import { desc, isNull } from 'drizzle-orm';
import { enrichMixData } from '@/lib/curation/enrichMixData';
import { fillFromReccoBeats } from './fillFromReccoBeats';

const RECCOBEATS_CAP = 200; // five requests

// Newest first: tracks ReccoBeats does not know stay unchecked until the
// slower sources reach them, and must not keep new tracks out of the batch.
export const NEWEST_FIRST = desc(tracks.createdAt);
const OTHER_SOURCES_CAP = 15; // GetSongBPM and Deezer are slow and per-track

export interface EnrichNewTracksResult {
  /** Tracks filled by ReccoBeats. */
  reccobeats: number;
  /** Tracks that got a tempo or key from GetSongBPM or Deezer. */
  other: number;
  error?: string;
}

/**
 * Look up tempo and key for tracks that have never been checked. ReccoBeats
 * first, then the older sources for what it leaves. Never throws: a lookup
 * problem must not fail whatever called this.
 */
export async function enrichNewTracks(): Promise<EnrichNewTracksResult> {
  const result: EnrichNewTracksResult = { reccobeats: 0, other: 0 };
  const errors: string[] = [];

  try {
    const rows = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(isNull(tracks.mixCheckedAt))
      .orderBy(NEWEST_FIRST)
      .limit(RECCOBEATS_CAP);
    const fill = await fillFromReccoBeats(rows.map((r) => r.id));
    result.reccobeats = fill.filled;
    if (fill.error) errors.push(`reccobeats: ${fill.error}`);
  } catch (e) {
    console.error('enrichNewTracks: ReccoBeats stage failed', e);
    errors.push(`reccobeats: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const other = await enrichMixData(OTHER_SOURCES_CAP);
    result.other = other.enriched + other.bpmOnly + other.keyOnly;
  } catch (e) {
    console.error('enrichNewTracks: GetSongBPM/Deezer stage failed', e);
    errors.push(`other: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (errors.length > 0) result.error = errors.join('; ');
  return result;
}
