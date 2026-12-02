// Where a track stands against the two genre lists.
//
// "Never these genres" always wins. "Only these genres" is a preference the
// build may step outside to avoid a clash, so a track that misses it is
// 'out', not gone: callers decide what to do with those.

export type GenreVerdict = 'in' | 'out' | 'denied';

export function genreGate(trackGenres: string[], allow: string[], deny: string[]): GenreVerdict {
  if (deny.length && trackGenres.some((g) => deny.includes(g))) return 'denied';
  if (!allow.length) return 'in';
  return trackGenres.some((g) => allow.includes(g)) ? 'in' : 'out';
}
