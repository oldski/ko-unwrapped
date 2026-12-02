// Turns what a build has gathered (the picks, the scored library and this
// build's discoveries) into what the chain builder works on.

import type { ScoredTrack } from '@/lib/curation/candidateScorer';
import { DISCOVERY_RATIO, type PoolTrack, type Preset } from '@/lib/curation/agent/types';
import { energyFromTags } from '@/lib/curation/energy';
import { genreGate } from './genreGate';
import type { ChainInput, ChainTrack } from './buildChain';

/** A pool track with its artists' genres; null when no genre data is known. */
export type GenredPoolTrack = PoolTrack & { genres: string[] | null };

export type BuiltTrack = PoolTrack & { genres: string[]; isNew: boolean };

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function toChainInput(args: {
  seeds: GenredPoolTrack[];
  scored: ScoredTrack[];
  discovered: GenredPoolTrack[];
  genreAllow: string[];
  genreDeny: string[];
  excludeTrackIds: string[];
  popularityRange?: [number, number];
  preset: Preset;
  durationTargetMs: [number, number];
}): { input: ChainInput; byId: Map<string, BuiltTrack> } {
  const { seeds, scored, discovered, genreAllow, genreDeny, popularityRange } = args;
  const byId = new Map<string, BuiltTrack>();
  const picks: ChainTrack[] = [];
  const pool: ChainTrack[] = [];

  for (const s of seeds) {
    if (byId.has(s.trackId)) continue;
    byId.set(s.trackId, { ...s, source: 'library', genres: s.genres ?? [], isNew: false });
    picks.push({
      trackId: s.trackId,
      durationMs: s.durationMs,
      bpm: s.bpm,
      camelotKey: s.camelotKey,
      energy: s.energy,
      score: s.score ?? 1,
      artistNames: s.artistNames,
      inGenres: true,
      isNew: false,
    });
  }

  const reasons = new Map(discovered.filter((d) => d.discoveryReason).map((d) => [d.trackId, d.discoveryReason!]));

  for (const t of scored) {
    if (byId.has(t.trackId) || t.bpm === null || t.camelotKey === null) continue;
    const energy = energyFromTags(t.tags);
    const isNew = !t.played;
    const reason = reasons.get(t.trackId);
    byId.set(t.trackId, {
      trackId: t.trackId,
      spotifyTrackId: t.spotifyTrackId,
      trackName: t.trackName,
      artistNames: t.artistNames,
      durationMs: t.durationMs,
      popularity: t.popularity,
      albumImageUrl: t.albumImageUrl,
      bpm: t.bpm,
      camelotKey: t.camelotKey,
      tags: t.tags,
      energy,
      score: t.score,
      source: isNew ? 'discovery' : 'library',
      ...(reason ? { discoveryReason: reason } : {}),
      genres: t.genres,
      isNew,
    });
    pool.push({
      trackId: t.trackId,
      durationMs: t.durationMs,
      bpm: t.bpm,
      camelotKey: t.camelotKey,
      energy,
      score: t.score,
      artistNames: t.artistNames,
      inGenres: t.inGenres,
      isNew,
    });
  }

  // A discovery the scorer never saw was added during this build. One it saw
  // and left out (excluded, denied, outside the popularity range) stays out.
  const excluded = new Set(args.excludeTrackIds);
  const midScore = median(scored.map((t) => t.score));
  for (const d of discovered) {
    if (byId.has(d.trackId) || excluded.has(d.trackId)) continue;
    if (d.bpm === null || d.camelotKey === null) continue;
    if (popularityRange) {
      const p = d.popularity ?? -1;
      if (p < popularityRange[0] || p > popularityRange[1]) continue;
    }
    const verdict = d.genres === null ? 'in' : genreGate(d.genres, genreAllow, genreDeny);
    if (verdict === 'denied') continue;
    byId.set(d.trackId, { ...d, score: midScore, source: 'discovery', genres: d.genres ?? [], isNew: true });
    pool.push({
      trackId: d.trackId,
      durationMs: d.durationMs,
      bpm: d.bpm,
      camelotKey: d.camelotKey,
      energy: d.energy,
      score: midScore,
      artistNames: d.artistNames,
      inGenres: verdict === 'in',
      isNew: true,
    });
  }

  return {
    input: { picks, pool, durationMs: args.durationTargetMs, newShare: DISCOVERY_RATIO[args.preset] },
    byId,
  };
}
