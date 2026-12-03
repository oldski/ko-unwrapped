import { describe, it, expect } from 'vitest';
import { shapeSummary } from '@/app/curate/shapeSummary';

const base = { durationMinMinutes: 45, durationMaxMinutes: 60, popularityMin: 0, popularityMax: 100, genreAllow: [], genreDeny: [], genreAllowAuto: true };

describe('shapeSummary', () => {
  it('words the defaults', () => {
    expect(shapeSummary(base)).toBe('45 to 60 min, any popularity, all genres');
  });
  it('words a popularity range and genre limits', () => {
    expect(shapeSummary({ ...base, popularityMin: 20, popularityMax: 80 })).toBe('45 to 60 min, popularity 20 to 80, all genres');
    expect(shapeSummary({ ...base, genreAllow: ['downtempo', 'dub'] })).toBe('45 to 60 min, any popularity, only downtempo, dub');
    expect(shapeSummary({ ...base, genreDeny: ['trip hop'] })).toBe('45 to 60 min, any popularity, no trip hop');
    expect(shapeSummary({ ...base, genreAllow: ['dub'], genreDeny: ['trip hop'] })).toBe('45 to 60 min, any popularity, only dub, no trip hop');
  });
  it('shortens a long list of allowed genres', () => {
    expect(shapeSummary({ ...base, genreAllow: ['a', 'b', 'c', 'd', 'e'] })).toBe('45 to 60 min, any popularity, only a, b, c and 2 more');
    expect(shapeSummary({ ...base, genreAllow: ['a', 'b', 'c'] })).toBe('45 to 60 min, any popularity, only a, b, c');
  });
  it('says how many tracks the shape leaves to build from', () => {
    expect(shapeSummary({ ...base, genreAllow: ['nu disco'] }, { inside: 220, total: 5600 })).toBe(
      '45 to 60 min, any popularity, only nu disco, 220 tracks to build from'
    );
    expect(shapeSummary(base, { inside: 5600, total: 5600 })).toBe('45 to 60 min, any popularity, all genres, 5,600 tracks to build from');
    expect(shapeSummary({ ...base, genreAllow: ['x'] }, { inside: 1, total: 5600 })).toBe(
      '45 to 60 min, any popularity, only x, 1 track to build from'
    );
    expect(shapeSummary(base, null)).toBe('45 to 60 min, any popularity, all genres');
  });
});
