import Link from 'next/link';
import { notFound } from 'next/navigation';
import { funderAddAction, funderBriefAction, funderEmailAction, funderPeopleAction } from '@/app/v13-actions';
import { PayButton } from '@/components/PayButton';
import { Denied, Notes, PageHead } from '@/components/ui';
import { getSession, listLeads } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import { CIN, credits, funderUid, keptBrief, keptPeople } from '@/lib/funders';
import { isHealth, listOf, rupees, splitByYear, stateName } from '@/lib/funders-calc';
import { can } from '@/lib/perm';

export const metadata = { title: 'Funder brief' };
export const maxDuration = 60;
type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function FunderPage({ params, searchParams }: { params: Promise<{ cin: string }>; searchParams: SP }) {
  const [{ cin }, sp, session] = await Promise.all([params, searchParams, getSession()]);
  if (!CIN.test(cin)) notFound();
  if (!can(session, 'opp.create')) return <Denied>Your role cannot see funder data.</Denied>;
  const [c, brief, people, leads] = await Promise.all([credits(), keptBrief(cin).catch(() => null), keptPeople(cin).catch(() => null), listLeads()]);
  const crumbs = [{ href: '/intake', label: 'New Opportunities' }, { href: '/funders', label: 'Find funders' }];
  const hidden = <input type="hidden" name="cin" value={cin} />;
  if (!brief) return (
    <>
      <PageHead eyebrow="Funder" title="Funder brief" crumbs={crumbs}>CIN {cin}</PageHead>
      <Notes sp={sp} />
      <section className="card">
        <p style={{ marginTop: 0 }}>Get this company’s CSR spend, how much went to health, its projects and its partners.</p>
        <form action={funderBriefAction}>{hidden}<PayButton primary busy="Getting the brief…" disabled={!c.ready}>Get brief · up to 2.5 credits</PayButton></form>
        <p className="hint-text" style={{ margin: '10px 0 0' }}>{c.used} of {c.cap} team credits used this month. The brief is kept for 30 days for everyone.</p>
      </section>
    </>
  );
  const { company: co, projects, partial } = brief.data;
  const years = splitByYear(projects); const y = years[0];
  const lead = leads.find(l => l.uid === funderUid(cin));
  const health = projects.filter(p => isHealth(p.sector)).sort((a, b) => Number(b.amount_spent || 0) - Number(a.amount_spent || 0));
  const partners = listOf(co.implementation_partner);
  return (
    <>
      <PageHead eyebrow="Funder" title={co.company_name} crumbs={crumbs}
        actions={lead ? <Link className="btn btn-primary" href={`/leads/${lead.id}`}>Open {lead.ref_code || 'in the CRM'}</Link> : <form action={funderAddAction}>{hidden}<PayButton primary busy="Adding…">Add for review</PayButton></form>}>
        {[co.industry, co.hq_city, `CIN ${cin}`].filter(Boolean).join(' · ')}
      </PageHead>
      <Notes sp={sp} />
      <div className="facts card funderfacts">
        <div><dt>CSR spend {co.last_csr_done_year}</dt><dd className="bignum">{rupees(co.last_csr_spent)}</dd></div>
        <div><dt>Yearly average</dt><dd className="bignum">{rupees(co.average_csr_amount_spent)}</dd></div>
        <div><dt>Health projects {y?.year}</dt><dd className="bignum">{y ? rupees(y.health) : 'Not given'}{y && y.total ? <span className="sub">{Math.round((y.health / y.total) * 100)}% of the {rupees(y.total)} listed by project</span> : null}</dd></div>
      </div>
      {partial ? <div className="note warn"><span>Not every project was returned, so the health figure may be higher than shown.</span></div> : null}
      <div className="two">
        <section className="card">
          <header><h2>Where the money went{y ? `, ${y.year}` : ''}</h2></header>
          {y ? <div className="strip">{y.sectors.slice(0, 7).map(s => (
            <div key={s.name} className="strip-row funder"><span>{s.name}</span><div className="strip-bar"><i style={{ width: `${y.total ? Math.max(1, (s.spent / y.total) * 100) : 0}%`, ...(s.health ? {} : { background: 'var(--second)' }) }} /></div><span className="strip-n">{rupees(s.spent)}</span></div>
          ))}</div> : <p className="muted">DaanVeda lists no projects for this company.</p>}
          {years[1] ? <p className="hint-text">{years[1].year}: {rupees(years[1].health)} on health of {rupees(years[1].total)} listed.</p> : null}
        </section>
        <section className="card">
          <header><h2>Biggest health projects</h2></header>
          {health.length ? <ul className="plainlist">{health.slice(0, 6).map((p, i) => <li key={i}><b>{p.csr_project_name || 'Name not given'}</b><div className="muted">{[rupees(p.amount_spent), p.state && stateName(p.state), p.financial_year].filter(Boolean).join(' · ')}</div></li>)}</ul> : <p className="muted">No health projects in the last two years on record.</p>}
        </section>
        <section className="card">
          <header><h2>People who run CSR</h2></header>
          {!people ? <form action={funderPeopleAction}>{hidden}<PayButton busy="Looking…" disabled={!c.ready}>Find people · 0.5 credit</PayButton></form>
            : people.data.length ? <ul className="plainlist">{people.data.map((p, i) => (
              <li key={i} className="personrow"><div><b>{p.full_name}</b><div className="muted">{[p.title, p.location].filter(Boolean).join(' · ')}</div>{p.linkedin_url ? <a href={p.linkedin_url} target="_blank" rel="noreferrer">LinkedIn ↗</a> : null}</div>
                {can(session, 'outreach.edit') ? <form action={funderEmailAction}>{hidden}<input type="hidden" name="index" value={i} /><PayButton busy="Looking…" disabled={!c.ready}>Get work email · 1 credit</PayButton></form> : null}</li>))}</ul>
              : <p className="muted">DaanVeda found nobody with a CSR title here.</p>}
          <p className="hint-text">An email is saved in People &amp; PoCs. Nothing is charged if none is found.</p>
        </section>
        <section className="card">
          <header><h2>Where they work and with whom</h2></header>
          <p><b>States:</b> {listOf(co.states).join(', ') || 'Not given'}</p>
          <p><b>Partners:</b> {partners.slice(0, 12).join(', ') || 'Not given'}{partners.length > 12 ? ` and ${partners.length - 12} more` : ''}</p>
        </section>
      </div>
      <p className="hint-text">Source: DaanVeda, {fmtDate(brief.fetched_at)}. Check figures against the company’s annual CSR report before using them in a proposal.</p>
    </>
  );
}
