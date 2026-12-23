import Link from 'next/link';
import type { ReactNode } from 'react';
import { RequestCard } from '@/components/InputRequests';
import { Due, Notes, PageHead, Ref, Who } from '@/components/ui';
import { recentMentions } from '@/lib/chat';
import { getSession, lastIngest, listAccess, listLeads, listMembers } from '@/lib/data';
import { listDeadlines, listDocRequests, listKb } from '@/lib/data-ext';
import { ago, daysLeft, fmtDateTime, nameOf } from '@/lib/format';
import { can } from '@/lib/perm';
import { listInputRequests, pendingFor } from '@/lib/requests';
import { LEAD_TYPES, tierOf, type Lead } from '@/lib/types';
import { isOpen, reviewQueue } from '@/lib/views';
import { activeMemberIds, byDeadline, isOpenWork } from '@/lib/work';

export const metadata = { title: 'Home' };
const LIMIT = 6;

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [session, sp, leads, members, asks] = await Promise.all([getSession(), searchParams, listLeads(), listMembers(), listInputRequests()]);
  if (!session) return null;
  const me = session.user.id;
  const admin = session.user.role === 'admin';
  const tier = tierOf(session.orgRole, admin);
  const bdo = tier === 'BDO';
  const approves = can(session, 'decision.approve');
  const visible = new Map(leads.map(lead => [lead.id, lead]));
  const open = leads.filter(isOpenWork).sort(byDeadline);
  const newItems = leads.filter(lead => lead.verification === 'Unverified' && isOpen(lead)).sort(byDeadline);
  const requests = asks.filter(request => visible.has(request.lead_id));
  const awaiting = requests.filter(request => pendingFor(request, me));
  const [deadlines, mentions, access, run, kb, docRequests] = await Promise.all([
    tier === 'Manager' ? listDeadlines() : [],
    bdo || admin ? [] : recentMentions(me),
    admin ? listAccess() : [],
    admin ? lastIngest() : null,
    bdo ? listKb() : null,
    bdo ? listDocRequests() : []
  ]);
  const pending = leads.filter(lead => lead.approval_status === 'Pending').sort(byDeadline);
  const unassigned = open.filter(lead => !lead.assigned_to);
  const amendments = deadlines.filter(date => date.kind === 'Amendment' && !date.verified && !date.rejected && visible.has(date.lead_id));
  const closing = open.filter(lead => { const days = daysLeft(lead.deadline); return days !== null && days >= 0 && days <= 14; });
  const mine = open.filter(lead => lead.assigned_to === me);
  const active = activeMemberIds(members, access);
  const duplicates = admin ? reviewQueue(leads, [], [], [], []).filter(item => item.kind === 'duplicates') : [];
  const needsOwner = admin ? open.filter(lead => lead.assigned_to && !active.has(lead.assigned_to)) : [];
  const mineAsked = requests.filter(request => request.asked_by === me);
  const recentAnswers = mineAsked.flatMap(request => request.recipients.flatMap(recipient =>
    recipient.answered_at && Date.parse(recipient.answered_at) >= Date.now() - 3 * 864e5 ? [{ request, recipient }] : []
  )).sort((a, b) => (b.recipient.answered_at ?? '').localeCompare(a.recipient.answered_at ?? ''));
  const docsExpiring = (kb?.docs ?? []).filter(doc => {
    const days = daysLeft(doc.expires_on);
    return days !== null && days >= 0 && days <= 60 && doc.approval !== 'Superseded';
  }).sort((a, b) => (a.expires_on ?? '').localeCompare(b.expires_on ?? ''));

  const awaitingPanel = <Panel title="Awaiting your input" target="awaiting" link="/followups" linkText="My follow-ups">
    {awaiting.length ? <div className="awaiting-list">{awaiting.slice(0, LIMIT).map(request =>
      <RequestCard key={request.id} r={request} members={members} meId={me} ret="/" title={<Link href={'/leads/' + request.lead_id + '#input'}>{visible.get(request.lead_id)?.title}</Link>} />
    )}</div> : <Quiet>No open requests for you.</Quiet>}
  </Panel>;

  return (
    <div className="work-home">
      <PageHead title="Home" eyebrow={tier}>{session.user.full_name || session.user.email}</PageHead>
      <Notes sp={sp} />
      {admin ? (
        <>
          <div className="home-metrics" data-tour="focus">
            <Metric label="New opportunities waiting" value={newItems.length} href="/intake" />
            <Metric label="Possible duplicates" value={duplicates.length} href="/review?tab=duplicates" />
            <Metric label="Items with inactive owners" value={needsOwner.length} href="#owner-health" />
            <Metric label="Active users" value={active.size} href="/settings/access" />
          </div>
          <div className="grid2">
            <Panel title="New opportunities waiting" link="/intake"><LeadRows leads={newItems} /></Panel>
            <Panel title="Possible duplicates" link="/review?tab=duplicates">
              {duplicates.length ? <ul className="home-rows">{duplicates.slice(0, LIMIT).map(item => <Row key={item.lead.id} href={item.href} label={item.lead.title} detail={item.detail} />)}</ul> : <Quiet>No possible duplicates flagged.</Quiet>}
            </Panel>
            <Panel title="Items with inactive owners" id="owner-health">
              {needsOwner.length ? <ul className="home-rows">{needsOwner.slice(0, LIMIT).map(lead => <Row key={lead.id} href={'/leads/' + lead.id} label={lead.title} detail={nameOf(members, lead.assigned_to) || 'Owner is missing'} end={<Due deadline={lead.deadline} />} />)}</ul> : <Quiet>All assigned open items have an active owner.</Quiet>}
            </Panel>
            <Panel title="Crawler status" link="/settings/access" linkText="Users & access">
              {run ? <><p className="muted">Last run {fmtDateTime(run.run_at)} IST</p><p>{run.inserted} new · {run.updated ?? 0} updated · {run.received} received</p>{run.note ? <Quiet>{run.note}</Quiet> : null}</> : <Quiet>No runs recorded.</Quiet>}
            </Panel>
          </div>
          {awaitingPanel}
        </>
      ) : bdo ? (
        <>
          <div className="grid2">
            <Panel title="My items by deadline" target="focus" link="/work?owner=mine"><LeadRows leads={mine} empty="No open work assigned to you." /></Panel>
            {awaitingPanel}
            <Panel title="Answers to my requests" link="/followups">
              {recentAnswers.length ? <ul className="home-rows">{recentAnswers.slice(0, LIMIT).map(({ request, recipient }) => (
                <Row key={request.id + ':' + recipient.user_id} href={'/leads/' + request.lead_id + '#input'} label={request.question} detail={nameOf(members, recipient.user_id) + ' · ' + ago(recipient.answered_at)} end={recipient.answer} />
              ))}</ul> : <Quiet>No answers in the last three days.</Quiet>}
            </Panel>
            <Panel title="New opportunities to review" link="/intake"><LeadRows leads={newItems} /></Panel>
            <Panel title="Waiting on others" link="/followups">
              <ul className="home-rows">
                {mineAsked.filter(request => request.recipients.some(recipient => recipient.status === 'Pending')).slice(0, LIMIT).map(request => <Row key={'input-' + request.id} href={'/leads/' + request.lead_id + '#input'} label={request.question} detail="Input requested" end={ago(request.created_at)} />)}
                {pending.filter(lead => lead.recommended_by === me).slice(0, LIMIT).map(lead => <Row key={'decision-' + lead.id} href={'/leads/' + lead.id + '?tab=decision'} label={lead.title} detail="Decision pending" end={ago(lead.recommended_at)} />)}
                {docRequests.filter(request => request.drafted_by === me && request.status === 'Sent by a person' && visible.has(request.lead_id)).slice(0, LIMIT).map(request => <Row key={'document-' + request.id} href={'/leads/' + request.lead_id + '?tab=work'} label={request.document} detail="Document requested" end={ago(request.updated_at)} />)}
              </ul>
            </Panel>
            <Panel title="Company documents expiring in 60 days" link="/knowledge">
              {docsExpiring.length ? <ul className="home-rows">{docsExpiring.slice(0, LIMIT).map(doc => <Row key={doc.id} href={'/knowledge/' + doc.id} label={doc.name} detail={doc.entity} end={<Due deadline={doc.expires_on} />} />)}</ul> : <Quiet>No visible documents expiring in the next 60 days.</Quiet>}
            </Panel>
          </div>
        </>
      ) : (
        <>
          <div className="home-metrics">
            <Metric label="Decisions waiting" value={pending.length} href="/review?tab=decisions" />
            <Metric label="Unassigned work" value={unassigned.length} href="/work?owner=unassigned" />
            <Metric label="New to review" value={newItems.length} href="/intake" />
            {tier === 'Manager' ? <Metric label="Amendments to verify" value={amendments.length} href="/review?tab=amendments" />
              : <Metric label="Open work" value={open.length} href="/work" />}
          </div>
          <div className="grid2">
            <Panel title="Waiting for my decision" target="focus" link="/review?tab=decisions">
              {approves ? <LeadRows leads={pending} tab="decision" empty="No decisions waiting." /> : <Quiet>Your role does not have decision approval permission.</Quiet>}
            </Panel>
            <Panel title="Closing in 14 days" link="/work"><LeadRows leads={closing} empty="No open work closes in the next 14 days." /></Panel>
            {tier === 'Manager' ? <Panel title="Also needs me" link="/review">
              <ul className="home-rows">
                {can(session, 'deadline.verify') ? amendments.slice(0, LIMIT).map(date => <Row key={date.id} href={'/leads/' + date.lead_id + '?tab=source'} label={visible.get(date.lead_id)?.title} detail="Amendment to verify" end={<Due deadline={date.deadline} />} />) : null}
                {can(session, 'opp.assign') ? unassigned.slice(0, LIMIT).map(lead => <Row key={'unassigned-' + lead.id} href={'/leads/' + lead.id} label={lead.title} detail="Owner needed" end={<Due deadline={lead.deadline} />} />) : null}
              </ul>
            </Panel> : <Panel title="Pipeline by type" link="/work">
              <ul className="home-rows">{LEAD_TYPES.map(type => <Row key={type} href={'/work?type=' + encodeURIComponent(type)} label={type} end={open.filter(lead => lead.lead_type === type).length + ' open'} />)}</ul>
            </Panel>}
            <Panel title="Team summary" link="/team/board">
              <ul className="home-rows">{members.map(member => ({
                member, owned: open.filter(lead => lead.assigned_to === member.id)
              })).sort((a, b) => b.owned.length - a.owned.length).slice(0, LIMIT).map(({ member, owned }) => (
                <Row key={member.id} label={<Who name={member.full_name || member.email} m={member} meId={me} />} end={owned.length + ' open · ' + owned.filter(lead => (daysLeft(lead.deadline) ?? 0) < 0).length + ' overdue'} />
              ))}</ul>
            </Panel>
            {awaitingPanel}
            <Panel title="Mentions" link="/followups">
              {mentions.some(message => visible.has(message.lead_id)) ? <ul className="home-rows">{mentions.filter(message => visible.has(message.lead_id)).slice(0, LIMIT).map(message => (
                <Row key={message.id} href={'/leads/' + message.lead_id + '?tab=chat'} label={visible.get(message.lead_id)?.title} detail={message.body.slice(0, 130)} end={ago(message.created_at)} />
              ))}</ul> : <Quiet>No mentions in the last 14 days.</Quiet>}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function Metric({ href, value, label }: { href: string; value: number; label: string }) {
  return <Link className="card home-metric" href={href}><b>{value}</b><span>{label}</span></Link>;
}

function Panel({ title, target, id, link, linkText = 'View all', children }: { title: string; target?: string; id?: string; link?: string; linkText?: string; children: ReactNode }) {
  return <section className="card" id={id} data-tour={target}><header><h2>{title}</h2>{link ? <Link className="btn btn-sm" href={link}>{linkText}</Link> : null}</header>{children}</section>;
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="muted">{children}</p>;
}

function LeadRows({ leads, tab, empty = 'No items to show.' }: { leads: Lead[]; tab?: string; empty?: string }) {
  if (!leads.length) return <Quiet>{empty}</Quiet>;
  return <ul className="home-rows">{leads.slice(0, LIMIT).map(lead => <Row key={lead.id} href={'/leads/' + lead.id + (tab ? '?tab=' + tab : '')} label={lead.title}
    detail={<><Ref code={lead.ref_code} />{(tab === 'decision' ? lead.recommended_decision : lead.next_step) ? ' · ' + (tab === 'decision' ? lead.recommended_decision : lead.next_step) : ''}</>} end={<Due deadline={lead.deadline} />} />)}</ul>;
}

function Row({ href, label, detail, end }: { href?: string; label: ReactNode; detail?: ReactNode; end?: ReactNode }) {
  return <li><div className="home-row-label">{href ? <Link href={href}>{label}</Link> : label}{detail ? <span className="muted">{detail}</span> : null}</div>{end ? <span>{end}</span> : null}</li>;
}
