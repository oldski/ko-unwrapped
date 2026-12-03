import { describe, it, expect } from 'vitest';
import { pickFixes, type FixCandidate } from '@/lib/curation/mix/pickFixes';

const c = (trackId: string, bpm: number | null, camelotKey: string | null, extra: Partial<FixCandidate> = {}): FixCandidate => ({
  trackId,
  bpm,
  camelotKey,
  score: 0.5,
  inGenres: true,
  ...extra,
});

const prev = { bpm: 120, camelotKey: '8A' };
const next = { bpm: 121, camelotKey: '10A' };
const ids = (picks: { track: FixCandidate }[]) => picks.map((p) => p.track.trackId);

describe('pickFixes, strict', () => {
  it('keeps only tracks that mix on both sides', () => {
    const picks = pickFixes(
      prev,
      next,
      [c('both', 120, '9A'), c('in-only', 120, '8A'), c('out-only', 121, '11A'), c('neither', 150, '3B')],
      { strict: true }
    );
    expect(ids(picks)).toEqual(['both']);
    expect(picks[0]).toMatchObject({ into: 'clean', outOf: 'clean', result: 'clean', outsideGenres: false });
  });

  it('never offers a track missing tempo or key', () => {
    const picks = pickFixes(prev, next, [c('nokey', 120, null), c('nobpm', null, '9A'), c('blank', null, null)], { strict: true });
    expect(picks).toEqual([]);
  });

  it('offers only inside-genre tracks when any fit', () => {
    const picks = pickFixes(prev, next, [c('out', 120, '9A', { inGenres: false, score: 0.9 }), c('in', 120, '9A', { score: 0.1 })], {
      strict: true,
    });
    expect(ids(picks)).toEqual(['in']);
  });

  it('falls back to outside-genre tracks, flagged, when no inside one fits', () => {
    const picks = pickFixes(prev, next, [c('out', 120, '9A', { inGenres: false }), c('in', 150, '3B')], { strict: true });
    expect(ids(picks)).toEqual(['out']);
    expect(picks[0].outsideGenres).toBe(true);
  });

  it('puts clean before lift, then the higher score first', () => {
    const picks = pickFixes(
      prev,
      next,
      [c('lift', 125, '9A', { score: 0.9 }), c('clean-low', 120, '9A', { score: 0.2 }), c('clean-high', 121, '9A', { score: 0.8 })],
      { strict: true }
    );
    expect(ids(picks)).toEqual(['clean-high', 'clean-low', 'lift']);
    expect(picks[2].result).toBe('lift');
  });

  it('judges one side only at the start or end of the set', () => {
    const atStart = pickFixes(null, next, [c('a', 121, '11A'), c('b', 150, '3B')], { strict: true });
    expect(ids(atStart)).toEqual(['a']);
    expect(atStart[0].into).toBeNull();
    expect(atStart[0].outOf).toBe('clean');
    const atEnd = pickFixes(prev, null, [c('a', 120, '7A')], { strict: true });
    expect(atEnd[0].outOf).toBeNull();
    expect(atEnd[0].into).toBe('clean');
  });

  it('returns five by default and honours a limit', () => {
    const many = Array.from({ length: 9 }, (_, i) => c(`t${i}`, 120, '9A', { score: i / 10 }));
    expect(pickFixes(prev, next, many, { strict: true })).toHaveLength(5);
    expect(pickFixes(prev, next, many, { strict: true, limit: 2 })).toHaveLength(2);
    expect(ids(pickFixes(prev, next, many, { strict: true, limit: 2 }))).toEqual(['t8', 't7']);
  });
});

describe('pickFixes, not strict', () => {
  it('returns the best five, weak ones included, so the list is never empty', () => {
    const picks = pickFixes(prev, next, [c('clash', 150, '3B'), c('clean', 120, '9A'), c('blank', null, null)], { strict: false });
    expect(ids(picks)).toEqual(['clean', 'blank', 'clash']);
    expect(picks[2].result).toBe('clash');
  });

  it('puts inside-genre tracks first among equally rated ones', () => {
    const picks = pickFixes(prev, next, [c('out', 120, '9A', { inGenres: false, score: 0.9 }), c('in', 120, '9A', { score: 0.1 })], {
      strict: false,
    });
    expect(ids(picks)).toEqual(['in', 'out']);
    expect(picks[1].outsideGenres).toBe(true);
  });

  it('ranks by score when there is nothing to judge against', () => {
    const picks = pickFixes(null, null, [c('low', 120, '9A', { score: 0.1 }), c('high', 120, '9A', { score: 0.9 })], { strict: false });
    expect(ids(picks)).toEqual(['high', 'low']);
    expect(picks[0].result).toBe('unknown');
  });
});
