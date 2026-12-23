import Link from 'next/link';
import { ActionPopover } from '@/components/ActionPopover';
import { ExportMenu } from '@/components/Export';
import { notFound } from 'next/navigation';
import { assignAction, claimLeadAction, stageAction, verifyAction } from '@/app/actions';
import { DecisionPill, Denied, Due, EligibilityPill, Icon, Notes, Ref, Score, StagePill, TypeTag, VerificationPill, Who } from '@/components/ui';
import { PrivacyCard } from '@/components/PrivacyCard';
import { listViewers } from '@/lib/sharing';
import { canManagePrivacy } from '@/lib/privacy';
import { getLead, getSession, listMembers } from '@/lib/data';
import { listDeadlines, listDocRequests, listDocs, listLeadPartners, listRequirements, listTasks } from '@/lib/data-ext';
import { fmtDate, nameOf } from '@/lib/format';
import { listInputRequests } from '@/lib/requests';
import { InputPanel } from '@/components/InputRequests';
import { RoleFields } from '@/components/RoleFields';
import { saveRoleAction } from '@/app/v9-actions';
import { ChatPanel } from '@/components/ChatPanel';
import { FilesPanel } from '@/components/FilesPanel';
import { webActor } from '@/lib/actor';
import { listMessages } from '@/lib/chat';
import { listFiles } from '@/lib/files';
import { APPLICANT_TYPES, applicantText, roleLabel, tierOf } from '@/lib/types';
import { can } from '@/lib/perm';
import { CLOSED_STAGES, STAGES, VERIFICATIONS } from '@/lib/types';
import { ActivityTab, AssessmentTab, DecisionTab, DocumentsTab, EligibilityTab, OverviewTab, PartnersTab, ProposalTab, SourceTab, TasksTab } from './tabs';

