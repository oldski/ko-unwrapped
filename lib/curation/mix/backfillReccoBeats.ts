import { db } from '@/db';
import { tracks } from '@/db/schema';
import { and, asc, gt, isNull, or } from 'drizzle-orm';
import { fillFromReccoBeats } from './fillFromReccoBeats';

export interface BackfillResult {
  considered: number;
  filled: number;
  rateLimited: boolean;
  /** Pass back as `after` to continue; null when the run reached the end. */
  nextAfter: string | null;
}

/**
 * One page of the backfill: tracks missing a tempo or a key, in id order,
 * starting after `after`. Safe to repeat; stored values are never replaced.
 */
export async function backfillReccoBeats(limit: number, after?: string): Promise<BackfillResult> {
  const missing = or(isNull(tracks.bpm), isNull(tracks.camelotKey));
  const rows = await db
    .select({ id: tracks.id })
    .from(tracks)
    .where(after ? and(missing, gt(tracks.id, after)) : missing)
    .orderBy(asc(tracks.id))
    .limit(limit);
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) {
    return { considered: 0, filled: 0, rateLimited: false, nextAfter: null };
  }

  const fill = await fillFromReccoBeats(ids);

  // Resume after the last id of the finished run from the start of the page.
  const done = new Set(fill.completedTrackIds);
  let lastDone: string | null = null;
  for (const id of ids) {
    if (!done.has(id)) break;
    lastDone = id;
  }
  const more = fill.rateLimited || ids.length === limit;
  return {
    considered: fill.considered,
    filled: fill.filled,
    rateLimited: fill.rateLimited,
    nextAfter: more ? (lastDone ?? after ?? null) : null,
  };
}
