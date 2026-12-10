// update 11: make an item private or share it with the team, and invite people to a private item (web app).
// Supabase: row-level security and the leads_guard_v11 trigger enforce who may do this. Demo: the same rules here.
import { isDemo } from './env';
import { demo, saveDemo } from './demo';
import { check, demoLinkedRows, NotAllowed, requireMember } from './data';
import { supabaseServer } from './supabase/server';
import { canManagePrivacy, demoInvite } from './privacy';
import type { LeadViewer, Visibility } from './types';

const missing = (e: { message: string } | null) => !!e && /does not exist|schema cache|column/i.test(e.message);

export async function listViewers(leadId: number): Promise<LeadViewer[]> {
  if (isDemo()) return demoLinkedRows((demo().viewers || []).filter(v => v.lead_id === leadId));
  const sb = await supabaseServer();
  const { data, error } = await sb.from('lead_viewers').select('*').eq('lead_id', leadId);
  if (error) return [];
  return data as LeadViewer[];
}

export async function setVisibility(leadId: number, vis: Visibility): Promise<void> {
  const s = await requireMember();
  if (vis !== 'Team' && vis !== 'Private') throw new NotAllowed('Pick Team or Private.');
  if (isDemo()) {
    const st = demo(); const l = st.leads.find(x => x.id === leadId);
    if (!l) throw new NotAllowed('This item no longer exists.');
    if (!canManagePrivacy(l, s.user.id, s.user.role === 'admin')) throw new NotAllowed('Only the owner, the creator or an admin can change who sees this item.');
    if ((l.visibility || 'Team') === vis) return;
    l.visibility = vis; l.updated_at = new Date().toISOString();
    st.activity.push({ id: st.activity.length + 1, lead_id: leadId, actor: s.user.id, action: 'updated', detail: vis === 'Private' ? 'Made private' : 'Shared with the team', created_at: l.updated_at });
    saveDemo(st);
    return;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.from('leads').update({ visibility: vis }).eq('id', leadId).select('id');
  if (missing(error)) throw new NotAllowed('Private items need supabase/update-11.sql. Ask an admin to run it.');
  if (error) throw new NotAllowed(/owner, the creator or an admin/.test(error.message) ? 'Only the owner, the creator or an admin can change who sees this item.' : error.message);
  if (!data?.length) throw new NotAllowed('This item no longer exists, or you cannot change it.');
}

export async function invite(leadId: number, userIds: string[]): Promise<void> {
  const s = await requireMember();
  const people = [...new Set(userIds.filter(Boolean))].filter(u => u !== s.user.id);
  if (!people.length) throw new NotAllowed('Pick at least one person.');
  if (isDemo()) {
    const l = demo().leads.find(x => x.id === leadId);
    if (!l) throw new NotAllowed('This item no longer exists.');
    if (!canManagePrivacy(l, s.user.id, s.user.role === 'admin')) throw new NotAllowed('Only the owner, the creator or an admin can invite people.');
    demoInvite(leadId, people, s.user.id);
    return;
  }
  const sb = await supabaseServer();
  const { error } = await sb.from('lead_viewers').upsert(people.map(u => ({ lead_id: leadId, user_id: u, added_by: s.user.id })), { onConflict: 'lead_id,user_id', ignoreDuplicates: true });
  if (error) throw new NotAllowed(/row-level security/.test(error.message) ? 'Only the owner, the creator or an admin can invite people.' : error.message);
}

export async function uninvite(leadId: number, userId: string): Promise<void> {
  const s = await requireMember();
  if (isDemo()) {
    const st = demo(); const l = st.leads.find(x => x.id === leadId);
    if (!l || !canManagePrivacy(l, s.user.id, s.user.role === 'admin')) throw new NotAllowed('Only the owner, the creator or an admin can remove people.');
    const before = (st.viewers || []).length;
    st.viewers = (st.viewers || []).filter(v => !(v.lead_id === leadId && v.user_id === userId));
    if (st.viewers.length !== before) {
      const who = st.members.find(m => m.id === userId);
      st.activity.push({ id: st.activity.length + 1, lead_id: leadId, actor: s.user.id, action: 'updated', detail: `Removed ${who?.full_name || who?.email || 'someone'} from this private item`, created_at: new Date().toISOString() });
    }
    saveDemo(st);
    return;
  }
  const sb = await supabaseServer();
  check(await sb.from('lead_viewers').delete().eq('lead_id', leadId).eq('user_id', userId).select('lead_id'));
}