type SP = Promise<Record<string, string | string[] | undefined>>;
// update 11: the Work CRM layout. Three main sections (like the local Work CRM), the rest under "More", and the
// Discussion always beside the item. Old links (?tab=chat, ?tab=documents, ?tab=tasks) still land in the right place.
const MAIN = [['overview', 'Overview'], ['eligibility', 'Eligibility & Requirements'], ['work', 'Tasks & Documents']] as const;
const MORE = [['source', 'Source & amendments'], ['assessment', 'Fit & risk'], ['decision', 'Go / No-go'], ['partners', 'Partners'], ['proposal', 'Proposal'], ['activity', 'History']] as const;
const TABS = [...MAIN, ...MORE] as const;
const ALIAS: Record<string, string> = { chat: 'overview', documents: 'work', tasks: 'work' };
export type TabKey = typeof TABS[number][0];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const res = await getLead(Number((await params).id));
  return { title: res ? `${res.lead.ref_code} ${res.lead.title.slice(0, 40)}` : 'Opportunity' };
}

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const want = ALIAS[String(sp.tab)] || String(sp.tab);
  const tab = (TABS.find(t => t[0] === want)?.[0] || 'overview') as TabKey;
  const leadId = Number(id);
  if (!Number.isSafeInteger(leadId) || leadId <= 0) notFound();
  const [res, session] = await Promise.all([getLead(leadId), getSession()]);
  if (!res || !session?.isMember) notFound();
  const [members, deadlines, reqs, docs, requests, tasks, links, asks, viewers] = await Promise.all([
    listMembers(), listDeadlines(leadId), listRequirements(leadId), listDocs(leadId), listDocRequests(leadId), listTasks(), listLeadPartners(), listInputRequests(leadId), listViewers(leadId)
  ]);
  const actor = await webActor();
  const [chat, files] = await Promise.all([
    listMessages(actor, leadId).catch(() => []),
    tab === 'work' && can(session, 'docs.read') ? listFiles(actor, leadId).catch(() => []) : Promise.resolve([])
  ]);
  const { lead: l, activity } = res;
  const s = session!;
  const pendingAmend = deadlines.filter(d => d.kind === 'Amendment' && !d.verified && !d.rejected);
  const lastVerified = deadlines.find(d => d.kind === 'Amendment' && d.verified);
  const openReqs = reqs.filter(r => r.status === 'Needs clarification' || (r.status === 'Not assessed' && r.necessity !== 'Optional'));
  const missingDocs = docs.filter(d => d.status === 'Missing' || d.status === 'Login needed' || d.status === 'Requested');
  const leadTasks = tasks.filter(t => t.lead_id === leadId);
  const openTasks = leadTasks.filter(t => t.status === 'Open' || t.status === 'In progress');
  const closed = (CLOSED_STAGES as string[]).includes(l.stage);
  const counts: Partial<Record<TabKey, [number, string]>> = {
    source: [pendingAmend.length, 'warn'], eligibility: [openReqs.length, 'warn'], work: [missingDocs.length + openTasks.length, missingDocs.length ? 'bad' : ''],
    partners: [links.filter(x => x.lead_id === leadId).length, ''], decision: [l.approval_status === 'Pending' ? 1 : 0, 'warn']
  };
  const canAssign = l.assigned_to ? can(s, 'opp.reassign') : can(s, 'opp.assign');
  const ret = `/leads/${l.id}?tab=${tab}`;
  const isAdmin = s.user.role === 'admin';
  const priv = l.visibility === 'Private';
  const owner = members.find(m => m.id === l.assigned_to);
  const moreOn = (MORE as readonly (readonly [string, string])[]).some(t => t[0] === tab);
  const chatMembers = members.map(m => ({ id: m.id, name: m.full_name || m.email, avatar_kind: m.avatar_kind, avatar_value: m.avatar_value, avatar_color: m.avatar_color }));

  return (
    <div className="wi">
      <nav aria-label="Breadcrumb" className="muted crumbs"><Link href="/work">Work</Link> / <span className="ref">{l.ref_code}</span></nav>
      <Notes sp={sp} />

      <section className="wi-head" aria-labelledby="opp-title" data-tour="lead-head">
        <div className="wi-top">
          <div className="inline" style={{ gap: 8 }}>
            <TypeTag type={l.lead_type} /><Ref code={l.ref_code} />
            {priv ? <span className="badge b-warn"><Icon name="lock" />Private</span> : null}
            {l.verification === 'Unverified' ? <span className="badge b-q">New opportunity · not verified</span> : null}
            {l.duplicate_of ? <Link className="badge b-neu" href={`/leads/${l.duplicate_of}`}>Duplicate: open original</Link> : null}
          </div>
          <div className="inline wi-acts">
            {l.verification === 'Unverified' ? <Score value={l.fit_score} /> : null}
            {l.url ? <a className="btn btn-sm" href={l.url} target="_blank" rel="noopener noreferrer">Open notice ↗</a> : null}
            <ExportMenu kind="opportunity" id={l.id} canExport={can(s, 'opp.export')} label="Export" csvSheets={['Summary', 'Eligibility', 'Risks', 'Scorecard', 'Deadlines', 'Documents', 'Document requests', 'Partners', 'Tasks', 'History']} />
            <Link className="btn btn-sm" href={`/leads/${l.id}?tab=overview&ask=1#input`}><Icon name="ask" />Request input</Link>
            {can(s, 'decision.recommend') || (l.approval_status === 'Pending' && can(s, 'decision.approve')) ? <Link className="btn btn-sm btn-primary" href={`/leads/${l.id}?tab=decision`}>{l.approval_status === 'Pending' && can(s, 'decision.approve') ? 'Approve decision' : 'Propose decision'}</Link> : null}
          </div>
        </div>
        <h1 id="opp-title">{l.title}</h1>
        <span className="muted">{[l.funder_buyer, l.country, l.category, l.ref_no].filter(Boolean).join(' · ')}</span>
        <dl className="wi-meta">
          <div><dt>Stage</dt><dd><StagePill s={l.stage} /></dd></div>
          <div><dt>Owner</dt><dd><Who name={nameOf(members, l.assigned_to) || 'Unassigned'} m={owner} meId={s.user.id} /></dd></div>
          <div><dt>Deadline</dt><dd><Due deadline={l.deadline} />{pendingAmend.length ? <Link href={`/leads/${l.id}?tab=source`} className="flag f-amd">↻ {pendingAmend.length} to verify</Link> : lastVerified ? <span className="sub">amended</span> : null}</dd></div>
          <div><dt>Our role</dt><dd>{(l.our_role === 'Other' ? l.our_role_other : roleLabel(l.lead_type, l.our_role)) || '—'}{APPLICANT_TYPES.includes(l.lead_type) && applicantText(l.lead_applicant) ? <span className="sub">{applicantText(l.lead_applicant)}</span> : null}</dd></div>
          <div><dt>Go / No-go</dt><dd><DecisionPill d={l.decision} approval={l.approval_status} always /></dd></div>
          <div><dt>Value</dt><dd>{l.value_band || l.amount || '—'}</dd></div>
        </dl>
        {l.next_step ? <div className="nextstep"><span>Next step</span>{owner ? <b>{owner.id === s.user.id ? 'Me' : (owner.full_name || owner.email).split(' ')[0]}</b> : null}<span className="txt">{l.next_step}</span>{l.next_followup ? <Due deadline={l.next_followup} /> : null}</div> : null}
      </section>

      <div className={'wi-body' + (sp.tab === 'chat' ? ' discussion-first' : '')}>
        <div className="wi-main" data-tour="tab-body">
          <nav className="rtabs" aria-label="Item sections" data-tour="lead-tabs">
            {MAIN.map(([k, label]) => {
              const c = counts[k];
              return <Link key={k} className="rtab" href={`/leads/${l.id}?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{label}{c && c[0] ? <span className={`c ${c[1]}`}>{c[0]}</span> : null}</Link>;
            })}
            <ActionPopover className="moretabs">
              <summary className={`rtab${moreOn ? ' on' : ''}`} aria-current={moreOn ? 'page' : undefined}>{moreOn ? MORE.find(t => t[0] === tab)![1] : 'More'} ▾</summary>
              <div className="moretabs-pop">
                {MORE.map(([k, label]) => { const c = counts[k]; return <Link key={k} href={`/leads/${l.id}?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{label}{c && c[0] ? <span className={`c ${c[1]}`}>{c[0]}</span> : null}</Link>; })}
              </div>
            </ActionPopover>
          </nav>

          {tab === 'overview' ? (
            <>
              <div id="input"><InputPanel showForm={sp.ask === '1'} leadId={l.id} requests={asks} members={members} meId={s.user.id} ret={ret} /></div>
              <OverviewTab lead={l} session={s} members={members} openReqs={openReqs.length} missingDocs={missingDocs.length} pendingAmend={pendingAmend.length} openTasks={openTasks.length} />
              <div className="grid2">
                <section className="card" aria-labelledby="role-h" data-tour="role-card">
                  <header><div><h2 id="role-h">Our role and lead organization</h2><p>Who leads the bid or application, and what we do in it.</p></div></header>
                  {can(s, 'opp.edit') ? (
                    <form action={saveRoleAction} style={{ display: 'grid', gap: 12 }} key={JSON.stringify([l.our_role, l.our_role_other, l.lead_applicant])}>
                      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={`/leads/${l.id}?tab=overview`} />
                      <RoleFields type={l.lead_type} role={l.our_role} roleOther={l.our_role_other} applicant={l.lead_applicant} />
                      <div><button className="btn btn-primary" type="submit">Save</button></div>
                    </form>
                  ) : <p style={{ margin: 0 }}>{l.our_role === 'Other' ? l.our_role_other : roleLabel(l.lead_type, l.our_role)}{APPLICANT_TYPES.includes(l.lead_type) ? ` · ${applicantText(l.lead_applicant) || 'organization not set'}` : ''}</p>}
                </section>
                <PrivacyCard lead={l} viewers={viewers} members={members} meId={s.user.id} canManage={canManagePrivacy(l, s.user.id, isAdmin)} ret={ret} />
                <section className="card" data-tour="owner-card">
                  <header><div><h2>Owner</h2><p>{l.assigned_to === s.user.id ? 'You own this.' : l.assigned_to ? `${nameOf(members, l.assigned_to)} owns this.` : 'Unassigned: nobody owns it yet.'}</p></div></header>
                  {canAssign ? (
                    <form action={assignAction} className="inline">
                      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} />
                      <select name="assigned_to" defaultValue={l.assigned_to || ''} aria-label="Owner" key={l.assigned_to || 'none'}>
                        <option value="">Unassigned</option>{members.map(m => <option key={m.id} value={m.id}>{m.full_name || m.email}{m.id === s.user.id ? ' (You)' : ''}{m.org_role ? ` · ${tierOf(m.org_role, m.role === 'admin')}` : ''}</option>)}
                      </select>
                      <button className="btn" type="submit">{l.assigned_to ? 'Reassign' : 'Assign'}</button>
                    </form>
                  ) : !l.assigned_to && can(s, 'opp.claim') ? (
                    <form action={claimLeadAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} /><button className="btn btn-primary" type="submit">Take this item</button></form>
                  ) : l.assigned_to === s.user.id ? (
                    <form action={assignAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="assigned_to" value="" /><input type="hidden" name="return" value={ret} /><button className="btn" type="submit">Give it back</button></form>
                  ) : <Denied>{l.assigned_to ? 'Your role cannot move work between people.' : 'Your role cannot assign this.'}</Denied>}
                </section>
                <section className="card" data-tour="stage-card">
                  <header><div><h2>Stage</h2><p>{closed ? 'Closed.' : 'In preparation needs an approved Go.'}</p></div></header>
                  {can(s, 'opp.edit') ? (
                    <form action={stageAction} className="inline">
                      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} />
                      <select name="stage" defaultValue={l.stage} aria-label="Stage" key={l.stage}>{STAGES.map(st => <option key={st} value={st}>{st}</option>)}</select>
                      <button className="btn" type="submit">Update</button>
                    </form>
                  ) : <Denied>Your role cannot change the stage.</Denied>}
                </section>
                <section className="card">
                  <header><div><h2>Is the item correct?</h2><p>Real and relevant enough to review, not whether we should bid.</p></div><VerificationPill v={l.verification} /></header>
                  {can(s, 'opp.verify') ? (
                    <form action={verifyAction} style={{ display: 'grid', gap: 10 }} key={l.verification + (l.verification_note || '')}>
                      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="return" value={ret} />
                      <div className="radios" role="radiogroup" aria-label="Lead verification">
                        {VERIFICATIONS.map(v => <label key={v}><input type="radio" name="verification" value={v} defaultChecked={l.verification === v} />{v}</label>)}
                      </div>
                      <label className="fld">Why <span className="hint-text">(required for Incorrect / Duplicate)</span><input type="text" name="note" defaultValue={l.verification_note || ''} placeholder="e.g. checked on GeM; scope is lab-only" /></label>
                      <div><button className="btn" type="submit">Save check</button></div>
                    </form>
                  ) : <Denied>Your role cannot change verification.</Denied>}
                </section>
                <section className="card">
                  <header><div><h2>Checks at a glance</h2></div></header>
                  <div className="dims compact">
                    <div className="dim"><span>Eligibility</span><EligibilityPill e={l.eligibility_status} /><span className="by">{l.eligibility_at ? `${nameOf(members, l.eligibility_by)}, ${fmtDate(l.eligibility_at)}` : `${openReqs.length} open`}</span></div>
                    <div className="dim"><span>Partner need</span><span className={`badge ${l.partner_need === 'Required by tender' ? 'b-info' : l.partner_need === 'Unclear' ? 'b-q' : 'b-out'}`}>{l.partner_need}</span></div>
                    <div className="dim"><span>Source</span><span className="badge b-out">{l.origin === 'crawler' ? 'Crawler' : 'Manual / import'}</span></div>
                  </div>
                </section>
              </div>
            </>
          ) : null}
          {tab === 'work' && can(s, 'docs.read') ? <FilesPanel leadId={l.id} files={files} names={Object.fromEntries(members.map(m => [m.id, m.full_name || m.email]))} canEdit={can(s, 'docs.edit')} canRestricted={can(s, 'docs.read_restricted')} /> : null}
          {tab === 'work' ? <TasksTab lead={l} session={s} members={members} tasks={leadTasks} /> : null}
          {tab === 'work' ? <DocumentsTab lead={l} session={s} members={members} docs={docs} requests={requests} /> : null}
          {tab === 'source' ? <SourceTab lead={l} session={s} members={members} deadlines={deadlines} /> : null}
          {tab === 'eligibility' ? <EligibilityTab lead={l} session={s} members={members} reqs={reqs} selected={Number(sp.req) || null} /> : null}
          {tab === 'assessment' ? <AssessmentTab lead={l} session={s} members={members} /> : null}
          {tab === 'decision' ? <DecisionTab lead={l} session={s} members={members} reqs={reqs} activity={activity} /> : null}
          {tab === 'partners' ? <PartnersTab lead={l} session={s} reqs={reqs} links={links.filter(x => x.lead_id === leadId)} /> : null}
          {tab === 'proposal' ? <ProposalTab lead={l} session={s} reqs={reqs} /> : null}
          {tab === 'activity' ? <ActivityTab lead={l} session={s} members={members} activity={activity} /> : null}
        </div>

        <aside className="wi-thread" id="discussion" aria-label="Discussion">
          <ChatPanel key={l.id + ':' + s.user.id} leadId={l.id} meId={s.user.id} initial={chat} members={chatMembers} privateItem={priv} canAttach={can(s, 'docs.edit')} />
        </aside>
      </div>
    </div>
  );
}
