// "Only these genres" starts from the picks instead of from "all genres",
// and follows them until the list is edited by hand.

import type { Filters } from '@/app/curate/types';

type Pick = { genres?: string[]; pending?: boolean };

/** The picks' genres: the most shared first, then alphabetical. A pick still importing, or without genre data, adds nothing. */
export function picksGenres(picks: Pick[]): string[] {
  const counts = new Map<string, number>();
  for (const p of picks) {
    if (p.pending) continue;
    for (const g of new Set(p.genres ?? [])) counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
}

/** While the list follows the picks, make it the picks' genres. Returns the same object when nothing changes. */
export function followPicks(filters: Filters, picks: Pick[]): Filters {
  if (!filters.genreAllowAuto) return filters;
  const next = picksGenres(picks);
  const same = next.length === filters.genreAllow.length && next.every((g, i) => g === filters.genreAllow[i]);
  return same ? filters : { ...filters, genreAllow: next };
}

/**
 * The genre to add for what was typed: the genre with exactly that name, or
 * else the best match. Null when the text is blank, matches nothing, or names
 * a genre that is already chosen (typing "house" again must not add "deep house").
 */
export function chooseGenre(all: GenreCount[], text: string, chosen: string[]): string | null {
  const typed = text.trim().toLowerCase();
  if (!typed) return null;
  if (chosen.some((g) => g.toLowerCase() === typed)) return null;
  const matches = suggestGenres(all, typed, chosen, all.length);
  return (matches.find((g) => g.genre.toLowerCase() === typed) ?? matches[0])?.genre ?? null;
}

export interface GenreCount {
  genre: string;
  tracks: number;
}

/** Genres whose name contains the text, not already chosen, most tracks first. */
export function suggestGenres(all: GenreCount[], text: string, chosen: string[], limit = 8): GenreCount[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return [];
  return all
    .filter((g) => g.genre.toLowerCase().includes(needle) && !chosen.includes(g.genre))
    .sort((a, b) => b.tracks - a.tracks || a.genre.localeCompare(b.genre))
    .slice(0, limit);
}
