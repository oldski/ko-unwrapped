import { describe, it, expect } from 'vitest';
import { fillPoolMix } from '@/lib/curation/agent/fillPoolMix';
import type { PoolTrack } from '@/lib/curation/agent/types';

const t = (trackId: string, bpm: number | null, camelotKey: string | null) =>
  ({ trackId, spotifyTrackId: `sp-${trackId}`, bpm, camelotKey }) as unknown as PoolTrack;

describe('fillPoolMix', () => {
  it('asks only about tracks missing a tempo or key and fills only the blanks', async () => {
    const asked: string[][] = [];
    const out = await fillPoolMix(
      [t('a', 120, '8A'), t('b', null, null), t('c', 128, null), t('d', null, null)],
      async (ids) => { asked.push(ids); return new Map([['b', { bpm: 100, camelotKey: '5B' }], ['c', { bpm: 64, camelotKey: '2A' }]]); },
    );
    expect(asked).toEqual([['b', 'c', 'd']]);
    expect(out.map((p) => [p.bpm, p.camelotKey])).toEqual([[120, '8A'], [100, '5B'], [128, '2A'], [null, null]]);
  });
  it('returns the pool unchanged when the lookup fails', async () => {
    const pool = [t('a', null, null)];
    await expect(fillPoolMix(pool, async () => { throw new Error('down'); })).resolves.toEqual(pool);
  });
  it('does not call the lookup when nothing is missing', async () => {
    let n = 0;
    await fillPoolMix([t('a', 120, '8A')], async () => { n++; return new Map(); });
    expect(n).toBe(0);
  });
});
