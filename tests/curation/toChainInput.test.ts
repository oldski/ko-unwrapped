import { describe, it, expect } from 'vitest';
import { toChainInput } from '@/lib/curation/set/toChainInput';
import type { ScoredTrack } from '@/lib/curation/candidateScorer';
import type { PoolTrack } from '@/lib/curation/agent/types';

function scored(id: string, extra: Partial<ScoredTrack> = {}): ScoredTrack {
  return {
    trackId: id,
    spotifyTrackId: `sp-${id}`,
    trackName: id,
    artistNames: ['A'],
    durationMs: 200_000,
    popularity: 50,
    albumImageUrl: null,
    bpm: 120,
    camelotKey: '8A',
    tags: [],
    score: 0.5,
    reasons: [],
    genres: ['house'],
    inGenres: true,
    played: true,
    ...extra,
  };
}

function pool(id: string, extra: Partial<PoolTrack & { genres: string[] | null }> = {}): PoolTrack & { genres: string[] | null } {
  return {
    trackId: id,
    spotifyTrackId: `sp-${id}`,
    trackName: id,
    artistNames: ['A'],
    durationMs: 200_000,
    popularity: 50,
    albumImageUrl: null,
    bpm: 120,
    camelotKey: '8A',
    tags: [],
    energy: 0.5,
    score: null,
    source: 'discovery',
    genres: null,
    ...extra,
  };
}

const base = {
  seeds: [pool('seed', { source: 'seed', score: 1, genres: ['house'] })],
  scored: [] as ScoredTrack[],
  discovered: [] as (PoolTrack & { genres: string[] | null })[],
  genreAllow: [] as string[],
  genreDeny: [] as string[],
  excludeTrackIds: [] as string[],
  preset: 'balanced' as const,
  durationTargetMs: [45 * 60_000, 60 * 60_000] as [number, number],
};

const ids = (r: ReturnType<typeof toChainInput>) => r.input.pool.map((t) => t.trackId);
const find = (r: ReturnType<typeof toChainInput>, id: string) => r.input.pool.find((t) => t.trackId === id)!;

describe('toChainInput', () => {
  it('leaves out scored tracks without tempo or key', () => {
    const r = toChainInput({ ...base, scored: [scored('a'), scored('b', { bpm: null }), scored('c', { camelotKey: null })] });
    expect(ids(r)).toEqual(['a']);
  });

  it('marks a never-played track as new', () => {
    const r = toChainInput({ ...base, scored: [scored('a'), scored('b', { played: false })] });
    expect(find(r, 'a').isNew).toBe(false);
    expect(find(r, 'b').isNew).toBe(true);
    expect(r.byId.get('b')!.source).toBe('discovery');
    expect(r.byId.get('a')!.source).toBe('library');
  });

  it('carries the genre verdict from the scorer', () => {
    const r = toChainInput({ ...base, scored: [scored('a', { inGenres: false })] });
    expect(find(r, 'a').inGenres).toBe(false);
  });

  it('gives a fresh discovery the median score and marks it new', () => {
    const r = toChainInput({
      ...base,
      scored: [scored('a', { score: 0.2 }), scored('b', { score: 0.4 }), scored('c', { score: 0.9 })],
      discovered: [pool('d')],
    });
    expect(find(r, 'd').score).toBe(0.4);
    expect(find(r, 'd').isNew).toBe(true);
    expect(r.byId.get('d')!.genres).toEqual([]);
  });

  it('treats a discovery with unknown genres as inside, and gates one with known genres', () => {
    const r = toChainInput({
      ...base,
      genreAllow: ['house'],
      genreDeny: ['pop'],
      discovered: [
        pool('unknown'),
        pool('inside', { genres: ['house'] }),
        pool('outside', { genres: ['techno'] }),
        pool('denied', { genres: ['house', 'pop'] }),
      ],
    });
    expect(find(r, 'unknown').inGenres).toBe(true);
    expect(find(r, 'inside').inGenres).toBe(true);
    expect(find(r, 'outside').inGenres).toBe(false);
    expect(ids(r)).not.toContain('denied');
  });

  it('leaves out a discovery without tempo or key', () => {
    const r = toChainInput({ ...base, discovered: [pool('d', { bpm: null, camelotKey: null })] });
    expect(ids(r)).toEqual([]);
  });

  it('uses the scored row once when a track is in both lanes, keeping why it was suggested', () => {
    const r = toChainInput({
      ...base,
      scored: [scored('a', { score: 0.7 })],
      discovered: [pool('a', { discoveryReason: 'Last.fm similarity 80%' })],
    });
    expect(ids(r)).toEqual(['a']);
    expect(find(r, 'a').score).toBe(0.7);
    expect(find(r, 'a').isNew).toBe(false);
    expect(r.byId.get('a')!.discoveryReason).toBe('Last.fm similarity 80%');
  });

  it('never lets discovery bring back an excluded track or one outside the popularity range', () => {
    const r = toChainInput({
      ...base,
      excludeTrackIds: ['gone'],
      popularityRange: [40, 60],
      discovered: [pool('gone'), pool('loud', { popularity: 90 }), pool('nopop', { popularity: null }), pool('fine')],
    });
    expect(ids(r)).toEqual(['fine']);
  });

  it('never offers a pick as a candidate', () => {
    const r = toChainInput({ ...base, discovered: [pool('seed')] });
    expect(ids(r)).toEqual([]);
  });

  it('sets the share of new tracks from the preset', () => {
    expect(toChainInput({ ...base, preset: 'familiar' }).input.newShare).toBe(0);
    expect(toChainInput({ ...base, preset: 'balanced' }).input.newShare).toBe(0.3);
    expect(toChainInput({ ...base, preset: 'adventurous' }).input.newShare).toBe(0.6);
  });

  it('turns seeds into picks that are always inside the genres', () => {
    const r = toChainInput({ ...base, genreAllow: ['techno'] });
    expect(r.input.picks.map((p) => p.trackId)).toEqual(['seed']);
    expect(r.input.picks[0].inGenres).toBe(true);
    expect(r.input.picks[0].isNew).toBe(false);
    expect(r.byId.get('seed')!.genres).toEqual(['house']);
    expect(r.input.durationMs).toEqual([45 * 60_000, 60 * 60_000]);
  });
});
