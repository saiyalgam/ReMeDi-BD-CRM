export type LeadType = 'Tender' | 'RFP / EOI' | 'Grant' | 'CSR' | 'Private';
export const LEAD_TYPES: LeadType[] = ['Tender', 'RFP / EOI', 'Grant', 'CSR', 'Private'];

// URL slugs for each lead type (/leads?type=rfp)
export const TYPE_SLUGS: Record<string, LeadType> = { tender: 'Tender', rfp: 'RFP / EOI', grant: 'Grant', csr: 'CSR', private: 'Private' };
export const SLUG_OF: Record<LeadType, string> = { 'Tender': 'tender', 'RFP / EOI': 'rfp', 'Grant': 'grant', 'CSR': 'csr', 'Private': 'private' };
export const TYPE_LABEL: Record<LeadType, string> = { 'Tender': 'Tenders', 'RFP / EOI': 'RFPs & EOIs', 'Grant': 'Grants & awards', 'CSR': 'CSR calls', 'Private': 'Private / company leads' };

// 1. Lead verification: is the opportunity real and relevant enough to review? (Not: should we bid.)
export type Verification = 'Unverified' | 'Correct' | 'Incorrect' | 'Duplicate';
export const VERIFICATIONS: Verification[] = ['Unverified', 'Correct', 'Incorrect', 'Duplicate'];

// 2. Eligibility, as reviewed by the team against the source document (the crawler's guess is kept separately).
export type EligibilityStatus = 'Not assessed' | 'Meets directly' | 'Potentially eligible with partner' | 'Does not meet' | 'Needs clarification';
export const ELIGIBILITY_STATUSES: EligibilityStatus[] = ['Not assessed', 'Meets directly', 'Potentially eligible with partner', 'Does not meet', 'Needs clarification'];

// 3. Pursuit decision (a correct lead can still be a No-go).
export type Decision = 'Undecided' | 'Go' | 'No-go';
export const DECISIONS: Decision[] = ['Undecided', 'Go', 'No-go'];
export type ApprovalStatus = 'None' | 'Pending' | 'Approved' | 'Returned';

// 4. Pipeline stage.
export type Stage = 'Identified' | 'Screening' | 'Under consideration' | 'Partnering' | 'In preparation' | 'Submitted' | 'Clarification' | 'Won' | 'Lost' | 'Dropped' | 'Banked';
export const STAGES: Stage[] = ['Identified', 'Screening', 'Under consideration', 'Partnering', 'In preparation', 'Submitted', 'Clarification', 'Won', 'Lost', 'Dropped', 'Banked'];
export const CLOSED_STAGES: Stage[] = ['Won', 'Lost', 'Dropped', 'Banked'];
export const ACTIVE_STAGES: Stage[] = STAGES.filter(s => !CLOSED_STAGES.includes(s));
/** Old stage names from before update 3 (rows in a not-yet-migrated database or an old demo file). */
export const LEGACY_STAGE: Record<string, Stage> = { New: 'Identified', Qualified: 'Under consideration', Preparing: 'In preparation' };

export const PARTNER_NEEDS = ['Not indicated', 'Required by tender', 'Recommended for delivery', 'Unclear'] as const;
export type PartnerNeed = typeof PARTNER_NEEDS[number];
export const GAP_TYPES = ['Eligibility', 'Technical', 'Regulatory', 'Local presence / geography', 'Implementation', 'Financing / EMD', 'Equipment / OEM', 'Consortium', 'Other'] as const;

export const PRIORITIES = ['Apply', 'Consider', 'Watch', 'Skip', 'Review'];

// Initial planning bands for opportunity sizing. These are team estimates, not crawler facts.
export const VALUE_BANDS = ['Up to ₹50 lakh', '₹50 lakh–₹2 crore', 'Above ₹2 crore', 'Unestimated'] as const;
export type ValueBand = typeof VALUE_BANDS[number];

// RFP / tender documents: the crawler sets Available / Missing / Login needed; the team moves it to Requested / Received.
export const RFP_STATUSES = ['Unknown', 'Available', 'Missing', 'Login needed', 'Requested', 'Received'];
export const BUSINESS_MODELS = ['Opex service', 'Capex supply', 'Capex + O&M', 'BOOT / PPP', 'Grant', 'Unknown'];
export const SCOPE_TYPES = ['POC + telemedicine', 'Screening / camps', 'Mobile medical unit', 'Devices supply', 'Hospital supplies', 'Software / IT', 'Research / consulting', 'Funding call', 'Unknown'];

