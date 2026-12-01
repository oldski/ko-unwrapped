import { describe, it, expect } from 'vitest';
import { suggestFixes, suggestSwaps } from '@/lib/curation/mix/suggestFixes';

const t = (trackId: string, bpm: number | null, camelotKey: string | null, energy = 0.5) => ({ trackId, bpm, camelotKey, energy });
const set = [t('a', 118, '8A'), t('b', 120, '9A'), t('c', 122, '11A'), t('d', 123, '11A')];
// join 1 (b 9A -> c 11A) clashes on key

describe('suggestFixes', () => {
  it('insert-between judges both new joins and drops anything not clean or lift', () => {
    // bridge: 9A->10A clean, 10A->11A clean. half: 9A->9A clean, 9A->11A clash.
    const spares = [t('half', 121, '9A'), t('nodata', null, null), t('bridge', 121, '10A')];
    const out = suggestFixes(set, 1, 'insert-between', spares);
    expect(out.map((s) => s.track.trackId)).toEqual(['bridge']);
    expect(out[0]).toMatchObject({ into: 'clean', outOf: 'clean', result: 'clean' });
  });
  it('replace-incoming judges against the track after it', () => {
    // x: 9A->10A clean, 10A->11A clean. y: 9A->9A clean, 9A->11A clash.
    const out = suggestFixes(set, 1, 'replace-incoming', [t('y', 121, '9A'), t('x', 121, '10A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['x']);
  });
  it('replace-outgoing judges against the track before it', () => {
    // a 8A -> x 10A clashes
    expect(suggestFixes(set, 1, 'replace-outgoing', [t('x', 121, '10A')])).toEqual([]);
  });
  it('puts clean results before lift results', () => {
    // replacing d (last): 11A->11A is clean, 11A->11B is a lift
    const out = suggestFixes(set, 2, 'replace-incoming', [t('lift', 122, '11B'), t('clean', 122, '11A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['clean', 'lift']);
    expect(out[0]).toMatchObject({ into: 'clean', outOf: null, result: 'clean' });
    expect(out[1]).toMatchObject({ into: 'lift', outOf: null, result: 'lift' });
  });
  it('never offers a track already in the set', () => {
    expect(suggestFixes(set, 2, 'replace-incoming', [set[0], set[2]])).toEqual([]);
  });
  it('returns nothing when the join does not exist', () => {
    expect(suggestFixes([set[0]], 0, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
    expect(suggestFixes([], 0, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
    expect(suggestFixes(set, 3, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
  });
  it('returns at most 5 by default', () => {
    const many = Array.from({ length: 9 }, (_, i) => t(`s${i}`, 121, '10A'));
    expect(suggestFixes(set, 1, 'insert-between', many)).toHaveLength(5);
  });
});

describe('suggestSwaps', () => {
  it('ranks every spare without filtering: clean, then unjudged, then clash', () => {
    // replacing d (last): only the join from c (122, 11A) counts
    const out = suggestSwaps(set, 3, [t('nodata', null, null), t('bad', 122, '4B'), t('good', 122, '11A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['good', 'nodata', 'bad']);
    expect(out[1]).toMatchObject({ into: 'unknown', outOf: null, result: 'unknown' });
  });
  it('returns nothing for an index outside the set', () => {
    expect(suggestSwaps(set, 9, [t('x', 119, '8A')])).toEqual([]);
  });
});
