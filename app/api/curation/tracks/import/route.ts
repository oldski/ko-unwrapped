import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth/getSession';
import { importSpotifyTrack } from '@/lib/curation/importSpotifyTrack';
import { BY_PLAYS, fetchTrackHits } from '@/lib/curation/search/trackHits';

export const dynamic = 'force-dynamic';
// Tagging, genre and tempo lookups all run before the response.
export const maxDuration = 60;

const SPOTIFY_ID = /^[A-Za-z0-9]{10,40}$/;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  let spotifyTrackId: unknown;
  try {
    spotifyTrackId = (await request.json())?.spotifyTrackId;
  } catch {
    spotifyTrackId = undefined;
  }
  if (typeof spotifyTrackId !== 'string' || !SPOTIFY_ID.test(spotifyTrackId)) {
    return NextResponse.json(
      { success: false, error: 'spotifyTrackId must be a Spotify track id' },
      { status: 400 }
    );
  }
  try {
    const trackId = await importSpotifyTrack(spotifyTrackId);
    if (!trackId) {
      return NextResponse.json({ success: false, error: 'Track not found on Spotify' }, { status: 404 });
    }
    const [track] = await fetchTrackHits(sql`t.id = ${trackId}::uuid`, BY_PLAYS, 1);
    if (!track) throw new Error(`imported track ${trackId} could not be read back`);
    return NextResponse.json({ success: true, track });
  } catch (error) {
    console.error('❌ curation/tracks/import error:', error);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
