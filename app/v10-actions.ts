'use server';
// update 10 server actions: chat, files, personal API tokens. Each checks permissions in lib/ (and RLS in the database).
import { revalidatePath } from 'next/cache';
import { webActor } from '@/lib/actor';
import { changeMessage, listMessages, postMessage } from '@/lib/chat';
import { completeUpload, deleteFile, prepareUpload } from '@/lib/files';
import { createToken, revokeToken } from '@/lib/tokens';
import type { LeadMessage } from '@/lib/types';

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---- chat (called from the chat panel; it polls every few seconds while open) ----
export async function chatPollAction(leadId: number, afterId: number): Promise<Result<LeadMessage[]>> {
  try { return { ok: true, data: await listMessages(await webActor(), Number(leadId), Number(afterId) || 0) }; } catch (e) { return { ok: false, error: msg(e) }; }
}
export async function chatPostAction(leadId: number, body: string, replyTo: number | null, fileId: number | null = null): Promise<Result<LeadMessage>> {
  try {
    const a = await webActor();
    const m = await postMessage(a, Number(leadId), String(body), replyTo ? Number(replyTo) : null, fileId ? Number(fileId) : null);
    return { ok: true, data: (await listMessages(a, Number(leadId), m.id - 1, 5)).find(x => x.id === m.id) || m };
  } catch (e) { return { ok: false, error: msg(e) }; }
}
export async function chatChangeAction(id: number, op: 'edit' | 'delete', body: string): Promise<Result> {
  try { await changeMessage(await webActor(), Number(id), op === 'delete' ? 'delete' : 'edit', String(body || '')); return { ok: true }; } catch (e) { return { ok: false, error: msg(e) }; }
}

// ---- files ----
export async function filePrepareAction(leadId: number, meta: { name: string; size: number; mime: string; restricted: boolean; note: string }) {
  try {
    const t = await prepareUpload(await webActor(), Number(leadId), meta);
    return { ok: true as const, id: t.file.id, url: t.upload_url, headers: t.headers };
  } catch (e) { return { ok: false as const, error: msg(e) }; }
}
export async function fileCompleteAction(id: number, leadId: number): Promise<Result> {
  try { await completeUpload(await webActor(), Number(id)); revalidatePath(`/leads/${leadId}`); return { ok: true }; } catch (e) { return { ok: false, error: msg(e) }; }
}
export async function fileDeleteAction(id: number, leadId: number): Promise<Result> {
  try { await deleteFile(await webActor(), Number(id)); revalidatePath(`/leads/${leadId}`); return { ok: true }; } catch (e) { return { ok: false, error: msg(e) }; }
}

// ---- API tokens: the token is returned once and never stored in plain text ----
export async function tokenCreateAction(_prev: unknown, fd: FormData): Promise<{ ok: boolean; token?: string; name?: string; error?: string }> {
  try {
    const r = await createToken(String(fd.get('name') || ''), fd.getAll('scopes').map(String), Number(fd.get('days')) || 30);
    revalidatePath('/profile');
    return { ok: true, token: r.token, name: r.row.name };
  } catch (e) { return { ok: false, error: msg(e) }; }
}
export async function tokenRevokeAction(fd: FormData): Promise<void> {
  await revokeToken(Number(fd.get('id')));
  revalidatePath('/profile');
}
