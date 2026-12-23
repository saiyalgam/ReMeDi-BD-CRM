import { NextResponse, type NextRequest } from 'next/server';
import { bearerOk } from '@/lib/auth-header';
import { runSearch } from '@/lib/crawl';

export const maxDuration = 60;

// Vercel Cron calls this twice a day (see vercel.json). The second call finishes what the first had no time for;
// both share one daily credit budget.
export async function GET(request: NextRequest) {
  if (!bearerOk(request.headers.get('authorization'), process.env.CRON_SECRET)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await runSearch('schedule'));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
