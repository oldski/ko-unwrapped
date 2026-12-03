// Which tracks would repair a spot in the set.
//
// A candidate is judged by the transitions it would make with its two
// neighbours, in the same four ratings the set view shows, so what the list
// promises is what appears once a track is chosen.

import { RATING_RANK, rateJoin, type JoinRating } from './rateJoin';
import type { MixInfo } from './types';

export interface FixCandidate {
  trackId: string;
  bpm: number | null;
  camelotKey: string | null;
  score: number; // vibe score, higher is better
  inGenres: boolean;
}

export interface FixPick<T> {
  track: T;
  /** Rating of the transition into this track; null when nothing precedes it. */
  into: JoinRating | null;
  /** Rating of the transition out of this track; null when nothing follows it. */
  outOf: JoinRating | null;
  /** The worse of the two. */
  result: JoinRating;
  outsideGenres: boolean;
}

const DEFAULT_LIMIT = 5;

/**
 * strict: only tracks that end clean or as a lift on both sides. Trading a
 * clash for a transition that cannot be judged is not a fix, so a track
 * missing tempo or key never appears. Inside-genre tracks only; when none
 * fit, outside-genre ones, flagged.
 *
 * not strict: the best `limit` by rating, weak ones included, each carrying
 * its ratings so a weak one reads as weak. Inside-genre first among equals.
 */
export function pickFixes<T extends FixCandidate>(
  prev: MixInfo | null,
  next: MixInfo | null,
  candidates: T[],
  opts: { strict: boolean; limit?: number }
): FixPick<T>[] {
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const rated: FixPick<T>[] = candidates.map((track) => {
    const into = prev ? rateJoin(prev, track).rating : null;
    const outOf = next ? rateJoin(track, next).rating : null;
    const sides = [into, outOf].filter((r): r is JoinRating => r !== null);
    const result = sides.length
      ? sides.reduce((worst, r) => (RATING_RANK[r] > RATING_RANK[worst] ? r : worst))
      : 'unknown';
    return { track, into, outOf, result, outsideGenres: !track.inGenres };
  });

  const byRatingThenScore = (a: FixPick<T>, b: FixPick<T>) =>
    RATING_RANK[a.result] - RATING_RANK[b.result] || b.track.score - a.track.score;

  if (!opts.strict) {
    return rated
      .sort(
        (a, b) =>
          RATING_RANK[a.result] - RATING_RANK[b.result] ||
          Number(a.outsideGenres) - Number(b.outsideGenres) ||
          b.track.score - a.track.score
      )
      .slice(0, limit);
  }

  const good = rated.filter(
    (p) => (p.result === 'clean' || p.result === 'lift') && p.track.bpm !== null && p.track.camelotKey !== null
  );
  const inside = good.filter((p) => !p.outsideGenres);
  return (inside.length ? inside : good).sort(byRatingThenScore).slice(0, limit);
}
