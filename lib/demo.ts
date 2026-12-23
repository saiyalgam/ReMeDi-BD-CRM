// In-memory sample data for DEMO_MODE=1 (local preview only). Lead rows come from the real crawler rounds in
// demo-data.json; everything else marked [Sample] is fictional and exists only so every screen has something to show.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import raw from './demo-data.json';
import { normalizeIngestRow } from './leadtype';
import { todayIST } from './format';
import { LEAD_DEFAULTS } from './defaults';
import { defaultRolePerms } from './perm';
import { LEGACY_STAGE } from './types';
import type {
  AccessRule, Activity, AuditEntry, Criterion, DeadlineRec, DocRequest, IngestRun, IntegrationEvent, KbDoc, Lead, LeadDoc, LeadPartner,
  Member, NewsFeed, NewsItem, Partner, RelNote, Relationship, Requirement, Risk, RolePerm, SavedView, Score, Task,
  DriveFile, DriveFolder, IntegrationSettings, KbClaim, KbEvidence, BdContact, BdEvent, BdLearning, Cohort, PreLead, InputRequest, LeadMessage, LeadFile, ApiToken, LeadViewer, SearchTerm, SearchPage, SearchRun, ApiUsage } from './types';

export interface DemoStore {
  members: Member[]; leads: Lead[]; activity: Activity[]; news: NewsItem[]; feeds: NewsFeed[];
  access: AccessRule[]; runs: IngestRun[]; nextId: number;
  rolePerms: RolePerm[]; requirements: Requirement[]; risks: Risk[]; criteria: Criterion[]; scores: Score[];
  deadlines: DeadlineRec[]; docs: LeadDoc[]; docRequests: DocRequest[]; tasks: Task[]; partners: Partner[]; leadPartners: LeadPartner[];
  kb: KbDoc[]; relationships: Relationship[]; relNotes: RelNote[]; events: IntegrationEvent[]; views: SavedView[]; audit: AuditEntry[];
  refSeq: number; seq: number;
  // update 6: TPIN hashes (demo only; production keeps them in user_pins)
  pins?: { user_id: string; pin_hash: string; failed_count: number; locked: boolean; updated_at: string }[];
  // update 7: first-login product tour and "New" badges
  onboarding?: { user_id: string; tour_version: string | null; tour_done_at: string | null; seen_features: string[] }[];
  // update 4 (optional so an older demo file on disk still loads)
  kbEvidence?: KbEvidence[]; claims?: KbClaim[]; driveFolders?: DriveFolder[]; driveFiles?: DriveFile[]; settings?: IntegrationSettings;
  // update 5 (seeded on first use when missing)
  bdEvents?: BdEvent[]; contacts?: BdContact[]; learnings?: BdLearning[]; preLeads?: PreLead[]; cohorts?: Cohort[];
  // update 9: input requests (seeded on first use when missing)
  inputRequests?: InputRequest[];
  // update 10: chat, files, API tokens (token_hash only, never the token)
  messages?: LeadMessage[]; files?: LeadFile[]; apiTokens?: (ApiToken & { token_hash: string })[];
  // update 11: people invited to private items
  viewers?: LeadViewer[];
  privateSampleSeeded?: boolean;
  // update 12: last sign-in per member (Supabase keeps this in auth.users) and the Team / Insights sample history
  lastSeen?: Record<string, string>;
  insightsSampleSeeded?: boolean;
  // update 13: daily search and funder data (sample answers, no real calls)
  search?: { terms: SearchTerm[]; pages: SearchPage[]; runs: SearchRun[] };
  usage?: ApiUsage[];
  funderCache?: Record<string, { payload: unknown; fetched_at: string }>;
}

const ME = '00000000-0000-4000-8000-000000000001';
const A = '00000000-0000-4000-8000-000000000002';
const B = '00000000-0000-4000-8000-000000000003';
const CTO = '00000000-0000-4000-8000-000000000004';
const VP = '00000000-0000-4000-8000-000000000005';
const GM = '00000000-0000-4000-8000-000000000006';
const ADM = '00000000-0000-4000-8000-000000000007';

