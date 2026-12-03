import { describe, it, expect } from 'vitest';
import { chooseGenre, followPicks, picksGenres, suggestGenres } from '@/lib/curation/set/picksGenres';
import { DEFAULT_FILTERS } from '@/app/curate/types';

describe('picksGenres', () => {
  it('unions the picks, the most shared genre first, then alphabetical', () => {
    expect(
      picksGenres([{ genres: ['nu disco', 'house'] }, { genres: ['house', 'boogie'] }, { genres: ['house'] }])
    ).toEqual(['house', 'boogie', 'nu disco']);
  });
  it('takes nothing from a pick still importing or one without genres', () => {
    expect(picksGenres([{ genres: ['house'], pending: true }, {}, { genres: [] }])).toEqual([]);
  });
});

describe('followPicks', () => {
  const picks = [{ genres: ['house'] }];
  it('fills the list from the picks while it follows them', () => {
    const next = followPicks({ ...DEFAULT_FILTERS, genreAllowAuto: true }, picks);
    expect(next.genreAllow).toEqual(['house']);
    expect(next.genreAllowAuto).toBe(true);
  });
  it('removes genres no pick has any more', () => {
    const next = followPicks({ ...DEFAULT_FILTERS, genreAllowAuto: true, genreAllow: ['house', 'techno'] }, picks);
    expect(next.genreAllow).toEqual(['house']);
  });
  it('leaves a hand-edited list alone', () => {
    const edited = { ...DEFAULT_FILTERS, genreAllowAuto: false, genreAllow: ['dub'] };
    expect(followPicks(edited, picks)).toBe(edited);
  });
  it('returns the same object when nothing changes', () => {
    const same = { ...DEFAULT_FILTERS, genreAllowAuto: true, genreAllow: ['house'] };
    expect(followPicks(same, picks)).toBe(same);
  });
  it('never touches the never list', () => {
    const next = followPicks({ ...DEFAULT_FILTERS, genreAllowAuto: true, genreDeny: ['house'] }, picks);
    expect(next.genreDeny).toEqual(['house']);
  });
});

describe('suggestGenres', () => {
  const all = [
    { genre: 'house', tracks: 900 },
    { genre: 'jazz house', tracks: 40 },
    { genre: 'melodic house', tracks: 326 },
    { genre: 'techno', tracks: 500 },
  ];
  it('matches any part of the name, most tracks first', () => {
    expect(suggestGenres(all, 'house', []).map((g) => g.genre)).toEqual(['house', 'melodic house', 'jazz house']);
    expect(suggestGenres(all, 'HOUSE ', []).map((g) => g.genre)).toEqual(['house', 'melodic house', 'jazz house']);
  });
  it('skips genres already chosen', () => {
    expect(suggestGenres(all, 'house', ['house']).map((g) => g.genre)).toEqual(['melodic house', 'jazz house']);
  });
  it('suggests nothing for blank text or text that matches no genre', () => {
    expect(suggestGenres(all, '  ', [])).toEqual([]);
    expect(suggestGenres(all, 'polka', [])).toEqual([]);
  });
  it('honours the limit', () => {
    expect(suggestGenres(all, 'house', [], 2)).toHaveLength(2);
  });
});

describe('chooseGenre', () => {
  const all = [
    { genre: 'house', tracks: 205 },
    { genre: 'melodic house', tracks: 326 },
    { genre: 'deep house', tracks: 90 },
  ];
  it('takes the exact genre over a bigger one that only contains the text', () => {
    expect(chooseGenre(all, 'House ', [])).toBe('house');
  });
  it('takes the best match for a partial name', () => {
    expect(chooseGenre(all, 'hou', [])).toBe('melodic house');
  });
  it('adds nothing when the typed genre is already chosen', () => {
    expect(chooseGenre(all, 'house', ['house'])).toBeNull();
  });
  it('adds nothing for blank text or text that matches no genre', () => {
    expect(chooseGenre(all, ' ', [])).toBeNull();
    expect(chooseGenre(all, 'polka', [])).toBeNull();
  });
});
