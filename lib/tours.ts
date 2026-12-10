// update 10: guided tours, one per role plus one for everyone. Each step may open a page first (href) and then point
// at an element marked data-tour="…". "{lead}" in an href is replaced with a real open opportunity, "{name}" in a title
// with the person's first name. Steps without a target show a card in the corner so the page stays visible.
// The /help page lists every tour; anyone can replay any of them.
import type { OrgRole } from './types';

export interface TourStep { target?: string; href?: string; title: string; body: string }
export type TourKey = 'everyone' | 'bd' | 'manager' | 'leadership' | 'admin';
export interface Tour { key: TourKey; title: string; who: string; minutes: number; summary: string; steps: TourStep[] }

/** Bump when the tours change enough that everyone should see theirs once more. */
export const TOURS_VERSION = '2026-12-tours-v10';

const WELCOME = (what: string): TourStep => ({ href: '/', title: 'Welcome, {name}', body: `${what} Use Next / Back or the arrow keys; Esc closes. You can replay this tour, or any other role's tour, from Help in the menu.` });
const DONE = (body: string): TourStep => ({ href: '/help', title: 'You are all set', body });

// ---------- shared building blocks (used by several tours) ----------
const nav: TourStep[] = [
  { target: 'search', title: 'Search everything', body: 'Type a title, buyer, bid number or person and press Enter. Results open in All opportunities with your words as a filter.' },
  { target: 'quickadd', title: 'Quick Add: how to add something new', body: 'One menu to add a new lead, contact, event, pre-lead or task, or to import an Excel sheet or a JSON lead file from the crawler. Everything you add gets a permanent reference number (OPP-YYYY-NNNN for leads).' },
  { target: 'bell', title: 'My follow-ups', body: 'The red number is what needs you today: input requests sent to you, chat mentions, tasks, contacts and leads with a follow-up date. Click it for the full list, grouped Overdue / Today / This week / Later.' },
  { target: 'theme', title: 'Light or dark', body: 'The CRM opens in the Graphite & Lavender dark theme. The sun / moon switches to light; your choice is remembered on this browser.' },
  { target: 'account', title: 'Profile, PIN and tours', body: 'Click your picture for your Profile (picture and API tokens). The lock icon locks the CRM (your PIN opens it again), changes your PIN, signs out, or replays the tour.' }
];
const newOpps: TourStep[] = [
  { href: '/intake', target: 'nav-newopps', title: 'New Opportunities', body: 'Everything the crawler finds, and every lead someone adds or imports, waits here until a person reviews it. The number is how many are waiting.' },
  { href: '/intake', target: 'opps-tabs', title: 'To review · Added to Work · Set aside', body: 'To review is your queue. Added to Work shows what was accepted in the last 30 days; Set aside shows what was rejected or merged in the last 60 days, with the reason.' },
  { href: '/intake', target: 'opps-filters', title: 'Filter by type and by flag', body: 'Pick Domestic or International tenders, Grants, EOI / RFI, CSR or Private / SI. The flag chips show only possible duplicates, corrigenda (a deadline change to verify) or red flags (e.g. a fee demanded). Chips combine; “All types” clears them.' },
  { href: '/intake', target: 'opps-row', title: 'Read one opportunity', body: 'The big number is the crawler’s fit score (0–100) with its priority word (Apply, Consider, Watch, Skip). The dashed box is the crawler’s suggestion: useful, but NOT verified. Click the title to open the full record and check the source document.' },
  { href: '/intake', target: 'addwork', title: 'Add to Work', body: 'When it is real and worth working on: open Add to Work, choose the owner (yourself, Unassigned, or — for managers — anyone), our role (Lead Bidder / Lead Applicant, Consortium member, OEM, Technology partner, Supporting a partner, or Other with your own words) and the lead organization (NCPL, ReMeDi Foundation, or another organization with its type). It keeps its reference number and moves to Screening. Not relevant? Type why and press Set aside — the crawler learns from that note.' }
];
const opportunity: TourStep[] = [
  { href: '/leads/{lead}', target: 'lead-head', title: 'An opportunity, at a glance', body: 'Reference number, type, title and buyer, then the facts that matter: current deadline (amendments show here once verified), value, owner, stage and our role. Below are four separate questions — is the lead correct, are we eligible, should we bid, do we need a partner — and the stage stepper.' },
  { href: '/leads/{lead}', target: 'lead-tabs', title: 'Ten tabs, one record', body: 'Overview, Chat, Source & amendments, Eligibility (clause by clause), Fit & risk, Go / No-go, Partners, Documents (with files), Tasks, Proposal and Activity (the full history). Numbers on a tab mean something there needs attention.' },
  { href: '/leads/{lead}?tab=overview', target: 'role-card', title: 'Our role and lead organization', body: 'Say who leads the bid or application and what we do in it. Pick “Other” to type your own role, or to name another lead organization (e.g. a university or NGO) with its type. Saved changes appear in Activity.' },
  { href: '/leads/{lead}?tab=overview', target: 'input-panel', title: 'Request input', body: 'Stuck on a question? Press Request input, tick one or more people, write the question and keep or remove the due date (two days ahead by default). Each person answers Yes, pursue / No / Need more info with a note. Their answers show here and in Activity. They are advice, not a Go approval. Only you can withdraw your request.' },
  { href: '/leads/{lead}?tab=chat', target: 'chat', title: 'Chat (instead of WhatsApp)', body: 'Talk about this opportunity in one place. Type @ and a first name (or use @ Mention) to bring someone in: they see it in My follow-ups. Reply to a message, or edit and delete your own. It refreshes every 5 seconds, so two people can talk live. Ctrl / ⌘ + Enter sends.' },
  { href: '/leads/{lead}?tab=documents', target: 'files', title: 'Files', body: 'Attach the tender PDF, annexures, your proposal, photos or a short video (up to 50 MB; PDF, Office, images, CSV, ZIP, MP4/WebM, MP3). Files go to private storage. Download opens a link that works for 60 seconds. Restricted files (financial, banking, personal) are visible only to roles allowed to see restricted documents. Above the files: the tender-document register and the Google Drive folder.' },
  { href: '/leads/{lead}?tab=eligibility', target: 'tab-body', title: 'Eligibility, clause by clause', body: 'Add each requirement from the tender (turnover, experience, certificates…) and mark it Meets, Does not meet, Partner may cover or Needs clarification, with evidence from the knowledge base. “Meets directly” cannot be set while a mandatory clause is unmet.' },
  { href: '/leads/{lead}?tab=decision', target: 'tab-body', title: 'Go / No-go', body: 'Anyone allowed can recommend Go or No-go with a reason; someone with approval rights approves or returns it. “In preparation” and later stages need an approved Go.' }
];

