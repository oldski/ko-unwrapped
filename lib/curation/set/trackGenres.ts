import { db } from '@/db';
import { artistGenres, trackArtists } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';

/**
 * The genres of each track's artists. A track with no genre data (no row, or
 * only empty lists) is absent from the map: "unknown" is not "no genres".
 */
export async function genresForTracks(trackIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(trackIds)];
  if (ids.length === 0) return out;
  const rows = await db
    .select({ trackId: trackArtists.trackId, genres: artistGenres.genres })
    .from(trackArtists)
    .innerJoin(artistGenres, eq(artistGenres.artistId, trackArtists.artistId))
    .where(inArray(trackArtists.trackId, ids));
  for (const row of rows) {
    if (!row.genres?.length) continue;
    const list = out.get(row.trackId) ?? [];
    for (const g of row.genres) if (!list.includes(g)) list.push(g);
    out.set(row.trackId, list);
  }
  return out;
}
