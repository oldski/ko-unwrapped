import { describe, it, expect } from 'vitest';
import { keyNotesByPair, pairKey } from '@/lib/curation/set/transitionNotes';

describe('keyNotesByPair', () => {
  it('keys each note by the pair it was written for', () => {
    expect(keyNotesByPair(['a', 'b', 'c'], [{ fromIndex: 0, note: 'x' }, { fromIndex: 1, note: 'y' }]))
      .toEqual({ 'a>b': 'x', 'b>c': 'y' });
  });
  it('drops notes that point outside the set', () => {
    expect(keyNotesByPair(['a', 'b'], [{ fromIndex: 1, note: 'x' }, { fromIndex: -1, note: 'y' }])).toEqual({});
  });
  it('builds the same key the lookup uses', () => {
    expect(pairKey('a', 'b')).toBe('a>b');
  });
});
