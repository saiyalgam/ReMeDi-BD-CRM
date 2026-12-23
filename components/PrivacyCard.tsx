// update 11: who sees this item. Team (everyone with access to the CRM) or Private (owner, creator, invited people, admins).
import { inviteAction, uninviteAction, visibilityAction } from '@/app/v11-actions';
import { Icon, Who } from '@/components/ui';
import { nameOf } from '@/lib/format';
import type { Lead, LeadViewer, Member } from '@/lib/types';

export function PrivacyCard({ lead, viewers, members, meId, canManage, ret }: { lead: Lead; viewers: LeadViewer[]; members: Member[]; meId: string; canManage: boolean; ret: string }) {
  const priv = lead.visibility === 'Private';
  const invited = new Set(viewers.map(v => v.user_id));
  const candidates = members.filter(m => m.id !== meId && m.id !== lead.assigned_to && m.id !== lead.created_by && !invited.has(m.id) && m.role !== 'admin');
  return (
    <section className="card privacy" aria-labelledby="priv-h" data-tour="privacy">
      <header><div><h2 id="priv-h"><Icon name={priv ? 'lock' : 'users'} />{priv ? 'Private item' : 'Visible to the team'}</h2>
        <p>{priv ? 'Only the owner, the creator, the people below and admins can see it, its discussion and its files. CXOs and Managers do not see it unless invited.' : 'Everyone in the CRM can see this item and its discussion.'}</p></div></header>
      {priv ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="inline" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="chip"><Who name={nameOf(members, lead.created_by) || 'Creator'} m={members.find(m => m.id === lead.created_by)} meId={meId} /> created it</span>
            {lead.assigned_to ? <span className="chip"><Who name={nameOf(members, lead.assigned_to)} m={members.find(m => m.id === lead.assigned_to)} meId={meId} /> owns it</span> : null}
            {viewers.map(v => (
              <span key={v.user_id} className="chip"><Who name={nameOf(members, v.user_id)} m={members.find(m => m.id === v.user_id)} meId={meId} />
                {canManage ? <form action={uninviteAction} style={{ display: 'inline' }}><input type="hidden" name="id" value={lead.id} /><input type="hidden" name="user" value={v.user_id} /><input type="hidden" name="return" value={ret} /><button className="btn-link" type="submit" aria-label={`Remove ${nameOf(members, v.user_id)}`}>×</button></form> : null}
              </span>
            ))}
          </div>
          {canManage && candidates.length ? (
            <details className="reqform">
              <summary className="btn btn-sm"><Icon name="plus" />Invite people</summary>
              <form action={inviteAction} className="reqform-body">
                <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="return" value={ret} />
                <fieldset className="pickpeople"><legend>Who may see this item?</legend>
                  {candidates.map(m => <label key={m.id} className="pick"><input type="checkbox" name="user" value={m.id} /><Who name={m.full_name || m.email} m={m} /><span className="muted">{m.org_role || ''}</span></label>)}
                </fieldset>
                <div><button className="btn btn-primary" type="submit">Invite</button></div>
              </form>
            </details>
          ) : null}
        </div>
      ) : null}
      {canManage ? (
        <form action={visibilityAction} className="inline">
          <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="return" value={ret} />
          <input type="hidden" name="visibility" value={priv ? 'Team' : 'Private'} />
          <button className="btn btn-sm" type="submit">{priv ? 'Share with the team' : 'Make private'}</button>
          <span className="hint-text">{priv ? 'History and discussion are kept.' : 'Only you, the owner, people you invite and admins will see it.'}</span>
        </form>
      ) : <p className="hint-text" style={{ margin: 0 }}>Only the owner, the creator or an admin can change this.</p>}
    </section>
  );
}
