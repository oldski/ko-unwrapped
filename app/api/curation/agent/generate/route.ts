import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/getSession';
import { scoreLibrary, type CandidateTrack, type RankCandidatesInput } from '@/lib/curation/candidateScorer';
import { db } from '@/db';
import { tracks, vibeTags, trackArtists, artists } from '@/db/schema';
import { inArray, eq } from 'drizzle-orm';
import { buildPool, type DiscoveredCandidate } from '@/lib/curation/agent/buildPool';
import { fillPoolMix } from '@/lib/curation/agent/fillPoolMix';
import { fillFromReccoBeats } from '@/lib/curation/mix/fillFromReccoBeats';
import { proposeDiscovery } from '@/lib/curation/agent/proposeDiscovery';
import { resolveProposals, type ProposedTrack } from '@/lib/curation/agent/resolveTracks';
import { similarForSeeds } from '@/lib/curation/agent/lastfm';
import { annotateSet } from '@/lib/curation/agent/director';
import { notesBudgetMs } from '@/lib/curation/agent/notesBudget';
import type { SetAnnotations } from '@/lib/curation/agent/validateAnnotations';
import { buildChain } from '@/lib/curation/set/buildChain';
import { toChainInput } from '@/lib/curation/set/toChainInput';
import { genresForTracks } from '@/lib/curation/set/trackGenres';
import type { AgentGenerateResult, AgentTrack, Preset } from '@/lib/curation/agent/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const DEFAULT_DURATION: [number, number] = [45 * 60_000, 60 * 60_000];

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

