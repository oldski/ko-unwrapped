const RESERVE_MS = 10_000; // time kept back to send the answer
const LONGEST_MS = 90_000;
const SHORTEST_MS = 8_000; // less than this is not worth a request

/**
 * How long the notes may take, given how much of the request has been used.
 * The set is already built when the notes are asked for, so the request must
 * never run out while waiting on them. Zero means: skip the notes.
 */
export function notesBudgetMs(elapsedMs: number, limitMs: number): number {
  const left = Math.min(LONGEST_MS, limitMs - RESERVE_MS - elapsedMs);
  return left >= SHORTEST_MS ? left : 0;
}
