import type { Filters } from './types';

/** The build settings as one readable line, shown beside the Build button. */
export function shapeSummary(f: Filters): string {
  const length = `${f.durationMinMinutes} to ${f.durationMaxMinutes} min`;
  const popularity =
    f.popularityMin <= 0 && f.popularityMax >= 100
      ? 'any popularity'
      : `popularity ${f.popularityMin} to ${f.popularityMax}`;
  const genres = [
    f.genreAllow.length ? `only ${f.genreAllow.join(', ')}` : null,
    f.genreDeny.length ? `no ${f.genreDeny.join(', ')}` : null,
  ].filter(Boolean);
  return [length, popularity, genres.length ? genres.join(', ') : 'all genres'].join(', ');
}
