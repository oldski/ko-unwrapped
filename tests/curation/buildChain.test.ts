import { describe, it, expect } from 'vitest';
import { buildChain, createMixIndex, mixes, type ChainTrack } from '@/lib/curation/set/buildChain';
import { rateJoin } from '@/lib/curation/mix/rateJoin';

const MIN = 60_000;

function t(id: string, bpm: number | null, key: string | null, extra: Partial<ChainTrack> = {}): ChainTrack {
  return {
    trackId: id,
    durationMs: 240_000,
    bpm,
    camelotKey: key,
    energy: 0.5,
    score: 0.5,
    artistNames: [id],
    inGenres: true,
    isNew: false,
    ...extra,
  };
}

/** n tracks that all mix with each other. */
function same(prefix: string, n: number, extra: Partial<ChainTrack> = {}): ChainTrack[] {
  return Array.from({ length: n }, (_, i) => t(`${prefix}${String(i).padStart(2, '0')}`, 120, '8A', extra));
}

function durationOf(ids: string[], all: ChainTrack[]): number {
  const byId = new Map(all.map((x) => [x.trackId, x]));
  return ids.reduce((s, id) => s + byId.get(id)!.durationMs, 0);
}

function clashesIn(ids: string[], all: ChainTrack[]): number {
  const byId = new Map(all.map((x) => [x.trackId, x]));
  let n = 0;
  for (let i = 0; i < ids.length - 1; i++) {
    if (rateJoin(byId.get(ids[i])!, byId.get(ids[i + 1])!).rating === 'clash') n++;
  }
  return n;
}

describe('mixes', () => {
  it('is true only for a clean or lift pair with full data', () => {
    expect(mixes(t('a', 120, '8A'), t('b', 121, '9A'))).toBe(true);
    expect(mixes(t('a', 120, '8A'), t('b', 121, '11A'))).toBe(false);
    expect(mixes(t('a', null, '8A'), t('b', 121, '8A'))).toBe(false);
    expect(mixes(t('a', 120, '8A'), t('b', 121, null))).toBe(false);
  });
});

describe('createMixIndex', () => {
  it('finds exactly the tracks that mix both ways', () => {
    const all = synthetic(300);
    const index = createMixIndex(all);
    for (const a of all.slice(0, 60)) {
      const expected = all.filter((b) => b.trackId !== a.trackId && mixes(a, b) && mixes(b, a)).map((b) => b.trackId);
      expect(index.neighbours(a).map((b) => b.trackId).sort()).toEqual(expected.sort());
    }
  });
});

