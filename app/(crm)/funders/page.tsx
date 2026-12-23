import Link from 'next/link';
import { funderSearchAction } from '@/app/v13-actions';
import { PayButton } from '@/components/PayButton';
import { Denied, Empty, Notes, PageHead } from '@/components/ui';
import { getSession, listLeads } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import { credits, funderUid, keptSearch, readSearch } from '@/lib/funders';
import { isHealth, listOf, rupees, STATES } from '@/lib/funders-calc';
import { can } from '@/lib/perm';

export const metadata = { title: 'Find funders' };
export const maxDuration = 60;
type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function FundersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!can(session, 'opp.create')) return <Denied>Your role cannot search funder data.</Denied>;
  const asked = sp.sector !== undefined;
  const q = readSearch(k => String(sp[k] ?? ''));
  const [c, leads, found] = await Promise.all([credits(), listLeads(), asked ? keptSearch(q).catch(() => null) : Promise.resolve(null)]);
  const byUid = new Map(leads.map(l => [l.uid, l]));
  return (
    <>
      <PageHead eyebrow="New Opportunities" title="Find funders" crumbs={[{ href: '/intake', label: 'New Opportunities' }]}>
        Companies that spend on CSR, from DaanVeda. Most have no open call: they are companies to approach.
      </PageHead>
      <Notes sp={sp} />
      {!c.ready ? <div className="note warn"><span>Funder data is not set up here yet. An admin needs to run update 13 on the database and add the DaanVeda key.</span></div> : null}
      <section className="card">
        <form action={funderSearchAction} className="funderform">
          <label className="fld grow">Company name (optional)<input type="search" name="name" defaultValue={q.name} maxLength={80} placeholder="Cipla" /></label>
          <label className="fld">Funds<select name="sector" defaultValue={q.sector}><option value="Health">Health</option><option value="Any">Any area</option></select></label>
          <label className="fld">Works in<select name="state" defaultValue={q.state}><option value="">Any state</option>{STATES.map(([s]) => <option key={s}>{s}</option>)}</select></label>
          <label className="fld">CSR spend<select name="min" defaultValue={String(q.min)}><option value="0">Any amount</option>{[1, 5, 10, 50, 100].map(n => <option key={n} value={n}>₹{n} crore or more</option>)}</select></label>
          <PayButton primary busy="Searching…" disabled={!c.ready}>Search · 0.5 credit</PayButton>
        </form>
        <p className="hint-text" style={{ margin: '10px 0 0' }}>{c.used} of {c.cap} team credits used this month. Repeating a search within 30 days is free.</p>
      </section>
      {asked && found ? (
        <section className="tbl-card">
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Company</th><th className="r">Last CSR spend</th><th className="r">Yearly average</th><th>Funds health</th><th>Works in</th><th>In the CRM</th></tr></thead>
            <tbody>{found.data.rows.map(r => {
              const lead = byUid.get(funderUid(r.cin)); const states = listOf(r.states);
              return (
                <tr key={r.cin}>
                  <td className="t"><Link href={`/funders/${r.cin}`} style={{ fontWeight: 650 }}>{r.company_name}</Link><div className="sub">{[r.industry, r.hq_city].filter(Boolean).join(' · ')}</div></td>
                  <td className="r num">{rupees(r.last_csr_spent)}<div className="sub">{r.last_csr_done_year || 'Year not given'}</div></td>
                  <td className="r num">{rupees(r.average_csr_amount_spent)}</td>
                  <td>{isHealth(r.sectors) ? 'Yes' : <span className="muted">Not listed</span>}</td>
                  <td>{states.slice(0, 3).join(', ') || <span className="muted">Not given</span>}{states.length > 3 ? <span className="muted"> +{states.length - 3}</span> : null}</td>
                  <td>{lead ? <Link href={`/leads/${lead.id}`}>{lead.ref_code || 'Open'}</Link> : <span className="muted">No</span>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          {!found.data.rows.length ? <Empty title="No company matches">Try fewer words, or the registered name.</Empty> : null}
          <div className="tbl-foot"><span>{found.data.rows.length} shown, biggest CSR spend first{found.data.more ? '. There are more: narrow the search' : ''} · DaanVeda, {fmtDate(found.fetched_at)}</span></div>
        </section>
      ) : null}
    </>
  );
}
