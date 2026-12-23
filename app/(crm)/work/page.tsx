import Link from 'next/link';
import { Due, Empty, Icon, PageHead, Ref, StagePill, TypeTag, Who } from '@/components/ui';
import { WorkPrivacyToggle } from '@/components/WorkPrivacyToggle';
import { getSession, listLeads, listMembers } from '@/lib/data';
import { nameOf } from '@/lib/format';
import { LEAD_TYPES, type LeadType } from '@/lib/types';
import { byDeadline, isOpenWork } from '@/lib/work';

const OWNERS = [['all', 'Everyone'], ['mine', 'Mine'], ['unassigned', 'Unassigned']] as const;
const STATES = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']] as const;
const PAGE_SIZE = 50;

export default async function WorkPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, session, leads, members] = await Promise.all([searchParams, getSession(), listLeads(), listMembers()]);
  if (!session) return null;
  const me = session.user.id;
  const owner = OWNERS.find(([key]) => key === params.owner)?.[0] ?? 'all';
  const state = STATES.find(([key]) => key === params.state)?.[0] ?? 'open';
  const requestedTypes = typeof params.type === 'string' ? params.type.split(',') : [];
  const types = LEAD_TYPES.filter(type => requestedTypes.includes(type));
  const privateOnly = params.visibility === 'private';

  const matching = leads.filter(lead => lead.verification === 'Correct'
    && (owner !== 'mine' || lead.assigned_to === me)
    && (owner !== 'unassigned' || !lead.assigned_to)
    && (state === 'all' || isOpenWork(lead) === (state === 'open'))
    && (!privateOnly || lead.visibility === 'Private'));
  const rows = matching.filter(lead => !types.length || types.includes(lead.lead_type)).sort(byDeadline);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(typeof params.page === 'string' ? params.page : '') || 1));
  const current = Math.floor(page);

  function href(filters: { owner?: string; state?: string; types?: LeadType[]; privateOnly?: boolean; page?: number }) {
    const query = new URLSearchParams();
    const nextOwner = filters.owner ?? owner;
    const nextState = filters.state ?? state;
    const nextTypes = filters.types ?? types;
    if (nextOwner !== 'all') query.set('owner', nextOwner);
    if (nextState !== 'open') query.set('state', nextState);
    if (nextTypes.length) query.set('type', nextTypes.join(','));
    if (filters.privateOnly ?? privateOnly) query.set('visibility', 'private');
    if ((filters.page ?? 1) > 1) query.set('page', String(filters.page));
    return query.size ? '/work?' + query.toString() : '/work';
  }

  return (
    <>
      <PageHead title="Work" actions={<Link className="btn" href="/tracker?scope=work"><Icon name="board" />Board</Link>}>
        {rows.length} verified {rows.length === 1 ? 'opportunity' : 'opportunities'}
      </PageHead>
      <section className="card work-filters" aria-label="Work filters">
        <nav aria-label="Opportunity type">
          <Filter href={href({ types: [] })} active={!types.length}>All types <span className="n">{matching.length}</span></Filter>
          {LEAD_TYPES.map(type => (
            <Filter key={type} href={href({ types: types.includes(type) ? types.filter(t => t !== type) : [...types, type] })} active={types.includes(type)}>
              {type} <span className="n">{matching.filter(lead => lead.lead_type === type).length}</span>
            </Filter>
          ))}
        </nav>
        <div className="inline work-filter-controls">
          <nav className="work-segments" aria-label="Owner">
            {OWNERS.map(([key, text]) => (
              <Link key={key} href={href({ owner: key })} aria-current={owner === key ? 'true' : undefined} scroll={false}>{text}</Link>
            ))}
          </nav>
          <nav className="work-segments" aria-label="Work status">
            {STATES.map(([key, text]) => (
              <Link key={key} href={href({ state: key })} aria-current={state === key ? 'true' : undefined} scroll={false}>{text}</Link>
            ))}
          </nav>
          <WorkPrivacyToggle checked={privateOnly} href={href({ privateOnly: !privateOnly })} />
        </div>
      </section>
      {rows.length ? (
        <section className="card" aria-label="Work items">
          <div className="tbl-wrap"><table className="tbl work-rows">
            <thead><tr><th scope="col">Type</th><th scope="col">Title</th><th scope="col">Owner</th><th scope="col">Deadline</th><th scope="col">Stage</th><th scope="col">Next step</th></tr></thead>
            <tbody>
              {rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(lead => (
                <tr key={lead.id}>
                  <td><TypeTag type={lead.lead_type} /></td>
                  <td className="work-title">
                    <Link href={'/leads/' + lead.id}>{lead.title}</Link>{' '}
                    {lead.visibility === 'Private' ? <span className="badge b-warn">Private</span> : null}
                    <span className="sub"><Ref code={lead.ref_code} />{lead.funder_buyer ? ' · ' + lead.funder_buyer : ''}</span>
                  </td>
                  <td><Who name={nameOf(members, lead.assigned_to) || 'Unassigned'} m={members.find(member => member.id === lead.assigned_to)} meId={me} /></td>
                  <td><Due deadline={lead.deadline} /></td>
                  <td><StagePill s={lead.stage} /></td>
                  <td className="work-next">{lead.next_step || <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {pages > 1 ? <nav className="inline work-pager" aria-label="Work pages">
            {current > 1 ? <Link className="btn btn-sm" href={href({ page: current - 1 })}>Previous</Link> : <span />}
            <span className="muted">Page {current} of {pages}</span>
            {current < pages ? <Link className="btn btn-sm" href={href({ page: current + 1 })}>Next</Link> : <span />}
          </nav> : null}
        </section>
      ) : <Empty title="No matching work items" action={{ href: '/intake', label: 'Open New Opportunities' }}>Adjust the filters or review opportunities waiting to be verified.</Empty>}
    </>
  );
}

function Filter({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return <Link className={'fchip' + (active ? ' on' : '')} aria-current={active ? 'true' : undefined} href={href} scroll={false}>{children}</Link>;
}
