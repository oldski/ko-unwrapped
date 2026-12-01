import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/getSession';
import { sql, type SQL } from 'drizzle-orm';
import { FOLD_FROM, FOLD_TO, splitQueryWords } from '@/lib/curation/search/queryWords';
import { BY_PLAYS, BY_RECENT, fetchTrackHits } from '@/lib/curation/search/trackHits';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 100;

const list = (v: string | null) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const ids = list(searchParams.get('ids')).filter((id) => UUID.test(id)).slice(0, MAX_IDS);
    const words = splitQueryWords(searchParams.get('q') ?? '');
    const tags = list(searchParams.get('tags'));
    const shelf = searchParams.get('shelf');

    if (searchParams.has('ids')) {
      if (ids.length === 0) return NextResponse.json({ success: true, tracks: [] });
      const idList = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
      const tracks = await fetchTrackHits(sql`t.id in (${idList})`, BY_PLAYS, MAX_IDS);
      return NextResponse.json({ success: true, tracks });
    }

    // Every part that is present narrows the result: each word has to match
    // the title or one of the artists, and every tag has to be on the track.
    // Names are folded the same way the patterns were: case and accents off.
    const folded = (column: SQL) => sql`translate(lower(${column}), ${FOLD_FROM}, ${FOLD_TO})`;
    const conditions: SQL[] = words.map(
      (pattern) => sql`(
        ${folded(sql`t.track_name`)} like ${pattern}
        or exists (
          select 1 from track_artists ta2
          join artists a2 on a2.id = ta2.artist_id
          where ta2.track_id = t.id and ${folded(sql`a2.artist_name`)} like ${pattern}
        )
      )`
    );
    if (tags.length > 0) {
      const tagArray = sql.join(tags.map((tag) => sql`${tag}`), sql`, `);
      conditions.push(sql`t.id in (
        select vt.track_id from vibe_tags vt
        where vt.tag = any(array[${tagArray}]::text[])
        group by vt.track_id
        having count(distinct vt.tag) = ${tags.length}
      )`);
    }

    const where = conditions.length > 0 ? sql.join(conditions, sql` and `) : null;
    const orderBy = !where && shelf === 'recent' ? BY_RECENT : BY_PLAYS;
    const tracks = await fetchTrackHits(where, orderBy, 30);

    return NextResponse.json({ success: true, tracks });
  } catch (error: any) {
    console.error('❌ curation/tracks error:', error);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