// Names from the BD workbooks: leads to validate, never confirmed partners (same seed as update-3.sql).
export const PARTNER_SEED: [string, string | null, 'Organisation' | 'Person', Partner['verification'], string][] = [
  ['Raj Kumari Foundation (RKF)', 'RKF', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: partner on "CSR AFSL". Separate legal entity; do not use its documents as NCPL\'s.'],
  ['Codiant Technologies', 'Codient (workbook spelling)', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026 (Pre-leads, as "Codient"): system-integration collaboration. Confirm legal name and spelling.'],
  ['Equa Medical', 'Equa-Medical', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: Panama and Ecuador projects.'],
  ['TrioTree', 'Triotree', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: named on J&K telemedicine tender; MoU discussion in Pre-leads.'],
  ['TDH', null, 'Organisation', 'Unidentified', 'BusinessPipeline 29 Sep 2026: Sundarbans grant and pulmonary-studies proposal. Exact entity to be confirmed.'],
  ['Gurumauli Foundation, Pune', null, 'Organisation', 'Unidentified', 'Mentioned in team discussion. Identity and capabilities not verified.'],
  ['CCAMP', 'C-CAMP', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: CardiVU-PRO Wadhwani Foundation application.'],
  ['Firstmillion', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: Church Project NE (CSR).'],
  ['Qserve Pune', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: eSanjeevani Project Thane.'],
  ['Appzoy', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: "to be involved" in Equa-Medical Ecuador.'],
  ['Divine Spectrum', 'Divine Spectrum SDN BHD', 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026 (Pre-leads): RFI for kiosks.'],
  ['CBR', null, 'Organisation', 'Unidentified', 'BusinessPipeline 29 Sep 2026: "CBR Devices requirement". Organisation type and full name to be confirmed.'],
  ['Marina', null, 'Organisation', 'Unidentified', 'BusinessPipeline 29 Sep 2026: named on J&K telemedicine tender. Whether an organisation or a person is unclear.'],
  ['Nitin Chouthai', null, 'Person', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: newborn incubator transporter feasibility (US).'],
  ['Ameya Pethe', null, 'Person', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026: newborn incubator transporter feasibility (US).'],
  ['GenetixBiotech', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026 (Pre-leads): exploring an association.'],
  ['Akash Enterprise', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026 (Pre-leads): GeM tender specialist.'],
  ['COEP Tech', null, 'Organisation', 'Needs confirmation', 'BusinessPipeline 29 Sep 2026 (Pre-leads): Smart Villages Initiative partner.'],
  ['London-based organisation (Mozambique project)', null, 'Organisation', 'Unidentified', 'Unidentified—needs confirmation. Mentioned in connection with a Mozambique project; do not state a relationship.']
];

export const CRITERIA_SEED: [Criterion['kind'], string, number, string | null][] = [
  ['Government / PSU tender', 'Scope matches ReMeDi products / services', 3, 'POC diagnostics, telemedicine, screening or implementation are a core part of the scope'],
  ['Government / PSU tender', 'Eligibility (turnover, experience, certifications)', 3, 'Based on the clause-level eligibility review, not the crawler guess'],
  ['Government / PSU tender', 'Commercial terms (EMD, payment, capex)', 2, 'Upfront capital, payment cycle and reimbursement risk'],
  ['Government / PSU tender', 'Delivery capacity and geography', 2, 'Locations, staffing, partner availability'],
  ['Government / PSU tender', 'Strategic value', 1, 'Reference value, state relationship, follow-on potential'],
  ['International tender', 'Scope matches ReMeDi products / services', 3, null],
  ['International tender', 'Country medical-device regulation', 3, 'Registration route and timeline in that country'],
  ['International tender', 'Local partner / consortium readiness', 3, 'Required local partner, JV rules, supplier registration (e.g. UNGM)'],
  ['International tender', 'Commercial and currency risk', 2, null],
  ['International tender', 'Strategic value', 1, null],
  ['Grant / award', 'Fit with funder priorities', 3, null],
  ['Grant / award', 'Applicant eligibility (entity, geography)', 3, 'Which entity applies: NCPL, ReMeDi Foundation or RKF'],
  ['Grant / award', 'Evidence and outcomes we can show', 2, null],
  ['Grant / award', 'Effort vs award size', 1, null],
  ['CSR', 'Alignment with CSR focus and Schedule VII', 3, null],
  ['CSR', 'Implementing entity eligibility (12A/80G, CSR-1)', 3, 'Which entity can receive CSR funds'],
  ['CSR', 'Relationship strength', 2, null],
  ['CSR', 'Programme size and margin', 1, null],
  ['Relationship lead', 'Decision-maker access', 3, null],
  ['Relationship lead', 'Clear need for ReMeDi', 2, null],
  ['Relationship lead', 'Path to a funded opportunity', 2, null]
];

function build(): DemoStore {
  const members: Member[] = [
    { id: ME, email: 'ceo.demo@neurosynaptic.com', full_name: 'Demo CEO', role: 'admin', org_role: 'CEO' },
    { id: CTO, email: 'cto.demo@neurosynaptic.com', full_name: 'Demo CTO', role: 'member', org_role: 'CTO' },
    { id: VP, email: 'vp.demo@neurosynaptic.com', full_name: 'Demo VP', role: 'member', org_role: 'VP' },
    { id: GM, email: 'gm.demo@neurosynaptic.com', full_name: 'Demo GM', role: 'member', org_role: 'GM' },
    { id: A, email: 'anita.sample@neurosynaptic.com', full_name: 'Anita (sample)', role: 'member', org_role: 'BD Executive' },
    { id: B, email: 'rahul.sample@neurosynaptic.com', full_name: 'Rahul (sample)', role: 'member', org_role: 'BD Executive' }
  ];
  const now = new Date().toISOString();
  const today = todayIST();
  const daysFrom = (n: number) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  const leads: Lead[] = [];
  const activity: Activity[] = [];
  const deadlines: DeadlineRec[] = [];
  let id = 1, aid = 1, seq = 1, ref = 1;
  for (const row of raw as Record<string, unknown>[]) {
    const n = normalizeIngestRow(row, todayIST());
    if (!n.ok) continue;
    const created = `${n.lead.found_on}T03:30:00.000Z`;
    const lead = { ...LEAD_DEFAULTS, ...n.lead, id: id++, ref_code: `OPP-${n.lead.found_on.slice(0, 4)}-${String(ref++).padStart(4, '0')}`, created_at: created, updated_at: created } as Lead;
    leads.push(lead);
    activity.push({ id: aid++, lead_id: lead.id, actor: null, action: 'created', detail: `Found by the crawler (${n.lead.source || 'unknown source'})`, created_at: created });
    if (lead.deadline) deadlines.push({ id: seq++, lead_id: lead.id, kind: 'Original', deadline: lead.deadline, previous: null, source: lead.source, source_url: lead.url, verified: true, verified_by: null, verified_at: created, rejected: false, note: null, created_by: null, created_at: created });
  }
  const log = (lead_id: number, actor: string | null, action: Activity['action'], detail: string, at = now) => activity.push({ id: aid++, lead_id, actor, action, detail, created_at: at });
  const find = (part: string) => leads.find(x => x.title.toLowerCase().includes(part.toLowerCase()));
  // A few worked examples so every screen has something to show
  const set = (uidPart: string, patch: Partial<Lead>, note?: string, hoursAgo = 2) => {
    const l = find(uidPart);
    if (!l) return undefined;
    const at = ago(hoursAgo);
    Object.assign(l, patch, { updated_at: at });
    if (patch.verification) { l.verified_by = patch.verified_by ?? ME; l.verified_at = at; log(l.id, l.verified_by, 'verified', patch.verification + (note ? ': ' + note : ''), at); }
    if (patch.assigned_to) { l.assigned_at = at; log(l.id, GM, 'assigned', 'Assigned to ' + members.find(m => m.id === patch.assigned_to)!.full_name, at); }
    if (patch.decision && patch.decision !== 'Undecided') log(l.id, l.decided_by ?? ME, 'decision', patch.decision + (patch.decision_reason ? ': ' + patch.decision_reason : ''), at);
    if (patch.stage && patch.stage !== 'Identified') log(l.id, l.assigned_to ?? ME, 'stage', 'Identified → ' + patch.stage, at);
    if (patch.recommended_decision) log(l.id, l.recommended_by, 'recommendation', `Recommended ${patch.recommended_decision}: ${patch.recommendation_reason || ''}`, at);
    if (patch.eligibility_status && patch.eligibility_status !== 'Not assessed') log(l.id, l.eligibility_by, 'eligibility', patch.eligibility_status + (patch.eligibility_summary ? ': ' + patch.eligibility_summary : ''), at);
    return l;
  };
  set('Catalyse Tech', { verification: 'Correct', verification_note: 'ToR read; certification evidence needed', assigned_to: ME, stage: 'Submitted', decision: 'Go', decision_reason: 'Technical scope fits; certification evidence to attach.', decided_by: ME, decided_at: ago(30), approval_status: 'Approved', applied_on: daysFrom(-3) }, 'ToR read; certification evidence needed', 30);
  set('MSRTC', { verification: 'Correct', assigned_to: A, verified_by: A, decision: 'No-go', decision_reason: 'BOOT model: we fund the set-up and the state reimburses per check-up later; EMD ₹1.52 Cr; needs a funding partner; state payment risk.', decided_by: ME, decided_at: ago(50), approval_status: 'Approved', business_model: 'BOOT / PPP' }, 'Checked on mahatenders', 50);
  const camps = set('health camps for construction workers', {
    verification: 'Correct', assigned_to: B, stage: 'Screening', verified_by: B, eligibility_status: 'Needs clarification', eligibility_by: B, eligibility_at: ago(5),
    eligibility_summary: '[Sample] Turnover clause unclear; experience letters to confirm.', partner_need: 'Unclear',
    recommended_decision: 'Go', recommendation_reason: '[Sample] Screening camps match our kit; go if the turnover clause is clarified.', recommended_by: B, recommended_at: ago(4), approval_status: 'Pending'
  }, undefined, 6);
  set('MIT Solve', { verification: 'Correct', assigned_to: ME, stage: 'In preparation', decision: 'Go', decision_reason: 'Philips Foundation prize fits POC + teleconsult for maternal and cardiac care.', decided_by: ME, decided_at: ago(70), approval_status: 'Approved', contact_name: 'Solve team', contact_email: 'challenges@solve.mit.edu', next_followup: todayIST(), pitch_summary: 'ReMeDi kiosks bring 40+ POC tests and teleconsultation to rural primary care.' }, undefined, 70);
  set('Tele/e-ICUs', { verification: 'Incorrect', verified_by: A }, 'Tele-ICU staffing, not our product', 26);
  set('MRI tele-reporting', { verification: 'Incorrect', verified_by: B }, 'Teleradiology only', 27);
  set('videoconference equipment', { verification: 'Incorrect' }, 'Meeting-room AV', 28);
  const pink = set('Pink Smart Mobile', { verification: 'Duplicate', verified_by: A }, 'Same scheme as the 5-unit SGPGIMS bid', 29);
  if (pink) { const orig = leads.find(x => x.id !== pink.id && /SGPGIMS/i.test(x.title + ' ' + (x.funder_buyer || ''))); if (orig) pink.duplicate_of = orig.id; }
  set('Uttara Kannada', { verification: 'Correct', assigned_to: B, verified_by: B, stage: 'Under consideration' }, undefined, 8);
  set('KITA SEHAT', { assigned_to: A, stage: 'Screening' }, undefined, 9);
  set('Jhpiego', { assigned_to: B }, undefined, 10);
  set('ICMR special call', { verification: 'Correct', assigned_to: A, stage: 'Under consideration', verified_by: A, eligibility_status: 'Potentially eligible with partner', eligibility_by: A, eligibility_at: ago(12), eligibility_summary: '[Sample] Needs an academic co-applicant.', partner_need: 'Required by tender' }, undefined, 12);

  // [Sample] clause-level review on the construction-workers camps tender
  const requirements: Requirement[] = [];
  const risks: Risk[] = [];
  const docs: LeadDoc[] = [];
  const docRequests: DocRequest[] = [];
  const tasks: Task[] = [];
  if (camps) {
    const R = (requirement: string, excerpt: string, necessity: Requirement['necessity'], source_ref: string, evidence: string | null, status: Requirement['status'], confidence: Requirement['confidence'], question: string | null, partner_need: Requirement['partner_need'] = 'Not indicated', gap_type: string | null = null) =>
      requirements.push({ id: seq++, lead_id: camps.id, requirement, excerpt, necessity, source_doc: '[Sample] Tender document', source_ref, evidence, evidence_doc: null, status, confidence, question, partner_need, gap_type, reviewer: B, note: '[Sample] demo entry', extracted: false, sort: requirements.length, created_at: ago(6), updated_at: ago(5) });
    R('Average annual turnover', '[Sample wording] Average turnover of ₹[X] crore over the last three financial years', 'Mandatory', 'Section 4.2(b), p. 18', 'CA turnover certificate (to attach from Knowledge base)', 'Needs clarification', 'Low', 'Does “last three financial years” include FY 2025–26?', 'Not indicated', 'Eligibility');
    R('Similar work experience', '[Sample wording] Two health-camp or screening projects of similar scale', 'Mandatory', 'Section 4.2(c), p. 19', 'Experience letters — to be selected', 'Not assessed', null, null);
    R('Medical-device registration', '[Sample wording] Devices to comply with applicable medical-device rules', 'Mandatory', 'Section 5.1, p. 24', null, 'Needs clarification', 'Medium', 'Which devices in the BOQ need registration certificates?', 'Not indicated', 'Regulatory');
    R('Field staff in every district', '[Sample wording] Bidder to deploy camp teams in all listed districts', 'Unclear', 'Section 6.3, p. 31', null, 'Partner may cover', 'Medium', null, 'Recommended for delivery', 'Local presence / geography');
    R('Consortium allowed', '[Sample wording] Consortium of up to two members permitted', 'Optional', 'Section 4.4, p. 21', null, 'Not assessed', null, null);
    const RK = (factor: string, level: Risk['level'], note: string) => risks.push({ id: seq++, lead_id: camps.id, factor, level, note: '[Sample] ' + note, source: '[Sample] Tender document', updated_by: B, updated_at: ago(5) });
    RK('EMD, bid security and performance security', 'Medium', 'EMD by bank guarantee; amount to be read from the BOQ.');
    RK('Time to first revenue and reimbursement', 'High', 'Payment after each camp batch is verified.');
    RK('Missing or unavailable RFP documents', 'High', 'BOQ annexure not on the portal.');
    docs.push({ id: seq++, lead_id: camps.id, name: '[Sample] Tender document', kind: 'RFP', version: 'v1', url: camps.url, status: 'Available', review_status: 'Reviewed', issued_on: null, expires_on: null, restricted: false, note: null, added_by: B, created_at: ago(6), updated_at: ago(6) });
    docs.push({ id: seq++, lead_id: camps.id, name: '[Sample] BOQ annexure', kind: 'BOQ', version: null, url: null, status: 'Missing', review_status: 'Not reviewed', issued_on: null, expires_on: null, restricted: false, note: 'Referenced in the tender but not published', added_by: B, created_at: ago(6), updated_at: ago(6) });
    docRequests.push({ id: seq++, lead_id: camps.id, document: '[Sample] BOQ annexure', to_name: '[Tender inviting officer]', to_email: null, subject: 'Request for BOQ annexure', body: 'Dear Sir/Madam,\n\nThe tender refers to a BOQ annexure that is not available on the portal. We request that it be published so bidders can prepare a compliant response.\n\nRegards,\n[Name], Neurosynaptic Communications Pvt. Ltd.', remind_on: daysFrom(2), status: 'Draft', drafted_by: B, reviewed_by: null, created_at: ago(5), updated_at: ago(5) });
    if (camps.deadline) deadlines.push({ id: seq++, lead_id: camps.id, kind: 'Amendment', deadline: daysFrom(Math.max(3, (Date.parse(camps.deadline) - Date.parse(today)) / 864e5 + 7)), previous: camps.deadline, source: '[Sample] Corrigendum noticed by the crawler', source_url: camps.url, verified: false, verified_by: null, verified_at: null, rejected: false, note: null, created_by: null, created_at: ago(3) });
    tasks.push({ id: seq++, lead_id: camps.id, title: 'Confirm turnover clause with the buyer', detail: 'Raise a pre-bid query', personal: false, status: 'In progress', assignee: B, created_by: GM, due_on: daysFrom(2), done_note: null, done_at: null, created_at: ago(5), updated_at: ago(4) });
    tasks.push({ id: seq++, lead_id: camps.id, title: 'Pick experience letters for similar projects', detail: null, personal: false, status: 'Open', assignee: null, created_by: GM, due_on: daysFrom(4), done_note: null, done_at: null, created_at: ago(5), updated_at: ago(5) });
  }
  const solve = find('MIT Solve');
  if (solve) {
    tasks.push({ id: seq++, lead_id: solve.id, title: 'Draft the pitch narrative', detail: null, personal: false, status: 'Done', assignee: ME, created_by: ME, due_on: daysFrom(-2), done_note: 'Draft v2 shared with the team', done_at: ago(30), created_at: ago(90), updated_at: ago(30) });
    tasks.push({ id: seq++, lead_id: solve.id, title: 'Collect outcome figures for the application', detail: null, personal: false, status: 'Open', assignee: A, created_by: ME, due_on: daysFrom(-1), done_note: null, done_at: null, created_at: ago(80), updated_at: ago(80) });
  }
  tasks.push({ id: seq++, lead_id: null, title: '[Sample] Update the capability deck', detail: null, personal: true, status: 'Open', assignee: ME, created_by: ME, due_on: daysFrom(5), done_note: null, done_at: null, created_at: ago(20), updated_at: ago(20) });

  const partners: Partner[] = PARTNER_SEED.map(([name, aliases, kind, verification, source_note]) => ({
    id: seq++, name, aliases, kind, category: null, capabilities: null, geography: null, health_domains: null, contact_name: null, contact_email: null, contact_phone: null,
    owner: null, prior_collaboration: null, verification, relationship: 'To confirm', due_diligence: null, restrictions: null, source_note, created_at: now, updated_at: now
  }));
  const criteria: Criterion[] = CRITERIA_SEED.map(([kind, criterion, weight, guidance], i) => ({ id: seq++, kind, criterion, weight, guidance, active: true, sort: i }));
  const kb: KbDoc[] = [
    { id: seq++, name: '[Sample] Certificate of incorporation', entity: 'NCPL', doc_type: 'Registration', owner: GM, doc_date: null, expires_on: null, version: null, confidentiality: 'Internal', approval: 'Draft', tags: 'registration, eligibility', location: '[path to the file]', summary: 'Placeholder record — replace with the real document details.', created_at: now, updated_at: now },
    { id: seq++, name: '[Sample] Audited financial statements', entity: 'NCPL', doc_type: 'Financial', owner: ME, doc_date: null, expires_on: null, version: null, confidentiality: 'Restricted', approval: 'Draft', tags: 'turnover, eligibility', location: '[path to the file]', summary: 'Placeholder. Restricted: visible only to roles allowed to see financial documents.', created_at: now, updated_at: now },
    { id: seq++, name: '[Sample] Product brochure', entity: 'NCPL', doc_type: 'Product', owner: A, doc_date: null, expires_on: daysFrom(20), version: null, confidentiality: 'Internal', approval: 'Approved', tags: 'product, proposal', location: '[path to the file]', summary: 'Placeholder record.', created_at: now, updated_at: now },
    { id: seq++, name: '[Sample] Registration certificate (expired example)', entity: 'ReMeDi Foundation', doc_type: 'Registration', owner: GM, doc_date: null, expires_on: daysFrom(-10), version: null, confidentiality: 'Internal', approval: 'Approved', tags: 'CSR, registration', location: '[path to the file]', summary: 'Shows how an expired document is flagged.', created_at: now, updated_at: now }
  ];
  const relationships: Relationship[] = [
    { id: seq++, owner: ME, organisation: '[Sample] State health department', contact_name: '[Contact name]', contact_role: 'Programme officer', contact_email: null, contact_phone: null, status: 'Warm', last_touch: daysFrom(-12), next_followup: daysFrom(-1), next_action: 'Send the one-page note', visibility: 'Private', linked_lead: null, created_at: now, updated_at: now },
    { id: seq++, owner: ME, organisation: '[Sample] Corporate foundation (CSR)', contact_name: '[CSR head]', contact_role: 'Head of CSR', contact_email: null, contact_phone: null, status: 'Active', last_touch: daysFrom(-4), next_followup: daysFrom(3), next_action: 'Share programme budget', visibility: 'Shared with leadership', linked_lead: solve?.id ?? null, created_at: now, updated_at: now },
    { id: seq++, owner: A, organisation: '[Sample] District hospital', contact_name: '[Medical superintendent]', contact_role: null, contact_email: null, contact_phone: null, status: 'New', last_touch: null, next_followup: daysFrom(6), next_action: null, visibility: 'Private', linked_lead: null, created_at: now, updated_at: now }
  ];
  const relNotes: RelNote[] = [{ id: seq++, relationship_id: relationships[0]!.id, author: ME, body: '[Sample] Private note: interested in screening at scale.', created_at: now }];

  return {
    members, leads, activity, news: [], nextId: id,
    feeds: [{ id: 1, name: process.env.DEMO_FEED_URL ? 'Demo feed' : 'Telemedicine tenders, India', url: process.env.DEMO_FEED_URL || 'https://news.google.com/rss/search?q=telemedicine+tender+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en', topic: 'Tenders', active: true }],
    access: [{ pattern: '@neurosynaptic.com', note: 'Everyone with a company email' }],
    runs: [{ id: 1, run_at: '2026-10-02T01:15:00.000Z', received: 38, inserted: 38, note: 'Round 2 (Firecrawl)' }],
    rolePerms: defaultRolePerms(), requirements, risks, criteria, scores: [], deadlines, docs, docRequests, tasks, partners, leadPartners: [],
    kb, relationships, relNotes, events: [], views: [], audit: [], refSeq: ref, seq,
    ...demoKbExtras(kb, now)
  };
}

// Kept in a temp file so pages, server actions and API routes (separate bundles) see the same data.
const FILE = path.join(os.tmpdir(), 'remedi-crm-demo-v4.json');
let cached: { mtime: number; store: DemoStore } | null = null;

function seedPrivateSample(store: DemoStore) {
  if (store.privateSampleSeeded) return;
  const now = new Date().toISOString();
  const id = store.nextId++;
  const date = new Date(Date.parse(todayIST() + 'T00:00:00Z') + 8 * 864e5).toISOString().slice(0, 10);
  const normalized = normalizeIngestRow({
    uid: 'SAMPLE-PRIVATE-WORK', title: '[Sample] Private hospital partnership',
    lead_type: 'Private', category: 'Private Company', funder_buyer: '[Sample] Hospital group',
    deadline: date, next_step: 'Confirm the scope with the partner', source: 'Demo', origin: 'manual'
  }, todayIST());
  if (!normalized.ok) return;
  store.leads.push({
    ...LEAD_DEFAULTS, ...normalized.lead, id,
    ref_code: 'OPP-' + todayIST().slice(0, 4) + '-' + String(store.refSeq++).padStart(4, '0'),
    created_at: now, updated_at: now, created_by: A, assigned_to: A, assigned_at: now,
    visibility: 'Private', verification: 'Correct', verified_by: A, verified_at: now, stage: 'Screening'
  } as Lead);
  (store.viewers ??= []).push({ lead_id: id, user_id: B, added_by: A, created_at: now });
  store.activity.push({ id: store.activity.length + 1, lead_id: id, actor: A, action: 'created', detail: 'Created a private sample item', created_at: now });
  store.privateSampleSeeded = true;
}


/** update 12: [Sample] history so Team and Insights have real-looking numbers: crawler finds spread over 75 days,
 *  checks by different people, approvals, Go / submitted / won / lost items, questions, last sign-in times,
 *  and a separate Demo Admin (the Demo CEO is a CXO, not an admin, so private-item rules can be tested). */
function seedInsightsSample(store: DemoStore) {
  if (store.insightsSampleSeeded) return;
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const H = 36e5, D = 864e5;
  const dayIST = (ms: number) => new Date(ms + 5.5 * H).toISOString().slice(0, 10);
  let aid = store.activity.reduce((m, a) => Math.max(m, a.id), 0) + 1;
  const log = (lead_id: number, actor: string | null, action: Activity['action'], detail: string, at: number) => store.activity.push({ id: aid++, lead_id, actor, action, detail, created_at: iso(at) });

  // people: Demo CEO stops being the system admin; a separate Demo Admin runs the system
  const ceo = store.members.find(m => m.id === ME); if (ceo) ceo.role = 'member';
  if (!store.members.some(m => m.id === ADM)) store.members.push({ id: ADM, email: 'admin.demo@neurosynaptic.com', full_name: 'Demo Admin', role: 'admin', org_role: null });
  store.lastSeen = { [ME]: iso(now - 2 * H), [CTO]: iso(now - 30 * H), [VP]: iso(now - 3 * H), [GM]: iso(now - 26 * H), [A]: iso(now - 50 * H), [B]: iso(now - 6 * D), [ADM]: iso(now - 0.5 * H) };

  // crawler finds spread over the last 75 days (never after their first check)
  const crawler = store.leads.filter(l => l.origin === 'crawler').sort((a, b) => a.id - b.id);
  crawler.forEach((l, i) => {
    let at = now - (0.3 + (i * 75) / Math.max(1, crawler.length)) * D;
    const firstAct = store.activity.filter(a => a.lead_id === l.id && a.action !== 'created').reduce((m, a) => Math.min(m, Date.parse(a.created_at)), Infinity);
    if (l.verified_at) at = Math.min(at, Date.parse(l.verified_at) - 6 * H);
    at = Math.min(at, firstAct - 6 * H);
    l.created_at = iso(at); l.found_on = dayIST(at);
    for (const a of store.activity) if (a.lead_id === l.id && a.action === 'created') a.created_at = iso(at);
  });

  // checks by different people with realistic gaps (some inside 48 h, some late)
  const fresh = crawler.filter(l => l.verification === 'Unverified' && l.visibility !== 'Private');
  const who = [A, B, GM, A, B, ME, A, GM, B, A];
  const gaps = [6, 20, 30, 44, 70, 100, 130, 18, 40, 26, 12, 90];
  const verdicts: Lead['verification'][] = ['Correct', 'Incorrect', 'Correct', 'Incorrect', 'Duplicate', 'Correct', 'Incorrect', 'Incorrect', 'Correct', 'Incorrect'];
  const worked: Lead[] = [];
  fresh.filter((_, i) => i % 3 !== 2).slice(0, 26).forEach((l, i) => {
    const actor = who[i % who.length]!, verdict = verdicts[i % verdicts.length]!;
    const at = Math.min(now - H, Date.parse(l.created_at) + gaps[i % gaps.length]! * H);
    Object.assign(l, { verification: verdict, verified_by: actor, verified_at: iso(at), verification_note: verdict === 'Correct' ? null : '[Sample] ' + (verdict === 'Duplicate' ? 'Same notice as another row' : 'Not our product') });
    log(l.id, actor, 'verified', verdict + (l.verification_note ? ': ' + l.verification_note : ''), at);
    if (verdict === 'Correct') {
      const owner = actor === A || actor === B ? actor : (i % 2 ? A : B);
      Object.assign(l, { assigned_to: owner, assigned_at: iso(at + H), stage: 'Screening', our_role: 'Lead' });
      log(l.id, GM, 'assigned', 'Assigned to ' + (store.members.find(m => m.id === owner)?.full_name || 'someone'), at + H);
      log(l.id, owner, 'stage', 'Identified → Screening', at + 2 * H);
      worked.push(l);
    }
  });

  // full journeys on a few worked items
  const deadlineIn = (days: number) => dayIST(now + days * D);
  // the crawler rounds are from October, so most deadlines have passed: give work items a future deadline
  worked.forEach((l, i) => { if (!l.deadline || l.deadline < dayIST(now)) l.deadline = deadlineIn(12 + 3 * i); });
  const journey = (l: Lead | undefined, owner: string, steps: { recAgo: number; apprAgo?: number; stageTo?: Lead['stage']; submitAgo?: number; endAgo?: number; deadlineDays?: number }) => {
    if (!l) return;
    l.assigned_to = owner;
    const rec = now - steps.recAgo * D;
    Object.assign(l, { recommended_decision: 'Go', recommendation_reason: '[Sample] Fits our kit and team', recommended_by: owner, recommended_at: iso(rec) });
    log(l.id, owner, 'recommendation', 'Recommended Go: [Sample] Fits our kit and team', rec);
    if (steps.apprAgo === undefined) { l.approval_status = 'Pending'; return; }
    const appr = now - steps.apprAgo * D;
    Object.assign(l, { approval_status: 'Approved', decision: 'Go', decision_reason: '[Sample] Approved', decided_by: GM, decided_at: iso(appr) });
    log(l.id, GM, 'approval', 'Approved', appr); log(l.id, GM, 'decision', 'Go: [Sample] Approved', appr);
    log(l.id, owner, 'stage', 'Screening → In preparation', appr + 2 * H); l.stage = 'In preparation';
    if (steps.deadlineDays !== undefined) l.deadline = deadlineIn(steps.deadlineDays);
    if (steps.submitAgo !== undefined) {
      const sub = now - steps.submitAgo * D;
      log(l.id, owner, 'stage', 'In preparation → Submitted', sub); l.stage = 'Submitted'; l.applied_on = dayIST(sub);
      if (steps.stageTo && steps.endAgo !== undefined) { log(l.id, owner, 'stage', 'Submitted → ' + steps.stageTo, now - steps.endAgo * D); l.stage = steps.stageTo; }
    } else if (steps.stageTo && steps.endAgo !== undefined) { log(l.id, owner, 'stage', 'In preparation → ' + steps.stageTo, now - steps.endAgo * D); l.stage = steps.stageTo; }
  };
  journey(worked[0], A, { recAgo: 12, apprAgo: 10.75, deadlineDays: 20 });                 // approved in 30 h, preparing
  journey(worked[1], B, { recAgo: 11, apprAgo: 10, deadlineDays: 1 });                     // Go 10 days ago, deadline tomorrow: stuck
  journey(worked[2], A, { recAgo: 40, apprAgo: 38, submitAgo: 25, stageTo: 'Won', endAgo: 5 });
  journey(worked[3], B, { recAgo: 45, apprAgo: 43, submitAgo: 30, stageTo: 'Lost', endAgo: 8 });
  journey(worked[4], A, { recAgo: 20, apprAgo: 19, stageTo: 'Dropped', endAgo: 6 });
  journey(worked[5], B, { recAgo: 4 });                                                    // waiting for approval 4 days: stuck

  // the existing pending approval waits 4 days, not 4 hours
  const camps = store.leads.find(l => /health camps for construction workers/i.test(l.title));
  if (camps && camps.approval_status === 'Pending') {
    camps.recommended_at = iso(now - 4 * D);
    if (!camps.deadline || camps.deadline < dayIST(now)) camps.deadline = deadlineIn(18);
    for (const a of store.activity) if (a.lead_id === camps.id && a.action === 'recommendation') a.created_at = camps.recommended_at;
  }

  // questions: one answered, one overdue, both to Anita
  const qLead = worked[6] || worked[0];
  if (qLead) {
    const rid = store.seq++, rid2 = store.seq++;
    store.inputRequests = [...(store.inputRequests || []),
      { id: rid, lead_id: qLead.id, asked_by: GM, question: '[Sample] Can we meet the turnover clause?', due_on: dayIST(now - 2 * D), cancelled: false, created_at: iso(now - 3 * D),
        recipients: [{ request_id: rid, user_id: A, status: 'Answered', answer: 'Yes, pursue', note: '[Sample] With the partner, yes', answered_at: iso(now - 2.2 * D) }] },
      { id: rid2, lead_id: qLead.id, asked_by: GM, question: '[Sample] Which partner covers the field staff?', due_on: dayIST(now - D), cancelled: false, created_at: iso(now - 4 * D),
        recipients: [{ request_id: rid2, user_id: A, status: 'Pending', answer: null, note: null, answered_at: null }] }];
  }
  store.insightsSampleSeeded = true;
}

export function demo(): DemoStore {
  try {
    const mtime = fs.statSync(FILE).mtimeMs;
    if (cached && cached.mtime === mtime) return cached.store;
    const store = JSON.parse(fs.readFileSync(FILE, 'utf8')) as DemoStore;
    store.leads = store.leads.map(l => ({ ...LEAD_DEFAULTS, ...l, stage: LEGACY_STAGE[l.stage] || l.stage }) as Lead);
    // permissions added by later updates: give an older demo file their default rows
    const have = new Set(store.rolePerms.map(r => r.org_role + '|' + r.permission));
    for (const r of defaultRolePerms()) if (!have.has(r.org_role + '|' + r.permission)) store.rolePerms.push(r);
    if (!store.privateSampleSeeded || !store.insightsSampleSeeded) {
      seedPrivateSample(store);
      seedInsightsSample(store);
      saveDemo(store);
      return store;
    }
    cached = { mtime, store };
    return cached.store;
  } catch {
    const store = build();
    seedPrivateSample(store);
    seedInsightsSample(store);
    saveDemo(store);
    return store;
  }
}

export function saveDemo(store: DemoStore = demo()): void {
  fs.writeFileSync(FILE, JSON.stringify(store));
  cached = { mtime: fs.statSync(FILE).mtimeMs, store };
}

/** Next id for any demo table. */
export function nextSeq(st: DemoStore = demo()): number { return st.seq++; }
export const DEMO_ME = ME;

/** [Sample] outreach records (events, contacts met, pre-leads, cohorts). Fictional names and example.com addresses only. */
export function ensureOutreach(st: DemoStore): Required<Pick<DemoStore, 'bdEvents' | 'contacts' | 'learnings' | 'preLeads' | 'cohorts'>> {
  if (!st.bdEvents) {
    const now = new Date().toISOString(); const today = todayIST();
    const d = (n: number) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const ev = (name: string, extra: Partial<BdEvent>): BdEvent => ({
      id: nextSeq(st), name, dates_text: null, starts_on: null, ends_on: null, apply_by: null, apply_by_text: null, importance: 'Medium', location: null,
      purpose: null, participation: 'Visitor', personnel: [], personnel_text: null, cost_estimate: null, cost_actual: null, checklist: [], actual_output: null,
      effectiveness: null, status: 'Planned', created_by: ME, created_at: now, updated_at: now, ...extra
    });
    const forum = ev('[Sample] Asia Health Philanthropy Forum', { dates_text: '25–27 Aug', starts_on: d(-68), ends_on: d(-66), apply_by: d(-80), importance: 'Must', location: 'New Delhi', purpose: 'Meet health funders; aim for 15 meetings', personnel: [ME, A], cost_estimate: 180000, cost_actual: 210000, status: 'Follow-up', effectiveness: 4,
      checklist: [{ item: 'Deck and one-pager ready', done: true, owner: A, due: d(-75) }, { item: 'Meeting requests sent', done: true, owner: ME, due: d(-72) }, { item: 'Travel booked', done: true, owner: A, due: d(-74) }],
      actual_output: '[Sample] 12 conversations; 3 converted to leads.' });
    const summit = ev('[Sample] Pharma & Life Sciences Summit', { dates_text: '18 Sep', starts_on: d(-45), ends_on: d(-45), importance: 'Medium', location: 'New Delhi', purpose: 'Distributor meetings', participation: 'Exhibitor', personnel: [B], cost_estimate: 300000, status: 'Attended' });
    const csr = ev('[Sample] National CSR Summit', { dates_text: '7–8 Oct (next edition)', starts_on: d(20), ends_on: d(21), apply_by: d(5), apply_by_text: 'Early bird ends', importance: 'Optional', location: 'New Delhi', purpose: 'Meet CSR heads', personnel: [A], cost_estimate: 40000, status: 'Registered',
      checklist: [{ item: 'Register', done: true, owner: A, due: d(-2) }, { item: 'Shortlist CSR heads to meet', done: false, owner: A, due: d(10) }, { item: 'Print brochures', done: false, owner: B, due: d(15) }] });
    const tech = ev('[Sample] Tech Summit Bengaluru', { dates_text: '17–19 Nov', starts_on: d(15), ends_on: d(17), importance: 'Optional', location: 'Bengaluru', purpose: 'Startup and government showcase', participation: 'Panel', status: 'Planned' });
    st.bdEvents = [forum, summit, csr, tech];
    const c = (event_id: number | null, name: string, organisation: string, title: string, meeting_status: BdContact['meeting_status'], owner: string | null, followup: number | null, details: string, extra: Partial<BdContact> = {}): BdContact => ({
      id: nextSeq(st), event_id, organisation, name, title, phone: null, email: name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '') + '@example.com',
      met_on: event_id === forum.id ? d(-68) : null, meeting_status, details, next_action: null, owner, followup_on: followup == null ? null : d(followup),
      source: event_id ? 'Event' : 'Personal network', introducer: null, converted_lead: null, created_by: ME, created_at: now, updated_at: now, ...extra
    });
    st.contacts = [
      c(forum.id, 'Ritu Sharma', '[Sample] Health Foundation', 'Head, Health & Wellbeing', 'Scheduled', ME, 3, 'Asked for an email describing our care models.', { next_action: 'Send the models note' }),
      c(forum.id, 'Daniel Ong', '[Sample] Ventures Asia', 'Co-founder', 'Follow-up', A, -1, 'Can connect us to partners in South-East Asia.', { next_action: 'WhatsApp reminder' }),
      c(forum.id, 'Kavya Iyer', '[Sample] Rural Trust', 'CEO', 'No response', ME, 6, 'Funds scaling organisations; reconnect.'),
      c(forum.id, 'Arjun Mehta', '[Sample] Industries CSR', 'CSR Head', 'Met', B, 1, 'Interested in screening for factory workers.'),
      c(forum.id, 'Leena Joseph', '[Sample] State Health Department', 'Director', 'To contact', null, null, 'Met briefly at the panel.'),
      c(summit.id, 'Kabir Shah', '[Sample] Integrator', 'Partnerships Lead', 'To contact', B, 2, 'Distribution in the West.'),
      c(null, 'Priya Nair', '[Sample] Family Foundation', 'Programme Manager', 'Follow-up', ME, 4, 'Email draft ready.', { introducer: 'Demo CEO', source: 'Personal network', next_action: 'CEO to request a meeting' })
    ];
    st.learnings = [{ id: nextSeq(st), event_id: forum.id, year: '2025', winners: '[Sample] Mobile Clinics Co.', model: 'Mobile primary care + diagnostics', learnings: 'Close precedent for our model.', created_by: ME, created_at: now }];
    const p = (task: string, opportunity: string, status: PreLead['status'], owner: string | null, due: number | null, steps: string): PreLead => ({ id: nextSeq(st), task, opportunity, status, steps, owner, due_on: due == null ? null : d(due), source: 'Referral', converted_lead: null, created_by: ME, created_at: now, updated_at: now });
    st.preLeads = [
      p('[Sample] Specifications and brochures for distributor search', 'Distributor identification in central India', 'Assigned', B, 4, 'Send data, presentation, meeting'),
      p('[Sample] Proposal for pulmonary screening pilot', 'Ministry programme opportunity', 'Exploring', A, 7, 'Create a proposal; draft an RFP response'),
      p('[Sample] Partner list for kiosk fabrication', 'Health kiosk bids need a structure partner', 'In progress', B, 2, 'Shortlist three fabricators'),
      p('[Sample] Hospital integration enquiry', 'Hospital wants an open interface', 'Lost', null, null, 'Needed an open-source stack')
    ];
    const ch = (name: string, status: Cohort['status'], updates: string): Cohort => ({ id: nextSeq(st), name, status, contact: null, next_step: null, updates, deadline: null, owner: A, created_by: ME, created_at: now, updated_at: now });
    st.cohorts = [ch('[Sample] Rebuild Programme', 'Applied', 'Applied; follow up next week'), ch('[Sample] Tech for Development', 'Waiting', 'Waiting for the health portfolio'), ch('[Sample] Impact Partners Network', 'Joined', 'Joined; meeting the programme team'), ch('[Sample] Philanthropy Accelerator', 'Conversation initiated', 'First call done')];
    saveDemo(st);
  }
  return st as Required<Pick<DemoStore, 'bdEvents' | 'contacts' | 'learnings' | 'preLeads' | 'cohorts'>>;
}

/** [Sample] evidence passages and claims so the knowledge-base search, claim review and eligibility evidence screens
 *  have something to show in demo mode. Fictional text only; no company facts. */
function demoKbExtras(kb: KbDoc[], now: string): Pick<DemoStore, 'kbEvidence' | 'claims' | 'driveFolders' | 'driveFiles' | 'settings'> {
  const [inc, fin, bro, reg] = kb;
  const ev = (id: number, d: KbDoc | undefined, locator: string, body: string): KbEvidence => ({ id, document_id: d!.id, locator, body, confidentiality: d!.confidentiality, ocr: false });
  const kbEvidence: KbEvidence[] = [
    ev(90001, inc, 'page 1', '[Sample] Certificate text placeholder: company name, registration number and date appear here in a real document.'),
    ev(90002, bro, 'page 2', '[Sample] Brochure text placeholder describing a point-of-care screening kit and teleconsultation workflow.'),
    ev(90003, bro, 'page 3', '[Sample] Brochure placeholder: "deployed at [number] sites" — a figure a person must confirm against a contract or report.'),
    ev(90004, fin, 'page 4', '[Sample] Restricted placeholder: turnover figures for three financial years would appear here.'),
    ev(90005, reg, 'page 1', '[Sample] Registration placeholder with a validity date that has passed.')
  ];
  const c = (id: number, d: KbDoc | undefined, claim_type: string, statement: string, claim_status: KbClaim['claim_status'], locator: string, extra: Partial<KbClaim> = {}): KbClaim => ({
    id, claim_uid: 'CLM-SAMPLE-' + id, document_id: d!.id, claim_type, statement, claim_status, review_status: 'pending', entity: d!.entity,
    confidentiality: d!.confidentiality, locator, quote: statement.slice(0, 200), subject: null, value: null, conflict_group: null, confidence: 'medium',
    reviewed_by: null, reviewed_at: null, review_note: null, created_at: now, updated_at: now, ...extra
  });
  const claims: KbClaim[] = [
    c(91001, inc, 'registration', '[Sample] The company is registered under [Act] (registration number on page 1).', 'unverified', 'page 1'),
    c(91002, bro, 'reach', '[Sample] Deployed at [number] sites (brochure).', 'unverified', 'page 3', { subject: 'sites', value: 120, conflict_group: 'CNF-SAMPLE' }),
    c(91003, bro, 'reach', '[Sample] Deployed at [number] sites (older brochure).', 'unverified', 'page 2', { subject: 'sites', value: 95, conflict_group: 'CNF-SAMPLE' }),
    c(91004, fin, 'financial', '[Sample] Turnover for one financial year (restricted).', 'unverified', 'page 4', { subject: 'turnover ?' }),
    c(91005, reg, 'registration', '[Sample] Registration valid until a date that has passed.', 'expired', 'page 1')
  ];
  const settings: IntegrationSettings = { id: 1, drive_root_id: null, drive_root_name: null, drive_root_url: null, drive_root_verified: null, shared_drive_id: null, copy_policy: 'link_only', ai_provider: 'none', ai_allow_confidential: false, updated_by: null, updated_at: now };
  return { kbEvidence, claims, driveFolders: [], driveFiles: [], settings };
}
