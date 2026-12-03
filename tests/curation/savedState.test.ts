import { describe, it, expect } from 'vitest';
import { clearSavedState, parseSavedState, readSavedState, writeSavedState } from '@/app/curate/savedState';
import { DEFAULT_FILTERS } from '@/app/curate/types';

describe('saved curate state', () => {
  it('returns null for missing, broken or old data', () => {
    expect(parseSavedState(null)).toBeNull();
    expect(parseSavedState('{not json')).toBeNull();
    expect(parseSavedState(JSON.stringify({ version: 0, seeds: [], set: [] }))).toBeNull();
    expect(parseSavedState(JSON.stringify({ version: 1, seeds: 'x', set: [] }))).toBeNull();
    expect(parseSavedState('"a string"')).toBeNull();
    expect(parseSavedState('null')).toBeNull();
  });
  it('fills defaults for missing optional fields', () => {
    const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [] }))!;
    expect(s.filters).toEqual(DEFAULT_FILTERS);
    expect(s.preset).toBe('balanced');
    expect(s).toMatchObject({ excluded: [], notes: {}, narrative: '', title: '', edited: false });
  });
  it('loads a state saved when spares were still kept, and drops them', () => {
    const s = parseSavedState(
      JSON.stringify({ version: 1, seeds: [], set: [], alternates: [{ trackId: 'spare' }], filters: { genreAllow: ['house'] } })
    )!;
    expect(s).not.toBeNull();
    expect('alternates' in s).toBe(false);
    expect(s.filters.genreAllow).toEqual(['house']);
  });
  it('keeps set tracks saved before genres reached the page as they are', () => {
    const track = { trackId: 't1', trackName: 'Old', artistNames: ['A'], tags: [], source: 'library' };
    const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [track] }))!;
    expect(s.set).toEqual([track]);
  });
  it('treats a genre list saved before lists followed the picks as hand-edited', () => {
    const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [], filters: { genreAllow: ['house'] } }))!;
    expect(s.filters.genreAllowAuto).toBe(false);
    expect(s.filters.genreAllow).toEqual(['house']);
  });
  it('lets an old state with no genre list start following the picks', () => {
    const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [], filters: { genreAllow: [] } }))!;
    expect(s.filters.genreAllowAuto).toBe(true);
  });
  it('keeps the saved choice between following the picks and a hand-edited list', () => {
    const auto = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [], filters: { genreAllow: ['house'], genreAllowAuto: true } }))!;
    expect(auto.filters.genreAllowAuto).toBe(true);
    const manual = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [], filters: { genreAllow: [], genreAllowAuto: false } }))!;
    expect(manual.filters.genreAllowAuto).toBe(false);
  });
  it('does not trust genre lists that are not lists of text', () => {
    const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [], filters: { genreAllow: 'house', genreDeny: [1, 'dub'] } }))!;
    expect(s.filters.genreAllow).toEqual([]);
    expect(s.filters.genreDeny).toEqual(['dub']);
  });
  it('never throws when storage is unavailable', () => {
    // tests run in node: there is no localStorage at all
    expect(readSavedState()).toBeNull();
    expect(() => writeSavedState({ seeds: [], filters: DEFAULT_FILTERS, preset: 'balanced', set: [], excluded: [], notes: {}, narrative: '', title: '', edited: false })).not.toThrow();
    expect(() => clearSavedState()).not.toThrow();
  });
});