export type Relevance = 'Unreviewed' | 'Relevant' | 'Not relevant';

export interface Lead {
  id: number;
  uid: string;
  ref_code: string | null;
  lead_type: LeadType;
  category: string;
  title: string;
  funder_buyer: string | null;
  country: string | null;
  deadline: string | null;
  amount: string | null;
  ref_no: string | null;
  url: string | null;
  source: string | null;
  summary: string | null;
  fit_score: number | null;
  priority: string | null;
  eligibility: string | null;        // crawler's suggestion (Direct / Via partner / Check / Not eligible), not reviewed
  partner_needed: string | null;     // crawler's suggestion
  suggested_partner: string | null;
  why_fit: string | null;
  risks: string | null;
  next_step: string | null;
  verification: Verification;
  verification_note: string | null;
  verified_by: string | null;
  verified_at: string | null;
  stage: Stage;
  assigned_to: string | null;
  assigned_at: string | null;
  // assessment (crawler / AI, editable)
  deadline_note: string | null;
  rfp_status: string | null;
  eligibility_reason: string | null;
  scope_gaps: string | null;
  scope_type: string | null;
  uses_our_product: string | null;
  business_model: string | null;
  business_model_note: string | null;
  regulatory_risk: string | null;
  regulatory_note: string | null;
  red_flags: string | null;
  // reviewed eligibility (update 3)
  eligibility_status: EligibilityStatus;
  eligibility_summary: string | null;
  eligibility_by: string | null;
  eligibility_at: string | null;
  partner_need: PartnerNeed;
  // go / no-go
  decision: Decision;
  decision_reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  recommended_decision: 'Go' | 'No-go' | null;
  recommendation_reason: string | null;
  recommended_by: string | null;
  recommended_at: string | null;
  approval_status: ApprovalStatus;
  approval_note: string | null;
  duplicate_of: number | null;
  scorecard_kind: string | null;
  value_band: string | null;
  // pursuit
  applied_on: string | null;
  pitch_summary: string | null;
  contact_name: string | null;
  contact_role: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  next_followup: string | null;
  found_on: string;
  origin: string;
  created_at: string;
  updated_at: string;
  // update 9
  our_role?: OurRole | null;
  our_role_other?: string | null;
  lead_applicant?: LeadApplicant;
  // update 11: private items (only owner, creator, invited people and admins see them)
  visibility?: Visibility;
  created_by?: string | null;
}

// ---------------- update 9: our role, lead organization, input requests, avatars ----------------
export const OUR_ROLES = ['Lead', 'Consortium member', 'OEM / sub-supplier', 'Technology partner', 'Supporting a partner (partner leads)', 'Other'] as const;
export type OurRole = typeof OUR_ROLES[number];
/** "Lead" reads as Lead Bidder on tenders and RFP/EOIs, Lead Applicant on grants and CSR. */
export function roleLabel(type: LeadType, role: string | null | undefined): string {
  if (!role) return 'Not set';
  if (role !== 'Lead') return role;
  return type === 'Tender' || type === 'RFP / EOI' ? 'Lead Bidder' : type === 'Grant' || type === 'CSR' ? 'Lead Applicant' : 'Lead';
}
export const APPLICANT_TYPES: LeadType[] = ['Tender', 'RFP / EOI', 'Grant', 'CSR'];
export function applicantLabel(type: LeadType): string { return type === 'Tender' || type === 'RFP / EOI' ? 'Lead Bidder Organization' : 'Lead Applicant Organization'; }
export const APPLICANT_KINDS = ['NCPL', 'ReMeDi Foundation', 'Other'] as const;
export const ORG_TYPES = ['University', 'NGO', 'Private Company', 'Partner / Other'] as const;
export type LeadApplicant = { kind: typeof APPLICANT_KINDS[number]; name?: string | null; org_type?: string | null } | null | undefined;
export function applicantText(a: LeadApplicant): string {
  if (!a) return '';
  return a.kind === 'Other' ? `${a.name || 'Name not set'}${a.org_type ? ` (${a.org_type})` : ''}` : a.kind;
}

