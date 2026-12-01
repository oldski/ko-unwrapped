import { describe, it, expect } from 'vitest';
import { rateJoin, joinLabel, summarizeJoins } from '@/lib/curation/mix/rateJoin';

const m = (bpm: number | null, camelotKey: string | null, trackName = 'T') => ({ bpm, camelotKey, trackName });

describe('rateJoin', () => {
  it('rates by key', () => {
    expect(rateJoin(m(118, '8A'), m(118, '8A')).rating).toBe('clean');
    expect(rateJoin(m(118, '8A'), m(120, '9A')).rating).toBe('clean');
    expect(rateJoin(m(131, '3B'), m(132, '3A')).rating).toBe('lift');
    expect(rateJoin(m(120, '9A'), m(121, '3B')).rating).toBe('clash');
  });
  it('rates by tempo at the 3% and 6% lines', () => {
    // values sit clear of the lines to stay out of floating-point trouble
    expect(rateJoin(m(100, '8A'), m(102.9, '8A')).rating).toBe('clean');
    expect(rateJoin(m(100, '8A'), m(103.5, '8A')).rating).toBe('lift');
    expect(rateJoin(m(100, '8A'), m(105.9, '8A')).rating).toBe('lift');
    expect(rateJoin(m(100, '8A'), m(106.5, '8A')).rating).toBe('clash');
    expect(rateJoin(m(100, '8A'), m(97.1, '8A')).rating).toBe('clean');
  });
  it('treats double and half time as the same tempo', () => {
    expect(rateJoin(m(70, '8A'), m(140, '8A')).rating).toBe('clean');
  });
  it('lets the one known signal decide', () => {
    expect(rateJoin(m(120, null), m(125, null)).rating).toBe('lift');
    expect(rateJoin(m(null, '8A'), m(null, '9A')).rating).toBe('clean');
  });
  it('is unknown when nothing can be compared', () => {
    expect(rateJoin(m(null, null), m(120, '8A')).rating).toBe('unknown');
    expect(rateJoin(m(120, null), m(null, '8A')).rating).toBe('unknown');
  });
});

describe('joinLabel', () => {
  const label = (a: ReturnType<typeof m>, b: ReturnType<typeof m>) => joinLabel(a, b, rateJoin(a, b));
  it('words each case', () => {
    expect(label(m(118, '8A'), m(118.5, '8A'))).toBe('Same key, tempo +0.4%');
    expect(label(m(118, '8A'), m(120, '9A'))).toBe('8A to 9A, tempo +1.7%');
    expect(label(m(131, '3B'), m(132, '3A'))).toBe('3B to 3A, a lift in energy, tempo +0.8%');
    expect(label(m(120, '9A'), m(131, '3B'))).toBe('9A to 3B clashes, tempo +9.2%, too big a jump');
    expect(label(m(120, null), m(117, null))).toBe('Tempo -2.5%');
    expect(label(m(null, '8A'), m(null, '9A'))).toBe('8A to 9A');
  });
  it('says "same tempo" in place of a zero change', () => {
    expect(label(m(122, '5A'), m(122, '6A'))).toBe('5A to 6A, same tempo');
    expect(label(m(122, null), m(122.02, null))).toBe('Same tempo');
    expect(label(m(70, '8A'), m(140, '8A'))).toBe('Same key, same tempo');
  });
  it('says in words when the tempo change is what makes it a lift or a clash', () => {
    expect(label(m(100, '8A'), m(104.5, '8A'))).toBe('Same key, tempo +4.5%, a stretch');
    expect(label(m(100, '8A'), m(109, '9A'))).toBe('8A to 9A, tempo +9.0%, too big a jump');
    expect(label(m(120, null), m(125, null))).toBe('Tempo +4.2%, a stretch');
    expect(label(m(100, null), m(90, null))).toBe('Tempo -10.0%, too big a jump');
    // 3.04% is over the line even though it prints as 3.0
    expect(label(m(100, '8A'), m(103.04, '8A'))).toBe('Same key, tempo +3.0%, a stretch');
  });
  it('names the track with no data', () => {
    expect(label(m(120, '8A', 'Baby'), m(null, null, 'Sunset Lover'))).toBe('No tempo or key for Sunset Lover');
    expect(label(m(null, null, 'Baby'), m(120, '8A', 'Kerala'))).toBe('No tempo or key for Baby');
    expect(label(m(120, null, 'A'), m(null, '8A', 'B'))).toBe('Not enough tempo and key data to judge');
  });
});

describe('summarizeJoins', () => {
  it('counts in a fixed order and leaves out zeros', () => {
    expect(summarizeJoins(['clean', 'clash', 'clean', 'unknown', 'lift'])).toBe("2 clean, 1 lift, 1 clash, 1 can't be judged");
    expect(summarizeJoins(['clean'])).toBe('1 clean');
    expect(summarizeJoins([])).toBe('');
  });
});
