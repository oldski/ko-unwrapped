import { describe, it, expect } from 'vitest';
import { worthSmoothing } from '@/lib/curation/set/worthSmoothing';

const t = (trackId: string, bpm: number | null, camelotKey: string | null) => ({ trackId, bpm, camelotKey });
const a = t('a', 120, '8A');
const b = t('b', 121, '9A');
const c = t('c', 122, '10A');
const far = t('far', 150, '3B');

describe('worthSmoothing', () => {
  it('is true when the new order has fewer clashes', () => {
    expect(worthSmoothing([a, c, b], [a, b, c])).toBe(true);
  });
  it('is false when the new order would add clashes to a clean run', () => {
    expect(worthSmoothing([a, b, c], [a, c, b])).toBe(false);
  });
  it('is false when the clash count stays the same', () => {
    expect(worthSmoothing([a, b, far], [b, a, far])).toBe(false);
  });
  it('is false when nothing would move', () => {
    expect(worthSmoothing([a, c, b], [a, c, b])).toBe(false);
  });
});
