import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { NavLinks } from '@/components/NavLinks';
import { ActionPopover } from '@/components/ActionPopover';
import { AutoSubmitSelect } from '@/components/AutoSubmit';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Avatar, Icon } from '@/components/ui';
import { demoActAsAction } from '@/app/actions';
import { getSession, listLeads, listMembers } from '@/lib/data';
import { listTasks } from '@/lib/data-ext';
import { listBdEvents, myFollowups } from '@/lib/outreach';
import { appEnv, isDemo, supabaseConfig } from '@/lib/env';
import { listInputRequests, pendingFor } from '@/lib/requests';
import { todayIST } from '@/lib/format';
import { can } from '@/lib/perm';
import { isOpen, isOverdue } from '@/lib/views';
import { isOpenWork } from '@/lib/work';
import { lockAction } from '@/app/pin-actions';
import { getPin } from '@/lib/pin';
import { pinSecret } from '@/lib/pin-cookie';
import { ProductTour, ReplayTourButton } from '@/components/ProductTour';
import { TOURS, tourFor } from '@/lib/tours';
import { getOnboarding, TOUR_VERSION } from '@/lib/onboarding';
import { ACTIVE_STAGES, tierOf } from '@/lib/types';

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  await connection();
  if (!isDemo() && !supabaseConfig()) return <SetupNeeded />;
  const session = await getSession();
  if (!session) redirect('/login');
  // TPIN: everyone sets a PIN once after their first email sign-in (skipped if update-6.sql is not installed yet).
  if (pinSecret() && !(await getPin(session.user.id).catch(() => true))) redirect('/set-pin');
  if (!session.isMember) return <NotApproved email={session.user.email} />;

  const me = session.user.id;
  const today = todayIST();
  const [leads, tasks, members, events, fu, ob, asks] = await Promise.all([
    listLeads(), listTasks(), session.demo ? listMembers() : Promise.resolve([]), listBdEvents(), myFollowups(me), getOnboarding(me), listInputRequests()
  ]);
  const newOpps = leads.filter(l => l.verification === 'Unverified' && isOpen(l)).length;
  const myAsks = asks.filter(r => pendingFor(r, me)).length;
  const env = appEnv();
  // First login after this release: product tour once; "New" badges until each new page is opened.
  const showTour = !!ob && ob.tour_version !== TOUR_VERSION;
  const isNew = (k: string) => !!ob && !ob.seen_features.includes(k);
  const open = leads.filter(l => isOpen(l));
  // A real open opportunity for the tours to open (one already in Work if possible).
  const tourLead = (open.find(l => l.verification === 'Correct' && (ACTIVE_STAGES as string[]).includes(l.stage)) || open[0])?.id ?? null;
  const name = session.user.full_name || session.user.email;
  const isAdmin = session.user.role === 'admin';
  const tier = tierOf(session.orgRole, isAdmin);
  const due = myAsks + fu.contacts.filter(c => c.followup_on! <= today).length + fu.preLeads.filter(p => p.due_on && p.due_on <= today).length
    + tasks.filter(t => t.assignee === me && (t.status === 'Open' || t.status === 'In progress') && t.due_on && t.due_on <= today).length;
  const outreach = can(session, 'outreach.read');
  // update 12: the Team badge counts only what waits on me: questions to answer, items returned to me, my overdue items
  const waitingOnMe = myAsks + leads.filter(l => l.assigned_to === me && isOpenWork(l) && (l.approval_status === 'Returned' || isOverdue(l))).length;
  const canAddLead = can(session, 'opp.create');
  const canAddOutreach = can(session, 'outreach.edit');
  const canAddTask = can(session, 'tasks.create');

  return (
    <div className="shell v5">
      <aside className="rail" aria-label="Main navigation">
        <Link href="/" className="brandmark" aria-label="ReMeDi CRM Home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/remedi-wordmark.png" alt="ReMeDi" width={876} height={380} />
          <span>Opportunity CRM</span>
        </Link>
        <Suspense>
          {/* update 12: six main items for every role, everything else under More (old pages still open by link) */}
          <NavLinks title="Main menu" items={[
            { href: '/', label: 'Home', icon: <Icon name="home" /> },
            { href: '/work', label: 'Work', icon: <Icon name="list" />, match: '/work', tour: 'nav-work' },
            { href: '/intake', label: 'New Opportunities', count: newOpps || undefined, icon: <Icon name="spark" />, match: '/intake', tour: 'nav-newopps', feature: 'newopps', isNew: isNew('newopps') },
            { href: '/team', label: tier === 'BDO' ? 'My work' : 'Team', count: waitingOnMe || undefined, alert: waitingOnMe > 0, icon: <Icon name="users" />, match: '/team', tour: 'nav-team' },
            { href: '/insights', label: 'Insights', icon: <Icon name="chart" />, match: '/insights', tour: 'nav-insights' }
          ]} />
          <NavLinks title="More" collapsible items={[
            ...(outreach ? [{ href: '/people', label: 'People & PoCs', icon: <Icon name="users" />, match: '/people', tour: 'nav-people', feature: 'people', isNew: isNew('people') }] : []),
            ...(outreach ? [{ href: '/events', label: 'Events', icon: <Icon name="calendar" />, match: '/events', tour: 'nav-events', feature: 'events', isNew: isNew('events') }] : []),
            ...(canAddLead ? [{ href: '/funders', label: 'Find funders', icon: <Icon name="search" />, match: '/funders' }] : []),
            { href: '/partners', label: 'Partners', icon: <Icon name="users" />, match: '/partners' },
            { href: '/knowledge', label: 'Company Documents', icon: <Icon name="book" />, match: '/knowledge' },
            { href: '/news', label: 'News', icon: <Icon name="news" />, match: '/news' },
            { href: '/help', label: 'Help & tours', icon: <Icon name="book" />, match: '/help', tour: 'nav-help', feature: 'help', isNew: isNew('help') }
          ]} />
          {isAdmin ? <NavLinks title="Admin" collapsible items={[
            { href: '/settings', tour: 'nav-settings', label: 'Settings', icon: <Icon name="gear" />, match: '/settings' },
            { href: '/settings/access', tour: 'nav-admin', label: 'Users & access', icon: <Icon name="users" />, match: '/settings/access' }
          ]} /> : null}
        </Suspense>
        {session.demo ? (
          <form action={demoActAsAction} className="demo-as">
            <span>Demo: view as</span>
            <AutoSubmitSelect name="as" defaultValue={me} label="View the demo as another sample user">
              {members.map(m => <option key={m.id} value={m.id}>{m.full_name} — {m.org_role}{m.role === 'admin' ? ' (admin)' : ''}</option>)}
            </AutoSubmitSelect>
          </form>
        ) : null}
      </aside>
      <div className="workspace">
        <header className="topbar">
          <form action="/leads" className="topsearch" role="search" data-tour="search">
            <Icon name="search" />
            <label className="sr-only" htmlFor="q">Search leads, organisations, people</label>
            <input id="q" name="q" type="search" placeholder="Search leads, organisations, people…" autoComplete="off" />
            <input type="hidden" name="show" value="all" />
          </form>
          {canAddLead || canAddOutreach || canAddTask ? <ActionPopover className="quickadd" tour="quickadd">
            <summary className="btn btn-primary"><Icon name="plus" />New</summary>
            <nav className="qa-menu" aria-label="New and import">
              {canAddLead ? <Link href="/leads/new">New lead</Link> : null}
              {canAddOutreach ? <>
                <Link href="/people?add=1">New contact</Link>
                <Link href="/events?add=1">New event</Link>
                <Link href="/pre-leads?add=1">New pre-lead</Link>
              </> : null}
              {canAddTask ? <Link href="/tasks">New task</Link> : null}
              {canAddLead ? <>
                <Link href="/settings/import">Import leads (Excel)</Link>
                <Link href="/settings/import#json">Upload lead file (JSON)</Link>
              </> : null}
            </nav>
          </ActionPopover> : null}
          <div className="topright">
            <Link href="/followups" className="iconbtn" aria-label={`My follow-ups: ${due} due`} title="My follow-ups" data-tour="bell">
              <Icon name="bell" />{due ? <span className="dotcount">{due > 9 ? '9+' : due}</span> : null}
            </Link>
            <span data-tour="theme"><ThemeToggle /></span>
            <div className="userchip">
              <Link href="/profile" aria-label="Your profile" className="userchip-av"><Avatar name={name} m={session.user} size="lg" /></Link>
              <div><b>{name}</b><span>{tier}</span></div>
              <ActionPopover className="usermenu" tour="account">
                <summary className="iconbtn" aria-label="Account menu" title="Account"><Icon name="lock" /></summary>
                <div className="usermenu-pop">
                  <Link href="/profile">Profile picture</Link>
                  <ReplayTourButton />
                  {pinSecret() ? <form action={lockAction}><button type="submit">Lock now (PIN to reopen)</button></form> : null}
                  {pinSecret() ? <Link href="/set-pin">Change PIN</Link> : null}
                  {!session.demo ? <form action="/auth/signout" method="post"><button type="submit">Sign out (email link next time)</button></form> : null}
                </div>
              </ActionPopover>
            </div>
          </div>
        </header>
        <main className="main" id="main">
          <div className="print-head" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/remedi-wordmark.png" alt="" />
            <div className="ph-meta"><b>ReMeDi Lead Tracker</b> · Internal — Neurosynaptic Communications<br />Printed by {name} ({session.orgRole}) · {new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST</div>
          </div>
          {env === 'staging' ? <div className="env-banner" role="status"><b>STAGING</b> · a copy of live data for testing. Changes here never reach the live CRM.</div> : null}
          {session.demo ? <div className="demo-banner">Demo mode: crawler leads from the supplied rounds plus entries marked [Sample]. Stored on this computer only.</div> : null}
          {children}
        </main>
        <ProductTour tours={TOURS} autoKey={showTour ? tourFor(session.orgRole, session.user.role === 'admin') : null} name={name} leadId={tourLead} />
      </div>
    </div>
  );
}

function SetupNeeded() {
  return (
    <div className="login"><div className="box">
      <div className="eyebrow">Setup needed</div>
      <h1>Connect the database</h1>
      <p>Add these environment variables in Vercel (Project → Settings → Environment Variables), then redeploy:</p>
      <ul className="mono">
        <li>NEXT_PUBLIC_SUPABASE_URL</li><li>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</li><li>SUPABASE_SECRET_KEY</li><li>INGEST_TOKEN</li><li>CRON_SECRET</li>
      </ul>
      <p className="muted">The README in the project lists where to find each value.</p>
    </div></div>
  );
}

function NotApproved({ email }: { email: string }) {
  return (
    <div className="login"><div className="box">
      <div className="eyebrow">Access pending</div>
      <h1>{email} isn&apos;t on the team list yet</h1>
      <p>Ask an admin to add your email (or your company domain) on the Users &amp; access page, then sign in again.</p>
      <form action="/auth/signout" method="post"><button className="btn" type="submit">Sign out</button></form>
    </div></div>
  );
}
