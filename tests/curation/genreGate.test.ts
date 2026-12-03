import { describe, it, expect } from 'vitest';
import { genreGate } from '@/lib/curation/set/genreGate';

describe('genreGate', () => {
  it('lets everything in when no list is set', () => {
    expect(genreGate(['house'], [], [])).toBe('in');
    expect(genreGate([], [], [])).toBe('in');
  });
  it('denies a denied genre even when it is also allowed', () => {
    expect(genreGate(['house', 'techno'], ['house'], ['techno'])).toBe('denied');
    expect(genreGate(['house'], ['house'], ['house'])).toBe('denied');
  });
  it('is in when any of the track genres is listed', () => {
    expect(genreGate(['nu disco', 'house'], ['nu disco'], [])).toBe('in');
  });
  it('is out when the list is set and the track has no genres', () => {
    expect(genreGate([], ['nu disco'], [])).toBe('out');
  });
  it('is out when none of the track genres is listed', () => {
    expect(genreGate(['techno'], ['nu disco'], [])).toBe('out');
  });
});