export const ANSWERS = ['Yes, pursue', 'No', 'Need more info'] as const;
export type Answer = typeof ANSWERS[number];
export interface InputRecipient { request_id: number; user_id: string; status: 'Pending' | 'Answered'; answer: Answer | null; note: string | null; answered_at: string | null }
export interface InputRequest {
  id: number; lead_id: number; asked_by: string; question: string; due_on: string | null; cancelled: boolean; created_at: string;
  recipients: InputRecipient[];
}

export type AvatarKind = 'initials' | 'character' | 'photo';

export const ORG_ROLES = ['CEO', 'CTO', 'VP', 'GM', 'BD Executive'] as const;
export type OrgRole = typeof ORG_ROLES[number];

export interface Member {
  id: string;
  email: string;
  full_name: string | null;
  role: 'member' | 'admin';        // system administrator flag (users, access, settings)
  org_role?: OrgRole | null;       // organisation level, drives permissions
  // update 9 (absent before update-9.sql is run)
  avatar_kind?: AvatarKind | null;
  avatar_value?: string | null;
  avatar_color?: string | null;
  profile_setup_at?: string | null;
}

export type ActivityAction = 'created' | 'verified' | 'assigned' | 'stage' | 'comment' | 'decision' | 'edited' | 'pursuit' | 'updated'
  | 'eligibility' | 'recommendation' | 'approval' | 'requirement' | 'risk' | 'score' | 'deadline' | 'document' | 'request' | 'task' | 'partner' | 'merge' | 'meeting' | 'drive' | 'input';

export interface Activity {
  id: number;
  lead_id: number;
  actor: string | null;
  action: ActivityAction;
  detail: string | null;
  created_at: string;
}

export type ReqStatus = 'Meets' | 'Does not meet' | 'Partner may cover' | 'Needs clarification' | 'Not assessed';
export const REQ_STATUSES: ReqStatus[] = ['Meets', 'Does not meet', 'Partner may cover', 'Needs clarification', 'Not assessed'];
export interface Requirement {
  id: number; lead_id: number; requirement: string; excerpt: string | null;
  necessity: 'Mandatory' | 'Optional' | 'Unclear'; source_doc: string | null; source_ref: string | null;
  evidence: string | null; evidence_doc: number | null; status: ReqStatus; confidence: 'High' | 'Medium' | 'Low' | null;
  question: string | null; partner_need: 'Required by tender' | 'Recommended for delivery' | 'Not indicated'; gap_type: string | null;
  reviewer: string | null; note: string | null; extracted: boolean; sort: number; created_at: string; updated_at: string;
  /** update 4: the cited claim shown beside the clause (null when none is linked) */
  evidence_claim?: number | null;
}

export const RISK_FACTORS = [
  'Contract value, currency and payment terms',
  'EMD, bid security and performance security',
  'Capex vs opex / BOOT or PPP structure',
  'Time to first revenue and reimbursement',
  'Delivery locations, staffing and capacity',
  'Products, devices, software and services required',
  'Medical-device registration / regulation',
  'Supplier registration and onboarding (e.g. UNGM)',
  'Consortium, JV or local-partner requirement',
  'Missing or unavailable RFP documents'
] as const;
export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Unclear' | 'Not applicable';
export const RISK_LEVELS: RiskLevel[] = ['Low', 'Medium', 'High', 'Unclear', 'Not applicable'];
export interface Risk { id: number; lead_id: number; factor: string; level: RiskLevel; note: string | null; source: string | null; updated_by: string | null; updated_at: string }

export const SCORE_KINDS = ['Government / PSU tender', 'International tender', 'Grant / award', 'CSR', 'Relationship lead'] as const;
export type ScoreKind = typeof SCORE_KINDS[number];
export interface Criterion { id: number; kind: ScoreKind; criterion: string; weight: number; guidance: string | null; active: boolean; sort: number }
export interface Score { lead_id: number; criterion_id: number; score: number | null; rationale: string | null; evidence: string | null; scored_by: string | null; scored_at: string }

