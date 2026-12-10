// Download a file attached to an opportunity (signed-in people only: this path is behind the sign-in and PIN gate).
// Checks the person may see the file, then redirects to a 60-second download link.
import { NextResponse } from 'next/server';
import { webActor } from '@/lib/actor';
import { downloadLink } from '@/lib/files';
export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const d = await downloadLink(await webActor(), Number((await ctx.params).id));
    return NextResponse.redirect(d.url.startsWith('/') ? new URL(d.url, req.url) : d.url, { headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : 'Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
}
