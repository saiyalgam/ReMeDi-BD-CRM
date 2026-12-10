// update 11: private items. In Supabase, row-level security (supabase/update-11.sql) hides private items from the
// web app. Two paths do not go through row-level security and use these checks instead: the API (server key, after
// the personal-token check) and demo mode (a local JSON file). Same rule everywhere:
// a private item is visible to its owner, its creator, the people invited to it, and admins. Nobody else.
import { isDemo } from './env';
import { demo, saveDemo } from './demo';
import { supabaseAdmin } from './supabase/admin';
import { NotFound, type Actor } from './actor';
import type { Lead, LeadViewer } from './types';

type LeadLike = Pick<Lead, 'id' | 'assigned_to'> & { visibility?: string | null; created_by?: string | null };

export function leadVisible(l: LeadLike, userId: string, isAdmin: boolean, viewers: Pick<LeadViewer, 'lead_id' | 'user_id'>[]): boolean {
  if ((l.visibility || 'Team') !== 'Private') return true;
  return isAdmin || l.assigned_to === userId || l.created_by === userId || viewers.some(v => v.lead_id === l.id && v.user_id === userId);
}

/** Only these people may switch an item between Team and Private, or invite people to it. */
export function canManagePrivacy(l: LeadLike, userId: string, isAdmin: boolean): boolean {
  return isAdmin || l.assigned_to === userId || l.created_by === userId;
}

const needsCodeCheck = (a: Pick<Actor, 'via'>) => isDemo() || a.via === 'api';

async function viewersFor(leadIds: number[] | null): Promise<Pick<LeadViewer, 'lead_id' | 'user_id'>[]> {
  if (isDemo()) return demo().viewers || [];
  let q = supabaseAdmin().from('lead_viewers').select('lead_id,user_id');
  if (leadIds) q = q.in('lead_id', leadIds.length ? leadIds : [-1]);
  const { data, error } = await q;
  if (error) return []; // update-11.sql not installed yet: no private items exist either
  return data as Pick<LeadViewer, 'lead_id' | 'user_id'>[];
}

/** Drop the private items this person may not see (API and demo; on the web, row-level security already did it). */
export async function filterVisible<T extends LeadLike>(a: Pick<Actor, 'via' | 'userId' | 'isAdmin'>, leads: T[]): Promise<T[]> {
  if (!needsCodeCheck(a)) return leads;
  const priv = leads.filter(l => l.visibility === 'Private');
  if (!priv.length) return leads;
  const viewers = await viewersFor(priv.map(l => l.id));
  return leads.filter(l => leadVisible(l, a.userId, a.isAdmin, viewers));
}

/** Of these item ids, the ones this person may see (API and demo; the web relies on row-level security). */
export async function visibleIds(a: Pick<Actor, 'via' | 'userId' | 'isAdmin'>, ids: number[]): Promise<Set<number>> {
  const uniq = [...new Set(ids)];
  if (!needsCodeCheck(a) || !uniq.length) return new Set(uniq);
  const rows = isDemo()
    ? demo().leads.filter(l => uniq.includes(l.id))
    : (((await supabaseAdmin().from('leads').select('id,assigned_to,visibility,created_by').in('id', uniq)).data || []) as LeadLike[]);
  const viewers = await viewersFor(uniq);
  return new Set(rows.filter(l => leadVisible(l, a.userId, a.isAdmin, viewers)).map(l => l.id));
}

/** Throws "not found" (never "forbidden", so a private item's existence does not leak). */
export async function assertCanSeeLead(a: Pick<Actor, 'via' | 'userId' | 'isAdmin'>, leadId: number): Promise<void> {
  if (!needsCodeCheck(a)) return;
  const l = isDemo()
    ? demo().leads.find(x => x.id === leadId)
    : ((await supabaseAdmin().from('leads').select('id,assigned_to,visibility,created_by').eq('id', leadId).maybeSingle()).data as LeadLike | null);
  if (!l || !leadVisible(l, a.userId, a.isAdmin, await viewersFor([leadId]))) throw new NotFound('Opportunity not found.');
}

// ---------------- demo-mode writes (Supabase uses the lead_viewers table directly) ----------------
export function demoInvite(leadId: number, userIds: string[], by: string): void {
  const st = demo();
  st.viewers = st.viewers || [];
  const now = new Date().toISOString();
  for (const u of userIds) {
    if (st.viewers.some(v => v.lead_id === leadId && v.user_id === u)) continue;
    st.viewers.push({ lead_id: leadId, user_id: u, added_by: by, created_at: now });
    const who = st.members.find(m => m.id === u);
    st.activity.push({ id: st.activity.length + 1, lead_id: leadId, actor: by, action: 'updated', detail: `Invited ${who?.full_name || who?.email || 'someone'} to this private item`, created_at: now });
  }
  saveDemo(st);
}