export interface DeadlineRec {
  id: number; lead_id: number; kind: 'Original' | 'Amendment'; deadline: string; previous: string | null;
  source: string | null; source_url: string | null; verified: boolean; verified_by: string | null; verified_at: string | null;
  rejected: boolean; note: string | null; created_by: string | null; created_at: string;
}

export const DOC_KINDS = ['RFP', 'Corrigendum / amendment', 'Annexure', 'BOQ', 'Clarification', 'Pre-bid minutes', 'Submission', 'Other'] as const;
export const DOC_STATUSES = ['Available', 'Missing', 'Requested', 'Received', 'Login needed'] as const;
export interface LeadDoc {
  id: number; lead_id: number; name: string; kind: string; version: string | null; url: string | null;
  status: typeof DOC_STATUSES[number]; review_status: 'Not reviewed' | 'Reviewed' | 'Superseded';
  issued_on: string | null; expires_on: string | null; restricted: boolean; note: string | null; added_by: string | null; created_at: string; updated_at: string;
}
export interface DocRequest {
  id: number; lead_id: number; document: string; to_name: string | null; to_email: string | null; subject: string | null; body: string | null;
  remind_on: string | null; status: 'Draft' | 'Reviewed' | 'Sent by a person' | 'Cancelled'; drafted_by: string | null; reviewed_by: string | null; created_at: string; updated_at: string;
}

export type TaskStatus = 'Open' | 'In progress' | 'Done' | 'Cancelled';
export const TASK_STATUSES: TaskStatus[] = ['Open', 'In progress', 'Done', 'Cancelled'];
export interface Task {
  id: number; lead_id: number | null; title: string; detail: string | null; personal: boolean; status: TaskStatus;
  assignee: string | null; created_by: string | null; due_on: string | null; done_note: string | null; done_at: string | null; created_at: string; updated_at: string;
}

export const PARTNER_VERIFICATION = ['Verified', 'Needs confirmation', 'Unidentified'] as const;
export const PARTNER_RELATIONSHIP = ['Current', 'Past', 'Prospective', 'To confirm'] as const;
export interface Partner {
  id: number; name: string; aliases: string | null; kind: 'Organisation' | 'Person'; category: string | null; capabilities: string | null;
  geography: string | null; health_domains: string | null; contact_name: string | null; contact_email: string | null; contact_phone: string | null;
  owner: string | null; prior_collaboration: string | null; verification: typeof PARTNER_VERIFICATION[number];
  relationship: typeof PARTNER_RELATIONSHIP[number]; due_diligence: string | null; restrictions: string | null; source_note: string | null;
  created_at: string; updated_at: string;
}
export interface LeadPartner {
  id: number; lead_id: number; partner_id: number; need: 'Required by tender' | 'Recommended for delivery';
  gap_type: string | null; gap_note: string | null; evidence: string | null; status: 'Suggested' | 'Contacted' | 'Committed' | 'Declined'; added_by: string | null; created_at: string;
}

export const KB_ENTITIES = ['NCPL', 'ReMeDi Foundation', 'RKF', 'Partner', 'Other', 'Unresolved'] as const;
export const KB_TYPES = ['Product', 'Credential / certificate', 'Registration', 'Experience letter', 'Project reference', 'Financial', 'Policy', 'Presentation', 'Proposal material', 'Other'] as const;
export interface KbDoc {
  id: number; name: string; entity: typeof KB_ENTITIES[number]; doc_type: typeof KB_TYPES[number]; owner: string | null;
  doc_date: string | null; expires_on: string | null; version: string | null; confidentiality: KbConfidentiality;
  approval: 'Draft' | 'Approved' | 'Superseded'; tags: string | null; location: string | null; summary: string | null; created_at: string; updated_at: string;
  // update 4 provenance (absent on records typed in by hand before update 4)
  doc_uid?: string | null; source_path?: string | null; container_path?: string | null; file_name?: string | null; file_type?: string | null;
  size_bytes?: number | null; sha256?: string | null; category?: string | null; sensitivity_reason?: string | null;
  extraction_status?: string | null; extraction_notes?: string | null; processing_version?: string | null; processed_at?: string | null;
  review_flags?: string[] | null; duplicate_of_uid?: string | null; searchable?: boolean | null; excluded_reason?: string | null;
  expiry_text?: string | null; drive_file_id?: string | null; drive_url?: string | null;
}
export const KB_CONFIDENTIALITY = ['Internal', 'Confidential', 'Restricted'] as const;
export type KbConfidentiality = typeof KB_CONFIDENTIALITY[number];

