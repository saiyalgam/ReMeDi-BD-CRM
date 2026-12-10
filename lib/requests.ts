// update 9: Request input (ask one or more people a question about an opportunity) and profile pictures.
// Every function has a demo branch that applies the same rules the database enforces (supabase/update-9.sql).
import { assertCanSeeLead, demoInvite, visibleIds } from './privacy';
import { cache } from 'react';
import { isDemo } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { check, demoLinkedRows, NotAllowed, requireDemoLead, requireMember, requirePerm } from './data';
import { supabaseServer } from './supabase/server';
import { todayIST } from './format';
import { ANSWERS, type Answer, type AvatarKind, type InputRecipient, type InputRequest } from './types';

/** Before update-9.sql is installed the tables do not exist: show nothing rather than failing the page. */
const missing = (e: { message: string } | null) => !!e && /does not exist|schema cache|relation/i.test(e.message);

export const listInputRequests = cache(async (leadId?: number): Promise<InputRequest[]> => {
  if (isDemo()) {
    const st = demo();
    if (!st.inputRequests) seedDemoRequests(st);
    const all = await demoLinkedRows(st.inputRequests || []);
    return all.filter(r => !r.cancelled && (leadId == null || r.lead_id === leadId)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  const sb = await supabaseServer();
  let q = sb.from('input_requests').select('*, recipients:input_request_recipients(*)').eq('cancelled', false).order('created_at', { ascending: true }).limit(1000);
  if (leadId != null) q = q.eq('lead_id', leadId);
  const { data, error } = await q;
  if (missing(error)) return [];
  if (error) throw new Error(error.message);
  return (data || []) as InputRequest[];
});

/** [Sample] one open request in demo mode so the Dashboard and the opportunity page have something to show. */
function seedDemoRequests(st: ReturnType<typeof demo>) {
  const lead = st.leads.find(l => l.verification === 'Unverified') || st.leads[0];
  const asker = st.members.find(m => m.org_role === 'BD Executive');
  const ceo = st.members.find(m => m.org_role === 'CEO');
  st.inputRequests = [];
  if (lead && asker && ceo) {
    const id = nextSeq(st);
    const due = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    st.inputRequests.push({ id, lead_id: lead.id, asked_by: asker.id, question: '[Sample] Should we pursue this one, or is the scope outside our kit?', due_on: due, cancelled: false,
      created_at: new Date(Date.now() - 3 * 3600e3).toISOString(), recipients: [{ request_id: id, user_id: ceo.id, status: 'Pending', answer: null, note: null, answered_at: null }] });
  }
  saveDemo(st);
}

export const pendingFor = (r: InputRequest, userId: string) => r.recipients.some(x => x.user_id === userId && x.status === 'Pending');
export const isOverdue = (r: InputRequest) => !!r.due_on && r.due_on < todayIST() && r.recipients.some(x => x.status === 'Pending');

export async function createInputRequest(leadId: number, to: string[], questionIn: string, dueOn: string | null): Promise<void> {
  const s = await requirePerm('opp.read', 'ask for input');
  const question = questionIn.trim().slice(0, 1000);
  if (!question) throw new NotAllowed('Write the question.');
  const people = [...new Set(to.filter(Boolean))].filter(id => id !== s.user.id);
  if (!people.length) throw new NotAllowed('Pick at least one other person to ask.');
  if (dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new NotAllowed('Pick a valid date.');
  if (isDemo()) {
    const st = demo();
    const lead = requireDemoLead(leadId, s, st);
    const known = new Set(st.members.map(m => m.id));
    if (people.some(p => !known.has(p))) throw new NotAllowed('Pick people from the team list.');
    // A private item: the people asked are invited to it, so they can read what they are asked about.
    if (lead.visibility === 'Private') {
      if (!(s.user.role === 'admin' || lead.assigned_to === s.user.id || lead.created_by === s.user.id)) throw new NotAllowed('This item is private. Ask its owner to invite people first.');
      demoInvite(leadId, people, s.user.id);
    }
    const now = new Date().toISOString();
    const id = nextSeq(st);
    st.inputRequests = [...(st.inputRequests || []), {
      id, lead_id: leadId, asked_by: s.user.id, question, due_on: dueOn, cancelled: false, created_at: now,
      recipients: people.map(u => ({ request_id: id, user_id: u, status: 'Pending', answer: null, note: null, answered_at: null }))
    }];
    st.activity.push({ id: st.activity.length + 1, lead_id: leadId, actor: s.user.id, action: 'input', detail: `Asked for input${dueOn ? ` (by ${dueOn})` : ''}: ${question.slice(0, 300)}`, created_at: now });
    saveDemo(st);
    return;
  }
  const sb = await supabaseServer();
  check(await sb.rpc('create_input_request_v11', { p_lead: leadId, p_recipients: people, p_question: question, p_due_on: dueOn }));
}

export async function answerInputRequest(requestId: number, answerIn: string, noteIn: string): Promise<void> {
  const s = await requireMember();
  if (!(ANSWERS as readonly string[]).includes(answerIn)) throw new NotAllowed('Pick Yes, pursue · No · Need more info.');
  const answer = answerIn as Answer;
  const note = noteIn.trim().slice(0, 1000) || null;
  if (answer === 'Need more info' && !note) throw new NotAllowed('Say what more you need.');
  if (isDemo()) {
    const st = demo();
    const r = (st.inputRequests || []).find(x => x.id === requestId && !x.cancelled);
    if (!r) throw new NotAllowed('This request was withdrawn.');
    requireDemoLead(r.lead_id, s, st);
    const me = r.recipients.find(x => x.user_id === s.user.id);
    if (!me) throw new NotAllowed('This request was not sent to you.');
    if (me.status === 'Answered') throw new NotAllowed('You have already answered.');
    const now = new Date().toISOString();
    Object.assign(me, { status: 'Answered', answer, note, answered_at: now } satisfies Partial<InputRecipient>);
    st.activity.push({ id: st.activity.length + 1, lead_id: r.lead_id, actor: s.user.id, action: 'input', detail: `Answered: ${answer}${note ? ` · ${note}` : ''} (advice, not Go approval)`, created_at: now });
    saveDemo(st);
    return;
  }
  const sb = await supabaseServer();
  const rows = check(await sb.from('input_request_recipients').update({ status: 'Answered', answer, note })
    .eq('request_id', requestId).eq('user_id', s.user.id).eq('status', 'Pending').select('request_id')) as unknown[];
  if (!rows.length) throw new NotAllowed('This request was not sent to you, or you have already answered.');
}

export async function withdrawInputRequest(requestId: number): Promise<void> {
  const s = await requireMember();
  if (isDemo()) {
    const st = demo();
    const r = (st.inputRequests || []).find(x => x.id === requestId);
    if (!r || r.cancelled) return;
    requireDemoLead(r.lead_id, s, st);
    if (r.asked_by !== s.user.id) throw new NotAllowed('Only the person who asked can withdraw it.');
    r.cancelled = true;
    st.activity.push({ id: st.activity.length + 1, lead_id: r.lead_id, actor: s.user.id, action: 'input', detail: `Withdrew a request: ${r.question.slice(0, 200)}`, created_at: new Date().toISOString() });
    saveDemo(st);
    return;
  }
  const sb = await supabaseServer();
  const rows = check(await sb.from('input_requests').update({ cancelled: true }).eq('id', requestId).eq('asked_by', s.user.id).select('id')) as unknown[];
  if (!rows.length) throw new NotAllowed('Only the person who asked can withdraw it.');
}

// ---------------- profile pictures ----------------
export const AVATAR_COLORS = ['#BCA7FA', '#A3D9B4', '#E8C98B', '#F2A0B5', '#A5C3F5', '#CBB0DE', '#ADA6BA', '#8FD3CF'] as const;
export const CHARACTERS = ['🦊', '🐼', '🦉', '🐢', '🐯', '🐨', '🦁', '🐧', '🐙', '🦄', '🐝', '🐳', '🌻', '🌵', '🚀', '⭐'] as const;
/** A 256 px JPEG from the browser is roughly 15–40 kB; the database allows up to ~150 kB of image data. */
export const PHOTO_MAX_CHARS = 200_000;

export async function updateAvatar(kind: AvatarKind | 'skip', value: string | null, color: string | null): Promise<void> {
  const s = await requireMember();
  const now = new Date().toISOString();
  let patch: Record<string, unknown>;
  if (kind === 'skip') patch = { profile_setup_at: now };
  else {
    if (!['initials', 'character', 'photo'].includes(kind)) throw new NotAllowed('Pick initials, a character or a photo.');
    if (color && !/^#[0-9A-Fa-f]{6}$/.test(color)) throw new NotAllowed('Pick one of the colours.');
    if (kind === 'character' && !(CHARACTERS as readonly string[]).includes(value || '')) throw new NotAllowed('Pick one of the characters.');
    if (kind === 'photo' && (!value || !value.startsWith('data:image/jpeg;base64,') || value.length > PHOTO_MAX_CHARS || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value))) {
      throw new NotAllowed('That photo could not be used. Choose a JPG, PNG or WebP under 1 MB.');
    }
    if (kind === 'photo') {
      // Check the bytes really are a JPEG (the browser re-encodes every upload to JPEG at 256 px).
      const head = Buffer.from(value!.slice(23, 31), 'base64');
      if (!(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) throw new NotAllowed('That file is not an image.');
    }
    patch = { avatar_kind: kind, avatar_value: kind === 'initials' ? null : value, avatar_color: color, profile_setup_at: now };
  }
  if (isDemo()) {
    const m = demo().members.find(x => x.id === s.user.id);
    if (m) Object.assign(m, patch);
    saveDemo();
    return;
  }
  const sb = await supabaseServer();
  const { error } = await sb.from('profiles').update(patch).eq('id', s.user.id);
  if (missing(error) || (error && /column/i.test(error.message))) throw new NotAllowed('Profile pictures need supabase/update-9.sql. Ask an admin to run it.');
  if (error) throw new Error(error.message);
}

// ---------------- update 10: the same, for the API (personal token) ----------------
import type { Actor } from './actor';
import { supabaseAdmin } from './supabase/admin';

/** Requests sent to this person (pending first). API scope requests:read. */
export async function requestsForActor(a: Actor, pendingOnly = false): Promise<InputRequest[]> {
  if (!a.perms.includes('opp.read')) throw new NotAllowed('Your role cannot read input requests.');
  let all: InputRequest[];
  if (isDemo()) all = (demo().inputRequests || []).filter(r => !r.cancelled);
  else {
    const { data, error } = await supabaseAdmin().from('input_requests').select('*, recipients:input_request_recipients(*)').eq('cancelled', false).order('created_at', { ascending: false }).limit(500);
    if (missing(error)) return [];
    if (error) throw new Error(error.message);
    all = (data || []) as InputRequest[];
  }
  const mine = all.filter(r => r.recipients.some(x => x.user_id === a.userId && (!pendingOnly || x.status === 'Pending')));
  const ok = await visibleIds(a, mine.map(r => r.lead_id));
  return mine.filter(r => ok.has(r.lead_id));
}

/** Answer as the token's owner. Same rules as answerInputRequest (one answer, only your own row, note for "Need more info"). */
export async function answerAsActor(a: Actor, requestId: number, answerIn: string, noteIn: string): Promise<void> {
  if (!a.perms.includes('opp.read')) throw new NotAllowed('Your role cannot answer input requests.');
  if (!(ANSWERS as readonly string[]).includes(answerIn)) throw new NotAllowed('answer must be one of: Yes, pursue · No · Need more info');
  const note = noteIn.trim().slice(0, 1000) || null;
  if (answerIn === 'Need more info' && !note) throw new NotAllowed('Say what more you need (note).');
  if (isDemo()) {
    const st = demo();
    const r = (st.inputRequests || []).find(x => x.id === requestId && !x.cancelled);
    const me = r?.recipients.find(x => x.user_id === a.userId);
    if (!r || !me) throw new NotAllowed('This request was not sent to you, or it was withdrawn.');
    await assertCanSeeLead(a, r.lead_id);
    if (me.status === 'Answered') throw new NotAllowed('You have already answered.');
    const now = new Date().toISOString();
    Object.assign(me, { status: 'Answered', answer: answerIn, note, answered_at: now });
    st.activity.push({ id: st.activity.length + 1, lead_id: r.lead_id, actor: a.userId, action: 'input', detail: `Answered: ${answerIn}${note ? ` · ${note}` : ''} (advice, not Go approval)`, created_at: now });
    saveDemo(st);
    return;
  }
  const db = supabaseAdmin();
  const request = check(await db.from('input_requests').select('lead_id').eq('id', requestId).eq('cancelled', false).maybeSingle()) as { lead_id: number } | null;
  if (!request) throw new NotAllowed('This request was not sent to you, or it was withdrawn.');
  await assertCanSeeLead(a, request.lead_id);
  const { data, error } = await db.from('input_request_recipients').update({ status: 'Answered', answer: answerIn, note })
    .eq('request_id', requestId).eq('user_id', a.userId).eq('status', 'Pending').select('request_id');
  if (error) throw new NotAllowed(/withdrawn/i.test(error.message) ? 'This request was withdrawn.' : error.message);
  if (!data?.length) throw new NotAllowed('This request was not sent to you, or you have already answered.');
}
