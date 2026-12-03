import { NextResponse } from 'next/server';
import { inArray } from 'drizzle-orm';
import { getSession } from '@/lib/auth/getSession';
import { db } from '@/db';
import { tracks } from '@/db/schema';
import { scoreLibrary } from '@/lib/curation/candidateScorer';
import { energyFromTags } from '@/lib/curation/energy';
import { pickFixes } from '@/lib/curation/mix/pickFixes';
import type { MixInfo } from '@/lib/curation/mix/types';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SET = 200;

const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const uuids = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isUuid) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/*
 * Tracks from the whole library that would sit well between two tracks of a
 * set (or beside one, at either end). `strict` asks for real fixes only:
 * clean or a lift on both sides. Without it the best few come back with
 * their ratings, weak ones included, which is what "swap" shows.
 *
 * Read-only. The set's own tracks and the removed ones are never offered.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const prevId = body?.prevId ?? null;
    const nextId = body?.nextId ?? null;
    if ((prevId !== null && !isUuid(prevId)) || (nextId !== null && !isUuid(nextId))) {
      return NextResponse.json({ success: false, error: 'prevId and nextId must be track ids or null' }, { status: 400 });
    }
    const setTrackIds = uuids(body?.setTrackIds);
    if (setTrackIds.length > MAX_SET) {
      return NextResponse.json({ success: false, error: `setTrackIds is limited to ${MAX_SET}` }, { status: 400 });
    }
    // Without picks (a restored set whose picks were cleared) the set itself says what fits.
    const seedTrackIds = uuids(body?.seedTrackIds).length ? uuids(body?.seedTrackIds) : setTrackIds;
    if (seedTrackIds.length === 0) {
      return NextResponse.json({ success: false, error: 'seedTrackIds or setTrackIds is required' }, { status: 400 });
    }
    const range = body?.popularityRange;
    const popularityRange: [number, number] | undefined =
      Array.isArray(range) && range.length === 2 && range.every((n: unknown) => Number.isFinite(Number(n)))
        ? [Number(range[0]), Number(range[1])]
        : undefined;

    const { scored } = await scoreLibrary({
      seedTrackIds,
      genreAllow: strings(body?.genreAllow),
      genreDeny: strings(body?.genreDeny),
      excludeTrackIds: [...uuids(body?.excludeTrackIds), ...setTrackIds],
      ...(popularityRange ? { popularityRange } : {}),
    });

    const neighbourIds = [prevId, nextId].filter(isUuid);
    const neighbours = neighbourIds.length
      ? await db
          .select({ id: tracks.id, bpm: tracks.bpm, camelotKey: tracks.camelotKey })
          .from(tracks)
          .where(inArray(tracks.id, neighbourIds))
      : [];
    const mixOf = (id: string | null): MixInfo | null => {
      const row = neighbours.find((n) => n.id === id);
      return row ? { bpm: row.bpm, camelotKey: row.camelotKey } : null;
    };

    const picks = pickFixes(mixOf(prevId), mixOf(nextId), scored, { strict: body?.strict === true });
    const suggestions = picks.map(({ track, into, outOf, result, outsideGenres }) => ({
      into,
      outOf,
      result,
      outsideGenres,
      track: {
        trackId: track.trackId,
        spotifyTrackId: track.spotifyTrackId,
        trackName: track.trackName,
        artistNames: track.artistNames,
        durationMs: track.durationMs,
        popularity: track.popularity,
        albumImageUrl: track.albumImageUrl,
        bpm: track.bpm,
        camelotKey: track.camelotKey,
        tags: track.tags,
        score: track.score,
        reasons: track.reasons,
        energy: energyFromTags(track.tags),
        source: track.played ? ('library' as const) : ('discovery' as const),
        placementNote: '',
        genres: track.genres,
        outsideGenres,
      },
    }));
    return NextResponse.json({ success: true, suggestions });
  } catch (error: any) {
    console.error('❌ curation/fix error:', error);
    return NextResponse.json({ success: false, error: error?.message ?? 'fix search failed' }, { status: 500 });
  }
}
