'use server';
// update 11 server actions: private items (Team / Private, invite, remove). Rules live in lib/sharing.ts and the database.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as share from '@/lib/sharing';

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

export async function visibilityAction(fd: FormData) {
  const id = Number(str(fd, 'id'));
  const vis = str(fd, 'visibility') === 'Private' ? 'Private' : 'Team';
  // Making it private can hide it from the page you are on only if you are not owner/creator/admin, which the rule forbids.
  await run(back(fd, `/leads/${id}`), () => share.setVisibility(id, vis), vis === 'Private' ? 'Now private: only the owner, the creator, invited people and admins see it.' : 'Shared with the team.');
}
export async function inviteAction(fd: FormData) {
  const id = Number(str(fd, 'id'));
  await run(back(fd, `/leads/${id}`), () => share.invite(id, fd.getAll('user').map(String)), 'Invited. They can now see this item.');
}
export async function uninviteAction(fd: FormData) {
  const id = Number(str(fd, 'id'));
  await run(back(fd, `/leads/${id}`), () => share.uninvite(id, str(fd, 'user')), 'Removed.');
}
