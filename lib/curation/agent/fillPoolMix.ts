import type { MixValues } from '@/lib/curation/mix/reccobeats';
import type { PoolTrack } from './types';

/**
 * Give pool tracks the tempo and key the lookup knows, filling blanks only.
 * A failed lookup leaves the pool as it was: a set is still worth building
 * without the data.
 */
export async function fillPoolMix(
  pool: PoolTrack[],
  lookup: (trackIds: string[]) => Promise<Map<string, MixValues>>
): Promise<PoolTrack[]> {
  const missing = pool.filter((p) => p.bpm === null || p.camelotKey === null).map((p) => p.trackId);
  if (missing.length === 0) return pool;

  let values: Map<string, MixValues>;
  try {
    values = await lookup(missing);
  } catch (e) {
    console.error('fillPoolMix: tempo and key lookup failed', e);
    return pool;
  }
  return pool.map((p) => {
    const v = values.get(p.trackId);
    if (!v) return p;
    return { ...p, bpm: p.bpm ?? v.bpm, camelotKey: p.camelotKey ?? v.camelotKey };
  });
}
