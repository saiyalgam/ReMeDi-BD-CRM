// update 10: the CRM's token-protected API (v1). Every route needs "Authorization: Bearer rmd_…" (a personal token made
// on the Profile page). A call is allowed only when the token has the route's scope AND its owner's current CRM role
// has the matching permission. Nothing here is public. Full reference: API.md.
import { assertCanSeeLead, filterVisible } from '@/lib/privacy';
import { NextResponse } from 'next/server';
import { NotAllowed } from '@/lib/data';
import { BadInput, NotFound, need, type Actor } from '@/lib/actor';
import { TokenError, actorFromToken } from '@/lib/tokens';
import { changeMessage, listMessages, postMessage } from '@/lib/chat';
import { completeUpload, downloadLink, listFiles, prepareUpload } from '@/lib/files';
import { answerAsActor, requestsForActor } from '@/lib/requests';
import { isDemo } from '@/lib/env';
import { demo } from '@/lib/demo';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { ApiScope, Lead } from '@/lib/types';
export const dynamic = 'force-dynamic';

// ---- small per-token rate limit (per server instance): 120 calls a minute ----
const hits = new Map<number, number[]>();
function limited(tokenId: number): boolean {
  const now = Date.now(); const list = (hits.get(tokenId) || []).filter(t => now - t < 60_000);
  list.push(now); hits.set(tokenId, list);
  return list.length > 120;
}

const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const ok = (data: unknown, status = 200) => NextResponse.json({ data }, { status, headers: H });
const fail = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: H });

type Handler = (a: Actor, p: Record<string, string>, req: Request) => Promise<NextResponse>;
interface Route { method: 'GET' | 'POST' | 'PATCH'; pattern: string; scope: ApiScope; run: Handler }

const int = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new BadInput('Not a valid id.'); return n; };
async function body(req: Request): Promise<Record<string, unknown>> {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new BadInput('Send JSON with Content-Type: application/json.');
  const text = await req.text();
  if (text.length > 20_000) throw new BadInput('Request body too large.');
  try { const j = JSON.parse(text); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* fall through */ }
  throw new BadInput('The body must be a JSON object.');
}

// Fields an API client may see. Contact details and money fields stay inside the CRM.
const PUBLIC_FIELDS = ['id', 'ref_code', 'title', 'lead_type', 'category', 'funder_buyer', 'country', 'deadline', 'url', 'stage', 'verification',
  'eligibility_status', 'decision', 'approval_status', 'assigned_to', 'our_role', 'our_role_other', 'lead_applicant', 'next_step', 'summary', 'visibility', 'updated_at'] as const;
const pick = (l: Partial<Lead>) => {
  const o: Record<string, unknown> = {};
  for (const k of PUBLIC_FIELDS) o[k] = (l as Record<string, unknown>)[k] ?? null;
  if (l.verification === 'Unverified') { o.fit_score = l.fit_score ?? null; o.priority = l.priority ?? null; } // fit only on new opportunities
  return o;
};

async function opportunities(a: Actor, q: URLSearchParams) {
  need(a, 'opp.read', 'read opportunities');
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50));
  const search = (q.get('q') || '').toLowerCase().slice(0, 100);
  const mine = q.get('mine') === '1';
  const status = q.get('status'); // open | new | all
  const closed = ['Won', 'Lost', 'Dropped', 'Banked'];
  let rows: Lead[];
  if (isDemo()) rows = demo().leads;
  else rows = (await supabaseAdmin().from('leads').select('*').order('deadline', { ascending: true, nullsFirst: false }).limit(2000)).data as Lead[] || [];
  rows = await filterVisible(a, rows);
  return rows.filter(l => (!mine || l.assigned_to === a.userId)
      && (status === 'all' || (status === 'new' ? l.verification === 'Unverified' : !closed.includes(l.stage) && l.verification !== 'Incorrect' && l.verification !== 'Duplicate'))
      && (!search || `${l.ref_code} ${l.title} ${l.funder_buyer} ${l.ref_no}`.toLowerCase().includes(search)))
    .slice(0, limit).map(pick);
}
async function opportunity(a: Actor, id: number) {
  need(a, 'opp.read', 'read opportunities');
  const l = isDemo() ? demo().leads.find(x => x.id === id) : (await supabaseAdmin().from('leads').select('*').eq('id', id).maybeSingle()).data as Lead | null;
  if (!l) throw new NotFound('Opportunity not found.');
  await assertCanSeeLead(a, id);
  return pick(l);
}

