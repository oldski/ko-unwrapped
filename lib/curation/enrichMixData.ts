import { db } from '@/db';
import { tracks, artists, trackArtists } from '@/db/schema';
import { eq, isNull, inArray, asc } from 'drizzle-orm';
import { lookupMix, RateLimitError, PermanentLookupError, type MixLookup } from './mix/sources';
import { fillBlanks } from './mix/fillBlanks';

const THROTTLE_MS = 700;

export interface EnrichMixResult {
  considered: number;
  enriched: number;   // got bpm + key
  bpmOnly: number;    // got bpm, no key
  keyOnly: number;    // got camelotKey, no bpm
  noData: number;     // lookup completed, nothing found (stamped, won't retry)
  rateLimited: boolean;
  errors: string[];   // transient failures (NOT stamped, retried next run)
}

/** Attempts up to 3 artists per track; stops at first hit or throws on rate limit/transient/permanent error */
async function tryArtistsForTrack(
  artists: string[],
  trackName: string
): Promise<MixLookup> {
  for (const artist of artists.slice(0, 3)) {
    const mix = await lookupMix(artist, trackName);
    if (mix.bpm !== null || mix.camelotKey !== null) {
      return mix; // hit; return immediately
    }
  }
  // no artist hit; return all-null (will be stamped)
  return { bpm: null, camelotKey: null, source: null };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function enrichMixData(limit: number): Promise<EnrichMixResult> {
  if (!process.env.GETSONGBPM_API_KEY) {
    throw new Error(
      'GETSONGBPM_API_KEY is not set — refusing to run enrichment without the primary bpm/key source'
    );
  }

  const rows = await db
    .select({
      id: tracks.id,
      trackName: tracks.trackName,
      bpm: tracks.bpm,
      camelotKey: tracks.camelotKey,
      mixSource: tracks.mixSource,
    })
    .from(tracks)
    .where(isNull(tracks.mixCheckedAt))
    .orderBy(asc(tracks.createdAt))
    .limit(limit);

  const result: EnrichMixResult = {
    considered: rows.length,
    enriched: 0,
    bpmOnly: 0,
    keyOnly: 0,
    noData: 0,
    rateLimited: false,
    errors: [],
  };
  if (rows.length === 0) return result;

  const artistRows = await db
    .select({ trackId: trackArtists.trackId, artistName: artists.artistName })
    .from(trackArtists)
    .innerJoin(artists, eq(artists.id, trackArtists.artistId))
    .where(inArray(trackArtists.trackId, rows.map((r) => r.id)))
    .orderBy(asc(artists.artistName));
  const artistsByTrack = new Map<string, string[]>();
  for (const a of artistRows) {
    if (!artistsByTrack.has(a.trackId)) artistsByTrack.set(a.trackId, []);
    artistsByTrack.get(a.trackId)!.push(a.artistName);
  }

  for (const row of rows) {
    const trackArtistNames = artistsByTrack.get(row.id) ?? [];
    try {
      const mix = await tryArtistsForTrack(trackArtistNames, row.trackName);
      // Fill blanks only: a value already stored (from any source) stays.
      const merged = fillBlanks(row, mix, mix.source ?? '');
      await db
        .update(tracks)
        .set({
          bpm: merged.bpm,
          camelotKey: merged.camelotKey,
          mixSource: merged.mixSource,
          mixCheckedAt: new Date(),
        })
        .where(eq(tracks.id, row.id));
      if (mix.bpm !== null && mix.camelotKey !== null) result.enriched++;
      else if (mix.bpm !== null) result.bpmOnly++;
      else if (mix.camelotKey !== null) result.keyOnly++;
      else result.noData++;
    } catch (e: any) {
      if (e instanceof RateLimitError) {
        result.rateLimited = true;
        result.errors.push(`rate limited: ${e.message}`);
        break; // abort batch; un-stamped rows retry next run
      }
      else if (e instanceof PermanentLookupError) {
        // Deterministic 4xx (bad request, not found, etc.) — retrying won't help.
        // Treat as a completed lookup: stamp it and count as no-data.
        await db
          .update(tracks)
          .set({ mixCheckedAt: new Date() })
          .where(eq(tracks.id, row.id));
        result.noData++;
      } else {
        result.errors.push(`${row.trackName}: ${e.message}`); // transient error on an artist; not stamped
      }
    }
    await sleep(THROTTLE_MS);
  }
  return result;
}
