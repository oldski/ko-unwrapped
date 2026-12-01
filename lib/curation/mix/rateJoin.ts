// How well one track runs into the next, in the terms the set view shows.
//
// harmonicCompat gives a blended score, which is right for ordering a set
// but says nothing a person can act on. This turns the same key relation and
// tempo change into one of four ratings and a sentence that names the cause.

import { harmonicCompat, type MixCompat } from './compat';
import type { MixInfo } from './types';

export type JoinRating = 'clean' | 'lift' | 'clash' | 'unknown';

export interface JoinResult {
  rating: JoinRating;
  keyRelation: MixCompat['keyRelation'];
  bpmDelta: number | null;
}

/** Best first. "Can't be judged" sits above a known clash and below a known lift. */
export const RATING_RANK: Record<JoinRating, number> = { clean: 0, lift: 1, unknown: 2, clash: 3 };

// Tempo change, in percent, that decks can absorb: up to 3 goes unnoticed,
// up to 6 is audible but workable, beyond that the blend falls apart.
const TEMPO_CLEAN = 3;
const TEMPO_LIFT = 6;

const KEY_RATING: Record<NonNullable<MixCompat['keyRelation']>, JoinRating> = {
  same: 'clean',
  adjacent: 'clean',
  'energy-boost': 'lift',
  clash: 'clash',
};

function tempoRating(bpmDelta: number): JoinRating {
  const change = Math.abs(bpmDelta);
  if (change <= TEMPO_CLEAN) return 'clean';
  return change <= TEMPO_LIFT ? 'lift' : 'clash';
}

export function rateJoin(a: MixInfo, b: MixInfo): JoinResult {
  const { keyRelation, bpmDelta } = harmonicCompat(
    { bpm: a.bpm, camelotKey: a.camelotKey },
    { bpm: b.bpm, camelotKey: b.camelotKey }
  );
  const known: JoinRating[] = [];
  if (keyRelation !== null) known.push(KEY_RATING[keyRelation]);
  if (bpmDelta !== null) known.push(tempoRating(bpmDelta));
  const rating = known.length
    ? known.reduce((worst, r) => (RATING_RANK[r] > RATING_RANK[worst] ? r : worst))
    : 'unknown';
  return { rating, keyRelation, bpmDelta };
}

/*
 * "tempo +1.7%", or "same tempo" when the change rounds to nothing. A change
 * big enough to cost the rating says so in words: colour alone must never be
 * what separates a clean line from a rough one.
 */
function formatTempo(bpmDelta: number): string {
  const rounded = Number(bpmDelta.toFixed(1));
  if (rounded === 0) return 'same tempo';
  const change = `tempo ${rounded < 0 ? '-' : '+'}${Math.abs(rounded).toFixed(1)}%`;
  const rating = tempoRating(bpmDelta);
  return rating === 'lift' ? `${change}, a stretch` : rating === 'clash' ? `${change}, too big a jump` : change;
}

type Named = MixInfo & { trackName: string };

const hasNoData = (t: MixInfo) => t.bpm == null && !t.camelotKey;

export function joinLabel(a: Named, b: Named, r: JoinResult): string {
  if (r.keyRelation === null && r.bpmDelta === null) {
    if (hasNoData(b)) return `No tempo or key for ${b.trackName}`;
    if (hasNoData(a)) return `No tempo or key for ${a.trackName}`;
    return 'Not enough tempo and key data to judge';
  }

  const keys = `${a.camelotKey} to ${b.camelotKey}`;
  const keyPart =
    r.keyRelation === 'same'
      ? 'Same key'
      : r.keyRelation === 'adjacent'
        ? keys
        : r.keyRelation === 'energy-boost'
          ? `${keys}, a lift in energy`
          : r.keyRelation === 'clash'
            ? `${keys} clashes`
            : null;

  if (r.bpmDelta === null) return keyPart!;
  const tempo = formatTempo(r.bpmDelta);
  return keyPart ? `${keyPart}, ${tempo}` : tempo.charAt(0).toUpperCase() + tempo.slice(1);
}

const VERDICT_ORDER: [JoinRating, string][] = [
  ['clean', 'clean'],
  ['lift', 'lift'],
  ['clash', 'clash'],
  ['unknown', "can't be judged"],
];

/** "6 clean, 1 clash, 1 can't be judged". Empty when there are no transitions. */
export function summarizeJoins(ratings: JoinRating[]): string {
  return countJoins(ratings)
    .map(({ count, label }) => `${count} ${label}`)
    .join(', ');
}

/** The same counts as summarizeJoins, kept apart so each can carry its colour. */
export function countJoins(ratings: JoinRating[]): { rating: JoinRating; count: number; label: string }[] {
  return VERDICT_ORDER.map(([rating, label]) => ({
    rating,
    label,
    count: ratings.filter((r) => r === rating).length,
  })).filter((c) => c.count > 0);
}