const ROUTES: Route[] = [
  { method: 'GET', pattern: 'me', scope: 'opportunities:read', run: async a => ok({ id: a.userId, name: a.name, scopes: a.scopes, permissions: a.perms }) },
  { method: 'GET', pattern: 'opportunities', scope: 'opportunities:read', run: async (a, _p, req) => ok(await opportunities(a, new URL(req.url).searchParams)) },
  { method: 'GET', pattern: 'opportunities/:id', scope: 'opportunities:read', run: async (a, p) => ok(await opportunity(a, int(p.id))) },
  { method: 'GET', pattern: 'opportunities/:id/messages', scope: 'chat:read', run: async (a, p, req) => {
    const after = Number(new URL(req.url).searchParams.get('after')) || 0;
    await opportunity(a, int(p.id));
    return ok(await listMessages(a, int(p.id), after));
  } },
  { method: 'POST', pattern: 'opportunities/:id/messages', scope: 'chat:write', run: async (a, p, req) => {
    const b = await body(req);
    return ok(await postMessage(a, int(p.id), String(b.body ?? ''), b.reply_to ? int(String(b.reply_to)) : null, b.file_id ? int(String(b.file_id)) : null), 201);
  } },
  { method: 'PATCH', pattern: 'messages/:id', scope: 'chat:write', run: async (a, p, req) => {
    const b = await body(req);
    await changeMessage(a, int(p.id), b.delete === true ? 'delete' : 'edit', String(b.body ?? ''));
    return ok({ id: int(p.id), changed: true });
  } },
  { method: 'GET', pattern: 'opportunities/:id/files', scope: 'files:read', run: async (a, p) => {
    await opportunity(a, int(p.id));
    return ok((await listFiles(a, int(p.id))).map(({ storage_path: _s, ...f }) => f));
  } },
  { method: 'POST', pattern: 'opportunities/:id/files', scope: 'files:write', run: async (a, p, req) => {
    const b = await body(req);
    const t = await prepareUpload(a, int(p.id), { name: String(b.name ?? ''), size: Number(b.size), mime: String(b.mime_type ?? ''), restricted: b.restricted === true, note: b.note ? String(b.note) : null });
    const { storage_path: _s, ...file } = t.file;
    const origin = new URL(req.url).origin;
    return ok({ file, upload: { method: t.method, url: t.upload_url.startsWith('/') ? origin + t.upload_url : t.upload_url, headers: t.headers, expires_in: t.expires_in },
      next: `POST /api/v1/files/${file.id}/complete after the upload` }, 201);
  } },
  { method: 'POST', pattern: 'files/:id/complete', scope: 'files:write', run: async (a, p) => { const { storage_path: _s, ...f } = await completeUpload(a, int(p.id)); return ok(f); } },
  { method: 'GET', pattern: 'files/:id/download', scope: 'files:read', run: async (a, p, req) => {
    const d = await downloadLink(a, int(p.id));
    return ok({ url: d.url.startsWith('/') ? new URL(req.url).origin + d.url : d.url, expires_in: d.expires_in, name: d.file.name, size_bytes: d.file.size_bytes });
  } },
  { method: 'GET', pattern: 'requests', scope: 'requests:read', run: async (a, _p, req) => ok(await requestsForActor(a, new URL(req.url).searchParams.get('pending') === '1')) },
  { method: 'POST', pattern: 'requests/:id/answer', scope: 'requests:write', run: async (a, p, req) => {
    const b = await body(req);
    await answerAsActor(a, int(p.id), String(b.answer ?? ''), String(b.note ?? ''));
    return ok({ request_id: int(p.id), answered: true, note: 'Advice, not Go approval.' });
  } }
];

function match(method: string, parts: string[]): { route: Route; params: Record<string, string> } | 'method' | null {
  let methodMismatch = false;
  for (const route of ROUTES) {
    const pat = route.pattern.split('/');
    if (pat.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (!pat.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = parts[i]!), true) : seg === parts[i]))) continue;
    if (route.method === method) return { route, params };
    methodMismatch = true;
  }
  return methodMismatch ? 'method' : null;
}

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const parts = (await ctx.params).path || [];
  if (new URL(req.url).searchParams.has('token') || new URL(req.url).searchParams.has('access_token')) return fail(400, 'token_in_url', 'Never put the token in the URL. Send it in the Authorization header.');
  const found = match(req.method, parts);
  if (!found) return fail(404, 'not_found', 'No such endpoint. See API.md.');
  if (found === 'method') return fail(405, 'method_not_allowed', 'This endpoint does not accept ' + req.method + '.');
  const auth = req.headers.get('authorization') || '';
  let a: Actor;
  try { a = await actorFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null); }
  catch (e) { return e instanceof TokenError ? fail(e.status, e.status === 401 ? 'unauthorized' : 'unavailable', e.message) : fail(500, 'error', 'Something went wrong.'); }
  if (limited(a.tokenId!)) return fail(429, 'rate_limited', 'Too many calls. Slow down to 120 a minute.');
  if (!a.scopes?.includes(found.route.scope)) return fail(403, 'missing_scope', `This token does not have the "${found.route.scope}" scope.`);
  try { return await found.route.run(a, found.params, req); }
  catch (e) {
    if (e instanceof NotFound) return fail(404, 'not_found', e.message);
    if (e instanceof BadInput) return fail(400, 'bad_request', e.message);
    if (e instanceof NotAllowed) return fail(403, 'forbidden', e.message);
    console.error('api v1', req.method, parts.join('/'), e);
    return fail(500, 'error', 'Something went wrong.');
  }
}

export const GET = handle, POST = handle, PATCH = handle;
