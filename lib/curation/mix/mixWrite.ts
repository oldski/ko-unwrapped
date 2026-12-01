// The one way tempo and key are written. The "never replace a stored
// value" rule is enforced by the database in the UPDATE itself, so a slow
// lookup holding a stale copy of the row cannot overwrite what another
// writer filled in the meantime.

import { sql, type SQL } from 'drizzle-orm';
import { tracks } from '@/db/schema';
import type { MixValues } from './reccobeats';

export type StampRule =
  /** Stamp mix_checked_at whatever was found (GetSongBPM/Deezer sweep). */
  | 'always'
  /** Stamp only when the row ends with both values (ReccoBeats). */
  | 'whenComplete';

export interface MixSet {
  bpm?: SQL;
  camelotKey?: SQL;
  mixSource?: SQL;
  mixCheckedAt?: SQL | Date;
}

/** The SET clause for a fill-blanks write, or null when there is nothing to write. */
export function fillBlanksSet(found: MixValues, source: string, stamp: StampRule): MixSet | null {
  const hasBpm = found.bpm !== null;
  const hasKey = found.camelotKey !== null;
  if (!hasBpm && !hasKey) {
    return stamp === 'always' ? { mixCheckedAt: new Date() } : null;
  }

  const set: MixSet = {};
  if (hasBpm) set.bpm = sql`coalesce(${tracks.bpm}, ${found.bpm})`;
  if (hasKey) set.camelotKey = sql`coalesce(${tracks.camelotKey}, ${found.camelotKey})`;

  // Right-hand sides of an UPDATE see the row as it was before the write.
  const fills =
    hasBpm && hasKey
      ? sql`(${tracks.bpm} is null or ${tracks.camelotKey} is null)`
      : hasBpm
        ? sql`${tracks.bpm} is null`
        : sql`${tracks.camelotKey} is null`;
  set.mixSource = sql`case when ${fills} then (case when (${tracks.bpm} is not null or ${tracks.camelotKey} is not null) and ${tracks.mixSource} is not null and ${tracks.mixSource} <> ${source}::varchar then 'mixed' else ${source}::varchar end) else ${tracks.mixSource} end`;

  if (stamp === 'always') {
    set.mixCheckedAt = new Date();
  } else {
    const bpmAfter = hasBpm ? sql`true` : sql`${tracks.bpm} is not null`;
    const keyAfter = hasKey ? sql`true` : sql`${tracks.camelotKey} is not null`;
    set.mixCheckedAt = sql`case when ${bpmAfter} and ${keyAfter} then now() else ${tracks.mixCheckedAt} end`;
  }
  return set;
}