export const TOURS: Record<TourKey, Tour> = {
  everyone: {
    key: 'everyone', title: 'What is new (everyone)', who: 'Every role', minutes: 3,
    summary: 'The new look, New Opportunities, Request input, Chat, Files, profile pictures and API tokens.',
    steps: [
      WELCOME('Here is what changed in this release, in about three minutes.'),
      { target: 'nav-newopps', title: 'New Opportunities', body: 'Replaces Crawler intake. Crawler and imported leads, sorted by fit, with filters and an Add to Work button.' },
      { href: '/', target: 'awaiting', title: 'Awaiting your input', body: 'When someone asks you a question on an opportunity, it appears at the top of your Dashboard. Answer right there: Yes, pursue / No / Need more info.' },
      { href: '/leads/{lead}?tab=chat', target: 'chat', title: 'Chat on every opportunity', body: 'A Chat tab on every record, with @mentions, replies and edits. Use it instead of the WhatsApp group so decisions stay with the opportunity.' },
      { href: '/leads/{lead}?tab=documents', target: 'files', title: 'Files', body: 'Upload files to an opportunity; they are stored privately and downloaded with a short-lived link.' },
      { href: '/profile', target: 'profile-picture', title: 'Your picture', body: 'Choose initials with a colour, an illustrated character, or a photo. In lists you see yourself as “Me”.' },
      { href: '/profile', target: 'tokens', title: 'API tokens (optional)', body: 'Only if you use scripts or tools: a personal token lets them read or post as you, limited to the scopes you tick and to what your role allows. Shown once; revoke any time.' },
      DONE('Each role has its own detailed tour on the Help page. Start with yours.')
    ]
  },
  bd: {
    key: 'bd', title: 'BD Executive: full walkthrough', who: 'BD Executive', minutes: 10,
    summary: 'Your day: find and add leads, review new opportunities, own them, ask for input, chat, files, tasks and follow-ups.',
    steps: [
      WELCOME('This walkthrough shows a BD Executive’s whole day in the CRM: what you can do, and how to add new things. About ten minutes.'),
      { href: '/', target: 'focus', title: 'Your Dashboard', body: 'The top qualified leads to decide on (approvals first, then priority and closing date), anything people asked you, and recent activity. Most days start here.' },
      ...nav,
      { href: '/leads/new', target: 'new-lead-form', title: 'Add a lead by hand', body: 'Heard about a tender on WhatsApp, from a client or on GeM? Fill the title, type and category; everything else is optional (the link can be NA). Press Add. It gets a reference number and waits in New Opportunities like a crawler lead. For many rows at once, use Quick Add → Import.' },
      ...newOpps,
      ...opportunity,
      { href: '/leads/{lead}', target: 'owner-card', title: 'Take it, or give it back', body: 'If nobody owns an opportunity you can take it. You can give back your own. Moving work between other people is for managers.' },
      { href: '/leads/{lead}', target: 'stage-card', title: 'Move the stage', body: 'Identified → Screening → Under consideration → Partnering → In preparation → Submitted → Clarification → Won / Lost / Dropped / Banked. The stage is the one thing everyone reads, so keep it current.' },
      { href: '/leads/{lead}?tab=tasks', target: 'tab-body', title: 'Tasks', body: 'Break the work down: “get CA turnover certificate”, “ask partner for experience letter”. Give each task an owner and due date; finishing one needs a short note. Your open tasks are also under Tasks in the menu.' },
      { href: '/tracker', target: 'nav-tracker', title: 'Lead Tracker', body: 'The BD workbook as a board: drag a card from Lead Identified to Won, filter by category, owner, size or geography, and switch to Table view for the spreadsheet layout.' },
      { href: '/followups', target: 'bell', title: 'Keep your follow-ups clear', body: 'Each morning, open My follow-ups and work down the Overdue and Today groups. Input requests and @mentions for you are listed first.' },
      DONE('You can replay this tour, or read the outline of every role’s tour, from Help. Questions about permissions go to your admin.')
    ]
  },
  manager: {
    key: 'manager', title: 'Manager (VP / GM): run the desk', who: 'VP, GM', minutes: 8,
    summary: 'Review and assign, verify deadline changes, keep the review queue empty, use input requests and chat with the team.',
    steps: [
      WELCOME('This walkthrough is for VPs and GMs who keep the pipeline moving: assign work, verify changes, and help the team decide. About eight minutes.'),
      { href: '/', target: 'focus', title: 'Your Dashboard', body: 'Qualified leads to decide on, approvals waiting, questions for you, and team activity.' },
      ...nav.slice(0, 3),
      ...newOpps,
      { href: '/review', target: 'nav-review', title: 'Review queue', body: 'Everything that needs a person before an opportunity can move on: decisions waiting for approval, deadline amendments to verify, eligibility to review, missing documents, unverified leads and duplicates. Filter by owner; each row opens the right place.' },
      { href: '/leads/{lead}', target: 'owner-card', title: 'Assign and reassign', body: 'Give an unassigned opportunity an owner. Moving work from one person to another depends on your role’s permissions (Settings → Roles & permissions).' },
      ...opportunity.slice(2),
      { href: '/leads/{lead}?tab=source', target: 'tab-body', title: 'Verify deadline changes', body: 'A corrigendum or amendment is recorded with its source. It never moves the active deadline until someone with “verify amendments” checks it here or in the Review queue.' },
      { href: '/tasks', target: 'nav-tasks', title: 'Tasks across the team', body: 'See and assign tasks for any opportunity; filter to overdue ones.' },
      { href: '/reports', target: 'nav-reports', title: 'Reports', body: 'Pipeline by stage and category, conversion, proposals by person, No-go reasons and workload. Every page can be exported to Excel or printed.' },
      DONE('The BD Executive tour on the Help page shows the same screens from your team’s side.')
    ]
  },
  leadership: {
    key: 'leadership', title: 'Leadership (CEO / CTO): decide fast', who: 'CEO, CTO', minutes: 6,
    summary: 'See what needs a decision, approve Go / No-go, answer input requests, and read the reports.',
    steps: [
      WELCOME('This walkthrough is for leadership: what needs your decision, how to approve, and where to see the whole pipeline. About six minutes.'),
      { href: '/', target: 'focus', title: 'Your top leads to decide on', body: 'The short list: approvals first, then priority, fit and closing date. Everything else is one click away.' },
      { href: '/', target: 'awaiting', title: 'Questions for you', body: 'When the team asks for your view, it appears here. Answer in one click with a short note — it is advice, the Go / No-go stays a separate approval.' },
      { href: '/review', target: 'nav-review', title: 'Approvals', body: 'The Review queue’s “Waiting on approval” tab lists every Go / No-go recommendation. Open one, read the reason and the eligibility summary, then approve or return it with a question.' },
      { href: '/leads/{lead}?tab=decision', target: 'tab-body', title: 'Approve or return', body: 'On the Go / No-go tab you see who recommended what and why. Approve, or return it with the one thing you need answered.' },
      { href: '/leads/{lead}?tab=chat', target: 'chat', title: 'Chat', body: 'Ask the owner directly on the opportunity instead of WhatsApp: @mention them. The conversation stays with the record.' },
      { href: '/leads/{lead}?tab=documents', target: 'files', title: 'Restricted files', body: 'Your role can see restricted files (financial, banking, personal). Others do not even see that they exist.' },
      { href: '/reports', target: 'nav-reports', title: 'Reports', body: 'Pipeline health, conversion, proposals by person, No-go reasons and workload, for any period. Export or print from the top right.' },
      { href: '/tracker', target: 'nav-tracker', title: 'Lead Tracker', body: 'The board view of the whole pipeline with counts and ₹ value by status.' },
      ...nav.slice(3),
      DONE('The Help page has every role’s tour if you want to see what your team sees.')
    ]
  },
  admin: {
    key: 'admin', title: 'Admin: people, permissions and settings', who: 'Admins', minutes: 6,
    summary: 'Approve who can sign in, set roles, tune permissions, import data, connect integrations, and look after tokens.',
    steps: [
      WELCOME('This walkthrough is for admins: who can sign in, what each role may do, imports and integrations. About six minutes.'),
      { href: '/team', target: 'nav-team', title: 'Users & access', body: 'Add an email or a whole company domain (e.g. @neurosynaptic.com) to the access list so people can sign in. Then set each person’s organisation role (CEO, CTO, VP, GM, BD Executive) and who is an admin.' },
      { href: '/settings/permissions', target: 'nav-settings', title: 'Roles & permissions', body: 'A grid of what each role may do: read, create, edit, assign, approve, export, administer. Each cell is Proposed, Open question or Confirmed. The database enforces this grid, not just the screens. API tokens never exceed it.' },
      { href: '/settings/import', target: 'nav-settings', title: 'Imports', body: 'Upload an Excel sheet or a JSON lead file from the crawler. Duplicates are matched and updated, never doubled; new leads go to New Opportunities.' },
      { href: '/settings/integrations', target: 'nav-settings', title: 'Integrations', body: 'Google Drive folders per opportunity and the integration log. Nothing posts or sends without being switched on here.' },
      { href: '/profile', target: 'tokens', title: 'API tokens', body: 'People create their own tokens with scopes and an expiry of up to 90 days. You can see and revoke anyone’s token. A token stops working when its owner leaves the access list or loses a permission.' },
      { href: '/activity', title: 'Team activity and audit', body: 'Every change to opportunities, permissions, files and tokens is in the history and the audit log, with who and when.' },
      DONE('Before each release, run the database update on STAGING first (STAGING_AND_PRODUCTION.md), then on production.')
    ]
  }
};

/** The tour someone sees first: their role's tour (admins who are not leadership get the admin tour). */
export function tourFor(orgRole: OrgRole, isAdmin: boolean): TourKey {
  if (orgRole === 'BD Executive') return 'bd';
  if (orgRole === 'VP' || orgRole === 'GM') return 'manager';
  if (orgRole === 'CEO' || orgRole === 'CTO') return 'leadership';
  return isAdmin ? 'admin' : 'everyone';
}
