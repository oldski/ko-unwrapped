import { NextResponse } from 'next/server';
import { enrichMixData } from '@/lib/curation/enrichMixData';
import { backfillReccoBeats } from '@/lib/curation/mix/backfillReccoBeats';
import { getSession } from '@/lib/auth/getSession';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    let limit: number | null = null;
    let mode: unknown;
    let after: string | undefined;
    try {
      const body = await request.json();
      if (typeof body?.limit === 'number' && body.limit > 0) {
        limit = Math.floor(body.limit);
      }
      mode = body?.mode;
      if (typeof body?.after === 'string' && UUID.test(body.after)) after = body.after;
    } catch {
      // Empty body is fine.
    }
    if (mode === 'reccobeats') {
      const result = await backfillReccoBeats(limit ?? 2000, after);
      return NextResponse.json({ success: true, ...result });
    }
    const result = await enrichMixData(limit ?? 100);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('❌ enrich/mix error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
