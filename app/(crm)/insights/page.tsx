// update 12: Insights — four questions, one block each: what came in and was checked, what happened next (results),
// how long each step usually takes against its target, and what is stuck now. Scoped by hierarchy like the Team page;
// a BD Executive sees their own checks and items (plus two team-wide numbers, labelled as such).
import Link from 'next/link';
import { PageHead } from '@/components/ui';
import { PeriodPicker } from '@/components/PeriodPicker';
import { getSession, listAccess, listActivitySince, listLeads, listMembers } from '@/lib/data';
import { nameOf, todayIST } from '@/lib/format';
import { insights, parsePeriod, periodQuery, showDuration, stepTargets } from '@/lib/insights';
import { activeMemberIds } from '@/lib/work';
import { scopeLabel, scopedMembers, sessionTier } from '@/lib/scope';

export const metadata = { title: 'Insights' };
type SP = Promise<Record<string, string | string[] | undefined>>;

function Strip({ steps }: { steps: { label: string; n: number; href?: string }[] }) {
  const max = Math.max(1, ...steps.map(s => s.n));
  return (
    <div className="strip">
      {steps.map(s => (
        <div key={s.label} className="strip-row">
          <span className="strip-l">{s.label}</span>
          <span className="strip-bar"><i style={{ width: `${Math.max(2, Math.round((100 * s.n) / max))}%` }} /></span>
          <span className="strip-n">{s.href ? <Link href={s.href}>{s.n}</Link> : s.n}</span>
        </div>
      ))}
    </div>
  );
}