export const CLAIM_STATUSES = ['proposed', 'submitted', 'contracted', 'delivered', 'validated', 'expired', 'unverified'] as const;
export type ClaimStatus = typeof CLAIM_STATUSES[number];
export const CLAIM_REVIEW = ['pending', 'confirmed', 'rejected', 'needs_info'] as const;
export type ClaimReview = typeof CLAIM_REVIEW[number];
export interface KbClaim {
  id: number; claim_uid: string | null; document_id: number | null; claim_type: string; statement: string; claim_status: ClaimStatus;
  review_status: ClaimReview; entity: string | null; confidentiality: KbConfidentiality; locator: string | null; quote: string | null;
  subject: string | null; value: number | null; conflict_group: string | null; confidence: string | null;
  reviewed_by: string | null; reviewed_at: string | null; review_note: string | null; created_at: string; updated_at: string;
}
export interface KbEvidence { id: number; document_id: number; locator: string; body: string; confidentiality: KbConfidentiality; ocr: boolean }
export interface KbHit {
  evidence_id: number; document_id: number; doc_name: string; entity: string; category: string | null; confidentiality: KbConfidentiality;
  approval: string; expires_on: string | null; locator: string; snippet: string; rank: number;
}

// ---------------- Google Drive (update 4) ----------------
export const DRIVE_SUBFOLDERS = ['00 Source and amendments', '01 Go-No-go assessment', '02 Company evidence', '03 Partner evidence', '04 Proposal', '05 Submission and outcome'] as const;
export type DriveSubfolder = typeof DRIVE_SUBFOLDERS[number];
export interface DriveConnectionStatus { provider: string; account_email: string | null; scopes: string | null; status: 'Not connected' | 'Connected' | 'Error' | 'Revoked'; last_error: string | null; connected_at: string | null }
export interface IntegrationSettings {
  id: 1; drive_root_id: string | null; drive_root_name: string | null; drive_root_url: string | null; drive_root_verified: string | null;
  shared_drive_id: string | null; copy_policy: 'link_only' | 'copy_internal'; ai_provider: 'none'; ai_allow_confidential: boolean;
  updated_by: string | null; updated_at: string;
}
export interface DriveFolder {
  id: number; lead_id: number; folder_id: string | null; folder_url: string | null; folder_name: string | null; parent_id: string | null;
  subfolders: Partial<Record<DriveSubfolder, string>>; status: 'Creating' | 'Ready' | 'Error'; error: string | null;
  created_by: string | null; created_at: string; last_synced_at: string | null;
}
export interface DriveFile {
  id: number; lead_id: number; drive_file_id: string; name: string; mime_type: string | null; modified_time: string | null; web_url: string | null;
  subfolder: string | null; sensitivity: KbConfidentiality; kb_document_id: number | null; mode: 'Link' | 'Copy'; verified: boolean;
  note: string | null; linked_by: string | null; created_at: string;
}

export const REL_STATUSES = ['New', 'Active', 'Warm', 'Dormant', 'Closed'] as const;
export interface Relationship {
  id: number; owner: string; organisation: string; contact_name: string | null; contact_role: string | null; contact_email: string | null; contact_phone: string | null;
  status: typeof REL_STATUSES[number]; last_touch: string | null; next_followup: string | null; next_action: string | null;
  visibility: 'Private' | 'Shared with leadership'; linked_lead: number | null; created_at: string; updated_at: string;
}
export interface RelNote { id: number; relationship_id: number; author: string | null; body: string; created_at: string }

export interface IntegrationEvent {
  id: number; kind: 'calendar' | 'chat'; lead_id: number | null; relationship_id: number | null; task_id: number | null; title: string;
  payload: Record<string, unknown>; status: 'Draft' | 'Opened in Google' | 'Sent' | 'Not configured' | 'Failed'; error: string | null; created_by: string | null; created_at: string;
}

