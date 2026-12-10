// update 10: chat on each opportunity. Demo and Supabase paths apply the same rules as supabase/update-10.sql.
import { isDemo } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { check, demoLinkedRows } from './data';
import { BadInput, NotFound, dbFor, need, type Actor } from './actor';
import type { LeadFile, LeadMessage, Member, MessageFile } from './types';
import { assertCanSeeLead } from './privacy';

const missing = (e: { message: string } | null) => !!e && /does not exist|schema cache|relation/i.test(e.message);
export const CHAT_MAX = 4000;

/** "@Anita" or "@AnitaDesai" mentions → member ids (first name, or full name without spaces). */
export function resolveMentions(body: string, members: Pick<Member, 'id' | 'full_name' | 'email'>[]): string[] {
  const tags = [...body.matchAll(/@([A-Za-z][A-Za-z.]{1,40})/g)].map(m => m[1]!.toLowerCase().replace(/\.$/, ''));
  if (!tags.length) return [];
  const out = new Set<string>();
  for (const m of members) {
    const full = (m.full_name || m.email.split('@')[0] || '').toLowerCase();
    const first = full.split(/[\s(]+/)[0] || '';
    const compact = full.replace(/[^a-z]/g, '');
    if (tags.some(t => t === first || t === compact)) out.add(m.id);
  }
  return [...out];
}

async function members(a: Actor): Promise<Pick<Member, 'id' | 'full_name' | 'email'>[]> {
  if (isDemo()) return demo().members;
  const db = await dbFor(a);
  return check(await db.from('profiles').select('id, full_name, email')) as Member[];
}

async function leadExists(a: Actor, leadId: number): Promise<void> {
  if (isDemo()) { if (!demo().leads.some(l => l.id === leadId)) throw new NotFound('Opportunity not found.'); await assertCanSeeLead(a, leadId); return; }
  const db = await dbFor(a);
  const { data } = await db.from('leads').select('id').eq('id', leadId).maybeSingle();
  if (!data) throw new NotFound('Opportunity not found.');
  await assertCanSeeLead(a, leadId);
}

export async function listMessages(a: Actor, leadId: number, afterId = 0, limit = 300): Promise<LeadMessage[]> {
  need(a, 'opp.read', 'read chat');
  await assertCanSeeLead(a, leadId);
  if (isDemo()) {
    const files = demo().files || [];
    return (demo().messages || []).filter(m => m.lead_id === leadId && m.id > afterId).sort((x, y) => x.id - y.id).slice(-limit)
      .map(m => ({ ...m, file: attachedFile(a, files.find(f => f.id === m.file_id)) }));
  }
  const db = await dbFor(a);
  const sel = await db.from('lead_messages').select('*, file:lead_files(id,name,size_bytes,mime_type,restricted,status)').eq('lead_id', leadId).gt('id', afterId).order('id', { ascending: false }).limit(limit);
  if (!sel.error) return ((sel.data || []) as (LeadMessage & { file?: LeadFile | null })[]).reverse().map(m => ({ ...m, file: attachedFile(a, m.file) }));
  // update-11.sql not installed yet: no attachments
  const { data, error } = await db.from('lead_messages').select('*').eq('lead_id', leadId).gt('id', afterId).order('id', { ascending: false }).limit(limit);
  if (missing(error)) return [];
  if (error) throw new Error(error.message);
  return ((data || []) as LeadMessage[]).reverse();
}

export async function postMessage(a: Actor, leadId: number, bodyIn: string, replyTo: number | null = null, fileId: number | null = null): Promise<LeadMessage> {
  need(a, 'opp.read', 'post in chat');
  const body = (bodyIn.replace(/\r\n/g, '\n').trim() || (fileId ? 'Attached a file' : ''));
  if (!body) throw new BadInput('Write a message first.');
  if (body.length > CHAT_MAX) throw new BadInput(`Keep a message under ${CHAT_MAX} characters.`);
  await leadExists(a, leadId);
  const mentions = resolveMentions(body, await members(a)).filter(id => id !== a.userId);
  const file = fileId ? attachedFile(a, await attachable(a, leadId, fileId)) : null;
  if (isDemo()) {
    const st = demo();
    if (replyTo && !(st.messages || []).some(m => m.id === replyTo && m.lead_id === leadId)) throw new BadInput('That message is not in this chat.');
    const m: LeadMessage = { id: nextSeq(st), lead_id: leadId, author: a.userId, body, mentions, reply_to: replyTo, via_api: a.via === 'api', file_id: fileId, edited_at: null, deleted_at: null, created_at: new Date().toISOString() };
    st.messages = [...(st.messages || []), m];
    saveDemo(st);
    return { ...m, file };
  }
  const db = await dbFor(a);
  if (replyTo) {
    const { data } = await db.from('lead_messages').select('id').eq('id', replyTo).eq('lead_id', leadId).maybeSingle();
    if (!data) throw new BadInput('That message is not in this chat.');
  }
  const rows = check(await db.from('lead_messages').insert({ lead_id: leadId, author: a.userId, body, mentions, reply_to: replyTo, via_api: a.via === 'api', ...(fileId ? { file_id: fileId } : {}) }).select('*')) as LeadMessage[];
  return { ...rows[0]!, file };
}

/** The attachment a reader may see (restricted files only for roles allowed to read them; the database does the same). */
function attachedFile(a: Actor, f: Pick<LeadFile, 'id' | 'name' | 'size_bytes' | 'mime_type' | 'restricted' | 'status'> | null | undefined): MessageFile | null {
  if (!f || f.status !== 'Ready' || (f.restricted && !a.perms.includes('docs.read_restricted')) || !a.perms.includes('docs.read')) return null;
  return { id: f.id, name: f.name, size_bytes: f.size_bytes, mime_type: f.mime_type };
}

/** A message may carry one file: already uploaded (Ready), on the same item, by the same person. */
async function attachable(a: Actor, leadId: number, fileId: number): Promise<LeadFile> {
  let f: LeadFile | null | undefined;
  if (isDemo()) f = (demo().files || []).find(x => x.id === fileId);
  else { const db = await dbFor(a); f = (await db.from('lead_files').select('*').eq('id', fileId).maybeSingle()).data as LeadFile | null; }
  if (!f || f.lead_id !== leadId || f.status !== 'Ready' || f.uploaded_by !== a.userId) throw new BadInput('Attach a file you uploaded to this item.');
  return f;
}

/** Edit or delete your own message (delete keeps a "(deleted)" line so the thread still reads correctly). */
export async function changeMessage(a: Actor, id: number, op: 'edit' | 'delete', bodyIn = ''): Promise<void> {
  need(a, 'opp.read', 'change chat messages');
  const body = bodyIn.trim();
  if (op === 'edit' && (!body || body.length > CHAT_MAX)) throw new BadInput('Write the new text (under 4000 characters).');
  if (isDemo()) {
    const st = demo(); const m = (st.messages || []).find(x => x.id === id);
    if (!m || m.deleted_at) throw new NotFound('Message not found.');
    await assertCanSeeLead(a, m.lead_id);
    if (m.author !== a.userId) throw new BadInput('You can only change your own messages.');
    if (op === 'delete') Object.assign(m, { deleted_at: new Date().toISOString(), body: '(deleted)', mentions: [], file_id: null });
    else Object.assign(m, { body, edited_at: new Date().toISOString(), mentions: resolveMentions(body, st.members).filter(x => x !== a.userId) });
    saveDemo(st);
    return;
  }
  const db = await dbFor(a);
  if (a.via === 'api') {
    const { data: own } = await db.from('lead_messages').select('lead_id').eq('id', id).eq('author', a.userId).maybeSingle();
    if (!own) throw new NotFound('Message not found, or it is not yours.');
    await assertCanSeeLead(a, (own as { lead_id: number }).lead_id);
  }
  const patch = op === 'delete' ? { deleted_at: new Date().toISOString() } : { body, mentions: resolveMentions(body, await members(a)).filter(x => x !== a.userId) };
  const rows = check(await db.from('lead_messages').update(patch).eq('id', id).eq('author', a.userId).is('deleted_at', null).select('id')) as unknown[];
  if (!rows.length) throw new NotFound('Message not found, or it is not yours.');
}

/** Messages in the last N days that @mention this person (My follow-ups). */
export async function recentMentions(userId: string, days = 14): Promise<LeadMessage[]> {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  if (isDemo()) return (await demoLinkedRows(demo().messages || [])).filter(m => m.mentions.includes(userId) && m.created_at >= since && !m.deleted_at).sort((a, b) => b.id - a.id).slice(0, 50);
  try {
    const { supabaseServer } = await import('./supabase/server');
    const db = await supabaseServer();
    const { data, error } = await db.from('lead_messages').select('*').contains('mentions', [userId]).gte('created_at', since).is('deleted_at', null).order('id', { ascending: false }).limit(50);
    return error ? [] : (data as LeadMessage[]);
  } catch { return []; }
}
