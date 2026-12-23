// update 13: one log of credits spent on Firecrawl and DaanVeda. Never stores a key or a contact detail.
import { isDemo } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { supabaseAdmin } from './supabase/admin';
import { check } from './data';
import type { ApiUsage } from './types';

export async function logUsage(row: Omit<ApiUsage, 'id' | 'created_at'>): Promise<void> {
  if (isDemo()) {
    const st = demo();
    (st.usage ||= []).push({ ...row, id: nextSeq(st), created_at: new Date().toISOString() });
    saveDemo(st); return;
  }
  check(await supabaseAdmin().from('api_usage').insert(row).select('id'));
}

/** Callers check permission first. */
export async function usageSince(provider: ApiUsage['provider'], fromISO: string): Promise<ApiUsage[]> {
  if (isDemo()) return (demo().usage || []).filter(u => u.provider === provider && u.created_at >= fromISO).reverse();
  const out: ApiUsage[] = [];
  for (let from = 0; ; from += 1000) {
    const part = check(await supabaseAdmin().from('api_usage').select('*').eq('provider', provider).gte('created_at', fromISO).order('id', { ascending: false }).range(from, from + 999)) as ApiUsage[];
    out.push(...part.map(u => ({ ...u, credits: Number(u.credits) })));
    if (part.length < 1000) return out;
  }
}

/** Midnight / first of the month in India, as UTC ISO. */
export function dayStartIST(now = new Date()): string {
  const d = new Date(now.getTime() + 330 * 6e4).toISOString().slice(0, 10);
  return new Date(d + 'T00:00:00+05:30').toISOString();
}
export function monthStartIST(now = new Date()): string {
  const m = new Date(now.getTime() + 330 * 6e4).toISOString().slice(0, 7);
  return new Date(m + '-01T00:00:00+05:30').toISOString();
}
export const sumCredits = (rows: ApiUsage[]): number => Math.round(rows.reduce((n, u) => n + Number(u.credits), 0) * 100) / 100;