export interface SavedView { id: number; owner: string; name: string; query: string; created_at: string }
export interface AuditEntry { id: number; table_name: string; row_id: string | null; op: string; actor: string | null; changed: string[] | null; created_at: string }
export interface RolePerm { org_role: OrgRole; permission: string; allowed: boolean; status: 'Confirmed' | 'Proposed' | 'Open question'; note: string | null; updated_by: string | null; updated_at: string }

export interface NewsItem {
  id: number;
  feed_id: number | null;
  guid: string;
  title: string;
  url: string;
  source: string | null;
  topic: string | null;
  summary: string | null;
  published_at: string | null;
  auto_score: number;
  relevance: Relevance;
  marked_by: string | null;
  marked_at: string | null;
}

export interface NewsFeed { id: number; name: string; url: string; topic: string | null; active: boolean }
export interface AccessRule { pattern: string; note: string | null }
export interface IngestRun { id: number; run_at: string; received: number; inserted: number; updated?: number | null; note: string | null }

export interface Session {
  user: Member;
  isMember: boolean;
  demo: boolean;
  orgRole: OrgRole;
  perms: string[];        // effective permissions (admins get every one)
}

// ---------------- BD outreach: events, contacts, pre-leads, cohorts (update 5) ----------------
export const EVENT_IMPORTANCE = ['Must', 'High', 'Medium', 'Optional'] as const;
export const EVENT_STATUSES = ['Planned', 'Registered', 'Preparing', 'Attended', 'Follow-up', 'Closed', 'Skipped'] as const;
export const PARTICIPATION = ['Visitor', 'Speaker', 'Exhibitor', 'Panel', 'Award applicant', 'Other'] as const;
export interface ChecklistItem { item: string; done: boolean; owner: string | null; due: string | null }
export interface BdEvent {
  id: number; name: string; dates_text: string | null; starts_on: string | null; ends_on: string | null;
  apply_by: string | null; apply_by_text: string | null; importance: typeof EVENT_IMPORTANCE[number]; location: string | null;
  purpose: string | null; participation: string | null; personnel: string[]; personnel_text: string | null;
  cost_estimate: number | null; cost_actual: number | null; checklist: ChecklistItem[]; actual_output: string | null;
  effectiveness: number | null; status: typeof EVENT_STATUSES[number]; created_by: string | null; created_at: string; updated_at: string;
}

export const MEETING_STATUSES = ['To contact', 'Scheduled', 'Follow-up', 'Met', 'No response', 'Closed'] as const;
export type MeetingStatus = typeof MEETING_STATUSES[number];
export interface BdContact {
  id: number; event_id: number | null; organisation: string | null; name: string | null; title: string | null; phone: string | null; email: string | null;
  met_on: string | null; meeting_status: MeetingStatus; details: string | null; next_action: string | null; owner: string | null;
  followup_on: string | null; source: string | null; introducer: string | null; converted_lead: number | null;
  created_by: string | null; created_at: string; updated_at: string;
}
export interface BdLearning { id: number; event_id: number | null; year: string | null; winners: string | null; model: string | null; learnings: string | null; created_by: string | null; created_at: string }

export const PRELEAD_STATUSES = ['Assigned', 'Exploring', 'In progress', 'On hold', 'Lost', 'Converted'] as const;
export interface PreLead {
  id: number; task: string; opportunity: string | null; status: typeof PRELEAD_STATUSES[number]; steps: string | null; owner: string | null;
  due_on: string | null; source: string | null; converted_lead: number | null; created_by: string | null; created_at: string; updated_at: string;
}

export const COHORT_STATUSES = ['Applied', 'Waiting', 'Joined', 'Conversation initiated', 'Not selected', 'Closed'] as const;
export interface Cohort {
  id: number; name: string; status: typeof COHORT_STATUSES[number]; contact: string | null; next_step: string | null; updates: string | null;
  deadline: string | null; owner: string | null; created_by: string | null; created_at: string; updated_at: string;
}

