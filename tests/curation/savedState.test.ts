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
  it('never throws when storage is unavailable', () => {
    // tests run in node: there is no localStorage at all
    expect(readSavedState()).toBeNull();
    expect(() => writeSavedState({ seeds: [], filters: DEFAULT_FILTERS, preset: 'balanced', set: [], excluded: [], notes: {}, narrative: '', title: '', edited: false })).not.toThrow();
    expect(() => clearSavedState()).not.toThrow();
  });
});
