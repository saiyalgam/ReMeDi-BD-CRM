import Link from 'next/link';
import { mergeAction, verifyAction } from '@/app/actions';
import { addToWorkAction } from '@/app/v9-actions';
import { RoleFields } from '@/components/RoleFields';
import { Badge, Denied, Due, Empty, Icon, Notes, PageHead, Priority, Ref, Score, TypeTag } from '@/components/ui';
import { getSession, lastIngest, listLeads, listMembers } from '@/lib/data';
import { listDeadlines } from '@/lib/data-ext';
import { listInputRequests, pendingFor } from '@/lib/requests';
import { ago, fmtDateTime } from '@/lib/format';
import { titleKey } from '@/lib/leadtype';
import { can } from '@/lib/perm';
import { isOpen } from '@/lib/views';
import type { Lead } from '@/lib/types';

// update 9: "Crawler intake" becomes New Opportunities. Same data (Unverified leads), reviewed and added to Work from here.
export const metadata = { title: 'New Opportunities' };
type SP = Promise<Record<string, string | string[] | undefined>>;

/** Words in a title, for a rough similarity score between two notices. */
const words = (t: string) => new Set(titleKey(t).split(' ').filter(w => w.length > 3));
function similarity(a: Lead, b: Lead): number {
  const A = words(a.title), B = words(b.title);
  if (!A.size || !B.size) return 0;
  let common = 0; for (const w of A) if (B.has(w)) common++;
  let s = common / Math.min(A.size, B.size);
  if (a.funder_buyer && b.funder_buyer && titleKey(a.funder_buyer) === titleKey(b.funder_buyer)) s += 0.15;
  if (a.ref_no && b.ref_no && a.ref_no === b.ref_no) s += 0.5;
  return s;
}
const domestic = (l: Lead) => !l.country || /india/i.test(l.country);
const KINDS: { key: string; label: string; test: (l: Lead) => boolean }[] = [
  { key: 'dom', label: 'Domestic tenders', test: l => l.lead_type === 'Tender' && domestic(l) },
  { key: 'intl', label: 'International tenders', test: l => l.lead_type === 'Tender' && !domestic(l) },
  { key: 'grant', label: 'Grants', test: l => l.lead_type === 'Grant' },
  { key: 'eoi', label: 'EOI / RFI', test: l => l.lead_type === 'RFP / EOI' },
  { key: 'csr', label: 'CSR', test: l => l.lead_type === 'CSR' },
  { key: 'pvt', label: 'Private / SI', test: l => l.lead_type === 'Private' }
];
const VIEWS = { new: 'To review', added: 'Added to Work', aside: 'Set aside' } as const;
type View = keyof typeof VIEWS;

