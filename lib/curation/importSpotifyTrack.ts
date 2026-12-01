import { db } from '@/db';
import { artists, trackArtists, tracks } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getSpotifyTrack } from '@/lib/curation/agent/spotifySearch';
import { enrichArtistGenres } from '@/lib/curation/enrichArtistGenres';
import { lookupMix } from '@/lib/curation/mix/sources';
import { fillFromReccoBeats } from '@/lib/curation/mix/fillFromReccoBeats';
import { fillBlanksSet } from '@/lib/curation/mix/mixWrite';
import { tagTrackIds } from '@/lib/curation/tagWithLLM';

async function existingTrackId(spotifyTrackId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: tracks.id })
    .from(tracks)
    .where(eq(tracks.spotifyTrackId, spotifyTrackId));
  return row?.id ?? null;
}

async function upsertArtist(spotifyArtistId: string, artistName: string): Promise<string> {
  const [inserted] = await db
    .insert(artists)
    .values({ spotifyArtistId, artistName })
    .onConflictDoNothing()
    .returning({ id: artists.id });
  if (inserted) return inserted.id;
  const [existing] = await db
    .select({ id: artists.id })
    .from(artists)
    .where(eq(artists.spotifyArtistId, spotifyArtistId));
  return existing.id;
}

/**
 * Brings one Spotify track into the library so it can be used as a seed.
 *
 * A bare row is not enough: the set builder matches candidates to a seed by
 * its vibe tags and its artists' genres, and a seed with neither picks the
 * rest of the set on popularity alone. So the import tags the track, fetches
 * genres for its artists and looks up tempo and key before it returns.
 * Each of those is best-effort — a failed lookup leaves a usable track.
 *
 * Returns the track's id, or null when Spotify has no such track.
 */
export async function importSpotifyTrack(spotifyTrackId: string): Promise<string | null> {
  const already = await existingTrackId(spotifyTrackId);
  if (already) return already;

  const hit = await getSpotifyTrack(spotifyTrackId);
  if (!hit) return null;

  const [inserted] = await db
    .insert(tracks)
    .values({
      spotifyTrackId: hit.spotifyTrackId,
      trackName: hit.trackName,
      durationMs: hit.durationMs,
      albumName: hit.albumName,
      albumImageUrl: hit.albumImageUrl,
      popularity: hit.popularity,
    })
    .onConflictDoNothing()
    .returning({ id: tracks.id });
  // Lost a race with another import of the same track: use that row.
  if (!inserted) return existingTrackId(spotifyTrackId);

  const trackId = inserted.id;
  const artistIds: string[] = [];
  for (const artist of hit.artists) {
    if (!artist.spotifyArtistId) continue;
    const artistId = await upsertArtist(artist.spotifyArtistId, artist.name);
    artistIds.push(artistId);
    await db.insert(trackArtists).values({ trackId, artistId }).onConflictDoNothing();
  }

  await tagTrackIds([trackId]).catch((e) => console.error('import: tagging failed', e));
  // Only this track's artists: the unscoped run refreshes thousands.
  await enrichArtistGenres(artistIds).catch((e) => console.error('import: genre lookup failed', e));
  try {
    const mix = await lookupMix(hit.artistNames[0] ?? '', hit.trackName);
    await db
      .update(tracks)
      .set(fillBlanksSet(mix, mix.source ?? '', 'always')!)
      .where(eq(tracks.id, trackId));
  } catch (e) {
    // Left unstamped so the batch enrichment retries it later.
    console.error('import: tempo and key lookup failed', e);
  }
  // ReccoBeats fills whatever that left blank.
  await fillFromReccoBeats([trackId], { signal: AbortSignal.timeout(4000) }).catch((e) =>
    console.error('import: ReccoBeats lookup failed', e)
  );

  return trackId;
}
