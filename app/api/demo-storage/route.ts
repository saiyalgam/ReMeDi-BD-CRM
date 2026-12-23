// DEMO MODE ONLY: stands in for Supabase Storage's signed upload / download links. Returns 404 outside demo mode.
import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { isDemo } from '@/lib/env';
import { demo } from '@/lib/demo';
import { demoPath, demoVerify } from '@/lib/files';
export const dynamic = 'force-dynamic';

const nope = (status = 404, msg = 'Not found') => NextResponse.json({ error: { code: status === 404 ? 'not_found' : 'bad_request', message: msg } }, { status });

export async function PUT(req: Request) {
  if (!isDemo()) return nope();
  const id = demoVerify('up', new URL(req.url).searchParams.get('t') || '');
  const f = id ? (demo().files || []).find(x => x.id === id && x.status === 'Uploading') : null;
  if (!f) return nope(403, 'This upload link is invalid or has expired.');
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > f.size_bytes) return nope(400, 'The file is larger than declared.');
  const p = demoPath(f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  return NextResponse.json({ ok: true, size: buf.length });
}

export async function GET(req: Request) {
  if (!isDemo()) return nope();
  const id = demoVerify('down', new URL(req.url).searchParams.get('t') || '');
  const f = id ? (demo().files || []).find(x => x.id === id && x.status === 'Ready') : null;
  if (!f || !fs.existsSync(demoPath(f))) return nope(403, 'This download link is invalid or has expired.');
  return new NextResponse(fs.readFileSync(demoPath(f)), { headers: {
    'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${f.name.replace(/"/g, '')}"`,
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'
  } });
}
