'use server';
// update 9 server actions: Add to Work (from New Opportunities), our role + lead organization, Request input, profile picture.
// Every action checks permissions in lib/ (and the database enforces the same rules with RLS).
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as data from '@/lib/data';
import * as req from '@/lib/requests';
import { APPLICANT_KINDS, APPLICANT_TYPES, ORG_TYPES, OUR_ROLES, type LeadApplicant, type LeadType } from '@/lib/types';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const msgOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
function isRedirect(e: unknown) { return typeof e === 'object' && e !== null && 'digest' in e && String((e as { digest?: string }).digest).startsWith('NEXT_REDIRECT'); }
function withMsg(path: string, k: 'msg' | 'err', v: string) {
  const [p, q] = path.split('#');
  return `${p}${p!.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}${q ? '#' + q : ''}`;
}
const back = (fd: FormData, dflt: string) => { const r = str(fd, 'return'); return r.startsWith('/') && !r.startsWith('//') ? r : dflt; };
async function run(path: string, fn: () => Promise<unknown>, ok: string) {
  let target: string;
  try { await fn(); target = withMsg(path, 'msg', ok); }
  catch (e) { if (isRedirect(e)) throw e; target = withMsg(path, 'err', msgOf(e)); }
  revalidatePath('/', 'layout');
  redirect(target);
}

/** Read and validate "our role" and the lead organization from a form. Throws a plain-language message. */
function readRole(fd: FormData, type: LeadType): { our_role: string | null; our_role_other: string | null; lead_applicant?: LeadApplicant } {
  const r = str(fd, 'our_role');
  const our_role = (OUR_ROLES as readonly string[]).includes(r) ? r : null;
  const other = str(fd, 'our_role_other').slice(0, 80);
  if (our_role === 'Other' && !other) throw new Error('Describe our role (you picked “Other”).');
  const out: ReturnType<typeof readRole> = { our_role, our_role_other: our_role === 'Other' ? other : null };
  if (APPLICANT_TYPES.includes(type) && fd.has('applicant_kind')) {
    const kind = str(fd, 'applicant_kind');
    if (!kind) out.lead_applicant = null;
    else if (!(APPLICANT_KINDS as readonly string[]).includes(kind)) throw new Error('Pick NCPL, ReMeDi Foundation or Other.');
    else if (kind !== 'Other') out.lead_applicant = { kind: kind as 'NCPL' | 'ReMeDi Foundation' };
    else {
      const name = str(fd, 'applicant_name').slice(0, 160);
      const picked = str(fd, 'applicant_org_type');
      const org_type = (picked === 'Custom' ? str(fd, 'applicant_org_custom') : picked).slice(0, 60);
      if (!name) throw new Error('Give the name of the lead organization (you picked “Other”).');
      if (!org_type || (picked !== 'Custom' && !(ORG_TYPES as readonly string[]).includes(picked))) throw new Error('Pick the organization type (you picked “Other”).');
      out.lead_applicant = { kind: 'Other', name, org_type };
    }
  }
  return out;
}

/** Save our role + lead organization on an opportunity (Overview). */
export async function saveRoleAction(fd: FormData) {
  const id = Number(str(fd, 'id'));
  if (!id) return;
  await run(back(fd, `/leads/${id}`), async () => {
    const res = await data.getLead(id);
    if (!res) throw new Error('This opportunity no longer exists.');
    await data.updateLead(id, readRole(fd, res.lead.lead_type));
  }, 'Role and lead organization saved.');
}

/**
 * New Opportunities → Add to Work: marks the lead Correct, sets the owner, our role and lead organization, and moves it
 * from Identified to Screening. It stays one record (the reference number never changes), so its eligibility work,
 * history and input requests are already attached.
 */
export async function addToWorkAction(fd: FormData) {
  const id = Number(str(fd, 'id'));
  if (!id) return;
  const s = await data.getSession();
  await run(back(fd, '/intake'), async () => {
    const res = await data.getLead(id);
    if (!res) throw new Error('This opportunity no longer exists.');
    if (res.lead.verification !== 'Unverified') throw new Error(`${res.lead.ref_code} is already in Work.`);
    const role = readRole(fd, res.lead.lead_type);
    const ownerIn = str(fd, 'owner');
    const owner = ownerIn === 'me' ? s!.user.id : ownerIn || null;
    await data.updateLead(id, { verification: 'Correct', ...role });
    if (owner) await data.updateLead(id, { assigned_to: owner });
    if (res.lead.stage === 'Identified') await data.updateLead(id, { stage: 'Screening' });
    const note = str(fd, 'note');
    if (note) await data.addComment(id, note);
  }, 'Added to Work.');
}

export async function requestInputAction(fd: FormData) {
  const id = Number(str(fd, 'lead_id'));
  if (!id) return;
  const to = fd.getAll('to').map(v => String(v));
  const due = fd.get('has_due') ? str(fd, 'due_on') || null : null;
  await run(back(fd, `/leads/${id}`), () => req.createInputRequest(id, to, str(fd, 'question'), due), `Request sent to ${to.length} ${to.length === 1 ? 'person' : 'people'}.`);
}

export async function answerInputAction(fd: FormData) {
  const rid = Number(str(fd, 'request_id'));
  if (!rid) return;
  await run(back(fd, '/'), () => req.answerInputRequest(rid, str(fd, 'answer'), str(fd, 'note')), 'Answer sent. It is advice, not a Go approval.');
}

export async function withdrawInputAction(fd: FormData) {
  const rid = Number(str(fd, 'request_id'));
  if (!rid) return;
  await run(back(fd, '/'), () => req.withdrawInputRequest(rid), 'Request withdrawn.');
}

export async function avatarAction(fd: FormData) {
  const kind = str(fd, 'kind') as 'initials' | 'character' | 'photo' | 'skip';
  const value = kind === 'character' ? str(fd, 'character') : kind === 'photo' ? str(fd, 'photo') : null;
  await run(back(fd, '/profile'), () => req.updateAvatar(kind, value || null, str(fd, 'color') || null), kind === 'skip' ? 'You can set a picture later under Profile.' : 'Profile picture saved.');
}
