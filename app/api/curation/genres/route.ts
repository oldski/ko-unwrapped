import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth/getSession';
import { db } from '@/db';

export const dynamic = 'force-dynamic';

/** Every genre in the library with how many tracks have an artist in it, most tracks first. */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const rows = await db.execute(sql`
      select g.genre as "genre", count(distinct ta.track_id)::int as "tracks"
      from artist_genres ag
      cross join lateral unnest(ag.genres) as g(genre)
      join track_artists ta on ta.artist_id = ag.artist_id
      group by g.genre
      order by "tracks" desc, g.genre
    `);
    const genres = [...rows].map((r: any) => ({ genre: r.genre as string, tracks: r.tracks as number }));
    return NextResponse.json({ success: true, genres });
  } catch (error) {
    console.error('❌ curation/genres error:', error);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