// ---------------- update 10: chat, files, personal API tokens ----------------
export interface LeadMessage {
  id: number; lead_id: number; author: string; body: string; mentions: string[]; reply_to: number | null; via_api: boolean;
  file_id?: number | null; // update 11: one attached file (lead_files)
  file?: MessageFile | null; // filled in when read, only if the reader may see that file
  edited_at: string | null; deleted_at: string | null; created_at: string;
}
export interface LeadFile {
  id: number; lead_id: number; storage_path: string; name: string; size_bytes: number; mime_type: string; restricted: boolean;
  note: string | null; status: 'Uploading' | 'Ready' | 'Deleted'; uploaded_by: string | null; via_api: boolean; created_at: string; updated_at: string;
}
/** Files people may attach. No HTML, SVG or scripts (they could run in a browser). */
export const FILE_TYPES: Record<string, string> = {
  'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WebP', 'text/plain': 'Text', 'text/csv': 'CSV',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word', 'application/msword': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel', 'application/vnd.ms-excel': 'Excel',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint', 'application/vnd.ms-powerpoint': 'PowerPoint',
  'application/zip': 'ZIP', 'video/mp4': 'Video (MP4)', 'video/webm': 'Video (WebM)', 'audio/mpeg': 'Audio (MP3)'
};
export const FILE_MAX_BYTES = 50 * 1024 * 1024;

export const API_SCOPES = ['opportunities:read', 'chat:read', 'chat:write', 'files:read', 'files:write', 'requests:read', 'requests:write'] as const;
export type ApiScope = typeof API_SCOPES[number];
/** What each scope allows, and the CRM permission the person must ALSO have (a token never gives more than the person has). */
export const SCOPE_INFO: Record<ApiScope, { label: string; perm: string }> = {
  'opportunities:read': { label: 'Read opportunities (list and details)', perm: 'opp.read' },
  'chat:read': { label: 'Read chat messages', perm: 'opp.read' },
  'chat:write': { label: 'Post chat messages as you', perm: 'opp.read' },
  'files:read': { label: 'List files and get download links', perm: 'docs.read' },
  'files:write': { label: 'Upload files', perm: 'docs.edit' },
  'requests:read': { label: 'Read input requests sent to you', perm: 'opp.read' },
  'requests:write': { label: 'Answer input requests sent to you', perm: 'opp.read' }
};
export interface ApiToken { id: number; user_id: string; name: string; prefix: string; scopes: ApiScope[]; expires_at: string; last_used_at: string | null; revoked_at: string | null; created_at: string }

// ---------------- update 11: private items, discussion attachments ----------------
export const VISIBILITIES = ['Team', 'Private'] as const;
export type Visibility = typeof VISIBILITIES[number];
export interface LeadViewer { lead_id: number; user_id: string; added_by: string | null; created_at: string }

/** The four levels people see in the app. Permissions still come from org_role (Roles & permissions). */
export type Tier = 'CXO' | 'Manager' | 'BDO' | 'Admin';
export function tierOf(orgRole: string | null | undefined, isAdmin: boolean): Tier {
  if (isAdmin) return 'Admin';
  if (orgRole === 'CEO' || orgRole === 'CTO') return 'CXO';
  if (orgRole === 'VP' || orgRole === 'GM') return 'Manager';
  return 'BDO';
}
export const TIER_HELP: Record<Tier, string> = {
  CXO: 'CEO, CTO: decisions, closing soon, the team',
  Manager: 'VP, GM: triage, assign, approve',
  BDO: 'BD Executive: own items, checks, discussion',
  Admin: 'Runs the system and sees every item, private ones included'
};
export interface MessageFile { id: number; name: string; size_bytes: number; mime_type: string }

// ---------------- update 13: daily Firecrawl search, DaanVeda funders ----------------
export interface SearchTerm { id: number; query: string; active: boolean; last_run_at: string | null; last_new: number }
export type PageStatus = 'Waiting' | 'Added' | 'Skipped' | 'Failed';
export interface SearchPage { url_key: string; url: string; title: string; snippet: string; term_id: number | null; status: PageStatus; reason: string | null; tries: number; found_at: string; read_at: string | null }
export interface SearchRun { id: number; started_at: string; finished_at: string | null; trigger: 'schedule' | 'manual'; searches: number; new_pages: number; pages_read: number; added: number; credits: number; note: string | null }
export interface ApiUsage { id: number; provider: 'firecrawl' | 'daanveda'; key_slot: number | null; what: string; detail: string | null; credits: number; ok: boolean; user_id: string | null; created_at: string }
