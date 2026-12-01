import { describe, it, expect } from 'vitest';
import { parseReccoBeats, fetchReccoBeats } from '@/lib/curation/mix/reccobeats';

const item = (id: string, over = {}) => ({
  href: `https://open.spotify.com/track/${id}`, tempo: 124.003, key: 10, mode: 0, ...over,
});
const ok = (content: unknown[]) => new Response(JSON.stringify({ content }), { status: 200 });

describe('parseReccoBeats', () => {
  it('keys values by the Spotify id in href', () => {
    const m = parseReccoBeats({ content: [item('aaa'), item('bbb', { tempo: 90, key: 0, mode: 1 })] });
    expect(m.get('aaa')).toEqual({ bpm: 124.003, camelotKey: '3A' });
    expect(m.get('bbb')).toEqual({ bpm: 90, camelotKey: '8B' });
  });
  it('reads the id from an href with a query string or trailing slash', () => {
    const m = parseReccoBeats({ content: [
      { ...item('x'), href: 'https://open.spotify.com/track/abc123?si=1' },
      { ...item('x'), href: 'https://open.spotify.com/track/def456/' },
    ] });
    expect([...m.keys()]).toEqual(['abc123', 'def456']);
  });
  it('nulls an unusable tempo or key and drops items with neither', () => {
    const m = parseReccoBeats({ content: [
      item('t0', { tempo: 0 }), item('t300', { tempo: 300 }),
      item('k', { key: -1 }), item('nomode', { mode: undefined }),
      item('none', { tempo: 0, key: -1 }), { tempo: 120, key: 1, mode: 1 },
    ] });
    expect(m.get('t0')).toEqual({ bpm: null, camelotKey: '3A' });
    expect(m.get('t300')).toEqual({ bpm: null, camelotKey: '3A' });
    expect(m.get('k')).toEqual({ bpm: 124.003, camelotKey: null });
    expect(m.get('nomode')).toEqual({ bpm: 124.003, camelotKey: null });
    expect(m.has('none')).toBe(false);
    expect(m.size).toBe(4);
  });
  it('returns an empty map for anything that is not the expected shape', () => {
    expect(parseReccoBeats(null).size).toBe(0);
    expect(parseReccoBeats({ content: 'no' }).size).toBe(0);
  });
});

describe('fetchReccoBeats', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);
  it('de-duplicates and asks for at most 40 ids per request', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: string) => { urls.push(u); return ok([]); }) as unknown as typeof fetch;
    const r = await fetchReccoBeats([...ids(85), 'id0', 'id1'], { fetchImpl, pauseMs: 0 });
    expect(urls).toHaveLength(3);
    expect(urls.map((u) => new URL(u).searchParams.get('ids')!.split(',').length)).toEqual([40, 40, 5]);
    expect(r.completedIds).toHaveLength(85);
    expect(r.rateLimited).toBe(false);
  });
  it('treats a track that is not returned as nothing found', async () => {
    const fetchImpl = (async () => ok([item('id1')])) as unknown as typeof fetch;
    const r = await fetchReccoBeats(['id0', 'id1'], { fetchImpl, pauseMs: 0 });
    expect(r.found.has('id0')).toBe(false);
    expect(r.found.get('id1')?.camelotKey).toBe('3A');
    expect(r.completedIds).toEqual(['id0', 'id1']);
  });
  it('stops on a 429 and keeps what finished', async () => {
    let n = 0;
    const fetchImpl = (async () => (++n === 1 ? ok([item('id0')]) : new Response('', { status: 429 }))) as unknown as typeof fetch;
    const r = await fetchReccoBeats(ids(100), { fetchImpl, pauseMs: 0 });
    expect(n).toBe(2);
    expect(r.rateLimited).toBe(true);
    expect(r.completedIds).toHaveLength(40);
    expect(r.found.size).toBe(1);
  });
  it('throws on a server error or a network failure', async () => {
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    await expect(fetchReccoBeats(['a'], { fetchImpl: down, pauseMs: 0 })).rejects.toThrow();
    const dead = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    await expect(fetchReccoBeats(['a'], { fetchImpl: dead, pauseMs: 0 })).rejects.toThrow('offline');
  });
  it('keeps finished chunks when a later request fails, and says so', async () => {
    let n = 0;
    const fetchImpl = (async () => (++n === 1 ? ok([item('id0')]) : new Response('', { status: 503 }))) as unknown as typeof fetch;
    const r = await fetchReccoBeats(ids(100), { fetchImpl, pauseMs: 0 });
    expect(r.completedIds).toHaveLength(40);
    expect(r.found.size).toBe(1);
    expect(r.error).toMatch(/503/);
    expect(r.rateLimited).toBe(false);
  });
  it('treats a rejected chunk as nothing found and carries on', async () => {
    let n = 0;
    const fetchImpl = (async () => (++n === 2 ? new Response('', { status: 400 }) : ok([item(n === 1 ? 'id0' : 'id80')]))) as unknown as typeof fetch;
    const r = await fetchReccoBeats(ids(100), { fetchImpl, pauseMs: 0 });
    expect(n).toBe(3);
    expect(r.completedIds).toHaveLength(100);
    expect([...r.found.keys()]).toEqual(['id0', 'id80']);
    expect(r.rejectedChunks).toBe(1);
  });
  it('hands each finished chunk to onChunk before asking for the next', async () => {
    const order: string[] = [];
    const fetchImpl = (async () => { order.push('fetch'); return ok([]); }) as unknown as typeof fetch;
    await fetchReccoBeats(ids(50), {
      fetchImpl, pauseMs: 0,
      onChunk: async (_found, chunk) => { order.push(`chunk:${chunk.length}`); },
    });
    expect(order).toEqual(['fetch', 'chunk:40', 'fetch', 'chunk:10']);
  });
  it('makes no request for an empty list', async () => {
    let n = 0;
    const fetchImpl = (async () => { n++; return ok([]); }) as unknown as typeof fetch;
    await fetchReccoBeats([], { fetchImpl });
    expect(n).toBe(0);
  });
});
