import { NextResponse } from 'next/server';
import { db } from '@/db';
import { tracks } from '@/db/schema';
import { inArray, sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth/getSession';
import { searchTracks, type SpotifyTrackHit } from '@/lib/curation/agent/spotifySearch';
import { BY_PLAYS, fetchTrackHits } from '@/lib/curation/search/trackHits';
import type { SpotifyHit, TrackHit } from '@/app/curate/types';

export const dynamic = 'force-dynamic';

const LIMIT = 10;

/**
 * Searches Spotify's whole catalogue.
 *
 * Anything Spotify returns that is already in the library comes back as a
 * library row instead, so a misspelt query that the library search missed
 * still surfaces the copy that is already owned.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (q.length < 2) {
    return NextResponse.json({ success: true, library: [], spotify: [] });
  }

  let hits: SpotifyTrackHit[];
  try {
    hits = await searchTracks(q, LIMIT);
  } catch (error) {
    console.error('❌ curation/spotify-search upstream error:', error);
    return NextResponse.json({ success: false, error: 'Spotify search failed' }, { status: 502 });
  }

  try {
    const spotifyIds = hits.map((h) => h.spotifyTrackId);
    const owned = spotifyIds.length
      ? await db
          .select({ id: tracks.id, spotifyTrackId: tracks.spotifyTrackId })
          .from(tracks)
          .where(inArray(tracks.spotifyTrackId, spotifyIds))
      : [];
    const ownedSpotifyIds = new Set(owned.map((o) => o.spotifyTrackId));

    let library: TrackHit[] = [];
    if (owned.length) {
      const idList = sql.join(owned.map((o) => sql`${o.id}::uuid`), sql`, `);
      const rows = await fetchTrackHits(sql`t.id in (${idList})`, BY_PLAYS, LIMIT);
      // Keep Spotify's relevance order rather than play count.
      const rank = new Map(spotifyIds.map((id, i) => [id, i]));
      library = rows.sort(
        (a, b) => (rank.get(a.spotifyTrackId) ?? 0) - (rank.get(b.spotifyTrackId) ?? 0)
      );
    }

    const spotify: SpotifyHit[] = hits
      .filter((h) => !ownedSpotifyIds.has(h.spotifyTrackId))
      .map((h) => ({
        spotifyTrackId: h.spotifyTrackId,
        trackName: h.trackName,
        artistNames: h.artistNames,
        durationMs: h.durationMs,
        albumImageUrl: h.albumImageUrl,
      }));

    return NextResponse.json({ success: true, library, spotify });
  } catch (error) {
    console.error('❌ curation/spotify-search error:', error);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
