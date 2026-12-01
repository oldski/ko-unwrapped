import { describe, it, expect } from 'vitest';
import { shapeSummary } from '@/app/curate/shapeSummary';

const base = { durationMinMinutes: 45, durationMaxMinutes: 60, popularityMin: 0, popularityMax: 100, genreAllow: [], genreDeny: [] };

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
});
