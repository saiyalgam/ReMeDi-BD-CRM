// update 12: Team — who is working on what, and who is waiting on whom. Scoped by hierarchy (lib/scope.ts):
// CXO and Admin see everyone, a Manager sees themselves and BD Executives, a BD Executive sees only themselves ("My work").
// Every number comes from rows the viewer can already read, so other people's private items are never counted.
import Link from 'next/link';
import { PageHead, Who } from '@/components/ui';
import { PeriodPicker } from '@/components/PeriodPicker';
import { getSession, lastSeenMap, listAccess, listActivitySince, listLeads, listMembers } from '@/lib/data';
import { listTasks } from '@/lib/data-ext';
import { listInputRequests } from '@/lib/requests';
import { todayIST } from '@/lib/format';
import { parsePeriod, periodQuery, teamRows } from '@/lib/insights';
import { activeMemberIds } from '@/lib/work';
import { scopeLabel, scopedMembers, sessionTier, tierOfMember } from '@/lib/scope';

export const metadata = { title: 'Team' };
type SP = Promise<Record<string, string | string[] | undefined>>;

function lastSeenText(iso: string | undefined, now: number): { text: string; quiet: boolean } {
  if (!iso) return { text: '—', quiet: false };
  const t = Date.parse(iso), days = Math.floor((now - t) / 864e5);
  const time = new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const sameDay = new Date(t + 19800e3).toISOString().slice(0, 10) === new Date(now + 19800e3).toISOString().slice(0, 10);
  return { text: sameDay ? `Today ${time}` : days <= 1 ? 'Yesterday' : `${days} days ago`, quiet: days >= 3 };
}

export default async function TeamPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!session?.isMember) return null;
  const today = todayIST();
  const period = parsePeriod(sp, today);
  const lookback = new Date(period.fromMs - 180 * 864e5).toISOString();
  const [members, leads, activity, requests, tasks, seen, access] = await Promise.all([
    listMembers(), listLeads(), listActivitySince(lookback), listInputRequests(), listTasks(), lastSeenMap(), listAccess()
  ]);
  const tier = sessionTier(session);
  const me = session.user.id;
  // only people still allowed to sign in (left the company = not shown), within the viewer's scope
  const allowed = activeMemberIds(members, access);
  const people = scopedMembers(session, members).filter(m => allowed.has(m.id) || m.id === session.user.id);
  const { rows, noOwner, approvalsWaiting } = teamRows({ people: people.map(p => p.id), leads, activity, requests, tasks, period, today });
  const now = Date.now();
  const byId = new Map(people.map(p => [p.id, p]));
  rows.sort((a, b) => (b.overdue + b.overdueTasks) - (a.overdue + a.overdueTasks) || (b.questions + b.returned) - (a.questions + a.returned)
    || (seen.get(a.id) || '').localeCompare(seen.get(b.id) || ''));
  const pq = periodQuery(period);
  const keep = pq ? '&' + pq : '';
  const bdo = tier === 'BDO';

  return (
    <>
      <PageHead title={bdo ? 'My work' : 'Team'} tools={<PeriodPicker base="/team" period={period} today={today} />}>
        {bdo ? 'This is what your manager sees about you.' : 'Who is working on what, and who is waiting on whom.'} <span className="muted">{scopeLabel(session, people.length)}</span>
      </PageHead>
      <section className="card team" aria-label={bdo ? 'My work' : 'Team'}>
        <div className="tbl-wrap"><table className="tbl team-tbl">
          <thead><tr>
            <th scope="col">Person</th><th scope="col">Last seen</th>
            <th scope="col" className="r" title="New opportunities this person checked first, in the chosen period">Checked</th>
            <th scope="col" className="r">Working on</th><th scope="col" className="r">Overdue</th><th scope="col" className="r">Waiting on them</th>
          </tr></thead>
          <tbody>
            {rows.map(r => {
              const m = byId.get(r.id)!;
              const ls = lastSeenText(seen.get(r.id), now);
              const waiting = r.questions + r.returned;
              const owner = `/work?owner=${r.id}&from=team${keep}`;
              return (
                <tr key={r.id}>
                  <td><Link href={owner} className="plain"><Who name={m.full_name || m.email} m={m} meId={me} mode="full" /></Link> <span className="tiertag">{tierOfMember(m) === 'BDO' ? 'BD Executive' : tierOfMember(m)}</span></td>
                  <td title="Last sign-in"><span className={ls.quiet ? 'quiet' : undefined}>{ls.text}{ls.quiet ? ' · Quiet' : ''}</span>
                    {r.lastAction ? <span className="sub muted">last action {lastSeenText(r.lastAction, now).text.toLowerCase()}</span> : null}</td>
                  <td className="r">{r.checked}</td>
                  <td className="r">{r.workingOn ? <Link href={owner}>{r.workingOn}</Link> : 0}</td>
                  <td className="r">{r.overdue ? <Link className="num-bad" href={`/work?owner=${r.id}&state=overdue&from=team${keep}`}>{r.overdue} overdue</Link> : r.overdueTasks ? null : 0}
                    {r.overdueTasks ? <span className="sub num-warn">{r.overdueTasks} {r.overdueTasks === 1 ? 'task' : 'tasks'} late</span> : null}</td>
                  <td className="r" title={`Questions ${r.questions} · Returned to rework ${r.returned}`}>{waiting ? <Link className="num-warn" href={`/work?owner=${r.id}&state=waiting&from=team${keep}`}>{waiting}</Link> : 0}</td>
                </tr>
              );
            })}
          </tbody>
          {!bdo ? (
            <tfoot>
              <tr><td>No owner</td><td /><td /><td className="r">{noOwner ? <Link href="/work?owner=unassigned">{noOwner}</Link> : 0}</td><td /><td /></tr>
              <tr><td>Approvers</td><td colSpan={4} className="muted">Go / No-go decisions waiting for approval</td><td className="r">{approvalsWaiting ? <Link className="num-warn" href={`/insights${pq ? '?' + pq : ''}#stuck`}>{approvalsWaiting}</Link> : 0}</td></tr>
            </tfoot>
          ) : null}
        </table></div>
        {bdo && rows[0] && !rows[0].workingOn ? <p className="muted" style={{ margin: '12px 0 0' }}>You are not working on anything yet. Pick one from <Link href="/intake">New Opportunities</Link>.</p> : null}
        {!bdo && rows.every(r => !r.questions && !r.returned) && !approvalsWaiting ? <p className="muted" style={{ margin: '12px 0 0' }}>Nothing is waiting on anyone.</p> : null}
        {tier === 'Admin' ? <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>Counts include private items.</p> : null}
      </section>
    </>
  );
}
