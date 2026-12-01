import type { MixValues } from './reccobeats';

export type StoredMix = MixValues & { mixSource: string | null };

/**
 * Merge what a source found into what is stored. A stored tempo or key is
 * never replaced; only a null is filled. A row filled by two different
 * sources is marked "mixed".
 */
export function fillBlanks(
  stored: StoredMix,
  found: MixValues,
  source: string
): StoredMix & { changed: boolean } {
  const fillsBpm = stored.bpm === null && found.bpm !== null;
  const fillsKey = stored.camelotKey === null && found.camelotKey !== null;
  if (!fillsBpm && !fillsKey) return { ...stored, changed: false };

  const hadValue = stored.bpm !== null || stored.camelotKey !== null;
  const mixSource =
    hadValue && stored.mixSource !== null && stored.mixSource !== source ? 'mixed' : source;
  return {
    bpm: fillsBpm ? found.bpm : stored.bpm,
    camelotKey: fillsKey ? found.camelotKey : stored.camelotKey,
    mixSource,
    changed: true,
  };
}
