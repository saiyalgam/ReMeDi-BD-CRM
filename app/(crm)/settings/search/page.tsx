import Link from 'next/link';
import { pagesAddAction, searchRunAction, termAddAction, termToggleAction } from '@/app/v13-actions';
import { PayButton } from '@/components/PayButton';
import { TickAll } from '@/components/TickAll';
import { Badge, Denied, Empty, Notes, PageHead } from '@/components/ui';
import { getSession, listMembers } from '@/lib/data';
import { searchOverview } from '@/lib/crawl';
import { credits } from '@/lib/funders';
import { monthStartIST, usageSince } from '@/lib/api-usage';
import { ago, fmtDate, fmtDateTime, nameOf } from '@/lib/format';
import type { PageStatus } from '@/lib/types';

export const metadata = { title: 'Daily search & credits' };
export const maxDuration = 60;
type SP = Promise<Record<string, string | string[] | undefined>>;
const SHOW: Record<PageStatus, string> = { Skipped: 'Left out', Waiting: 'Waiting', Added: 'Added', Failed: 'Could not read' };

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const session = await getSession();
  if (session?.user.role !== 'admin') return <Denied>Only an admin can see the daily search and credits.</Denied>;
  const show: PageStatus = (Object.keys(SHOW) as PageStatus[]).includes(sp.show as PageStatus) ? sp.show as PageStatus : 'Skipped';
  const [o, dv, members] = await Promise.all([searchOverview(show), credits(), listMembers()]);
  const spend = dv.ready ? await usageSince('daanveda', monthStartIST()).catch(() => []) : [];
  const today = o.keys.reduce((n, k) => n + k.allowance, 0); const spent = o.keys.reduce((n, k) => n + k.spentToday, 0);
  return (
    <>
      <PageHead eyebrow="Settings" title="Daily search & credits" crumbs={[{ href: '/settings', label: 'Settings' }]}
        actions={o.installed && o.configured ? <form action={searchRunAction}><PayButton primary busy="Searching, up to a minute…">Run now</PayButton></form> : undefined}>
        Every morning the CRM searches the web, reads the pages that look right, and puts open calls in New Opportunities.
      </PageHead>
      <Notes sp={sp} />
      {!o.installed ? <div className="note warn"><span>Run <span className="mono-sm">supabase/update-13.sql</span> in Supabase first.</span></div>
        : !o.configured ? <div className="note warn"><span>Firecrawl is not set up here. Add <span className="mono-sm">FIRECRAWL_API_KEYS</span> in Vercel, then redeploy.</span></div> : null}
      {o.keys.length ? (
        <section className="tbl-card">
          <header className="cardhead"><h2>Firecrawl keys</h2><p className="muted">{spent} credits used today, {today} still planned. Each key’s credits are spread until its own refresh date.</p></header>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Key</th><th className="r">Credits left</th><th>Refreshes</th><th className="r">Used today</th><th className="r">Still planned today</th><th>Status</th></tr></thead>
            <tbody>{o.keys.map(k => (
              <tr key={k.slot}><td>Key {k.slot} <span className="muted">({k.hint})</span></td><td className="r num">{k.remaining} of {k.plan}</td><td>{k.resetsAt ? fmtDate(k.resetsAt) : 'Not known'}</td><td className="r num">{k.spentToday}</td><td className="r num">{k.allowance}</td>
                <td>{!k.ok ? <Badge tone="bad">Not accepted</Badge> : k.remaining <= 25 ? <Badge tone="warn">Nearly empty</Badge> : <Badge tone="ok">Working</Badge>}{k.note ? <div className="sub">{k.note}</div> : null}</td></tr>))}</tbody>
          </table></div>
        </section>
      ) : null}
      {o.installed ? <>
        <section className="tbl-card">
          <header className="cardhead"><h2>Pages found</h2><p className="muted">Check “Left out” now and then: nothing is dropped without a reason here.</p></header>
          <nav className="qtabs" aria-label="Which pages">{(Object.keys(SHOW) as PageStatus[]).map(s => <Link key={s} className="qtab" href={`/settings/search?show=${s}`} aria-current={show === s ? 'page' : undefined}>{SHOW[s]}{s === 'Waiting' ? <span className="n">{o.waiting}</span> : null}</Link>)}</nav>
          {show !== 'Added' && o.pages.length ? <form action={pagesAddAction} id="addpages" className="inline tickbar"><input type="hidden" name="show" value={show} /><TickAll form="addpages" /><PayButton busy="Adding…">Add ticked pages</PayButton><span className="hint-text">They go in unread, so someone has to check each one.</span></form> : null}
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr>{show !== 'Added' ? <th><span className="sr-only">Tick</span></th> : null}<th>Page</th><th>Why</th><th>Found</th></tr></thead>
            <tbody>{o.pages.map(p => (
              <tr key={p.url_key}>{show !== 'Added' ? <td style={{ width: 44 }}>{p.reason !== 'Already in the CRM' ? <input type="checkbox" name="key" value={p.url_key} form="addpages" className="tick" aria-label={`Tick ${p.title || p.url}`} /> : null}</td> : null}<td className="t" style={{ minWidth: 260 }}><a href={p.url} target="_blank" rel="noreferrer">{p.title || p.url}</a><div className="sub">{p.url_key.split('/')[0]}</div></td><td>{p.reason || 'To be read'}</td><td>{ago(p.found_at)}</td></tr>))}</tbody>
          </table></div>
          {!o.pages.length ? <Empty title="Nothing here yet" /> : <div className="tbl-foot"><span>Latest {o.pages.length}</span></div>}
        </section>
        <div className="two">
          <section className="card">
            <header><h2>Searches</h2><p>{o.terms.filter(t => t.active).length} on</p></header>
            <form action={termAddAction} className="inline termadd"><label className="sr-only" htmlFor="newterm">New search</label><input id="newterm" type="text" name="query" maxLength={200} required placeholder="telemedicine tender Odisha" /><button className="btn">Add</button></form>
            <ul className="plainlist terms">{o.terms.map(t => (
              <li key={t.id}><div><span className={t.active ? undefined : 'muted'}>{t.query}</span><div className="muted">{t.last_run_at ? `Ran ${ago(t.last_run_at)}, ${t.last_new} new pages` : 'Not run yet'}</div></div>
                <form action={termToggleAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="active" value={t.active ? '0' : '1'} /><button className="btn btn-sm" aria-label={`${t.active ? 'Turn off' : 'Turn on'}: ${t.query}`}>{t.active ? 'Turn off' : 'Turn on'}</button></form></li>))}</ul>
          </section>
          <div className="stack">
            <section className="card">
              <header><h2>Last runs</h2></header>
              {o.runs.length ? <ul className="plainlist">{o.runs.map(r => <li key={r.id}><b>{fmtDateTime(r.started_at)}</b>{r.trigger === 'manual' ? ' (by hand)' : ''}<div>{r.finished_at ? `${r.searches} searches, ${r.pages_read} pages read, ${r.added} added, ${Number(r.credits)} credits` : 'Running'}</div>{r.note ? <div className="muted">{r.note}</div> : null}</li>)}</ul> : <p className="muted">No run yet.</p>}
            </section>
            <section className="card">
              <header><h2>DaanVeda this month</h2><p>{dv.used} of {dv.cap} credits</p></header>
              {spend.length ? <ul className="plainlist">{spend.slice(0, 12).map(u => <li key={u.id}><b>{u.what}</b> · {u.credits} credit{u.credits === 1 ? '' : 's'}{u.ok ? '' : ' (no answer)'}<div className="muted">{[u.detail, nameOf(members, u.user_id), fmtDateTime(u.created_at)].filter(Boolean).join(' · ')}</div></li>)}</ul> : <p className="muted">{dv.ready ? 'Nothing used yet.' : 'Not set up here.'}</p>}
            </section>
          </div>
        </div>
      </> : null}
    </>
  );
}
