import { describe, it, expect } from 'vitest';
import { validateAnnotations } from '@/lib/curation/agent/validateAnnotations';

const ids = ['a', 'b', 'c'];

describe('validateAnnotations', () => {
  it('keeps notes for tracks in the set and drops the rest', () => {
    const r = validateAnnotations(
      { placement_notes: [{ track_id: 'a', note: 'opens' }, { track_id: 'zzz', note: 'ghost' }], transitions: [], narrative: 'n', title: '' },
      ids
    );
    expect(r.placementNotes).toEqual({ a: 'opens' });
    expect(r.narrative).toBe('n');
  });

  it('drops transitions that point outside the set or are not whole numbers', () => {
    const r = validateAnnotations(
      {
        placement_notes: [],
        transitions: [
          { from_index: 0, note: 'ok' },
          { from_index: 1, note: 'ok too' },
          { from_index: 2, note: 'past the last pair' },
          { from_index: -1, note: 'negative' },
          { from_index: 0.5, note: 'half' },
          { from_index: '1', note: 'text' },
        ],
        narrative: '',
        title: '',
      },
      ids
    );
    expect(r.transitions).toEqual([
      { fromIndex: 0, note: 'ok' },
      { fromIndex: 1, note: 'ok too' },
    ]);
  });

  it('cleans the title', () => {
    const r = validateAnnotations({ placement_notes: [], transitions: [], narrative: '', title: '  "hazy rooftop sunday"  ' }, ids);
    expect(r.title).toBe('hazy rooftop sunday');
  });

  it('returns empty annotations for anything that is not the expected shape', () => {
    const empty = { placementNotes: {}, transitions: [], narrative: '', title: '' };
    expect(validateAnnotations(null, ids)).toEqual(empty);
    expect(validateAnnotations('nope', ids)).toEqual(empty);
    expect(validateAnnotations({}, ids)).toEqual(empty);
    expect(validateAnnotations({ placement_notes: 'x', transitions: 4, narrative: 7, title: {} }, ids)).toEqual(empty);
    expect(validateAnnotations({ placement_notes: [null, 3, { track_id: 'a' }], transitions: [null] }, ids)).toEqual(empty);
  });
});
