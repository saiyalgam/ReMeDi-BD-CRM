import Link from 'next/link';
import { Denied, Due, PageHead, Who } from '@/components/ui';
import { getSession, listActivity, listLeads, listMembers } from '@/lib/data';
import { daysLeft, fmtDateTime } from '@/lib/format';
import { listInputRequests } from '@/lib/requests';
import { tierOf } from '@/lib/types';
import { byDeadline, isOpenWork } from '@/lib/work';

export const metadata = { title: 'Team board' };

export default async function TeamBoard() {
  const session = await getSession();
  if (!session?.isMember || tierOf(session.orgRole, session.user.role === 'admin') === 'BDO') {
    return <Denied>The Team board is available to CXOs, Managers and Admins.</Denied>;
  }

  const [leads, members, requests, activity] = await Promise.all([listLeads(), listMembers(), listInputRequests(), listActivity()]);
  const visible = new Set(leads.map(lead => lead.id));
  const open = leads.filter(isOpenWork).sort(byDeadline);
  const last = new Map<string, string>();
  for (const row of activity) {
    if (row.actor && visible.has(row.lead_id) && !last.has(row.actor)) last.set(row.actor, row.created_at);
  }
  const pending = new Map<string, number>();
  for (const request of requests) {
    if (!visible.has(request.lead_id)) continue;
    for (const recipient of request.recipients) {
      if (recipient.status === 'Pending') pending.set(recipient.user_id, (pending.get(recipient.user_id) ?? 0) + 1);
    }
  }
  const rows = members.map(member => ({
    member,
    owned: open.filter(lead => lead.assigned_to === member.id)
  })).sort((a, b) => b.owned.length - a.owned.length);

  return (
    <>
      <PageHead title="Team board" actions={<Link className="btn" href="/activity">Team activity</Link>}>Open work, overdue deadlines and input requests by person.</PageHead>
      <section className="card" aria-label="Team workload">
        <div className="tbl-wrap"><table className="tbl work-rows">
          <thead><tr><th scope="col">Person</th><th scope="col">Tier</th><th scope="col" className="r">Open items</th><th scope="col" className="r">Overdue</th><th scope="col">Next deadline</th><th scope="col" className="r">Pending input requests</th><th scope="col">Last activity</th></tr></thead>
          <tbody>{rows.map(({ member, owned }) => {
            const overdue = owned.filter(lead => (daysLeft(lead.deadline) ?? 0) < 0).length;
            const upcoming = owned.find(lead => lead.deadline && (daysLeft(lead.deadline) ?? -1) >= 0);
            const latest = last.get(member.id);
            return <tr key={member.id}>
              <td><Who name={member.full_name || member.email} m={member} meId={session.user.id} /></td>
              <td>{tierOf(member.org_role, member.role === 'admin')}</td>
              <td className="r">{owned.length}</td>
              <td className="r">{overdue}</td>
              <td>{upcoming ? <Link href={'/leads/' + upcoming.id}><Due deadline={upcoming.deadline} /></Link> : '—'}</td>
              <td className="r">{pending.get(member.id) ?? 0}</td>
              <td>{latest ? fmtDateTime(latest) + ' IST' : '—'}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </section>
    </>
  );
}