export default async function NewOpportunitiesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const [session, leads, run, members, deadlines, requests] = await Promise.all([getSession(), listLeads(), lastIngest(), listMembers(), listDeadlines(), listInputRequests()]);
  const s = session!;
  const view: View = (Object.keys(VIEWS) as View[]).includes(sp.view as View) ? (sp.view as View) : 'new';
  const kinds = String(sp.kind || '').split(',').filter(k => KINDS.some(x => x.key === k));
  const flags = String(sp.flag || '').split(',').filter(Boolean);
  const pool = leads.filter(l => l.verification !== 'Incorrect' && l.verification !== 'Duplicate');
  const sets: Record<View, Lead[]> = {
    new: leads.filter(l => l.verification === 'Unverified' && isOpen(l)),
    added: leads.filter(l => l.verification === 'Correct' && l.origin === 'crawler' && isOpen(l) && l.verified_at && Date.now() - Date.parse(l.verified_at) < 30 * 864e5),
    aside: leads.filter(l => (l.verification === 'Incorrect' || l.verification === 'Duplicate') && l.updated_at && Date.now() - Date.parse(l.updated_at) < 60 * 864e5)
  };
  const amend = new Set(deadlines.filter(d => d.kind === 'Amendment' && !d.verified && !d.rejected).map(d => d.lead_id));
  const dupsOf = (l: Lead) => pool.filter(o => o.id !== l.id).map(o => ({ o, s: similarity(l, o) })).filter(x => x.s >= 0.6).sort((a, b) => b.s - a.s).slice(0, 3);
  const base = sets[view].map(l => ({ l, cands: view === 'new' ? dupsOf(l) : [] }));
  const FLAGS: { key: string; label: string; test: (x: (typeof base)[number]) => boolean }[] = [
    { key: 'dup', label: 'Possible duplicate', test: x => x.cands.length > 0 },
    { key: 'corr', label: 'Corrigendum', test: x => amend.has(x.l.id) },
    { key: 'red', label: 'Red flag', test: x => !!x.l.red_flags }
  ];
  const rows = base
    .filter(x => !kinds.length || KINDS.some(k => kinds.includes(k.key) && k.test(x.l)))
    .filter(x => FLAGS.every(f => !flags.includes(f.key) || f.test(x)))
    .sort((a, b) => (b.l.fit_score ?? -1) - (a.l.fit_score ?? -1) || (a.l.deadline || '9999').localeCompare(b.l.deadline || '9999'));
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(view !== 'new' ? { view } : {}), ...(kinds.length ? { kind: kinds.join(',') } : {}), ...(flags.length ? { flag: flags.join(',') } : {}), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return `/intake${p.toString() ? '?' + p : ''}`;
  };
  const toggle = (list: string[], k: string) => (list.includes(k) ? list.filter(x => x !== k) : [...list, k]).join(',');
  const verify = can(s, 'opp.verify');
  const assignAny = can(s, 'opp.assign');
  const ret = link({});

  return (
    <>
      <PageHead eyebrow="New Opportunities" title="Review new opportunities" crumbs={[{ href: '/', label: 'Dashboard' }]}
        actions={can(s, 'opp.create') ? <span className="inline"><Link className="btn" href="/funders">Find funders</Link><Link className="btn" href="/settings/import">Import spreadsheet or JSON</Link></span> : undefined}>
        Found by the crawler or imported. Open one to check eligibility and ask for input, then Add to Work or set it aside. Sorted by fit. {run ? `Last crawler delivery ${ago(run.run_at)} (${fmtDateTime(run.run_at)} IST): ${run.inserted} new of ${run.received}.` : 'No crawler delivery yet.'}
      </PageHead>
      <Notes sp={sp} />
      {!verify ? <Denied>Your role can review but cannot add opportunities to Work.</Denied> : null}
      <nav className="qtabs" aria-label="Which opportunities" data-tour="opps-tabs">
        {(Object.keys(VIEWS) as View[]).map(v => <Link key={v} className="qtab" href={`/intake${v === 'new' ? '' : '?view=' + v}`} aria-current={view === v ? 'page' : undefined}>{VIEWS[v]} <span className="n">{sets[v].length}</span></Link>)}
      </nav>
      <div className="filterchips" aria-label="Filter by type" data-tour="opps-filters">
        <Link className={`fchip${!kinds.length ? ' on' : ''}`} href={link({ kind: '' })}>All types</Link>
        {KINDS.map(k => { const n = base.filter(x => k.test(x.l)).length; return <Link key={k.key} className={`fchip${kinds.includes(k.key) ? ' on' : ''}`} href={link({ kind: toggle(kinds, k.key) })} aria-pressed={kinds.includes(k.key)}>{k.label}{n ? <span className="n">{n}</span> : null}</Link>; })}
        <span className="fsep" aria-hidden="true" />
        {FLAGS.map(f => { const n = base.filter(f.test).length; return <Link key={f.key} className={`fchip${flags.includes(f.key) ? ' on' : ''}`} href={link({ flag: toggle(flags, f.key) })} aria-pressed={flags.includes(f.key)}>{f.key === 'red' ? <Icon name="flag" /> : null}{f.label}{n ? <span className="n">{n}</span> : null}</Link>; })}
      </div>
      <section className="tbl-card">
        <div className="tbl-wrap"><table className="tbl opps">
          <thead><tr><th>Fit</th><th>Opportunity</th><th>Deadline</th><th>{view === 'new' ? 'Add to Work' : 'Status'}</th></tr></thead>
          <tbody>
            {rows.map(({ l, cands }, n) => {
              const myAsk = requests.some(r => r.lead_id === l.id && pendingFor(r, s.user.id));
              const openAsks = requests.filter(r => r.lead_id === l.id && r.recipients.some(x => x.status === 'Pending')).length;
              return (
                <tr key={l.id} id={`l${l.id}`} data-tour={n === 0 ? 'opps-row' : undefined}>
                  <td style={{ width: 72 }}><div className="fitcell"><Score value={l.fit_score} /><Priority p={l.priority} /></div></td>
                  <td className="t" style={{ minWidth: 320 }}>
                    <div className="inline"><TypeTag type={l.lead_type} /><span className="muted" style={{ fontSize: 12.5 }}>{domestic(l) ? 'Domestic' : 'International'} · {l.source || 'manual'} · found {ago(l.created_at)}</span></div>
                    <div style={{ margin: '3px 0' }}><Ref code={l.ref_code} /> <Link href={`/leads/${l.id}`} style={{ fontWeight: 650 }}>{l.title}</Link></div>
                    <div className="sub">{[l.funder_buyer, l.country, l.ref_no].filter(Boolean).join(' · ')}</div>
                    {l.why_fit || l.eligibility ? <div className="crawlnote"><span className="lbl">Crawler suggestion, not verified</span>{[l.eligibility && `Eligibility: ${l.eligibility}`, l.why_fit].filter(Boolean).join(' · ').slice(0, 260)}</div> : null}
                    <div className="inline" style={{ marginTop: 6 }}>
                      {l.red_flags ? <Badge tone="bad" icon="⚑">{l.red_flags.slice(0, 60)}</Badge> : null}
                      {amend.has(l.id) ? <Badge tone="info">Corrigendum to verify</Badge> : null}
                      {myAsk ? <Badge tone="bad">Your input requested</Badge> : openAsks ? <Badge tone="q">{openAsks} input request{openAsks > 1 ? 's' : ''} open</Badge> : null}
                    </div>
                    {cands.length ? (
                      <div className="dupbox">
                        {cands.map(({ o, s: sim }) => (
                          <div key={o.id} className="inline">
                            <Badge tone="q">{Math.round(Math.min(1, sim) * 100)}% similar</Badge><Ref code={o.ref_code} /><Link href={`/leads/${o.id}`} style={{ fontSize: 13 }}>{o.title.slice(0, 70)}</Link>
                            {verify ? <form action={mergeAction} className="inline"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="into" value={o.id} /><button className="btn btn-sm" type="submit">Merge into {o.ref_code}</button></form> : null}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td><Due deadline={l.deadline} /></td>
                  <td style={{ minWidth: 250 }}>
                    {view !== 'new' ? <span className="inline"><Badge tone={l.verification === 'Correct' ? 'ok' : 'neu'}>{l.verification === 'Correct' ? 'In Work' : l.verification}</Badge><span className="muted" style={{ fontSize: 12.5 }}>{l.stage}</span></span>
                      : verify ? (
                        <div style={{ display: 'grid', gap: 6 }}>
                          <details className="addwork" data-tour={n === 0 ? 'addwork' : undefined}>
                            <summary className="btn btn-sm btn-primary"><Icon name="plus" />Add to Work</summary>
                            <form action={addToWorkAction} className="addwork-body">
                              <input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} />
                              <label className="fld">Owner
                                <select name="owner" defaultValue={assignAny ? '' : 'me'}>
                                  <option value="me">Me</option>
                                  <option value="">Unassigned</option>
                                  {assignAny ? members.filter(m => m.id !== s.user.id).map(m => <option key={m.id} value={m.id}>{m.full_name || m.email}{m.org_role ? ` · ${m.org_role}` : ''}</option>) : null}
                                </select>
                              </label>
                              <RoleFields type={l.lead_type} role={l.our_role} roleOther={l.our_role_other} applicant={l.lead_applicant} />
                              <label className="fld">Note for the history <span className="hint-text">(optional)</span><input type="text" name="note" maxLength={600} placeholder="e.g. Fits our ECG kit; check turnover" /></label>
                              <div><button className="btn btn-primary btn-sm" type="submit">Add to Work</button></div>
                              <p className="hint-text" style={{ margin: 0 }}>It keeps its reference number, eligibility notes, history and any input requests.</p>
                            </form>
                          </details>
                          <form action={verifyAction} className="inline"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} /><input type="hidden" name="verification" value="Incorrect" /><input type="text" name="note" required placeholder="Why not relevant" aria-label={`Why ${l.ref_code} is not relevant`} style={{ width: 140 }} /><button className="btn btn-sm btn-bad" type="submit">Set aside</button></form>
                          <Link className="btn btn-sm" href={`/leads/${l.id}?tab=eligibility`}>Review eligibility →</Link>
                        </div>
                      ) : <Link className="btn btn-sm" href={`/leads/${l.id}`}>Open</Link>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {!rows.length ? <Empty title={view === 'new' ? (base.length ? 'Nothing matches these filters' : 'Nothing to review') : 'Nothing here yet'} action={kinds.length || flags.length ? { href: link({ kind: '', flag: '' }), label: 'Clear filters' } : undefined}>{view === 'new' && !base.length ? 'New crawler deliveries and imports appear here.' : undefined}</Empty> : null}
        <div className="tbl-foot"><span>{rows.length} shown · merging marks the newer lead as a Duplicate; its reference number stays reserved and is never reused.</span></div>
      </section>
    </>
  );
}
