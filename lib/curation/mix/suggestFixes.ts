// Which spare tracks would improve a spot in the set.
//
// A candidate is judged by the transitions it would create with its two
// neighbours, in the same four ratings the set view shows, so what is
// promised in the list is what appears once it is chosen.

import { transitionCost } from '../smoothTransitions';
import { RATING_RANK, rateJoin, type JoinRating } from './rateJoin';

type Mixable = { trackId: string; energy: number; bpm: number | null; camelotKey: string | null };

export type FixMode = 'replace-incoming' | 'replace-outgoing' | 'insert-between';

export interface Suggestion<T> {
  track: T;
  /** Rating of the transition into this track; null when nothing precedes it. */
  into: JoinRating | null;
  /** Rating of the transition out of this track; null when nothing follows it. */
  outOf: JoinRating | null;
  /** The worse of the two. */
  result: JoinRating;
}

const DEFAULT_LIMIT = 5;

/** Every spare not already in the set, best first. */
export function rankReplacements<T extends Mixable>(
  prev: T | null,
  next: T | null,
  spares: T[],
  setIds: Set<string>
): Suggestion<T>[] {
  const seen = new Set<string>();
  const ranked = spares
    .filter((s) => {
      if (setIds.has(s.trackId) || seen.has(s.trackId)) return false;
      seen.add(s.trackId);
      return true;
    })
    .map((track) => {
      const into = prev ? rateJoin(prev, track).rating : null;
      const outOf = next ? rateJoin(track, next).rating : null;
      const sides = [into, outOf].filter((r): r is JoinRating => r !== null);
      const result = sides.length
        ? sides.reduce((worst, r) => (RATING_RANK[r] > RATING_RANK[worst] ? r : worst))
        : 'unknown';
      const cost = (prev ? transitionCost(prev, track) : 0) + (next ? transitionCost(track, next) : 0);
      return { suggestion: { track, into, outOf, result } as Suggestion<T>, cost };
    });

  return ranked
    .sort(
      (a, b) =>
        RATING_RANK[a.suggestion.result] - RATING_RANK[b.suggestion.result] || a.cost - b.cost
    )
    .map((r) => r.suggestion);
}

/**
 * Fixes for the transition between set[joinIndex] and set[joinIndex + 1].
 *
 * Only candidates that end clean or as a lift count. Trading a clash for a
 * transition that cannot be judged is not a fix, so tracks without tempo or
 * key never appear here.
 */
export function suggestFixes<T extends Mixable>(
  set: T[],
  joinIndex: number,
  mode: FixMode,
  spares: T[],
  limit = DEFAULT_LIMIT
): Suggestion<T>[] {
  const outgoing = set[joinIndex];
  const incoming = set[joinIndex + 1];
  if (joinIndex < 0 || !outgoing || !incoming) return [];

  const [prev, next] =
    mode === 'replace-incoming'
      ? [outgoing, set[joinIndex + 2] ?? null]
      : mode === 'replace-outgoing'
        ? [set[joinIndex - 1] ?? null, incoming]
        : [outgoing, incoming];

  return rankReplacements(prev, next, spares, new Set(set.map((t) => t.trackId)))
    .filter((s) => s.result === 'clean' || s.result === 'lift')
    .slice(0, limit);
}

/** Replacements for set[index]. Unfiltered: each carries its ratings, so a weak one reads as weak. */
export function suggestSwaps<T extends Mixable>(
  set: T[],
  index: number,
  spares: T[],
  limit = DEFAULT_LIMIT
): Suggestion<T>[] {
  if (index < 0 || !set[index]) return [];
  return rankReplacements(
    set[index - 1] ?? null,
    set[index + 1] ?? null,
    spares,
    new Set(set.map((t) => t.trackId))
  ).slice(0, limit);
}
