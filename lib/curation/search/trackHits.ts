import { db } from '@/db';
import { sql, type SQL } from 'drizzle-orm';
import type { TrackHit } from '@/app/curate/types';

/**
 * The one query that turns rows of `tracks` into the TrackHit shape the
 * curate page lists: artists, play count, and the mix data and tags a row
 * shows so a seed can be judged before it is picked.
 *
 * `where` is a boolean condition over the alias `t`.
 */
export async function fetchTrackHits(
  where: SQL | null,
  orderBy: SQL,
  limit: number
): Promise<TrackHit[]> {
  const rows = await db.execute(sql`
    select
      t.id as "trackId",
      t.spotify_track_id as "spotifyTrackId",
      t.track_name as "trackName",
      t.duration_ms as "durationMs",
      t.album_image_url as "albumImageUrl",
      t.popularity as "popularity",
      t.bpm as "bpm",
      t.camelot_key as "camelotKey",
      array_agg(distinct a.artist_name) as "artistNames",
      count(distinct ph.id)::int as "plays",
      max(ph.played_at) as "lastPlayed",
      (
        select coalesce(array_agg(x.tag), '{}')
        from (
          select distinct vt.tag from vibe_tags vt
          where vt.track_id = t.id
          order by vt.tag
          limit 3
        ) x
      ) as "tags",
      (
        select coalesce(array_agg(x.genre), '{}')
        from (
          select distinct g.genre
          from track_artists ta3
          join artist_genres ag on ag.artist_id = ta3.artist_id
          cross join lateral unnest(ag.genres) as g(genre)
          where ta3.track_id = t.id
          order by g.genre
        ) x
      ) as "genres"
    from tracks t
    join track_artists ta on ta.track_id = t.id
    join artists a on a.id = ta.artist_id
    left join play_history ph on ph.track_id = t.id
    ${where ? sql`where ${where}` : sql``}
    group by t.id
    order by ${orderBy}
    limit ${limit}
  `);

  return [...rows].map((r: any) => ({
    trackId: r.trackId,
    spotifyTrackId: r.spotifyTrackId,
    trackName: r.trackName,
    artistNames: r.artistNames ?? [],
    durationMs: r.durationMs,
    albumImageUrl: r.albumImageUrl,
    popularity: r.popularity,
    plays: r.plays,
    bpm: r.bpm ?? null,
    camelotKey: r.camelotKey ?? null,
    tags: r.tags ?? [],
    genres: r.genres ?? [],
  }));
}

export const BY_PLAYS = sql`"plays" desc`;
export const BY_RECENT = sql`"lastPlayed" desc nulls last`;