async function seedCandidates(seedTrackIds: string[]): Promise<CandidateTrack[]> {
  const rows = await db
    .select({
      trackId: tracks.id,
      spotifyTrackId: tracks.spotifyTrackId,
      trackName: tracks.trackName,
      durationMs: tracks.durationMs,
      popularity: tracks.popularity,
      albumImageUrl: tracks.albumImageUrl,
      bpm: tracks.bpm,
      camelotKey: tracks.camelotKey,
    })
    .from(tracks)
    .where(inArray(tracks.id, seedTrackIds));

  const artistRows = await db
    .select({ trackId: trackArtists.trackId, artistName: artists.artistName })
    .from(trackArtists)
    .innerJoin(artists, eq(artists.id, trackArtists.artistId))
    .where(inArray(trackArtists.trackId, seedTrackIds));
  const tagRows = await db
    .select({ trackId: vibeTags.trackId, tag: vibeTags.tag })
    .from(vibeTags)
    .where(inArray(vibeTags.trackId, seedTrackIds));

  const artistsBy = new Map<string, string[]>();
  for (const r of artistRows) artistsBy.set(r.trackId, [...(artistsBy.get(r.trackId) ?? []), r.artistName]);
  const tagsBy = new Map<string, string[]>();
  for (const r of tagRows) tagsBy.set(r.trackId, [...(tagsBy.get(r.trackId) ?? []), r.tag]);

  return rows.map((r) => ({
    ...r,
    artistNames: artistsBy.get(r.trackId) ?? [],
    tags: tagsBy.get(r.trackId) ?? [],
    score: 1,
    reasons: ['seed track'],
  }));
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const startedAt = Date.now();
  try {
    const body = await request.json();
    if (!isStringArray(body?.seedTrackIds) || body.seedTrackIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'seedTrackIds must be a non-empty array of strings' },
        { status: 400 }
      );
    }
    const preset: Preset = ['familiar', 'balanced', 'adventurous'].includes(body.preset)
      ? body.preset
      : 'balanced';
    const durationTargetMs: [number, number] =
      Array.isArray(body.durationTargetMs) && body.durationTargetMs.length === 2
        ? [Number(body.durationTargetMs[0]), Number(body.durationTargetMs[1])]
        : DEFAULT_DURATION;

    const genreAllow: string[] = isStringArray(body.genreAllow) ? body.genreAllow : [];
    const genreDeny: string[] = isStringArray(body.genreDeny) ? body.genreDeny : [];
    const excludeTrackIds: string[] = isStringArray(body.excludeTrackIds) ? body.excludeTrackIds : [];
    const popularityRange: [number, number] | undefined =
      Array.isArray(body.popularityRange) && body.popularityRange.length === 2
        ? [Number(body.popularityRange[0]), Number(body.popularityRange[1])]
        : undefined;

    const scorerInput: RankCandidatesInput = {
      seedTrackIds: body.seedTrackIds,
      genreAllow,
      genreDeny,
      excludeTrackIds,
      ...(popularityRange ? { popularityRange } : {}),
    };

    // Every track in the library, scored against the picks. The set is not
    // chosen here: the chain builder picks from all of it for how tracks mix.
    const { scored, seedProfile } = await scoreLibrary(scorerInput);
    const seedRows = await seedCandidates(body.seedTrackIds);
    const seedPool = buildPool([], seedRows, []);

    // ---- Discovery lanes (independent failure) ----
    let discovered: DiscoveredCandidate[] = [];
    if (preset !== 'familiar') {
      const [proposals, lastfmSuggestions] = await Promise.all([
        proposeDiscovery(seedPool, seedProfile).catch((e) => {
          console.error('❌ discovery proposals failed:', e);
          return [] as ProposedTrack[];
        }),
        similarForSeeds(
          [...new Set(seedPool.flatMap((s) => s.artistNames))],
          seedPool.map((s) => ({ trackName: s.trackName, artistName: s.artistNames[0] ?? '' }))
        ).catch(() => []),
      ]);
      const lastfmProposals: ProposedTrack[] = lastfmSuggestions
        .filter((s) => s.trackName)
        .map((s) => ({
          artistName: s.artistName,
          trackName: s.trackName!,
          reason: `Last.fm similarity ${(s.match * 100).toFixed(0)}%`,
        }));
      discovered = await resolveProposals([...proposals, ...lastfmProposals]).catch((e) => {
        console.error('❌ resolution failed:', e);
        return [];
      });
    }

    // Tempo and key for the picks and the discovered tracks that lack them
    // (a discovered track needs both to be chosen). A few quick requests; the
    // build carries on if they fail or take more than four seconds.
    const filled = await fillPoolMix(buildPool([], seedRows, discovered), async (ids) => {
      const fill = await fillFromReccoBeats(ids, { signal: AbortSignal.timeout(4000), pauseMs: 0 });
      return fill.values;
    });
    const seeds = filled.filter((t) => t.source === 'seed');
    const discoveredPool = filled.filter((t) => t.source !== 'seed');

    const genres = await genresForTracks([...seeds, ...discoveredPool].map((t) => t.trackId)).catch((e) => {
      console.error('❌ genre lookup failed:', e);
      return new Map<string, string[]>();
    });
    const withGenres = <T extends { trackId: string }>(t: T) => ({ ...t, genres: genres.get(t.trackId) ?? null });

    const { input, byId } = toChainInput({
      seeds: seeds.map(withGenres),
      scored,
      discovered: discoveredPool.map(withGenres),
      genreAllow,
      genreDeny,
      excludeTrackIds,
      ...(popularityRange ? { popularityRange } : {}),
      preset,
      durationTargetMs,
    });
    const chain = buildChain(input);
    const ordered = chain.trackIds.map((id) => byId.get(id)!);

    // ---- Notes and title. The set stands without them. ----
    let notes: SetAnnotations = { placementNotes: {}, transitions: [], narrative: '', title: '' };
    let fallbackReason: string | undefined;
    try {
      // The notes get what is left of the request and no more: a slow or
      // stalled reply must not cost the set that is already built.
      const timeoutMs = notesBudgetMs(Date.now() - startedAt, maxDuration * 1000);
      if (timeoutMs === 0) throw new Error('no time left for notes');
      notes = await annotateSet({ seeds, ordered, timeoutMs });
    } catch (err: any) {
      console.error('❌ annotation failed, returning the set without notes:', err);
      fallbackReason = err?.message ?? 'annotation failed';
    }

    const outside = new Set(chain.outsideGenreIds);
    const agentTracks: AgentTrack[] = ordered.map(({ isNew, ...t }) => ({
      ...t,
      source: isNew ? 'discovery' : 'library',
      outsideGenres: outside.has(t.trackId),
      placementNote: notes.placementNotes[t.trackId] ?? t.discoveryReason ?? '',
      reasons: t.discoveryReason ? [t.discoveryReason] : [],
    }));
    const result: AgentGenerateResult = {
      mode: fallbackReason ? 'fallback' : 'agent',
      tracks: agentTracks,
      transitions: notes.transitions,
      narrative: notes.narrative,
      title: notes.title,
      totalDurationMs: agentTracks.reduce((s, t) => s + t.durationMs, 0),
      meta: {
        poolSize: input.pool.length,
        discoveredCount: agentTracks.filter((t) => t.source === 'discovery').length,
        clashes: chain.clashes,
        ...(fallbackReason ? { fallbackReason } : {}),
      },
    };
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('❌ agent/generate error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
