import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth/getSession';
import { db } from '@/db';

export const dynamic = 'force-dynamic';

const MAX_GENRES = 100;

const textList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_GENRES) : [];

const textArray = (values: string[]) =>
  values.length ? sql`array[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

/*
 * How many tracks the current shape leaves to build from.
 *
 * `total`: tracks with tempo and key that pass "never these genres" and the
 * popularity range. `inside`: of those, the ones that also pass "only these
 * genres". The rules match the build's: a track passes a genre list when any
 * of its artists has any listed genre, and a track with no genre data is
 * outside "only these".
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const allow = textList(body?.genreAllow);
    const deny = textList(body?.genreDeny);
    const range = body?.popularityRange;
    const hasRange =
      Array.isArray(range) && range.length === 2 && range.every((n: unknown) => Number.isFinite(Number(n)));
    const lo = hasRange ? Number(range[0]) : 0;
    const hi = hasRange ? Number(range[1]) : 100;

    const rows = await db.execute(sql`
      with usable as (
        select
          t.popularity,
          coalesce(
            (
              select array_agg(distinct g.genre)
              from track_artists ta
              join artist_genres ag on ag.artist_id = ta.artist_id
              cross join lateral unnest(ag.genres) as g(genre)
              where ta.track_id = t.id
            ),
            '{}'::text[]
          ) as genres
        from tracks t
        where t.bpm is not null and t.camelot_key is not null
      )
      select
        count(*)::int as "total",
        count(*) filter (where ${allow.length === 0} or genres && ${textArray(allow)})::int as "inside"
      from usable
      where not (genres && ${textArray(deny)})
        and (${!hasRange} or coalesce(popularity, -1) between ${lo} and ${hi})
    `);
    const row: any = [...rows][0] ?? { total: 0, inside: 0 };
    return NextResponse.json({ success: true, inside: row.inside, total: row.total });
  } catch (error) {
    console.error('❌ curation/shape/count error:', error);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
