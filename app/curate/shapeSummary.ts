import type { Filters } from './types';

const SHOWN_GENRES = 3;

function listed(genres: string[]): string {
  if (genres.length <= SHOWN_GENRES) return genres.join(', ');
  return `${genres.slice(0, SHOWN_GENRES).join(', ')} and ${genres.length - SHOWN_GENRES} more`;
}

/**
 * The build settings as one readable line, shown beside the Build button.
 * With a count, it ends with how many tracks those settings leave to build
 * from: a genre list that leaves a dozen tracks should not be a surprise.
 */
export function shapeSummary(f: Filters, count?: { inside: number; total: number } | null): string {
  const length = `${f.durationMinMinutes} to ${f.durationMaxMinutes} min`;
  const popularity =
    f.popularityMin <= 0 && f.popularityMax >= 100
      ? 'any popularity'
      : `popularity ${f.popularityMin} to ${f.popularityMax}`;
  const genres = [
    f.genreAllow.length ? `only ${listed(f.genreAllow)}` : null,
    f.genreDeny.length ? `no ${listed(f.genreDeny)}` : null,
  ].filter(Boolean);
  const parts = [length, popularity, genres.length ? genres.join(', ') : 'all genres'];
  if (count) {
    parts.push(`${count.inside.toLocaleString('en-US')} ${count.inside === 1 ? 'track' : 'tracks'} to build from`);
  }
  return parts.join(', ');
}
