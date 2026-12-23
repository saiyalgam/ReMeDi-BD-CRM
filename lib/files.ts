// update 10: files attached to an opportunity, in the PRIVATE Supabase Storage bucket "opportunity-files".
// Upload: the CRM checks permissions, records the file (status Uploading), and hands out a one-time signed upload URL;
// the browser (or API client) PUTs the bytes straight to storage (so large files never pass through Vercel), then calls
// "complete", which checks the stored size and marks it Ready. Download: a 60-second signed link, after the same checks.
// Demo mode keeps the bytes in a temp folder and signs its own short-lived links.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDemo, supabaseConfig } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { check } from './data';
import { BadInput, NotFound, dbFor, has, need, type Actor } from './actor';
import { supabaseAdmin } from './supabase/admin';
import { pinSecret } from './pin-cookie';
import { FILE_MAX_BYTES, FILE_TYPES, type LeadFile } from './types';
import { assertCanSeeLead } from './privacy';

export const BUCKET = 'opportunity-files';
const DEMO_DIR = path.join(os.tmpdir(), 'remedi-crm-demo-files');
const missing = (e: { message: string } | null) => !!e && /does not exist|schema cache|relation/i.test(e.message);

/** Keep letters, digits, dot, dash, underscore and spaces; never a path. */
export function safeName(n: string): string {
  const base = n.split(/[\\/]/).pop() || 'file';
  return base.replace(/[^\w.\- ()]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file';
}

const canSeeRestricted = (a: Actor) => has(a, 'docs.read_restricted');
const visible = (a: Actor, f: LeadFile) => f.status !== 'Deleted' && (!f.restricted || canSeeRestricted(a));

export async function listFiles(a: Actor, leadId: number): Promise<LeadFile[]> {
  need(a, 'docs.read', 'see files');
  await assertCanSeeLead(a, leadId);
  if (isDemo()) return (demo().files || []).filter(f => f.lead_id === leadId && f.status === 'Ready' && visible(a, f));
  const db = await dbFor(a);
  let q = db.from('lead_files').select('*').eq('lead_id', leadId).eq('status', 'Ready').order('created_at', { ascending: false });
  if (!canSeeRestricted(a)) q = q.eq('restricted', false); // RLS does the same for the web; the API relies on this line
  const { data, error } = await q;
  if (missing(error)) return [];
  if (error) throw new Error(error.message);
  return (data || []) as LeadFile[];
}

async function getFile(a: Actor, id: number): Promise<LeadFile> {
  let f: LeadFile | undefined | null;
  if (isDemo()) f = (demo().files || []).find(x => x.id === id);
  else { const db = await dbFor(a); f = (await db.from('lead_files').select('*').eq('id', id).maybeSingle()).data as LeadFile | null; }
  if (!f || !visible(a, f)) throw new NotFound('File not found.');
  await assertCanSeeLead(a, f.lead_id).catch(() => { throw new NotFound('File not found.'); });
  return f;
}

// ---- demo signed links (HMAC, 60 s for download, 15 min for upload) ----
const demoSign = (kind: 'up' | 'down', id: number, exp: number) => crypto.createHmac('sha256', pinSecret() || 'demo').update(`${kind}:${id}:${exp}`).digest('base64url');
export function demoToken(kind: 'up' | 'down', id: number, seconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${id}.${exp}.${demoSign(kind, id, exp)}`;
}
export function demoVerify(kind: 'up' | 'down', token: string): number | null {
  const [id, exp, sig] = token.split('.');
  if (!id || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  const good = demoSign(kind, Number(id), Number(exp));
  return good.length === sig.length && crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig)) ? Number(id) : null;
}
export const demoPath = (f: Pick<LeadFile, 'storage_path'>) => path.join(DEMO_DIR, f.storage_path.replace(/[^\w.\-/]/g, '_').replace(/\.\./g, '_'));

export interface UploadTicket { file: LeadFile; upload_url: string; method: 'PUT'; headers: Record<string, string>; expires_in: number }

export async function prepareUpload(a: Actor, leadId: number, meta: { name: string; size: number; mime: string; restricted?: boolean; note?: string | null }): Promise<UploadTicket> {
  need(a, 'docs.edit', 'upload files');
  const name = safeName(String(meta.name || '').trim());
  const size = Math.floor(Number(meta.size));
  const mime = String(meta.mime || '').toLowerCase();
  const restricted = !!meta.restricted;
  if (!FILE_TYPES[mime]) throw new BadInput('This file type is not allowed. Use PDF, Word, Excel, PowerPoint, images, CSV, text, ZIP, MP4/WebM video or MP3.');
  if (!(size > 0 && size <= FILE_MAX_BYTES)) throw new BadInput('Files must be between 1 byte and 50 MB.');
  if (restricted && !canSeeRestricted(a)) throw new BadInput('Your role cannot add restricted files.');
  const note = meta.note ? String(meta.note).trim().slice(0, 500) || null : null;
  await assertCanSeeLead(a, leadId);
  const storage_path = `${leadId}/${crypto.randomUUID()}-${name.replace(/ /g, '_')}`;
  const now = new Date().toISOString();
  if (isDemo()) {
    const st = demo();
    if (!st.leads.some(l => l.id === leadId)) throw new NotFound('Opportunity not found.');
    const f: LeadFile = { id: nextSeq(st), lead_id: leadId, storage_path, name, size_bytes: size, mime_type: mime, restricted, note, status: 'Uploading', uploaded_by: a.userId, via_api: a.via === 'api', created_at: now, updated_at: now };
    st.files = [...(st.files || []), f]; saveDemo(st);
    return { file: f, upload_url: `/api/demo-storage?t=${encodeURIComponent(demoToken('up', f.id, 900))}`, method: 'PUT', headers: { 'content-type': mime }, expires_in: 900 };
  }
  const db = await dbFor(a);
  const { data: lead } = await db.from('leads').select('id').eq('id', leadId).maybeSingle();
  if (!lead) throw new NotFound('Opportunity not found.');
  const rows = check(await db.from('lead_files').insert({ lead_id: leadId, storage_path, name, size_bytes: size, mime_type: mime, restricted, note, uploaded_by: a.userId, via_api: a.via === 'api' }).select('*')) as LeadFile[];
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUploadUrl(storage_path);
  if (error || !data) throw new Error('Storage is not ready: ' + (error?.message || 'no upload link') + '. Check that update-10.sql created the bucket.');
  return { file: rows[0]!, upload_url: data.signedUrl, method: 'PUT', headers: { 'content-type': mime, 'x-upsert': 'false', 'cache-control': 'max-age=3600', apikey: supabaseConfig()!.key }, expires_in: 7200 };
}

/** After the bytes are uploaded: check they arrived with the declared size, then mark the file Ready. */
export async function completeUpload(a: Actor, id: number): Promise<LeadFile> {
  need(a, 'docs.edit', 'upload files');
  if (isDemo()) {
    const st = demo(); const f = (st.files || []).find(x => x.id === id);
    if (!f || f.uploaded_by !== a.userId || f.status !== 'Uploading') throw new NotFound('Upload not found.');
    await assertCanSeeLead(a, f.lead_id);
    const p = demoPath(f);
    if (!fs.existsSync(p)) throw new BadInput('The file has not been uploaded yet.');
    if (fs.statSync(p).size !== f.size_bytes) { fs.rmSync(p, { force: true }); throw new BadInput('The uploaded size does not match. Try again.'); }
    f.status = 'Ready'; f.updated_at = new Date().toISOString();
    st.activity.push({ id: st.activity.length + 1, lead_id: f.lead_id, actor: a.userId, action: 'document', detail: `Uploaded file: ${f.name}${f.restricted ? ' (restricted)' : ''}`, created_at: f.updated_at });
    saveDemo(st);
    return f;
  }
  const db = await dbFor(a);
  const f = (await db.from('lead_files').select('*').eq('id', id).eq('uploaded_by', a.userId).eq('status', 'Uploading').maybeSingle()).data as LeadFile | null;
  if (!f) throw new NotFound('Upload not found.');
  await assertCanSeeLead(a, f.lead_id);
  const dir = f.storage_path.split('/').slice(0, -1).join('/'), base = f.storage_path.split('/').pop()!;
  const { data: objs } = await supabaseAdmin().storage.from(BUCKET).list(dir, { search: base, limit: 5 });
  const obj = (objs || []).find(o => o.name === base);
  if (!obj) throw new BadInput('The file has not been uploaded yet.');
  const stored = Number((obj.metadata as { size?: number } | null)?.size ?? -1);
  if (stored !== f.size_bytes) { await supabaseAdmin().storage.from(BUCKET).remove([f.storage_path]); throw new BadInput('The uploaded size does not match. Try again.'); }
  const rows = check(await db.from('lead_files').update({ status: 'Ready' }).eq('id', id).select('*')) as LeadFile[];
  return rows[0]!;
}

/** A 60-second download link (the file downloads; it is never shown inside the CRM page). */
export async function downloadLink(a: Actor, id: number): Promise<{ url: string; expires_in: number; file: LeadFile }> {
  need(a, 'docs.read', 'download files');
  const f = await getFile(a, id);
  if (f.status !== 'Ready') throw new NotFound('File not found.');
  if (isDemo()) return { url: `/api/demo-storage?t=${encodeURIComponent(demoToken('down', f.id, 60))}`, expires_in: 60, file: f };
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(f.storage_path, 60, { download: f.name });
  if (error || !data) throw new Error('Could not create a download link: ' + (error?.message || 'unknown'));
  return { url: data.signedUrl, expires_in: 60, file: f };
}

export async function deleteFile(a: Actor, id: number): Promise<void> {
  need(a, 'docs.edit', 'delete files');
  const f = await getFile(a, id);
  if (isDemo()) {
    const st = demo(); const row = (st.files || []).find(x => x.id === id)!;
    row.status = 'Deleted'; row.updated_at = new Date().toISOString();
    fs.rmSync(demoPath(row), { force: true });
    st.activity.push({ id: st.activity.length + 1, lead_id: row.lead_id, actor: a.userId, action: 'document', detail: `Deleted file: ${row.name}`, created_at: row.updated_at });
    saveDemo(st);
    return;
  }
  const db = await dbFor(a);
  check(await db.from('lead_files').update({ status: 'Deleted' }).eq('id', id).select('id'));
  await supabaseAdmin().storage.from(BUCKET).remove([f.storage_path]);
}

export { DEMO_DIR };