describe('buildChain', () => {
  it('bridges two picks that do not mix directly', () => {
    const p1 = t('p1', 120, '8A');
    const p2 = t('p2', 121, '10A');
    const r = buildChain({
      picks: [p1, p2],
      pool: [t('bridge', 120, '9A'), t('noise', 150, '3B')],
      durationMs: [12 * MIN, 16 * MIN],
      newShare: 0,
    });
    const s = r.trackIds.join(',');
    expect(s.includes('p1,bridge,p2') || s.includes('p2,bridge,p1')).toBe(true);
    expect(r.trackIds).not.toContain('noise');
    expect(r.clashes).toBe(0);
  });

  it('keeps every pick exactly once, even one repeated in the pool', () => {
    const picks = [t('p1', 120, '8A'), t('p2', 120, '8A'), t('p3', 121, '9A')];
    const r = buildChain({
      picks,
      pool: [t('p1', 120, '8A'), ...same('x', 10)],
      durationMs: [24 * MIN, 32 * MIN],
      newShare: 0,
    });
    for (const p of picks) expect(r.trackIds.filter((id) => id === p.trackId)).toHaveLength(1);
    expect(new Set(r.trackIds).size).toBe(r.trackIds.length);
  });

  it('keeps picks nothing connects and counts the clash', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A'), t('p2', 150, '3B')],
      pool: [],
      durationMs: [8 * MIN, 12 * MIN],
      newShare: 0,
    });
    expect([...r.trackIds].sort()).toEqual(['p1', 'p2']);
    expect(r.clashes).toBe(1);
  });

  it('keeps a pick without data and never chooses a pool track without data', () => {
    const r = buildChain({
      picks: [t('blank', null, null), t('p1', 120, '8A')],
      pool: [t('nokey', 120, null), t('nobpm', null, '8A'), ...same('x', 6)],
      durationMs: [20 * MIN, 28 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('blank');
    expect(r.trackIds).toContain('p1');
    expect(r.trackIds).not.toContain('nokey');
    expect(r.trackIds).not.toContain('nobpm');
    expect(r.trackIds[0]).toBe('blank');
  });

  it('builds a chain around picks that all lack data', () => {
    const picks = [t('b1', null, null), t('b2', 124, null)];
    const pool = same('x', 20);
    const r = buildChain({ picks, pool, durationMs: [20 * MIN, 28 * MIN], newShare: 0 });
    expect(r.trackIds).toContain('b1');
    expect(r.trackIds).toContain('b2');
    expect(r.clashes).toBe(0);
    const total = durationOf(r.trackIds, [...picks, ...pool]);
    expect(total).toBeGreaterThanOrEqual(20 * MIN);
    expect(total).toBeLessThanOrEqual(28 * MIN);
    expect(r.trackIds.length).toBeGreaterThan(2);
  });

  it('places a pick that has a tempo but no key where its tempo fits', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A'), t('half', 140, null)],
      pool: [...same('x', 5), t('z126', 126, '8A'), t('z133', 133, '8A')],
      durationMs: [16 * MIN, 20 * MIN],
      newShare: 0,
    });
    // The tempo ramp leads to it: it sits beside the 133, not beside a 120.
    const s = r.trackIds.join(',');
    expect(s.includes('z126,z133,half') || s.includes('half,z133,z126')).toBe(true);
    expect(r.clashes).toBe(0);
  });

  it('bridges picks far apart in tempo through up to six tracks', () => {
    const ramp = [105.5, 111.3, 117.4, 123.9, 130.7, 137.9].map((bpm, i) => t(`r${i}`, bpm, '8A'));
    const r = buildChain({
      picks: [t('slow', 100, '8A'), t('fast', 140, '8A')],
      pool: ramp,
      durationMs: [32 * MIN, 36 * MIN],
      newShare: 0,
    });
    expect(r.clashes).toBe(0);
    expect(r.trackIds).toHaveLength(8);
  });

  it('lands in the duration window', () => {
    const picks = [t('p1', 120, '8A')];
    const pool = same('x', 40);
    const r = buildChain({ picks, pool, durationMs: [40 * MIN, 48 * MIN], newShare: 0 });
    const total = durationOf(r.trackIds, [...picks, ...pool]);
    expect(total).toBeGreaterThanOrEqual(40 * MIN);
    expect(total).toBeLessThanOrEqual(48 * MIN);
    expect(r.clashes).toBe(0);
  });

  it('returns exactly the picks when they already pass the maximum', () => {
    const picks = [t('p1', 120, '8A'), t('p2', 120, '8A'), t('p3', 121, '10A')];
    const r = buildChain({ picks, pool: [t('bridge', 120, '9A'), ...same('x', 5)], durationMs: [4 * MIN, 8 * MIN], newShare: 0 });
    expect([...r.trackIds].sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('bridges with a track inside the genres when one exists', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A'), t('p2', 121, '10A')],
      pool: [t('out', 120, '9A', { inGenres: false, score: 0.9 }), t('in', 120, '9A', { score: 0.1 })],
      durationMs: [12 * MIN, 12 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('in');
    expect(r.trackIds).not.toContain('out');
    expect(r.outsideGenreIds).toEqual([]);
  });

  it('steps outside the genres when only an outside track bridges', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A'), t('p2', 121, '10A')],
      pool: [t('out', 120, '9A', { inGenres: false }), t('in', 150, '3B')],
      durationMs: [12 * MIN, 12 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('out');
    expect(r.outsideGenreIds).toEqual(['out']);
    expect(r.clashes).toBe(0);
  });

  it('steps outside the genres early when the inside route would leave a later pair clashing', () => {
    // Inside the genres each pair of picks is three tracks apart; outside
    // them, two. There is room for four. Taking the inside route for the
    // first pair leaves too little for the second, whichever comes first.
    const r = buildChain({
      picks: [t('p1', 100, '8A'), t('p2', 118, '8A'), t('p3', 139.2, '8A')],
      pool: [
        t('in104', 104.5, '8A'),
        t('in109', 109, '8A'),
        t('in113', 113.5, '8A'),
        t('in123', 123.3, '8A'),
        t('in128', 128.6, '8A'),
        t('in133', 133.9, '8A'),
        t('out105', 105.7, '8A', { inGenres: false }),
        t('out111', 111.7, '8A', { inGenres: false }),
        t('out124', 124.7, '8A', { inGenres: false }),
        t('out131', 131.8, '8A', { inGenres: false }),
      ],
      durationMs: [24 * MIN, 28 * MIN],
      newShare: 0,
    });
    expect(r.clashes).toBe(0);
    expect([...r.outsideGenreIds].sort()).toEqual(['out105', 'out111', 'out124', 'out131']);
    for (const id of ['p1', 'p2', 'p3']) expect(r.trackIds).toContain(id);
  });

  it('never lists a pick as outside the genres', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A', { inGenres: false })],
      pool: [],
      durationMs: [4 * MIN, 8 * MIN],
      newShare: 0,
    });
    expect(r.outsideGenreIds).toEqual([]);
  });

  it('fills with inside-genre tracks and uses outside ones only to reach the minimum', () => {
    const inside = same('in', 2, { score: 0.1 });
    const outside = same('out', 5, { inGenres: false, score: 0.9 });
    const r = buildChain({
      picks: [t('p1', 120, '8A')],
      pool: [...outside, ...inside],
      durationMs: [16 * MIN, 20 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('in00');
    expect(r.trackIds).toContain('in01');
    expect(r.outsideGenreIds).toHaveLength(1);
    expect(r.trackIds).toHaveLength(4);
  });

  it('uses no outside track when inside ones are enough', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A')],
      pool: [...same('out', 5, { inGenres: false, score: 0.9 }), ...same('in', 10, { score: 0.1 })],
      durationMs: [16 * MIN, 20 * MIN],
      newShare: 0,
    });
    expect(r.outsideGenreIds).toEqual([]);
  });

  it('uses no new track when the share is zero, even as the only bridge', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A'), t('p2', 121, '10A')],
      pool: [t('new', 120, '9A', { isNew: true })],
      durationMs: [12 * MIN, 16 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).not.toContain('new');
    expect(r.clashes).toBe(1);
  });

  it('keeps new tracks within the share and does use some', () => {
    const pool = [...same('new', 20, { isNew: true, score: 0.9 }), ...same('old', 20, { score: 0.4 })];
    const r = buildChain({ picks: [t('p1', 120, '8A')], pool, durationMs: [40 * MIN, 42 * MIN], newShare: 0.3 });
    expect(r.trackIds).toHaveLength(10);
    const fresh = r.trackIds.filter((id) => id.startsWith('new')).length;
    expect(fresh).toBeGreaterThan(0);
    expect(fresh).toBeLessThanOrEqual(3);
  });

  it('prefers the higher vibe score between equal candidates', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A')],
      pool: [t('low', 120, '8A', { score: 0.2 }), t('high', 120, '8A', { score: 0.9 })],
      durationMs: [8 * MIN, 8 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('high');
    expect(r.trackIds).not.toContain('low');
  });

  it('does not put one artist on neighbouring tracks when another choice exists', () => {
    const r = buildChain({
      picks: [t('p1', 120, '8A', { artistNames: ['A'] })],
      pool: [t('same', 120, '8A', { artistNames: ['A'], score: 0.6 }), t('other', 120, '8A', { artistNames: ['B'], score: 0.5 })],
      durationMs: [8 * MIN, 8 * MIN],
      newShare: 0,
    });
    expect(r.trackIds).toContain('other');
  });

  it('gives the same order for the same input', () => {
    const input = () => ({
      picks: [t('p1', 120, '8A'), t('p2', 122, '10A'), t('p3', 118, '7A')],
      pool: synthetic(400),
      durationMs: [40 * MIN, 50 * MIN] as [number, number],
      newShare: 0.3,
    });
    expect(buildChain(input()).trackIds).toEqual(buildChain(input()).trackIds);
  });

  it('never reports fewer clashes than the order holds', () => {
    const picks = [t('p1', 120, '8A'), t('p2', 122, '10A'), t('p3', 96, '2B')];
    const pool = synthetic(300);
    const r = buildChain({ picks, pool, durationMs: [40 * MIN, 50 * MIN], newShare: 0.3 });
    expect(r.clashes).toBe(clashesIn(r.trackIds, [...picks, ...pool]));
  });

  it('handles 5,000 tracks quickly and finds a clean run', () => {
    const pool = synthetic(5000);
    const picks = [t('p1', 120, '8A'), t('p2', 126, '11B'), t('p3', 104, '3A')];
    const started = Date.now();
    const r = buildChain({ picks, pool, durationMs: [60 * MIN, 90 * MIN], newShare: 0.3 });
    const took = Date.now() - started;
    expect(took).toBeLessThan(3000);
    expect(r.clashes).toBeLessThanOrEqual(1);
    for (const p of picks) expect(r.trackIds).toContain(p.trackId);
    const total = durationOf(r.trackIds, [...picks, ...pool]);
    expect(total).toBeGreaterThanOrEqual(60 * MIN);
    expect(total).toBeLessThanOrEqual(90 * MIN);
  });
});

/** Deterministic pseudo-random tracks: bpm 90 to 140, all 24 keys. */
function synthetic(n: number): ChainTrack[] {
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  return Array.from({ length: n }, (_, i) => {
    const bpm = Math.round((90 + rnd() * 50) * 10) / 10;
    const key = `${1 + Math.floor(rnd() * 12)}${rnd() < 0.5 ? 'A' : 'B'}`;
    return t(`s${String(i).padStart(4, '0')}`, bpm, key, {
      score: Math.round(rnd() * 1000) / 1000,
      energy: Math.round(rnd() * 100) / 100,
      durationMs: 180_000 + Math.floor(rnd() * 120_000),
      artistNames: [`artist${Math.floor(rnd() * 800)}`],
      inGenres: rnd() < 0.8,
      isNew: rnd() < 0.04,
    });
  });
}