export default async function InsightsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!session?.isMember) return null;
  const today = todayIST();
  const period = parsePeriod(sp, today);
  const lookback = new Date(period.fromMs - 180 * 864e5).toISOString();
  const [members, leads, activity, access] = await Promise.all([listMembers(), listLeads(), listActivitySince(lookback), listAccess()]);
  const tier = sessionTier(session);
  const me = session.user.id;
  // only people still allowed to sign in (left the company = not shown), within the viewer's scope
  const allowed = activeMemberIds(members, access);
  const people = scopedMembers(session, members).filter(m => allowed.has(m.id) || m.id === session.user.id);
  const targets = stepTargets();
  const r = insights({ leads, activity, ctx: { tier, me, scopeIds: new Set(people.map(p => p.id)) }, period, now: Date.now(), targets, people: people.map(p => p.id) });
  const bdo = tier === 'BDO';
  const pq = periodQuery(period);
  const pct = r.top.cameIn ? Math.round((100 * r.top.checked) / Math.max(r.top.cameIn, r.top.checked)) : null;
  const ageClass = (d: number | null) => (d === null ? '' : d * 24 >= 2 * targets.checkHours ? 'num-bad' : d * 24 > targets.checkHours ? 'num-warn' : '');
  const stuckRows = r.stuck.slice(0, sp.all === '1' ? 200 : 10);

  return (
    <>
      <PageHead title="Insights" tools={<PeriodPicker base="/insights" period={period} today={today} />}>
        {bdo ? 'Your checks and your items.' : 'What came in, what happened to it, and what is stuck.'} <span className="muted">{scopeLabel(session, people.length)}</span>
      </PageHead>

      <div className="kpis">
        <Link className="kpi" href="/intake"><small>Came in{bdo ? ' · whole team' : ''}</small><b>{r.top.cameIn}</b><span>from the crawler{r.top.cameInManual ? ` · +${r.top.cameInManual} added by hand` : ''}</span></Link>
        <Link className="kpi" href="/intake"><small>{bdo ? 'Checked by you' : 'Checked'}</small><b>{r.top.checked}</b><span>{pct !== null && !bdo ? `${pct}% of what came in` : 'in this period'}</span></Link>
        <Link className="kpi" href={bdo ? '/work?owner=mine' : '/work'}><small>{bdo ? 'Added to work by you' : 'Added to work'}</small><b>{r.top.added}</b><span>ready to work on</span></Link>
        <Link className="kpi" href="/intake"><small>Not checked yet{bdo ? ' · whole team' : ''}</small><b className={ageClass(r.top.oldestNotCheckedDays)}>{r.top.notChecked}</b><span>{r.top.oldestNotCheckedDays !== null ? `oldest: ${r.top.oldestNotCheckedDays} days` : 'all checked'}</span></Link>
      </div>

      <div className="two">
        <section className="card" id="stuck" aria-labelledby="stuck-h">
          <header><div><h2 id="stuck-h">Stuck now</h2><p>Items past their step’s target, oldest problem first.</p></div></header>
          {r.stuckNotChecked && !bdo ? <p className="stuck-sum"><Link href="/intake">{r.stuckNotChecked} new opportunities not checked within {showDuration(targets.checkHours)}</Link></p> : null}
          {stuckRows.length ? (
            <div className="tbl-wrap"><table className="tbl stuck-tbl">
              <thead><tr><th scope="col">Item</th><th scope="col">Stuck at</th><th scope="col" className="r">Over by</th><th scope="col">Owner</th></tr></thead>
              <tbody>{stuckRows.map(s => (
                <tr key={s.lead.id + s.at}>
                  <td><Link href={`/leads/${s.lead.id}?tab=${s.tab}`}>{s.lead.title}</Link><span className="sub mono">{s.lead.ref_code}</span></td>
                  <td>{s.at}</td>
                  <td className="r"><span className={s.severe ? 'num-bad' : 'num-warn'}>{s.overDays} {s.overDays === 1 ? 'day' : 'days'}</span></td>
                  <td>{s.ownerLabel || nameOf(members, s.owner) || 'No owner'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="muted">Nothing is stuck. Every item is within its step target.</p>}
          {r.stuck.length > 10 && sp.all !== '1' ? <p><Link href={`/insights?${pq ? pq + '&' : ''}all=1#stuck`}>Show all {r.stuck.length}</Link></p> : null}
        </section>

        <section className="card" aria-labelledby="crawl-h">
          <header><div><h2 id="crawl-h">From crawler to work</h2><p>{period.label}</p></div></header>
          <Strip steps={[{ label: bdo ? 'Came in (team)' : 'Came in', n: r.top.cameIn, href: '/intake' }, { label: bdo ? 'Checked by you' : 'Checked', n: r.top.checked }, { label: bdo ? 'Added by you' : 'Added to work', n: r.top.added }]} />
          <p className="muted" style={{ margin: '6px 0 0' }}>Set aside (not relevant or duplicate): {r.crawler.setAside}</p>
          {!bdo ? (
            <div className="tbl-wrap" style={{ marginTop: 10 }}><table className="tbl">
              <thead><tr><th scope="col">Checked by</th><th scope="col" className="r">Checked</th><th scope="col" className="r">Added to work</th><th scope="col" className="r">Set aside</th></tr></thead>
              <tbody>{r.crawler.byPerson.filter(p => p.checked).sort((a, b) => b.checked - a.checked).map(p => (
                <tr key={p.id}><td>{nameOf(members, p.id)}</td><td className="r">{p.checked}</td><td className="r">{p.added}</td><td className="r">{p.setAside}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p style={{ margin: '8px 0 0' }}>Checked by you: Correct {r.crawler.mine.Correct} · Not relevant {r.crawler.mine.Incorrect} · Duplicate {r.crawler.mine.Duplicate}</p>}
          {r.crawler.oldest.length ? <>
            <h3 className="h" style={{ marginTop: 14 }}>Oldest not checked</h3>
            <ul className="plainlist">{r.crawler.oldest.map(o => <li key={o.id}><Link href={`/leads/${o.id}`}>{o.title}</Link> <span className={ageClass(o.days)}>{o.days} days</span></li>)}</ul>
          </> : null}
          {!r.top.cameIn ? <p className="muted">Nothing came in from the crawler in this period. <Link href="/insights?p=quarter">Try This quarter</Link></p> : null}
        </section>
      </div>

      <div className="two">
        <section className="card" aria-labelledby="res-h">
          <header><div><h2 id="res-h">Results</h2><p>{bdo ? 'Your work items' : 'Work items'} only: what happened after they were added to work.</p></div></header>
          <Strip steps={[
            { label: bdo ? 'Your items added' : 'Added to work', n: r.results.added }, { label: 'Approved (Go)', n: r.results.go },
            { label: 'Submitted', n: r.results.submitted }, { label: 'Won', n: r.results.won }
          ]} />
          <p className="muted" style={{ margin: '6px 0 0' }}>Lost or dropped: {r.results.lost}{r.results.parked ? ` · Parked: ${r.results.parked}` : ''}</p>
        </section>

        <section className="card" aria-labelledby="time-h">
          <header><div><h2 id="time-h">How long each step takes</h2><p>Usual time (the middle value) for steps finished in this period, against the target.</p></div></header>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th scope="col">Step</th><th scope="col" className="r">Usual time</th><th scope="col" className="r">Target</th><th scope="col">Status</th></tr></thead>
            <tbody>{r.timings.map(t => (
              <tr key={t.step}>
                <td>{t.step}<span className="sub muted">{t.hint}{t.who ? ` · ${t.who}` : ''}</span></td>
                <td className="r">{t.usualHours === null ? '—' : showDuration(t.usualHours)}</td>
                <td className="r">{showDuration(t.targetHours)}</td>
                <td>{t.slow === null ? <span className="muted">Too few to tell ({t.n})</span> : t.slow ? <span className="num-warn">Slow</span> : <span className="ontime">On time</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>Targets are draft defaults, to be confirmed.{tier === 'Admin' ? ' Counts include private items.' : ''}</p>
        </section>
      </div>
    </>
  );
}
