// update 12: hierarchy scope for Team and Insights. The same rule runs in SQL (supabase/update-12.sql, in_my_scope()).
//   Admin, CXO -> everyone
//   Manager    -> themselves and BD Executives (not other Managers, CXOs or Admins)
//   BDO        -> themselves only
// The tier always comes from the server session, never from the URL or the browser.
// Item visibility (private items) is NOT decided here: it stays with row-level security / demoVisible, so every number
// is computed only from rows the viewer can already read.
import { tierOf, type Member, type Session, type Tier } from './types';

export const tierOfMember = (m: Pick<Member, 'org_role' | 'role'>): Tier => tierOf(m.org_role, m.role === 'admin');
export const sessionTier = (s: Session): Tier => tierOf(s.orgRole, s.user.role === 'admin');

export function inScope(viewer: Session, member: Pick<Member, 'id' | 'org_role' | 'role'>): boolean {
  const t = sessionTier(viewer);
  if (t === 'Admin' || t === 'CXO') return true;
  if (member.id === viewer.user.id) return true;
  if (t === 'Manager') return tierOfMember(member) === 'BDO';
  return false;
}

export function scopedMembers<M extends Pick<Member, 'id' | 'org_role' | 'role'>>(viewer: Session, members: M[]): M[] {
  return members.filter(m => inScope(viewer, m));
}

export function scopeLabel(viewer: Session, count: number): string {
  const t = sessionTier(viewer);
  if (t === 'Admin' || t === 'CXO') return `Showing: everyone (${count})`;
  if (t === 'Manager') return 'Showing: you and BD Executives';
  return 'Showing: you';
}
