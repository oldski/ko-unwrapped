import { db } from '@/db';
import { tracks } from '@/db/schema';
import { and, asc, gt, isNull, or } from 'drizzle-orm';
import { fillFromReccoBeats } from './fillFromReccoBeats';

export interface BackfillResult {
  considered: number;
  filled: number;
  rateLimited: boolean;
  /** Set when the service failed partway; what finished was written. */
  error?: string;
  /** Pass back as `after` to continue. */
  nextAfter: string | null;
  /** True only when there is nothing left to ask about. */
  done: boolean;
}

/**
 * Where the next page starts. The cursor moves only past ids that finished
 * in an unbroken run from the start of the page, so nothing is skipped.
 */
export function backfillCursor(input: {
  ids: string[];
  completed: string[];
  limit: number;
  stopped: boolean;
  after?: string;
}): { nextAfter: string | null; done: boolean } {
  const { ids, limit, stopped, after } = input;
  if (ids.length === 0) return { nextAfter: null, done: true };
  const finished = new Set(input.completed);
  let lastDone: string | null = null;
  for (const id of ids) {
    if (!finished.has(id)) break;
    lastDone = id;
  }
  const more = stopped || ids.length === limit;
  if (!more) return { nextAfter: null, done: true };
  return { nextAfter: lastDone ?? after ?? null, done: false };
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
    return { considered: 0, filled: 0, rateLimited: false, nextAfter: null, done: true };
  }

  const fill = await fillFromReccoBeats(ids);
  const cursor = backfillCursor({
    ids,
    completed: fill.completedTrackIds,
    limit,
    stopped: fill.rateLimited || !!fill.error,
    after,
  });
  return {
    considered: fill.considered,
    filled: fill.filled,
    rateLimited: fill.rateLimited,
    ...(fill.error ? { error: fill.error } : {}),
    ...cursor,
  };
}
