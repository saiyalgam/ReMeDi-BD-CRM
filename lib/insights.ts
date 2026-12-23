// update 12: Team and Insights numbers. Pure functions (no I/O): the same code runs in demo mode and on Supabase.
// Every input list is already filtered to what the viewer may read (row-level security / demoVisible), and the
// hierarchy scope (lib/scope.ts) narrows people and owners on top of that.
import { daysLeft } from './format';
import { isOpen, isOverdue } from './views';
import { isOpenWork } from './work';
import { LEGACY_STAGE, type Activity, type InputRequest, type Lead, type Stage, type Task, type Tier } from './types';

// ---------------- targets (draft defaults, to be confirmed by Tej) ----------------
export interface StepTargets { checkHours: number; decideDays: number; approveHours: number; prepareDays: number; submitBeforeDeadlineDays: number; resultDays: number }
export const STEP_TARGETS: StepTargets = { checkHours: 48, decideDays: 5, approveHours: 48, prepareDays: 14, submitBeforeDeadlineDays: 2, resultDays: 90 };
/** Optional override: INSIGHT_TARGETS='{"checkHours":24}' (server env). Unknown keys and bad values are ignored. */
export function stepTargets(): StepTargets {
  const out = { ...STEP_TARGETS };
  try {
    const raw = JSON.parse(process.env.INSIGHT_TARGETS || '{}') as Record<string, unknown>;
    for (const k of Object.keys(out) as (keyof StepTargets)[]) { const v = Number(raw[k]); if (Number.isFinite(v) && v > 0) out[k] = v; }
  } catch { /* keep defaults */ }
  return out;
}

// ---------------- period ----------------
export type PeriodKey = 'week' | 'month' | 'quarter' | 'custom';
export interface Period { key: PeriodKey; from: string; to: string; label: string; fromMs: number; toMs: number }
const DAY = 864e5, HOUR = 36e5;
const istStart = (d: string) => Date.parse(d + 'T00:00:00+05:30');
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const fmt = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function parsePeriod(sp: Record<string, string | string[] | undefined>, today: string): Period {
  const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };
  const p = one('p');
  let key: PeriodKey = p === 'month' || p === 'quarter' ? p : 'week';
  let from: string, to = today;
  const f = one('from'), t = one('to');
  if (isDate(f) && isDate(t) && f <= t && t <= today) { key = 'custom'; from = f; to = t; }
  else if (key === 'month') from = today.slice(0, 8) + '01';
  else if (key === 'quarter') { const m = Number(today.slice(5, 7)); from = `${today.slice(0, 4)}-${String(m - ((m - 1) % 3)).padStart(2, '0')}-01`; }
  else { const d = new Date(today + 'T00:00:00Z'); from = addDays(today, -((d.getUTCDay() + 6) % 7)); }
  const label = key === 'week' ? 'This week' : key === 'month' ? 'This month' : key === 'quarter' ? 'This quarter' : 'Chosen dates';
  return { key, from, to, label: `${label} (${fmt(from)} – ${fmt(to)})`, fromMs: istStart(from), toMs: istStart(addDays(to, 1)) };
}
/** Query string that keeps the period when moving between Insights, Team and Work. */
export function periodQuery(p: Period): string {
  return p.key === 'custom' ? `from=${p.from}&to=${p.to}` : p.key === 'week' ? '' : `p=${p.key}`;
}

// ---------------- helpers over item history ----------------
export type Verdict = 'Correct' | 'Incorrect' | 'Duplicate';
export interface Check { at: string; actor: string | null; verdict: Verdict }
const VERDICTS: Verdict[] = ['Correct', 'Incorrect', 'Duplicate'];

export function stageTo(detail: string | null): Stage | null {
  if (!detail || !detail.includes('→')) return null;
  const s = detail.split('→').pop()!.trim();
  return (LEGACY_STAGE[s] || s) as Stage;
}

export function groupActivity(activity: Activity[]): Map<number, Activity[]> {
  const m = new Map<number, Activity[]>();
  for (const a of [...activity].sort((x, y) => x.created_at.localeCompare(y.created_at) || x.id - y.id)) {
    const list = m.get(a.lead_id); if (list) list.push(a); else m.set(a.lead_id, [a]);
  }
  return m;
}

/** First check: the earliest "verified" history row with a person (who checked it first gets the credit). */
export function firstCheck(l: Lead, acts: Activity[] = []): Check | null {
  for (const a of acts) {
    if (a.action !== 'verified' || !a.actor) continue;
    const v = (a.detail || '').split(':')[0]!.trim() as Verdict;
    if (VERDICTS.includes(v)) return { at: a.created_at, actor: a.actor, verdict: v };
  }
  if (l.verification !== 'Unverified' && l.verified_at) return { at: l.verified_at, actor: l.verified_by, verdict: l.verification as Verdict };
  return null;
}

export function submittedAt(l: Lead, acts: Activity[] = []): string | null {
  const s = acts.find(a => a.action === 'stage' && stageTo(a.detail) === 'Submitted');
  if (s) return s.created_at;
  return l.applied_on ? new Date(istStart(l.applied_on)).toISOString() : null;
}

function outcome(acts: Activity[] = []): { stage: Stage; at: string } | null {
  for (const a of acts) {
    if (a.action !== 'stage') continue;
    const to = stageTo(a.detail);
    if (to && ['Won', 'Lost', 'Dropped', 'Banked'].includes(to)) return { stage: to, at: a.created_at };
  }
  return null;
}

export function median(nums: number[]): number | null {
  if (nums.length < 3) return null;
  const s = [...nums].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export const showDuration = (hours: number) => (hours < 48 ? `${Math.max(1, Math.round(hours))} h` : `${Math.round(hours / 24)} days`);

// ---------------- scope context ----------------
export interface ScopeCtx { tier: Tier; me: string; scopeIds: Set<string> }
/** Which people's checks count: BDO only theirs, Manager the people in scope, CXO/Admin everyone. */
const checkOk = (c: ScopeCtx, actor: string | null) => c.tier === 'CXO' || c.tier === 'Admin' || (!!actor && (c.tier === 'BDO' ? actor === c.me : c.scopeIds.has(actor)));
/** Which items' results count: BDO only items they own, Manager items owned in scope or with no owner, CXO/Admin all. */
export const ownerOk = (c: ScopeCtx, l: Lead) => c.tier === 'CXO' || c.tier === 'Admin' || (c.tier === 'BDO' ? l.assigned_to === c.me : !l.assigned_to || c.scopeIds.has(l.assigned_to));

// ---------------- Insights ----------------
export interface StuckRow { lead: Pick<Lead, 'id' | 'ref_code' | 'title'>; at: string; overDays: number; severe: boolean; owner: string | null; ownerLabel?: string; tab: string }
export interface TimingRow { step: string; hint: string; usualHours: number | null; targetHours: number; n: number; slow: boolean | null; who?: string }
export interface InsightsResult {
  top: { cameIn: number; cameInManual: number; checked: number; added: number; notChecked: number; oldestNotCheckedDays: number | null };
  crawler: { setAside: number; byPerson: { id: string; checked: number; added: number; setAside: number }[]; oldest: { id: number; ref_code: string | null; title: string; days: number }[]; mine: Record<Verdict, number> };
  results: { added: number; go: number; submitted: number; won: number; lost: number; parked: number };
  timings: TimingRow[];
  stuck: StuckRow[];
  stuckNotChecked: number;
}

export function insights(input: { leads: Lead[]; activity: Activity[]; ctx: ScopeCtx; period: Period; now: number; targets?: StepTargets; people: string[] }): InsightsResult {
  const { leads, ctx, period, now } = input;
  const T = input.targets ?? STEP_TARGETS;
  const acts = groupActivity(input.activity);
  const inP = (iso: string | null | undefined) => { if (!iso) return false; const t = Date.parse(iso); return t >= period.fromMs && t < period.toMs; };
  const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / HOUR;

  // From crawler to work
  const cameIn = leads.filter(l => l.origin === 'crawler' && inP(l.created_at)).length;
  const cameInManual = leads.filter(l => l.origin !== 'crawler' && inP(l.created_at)).length;
  const checks = leads.map(l => ({ l, c: firstCheck(l, acts.get(l.id)) })).filter((x): x is { l: Lead; c: Check } => !!x.c);
  const checkedNow = checks.filter(x => inP(x.c.at) && checkOk(ctx, x.c.actor));
  const notChecked = leads.filter(l => l.verification === 'Unverified' && isOpen(l));
  const oldestMs = notChecked.reduce((m, l) => Math.min(m, Date.parse(l.created_at)), Infinity);
  const byPerson = input.people.map(id => {
    const mine = checkedNow.filter(x => x.c.actor === id);
    return { id, checked: mine.length, added: mine.filter(x => x.c.verdict === 'Correct').length, setAside: mine.filter(x => x.c.verdict !== 'Correct').length };
  });
  const mineVerdicts = { Correct: 0, Incorrect: 0, Duplicate: 0 } as Record<Verdict, number>;
  for (const x of checkedNow) if (x.c.actor === ctx.me) mineVerdicts[x.c.verdict]++;

  // Results (owner-scoped)
  const owned = leads.filter(l => ownerOk(ctx, l));
  const ownedChecks = checks.filter(x => ownerOk(ctx, x.l));
  const resAdded = ownedChecks.filter(x => inP(x.c.at) && x.c.verdict === 'Correct').length;
  const go = owned.filter(l => l.decision === 'Go' && inP(l.decided_at)).length;
  const submitted = owned.filter(l => inP(submittedAt(l, acts.get(l.id)))).length;
  let won = 0, lost = 0, parked = 0;
  for (const l of owned) {
    const o = outcome(acts.get(l.id));
    if (o && inP(o.at)) { if (o.stage === 'Won') won++; else if (o.stage === 'Banked') parked++; else lost++; }
    else if (l.decision === 'No-go' && inP(l.decided_at)) lost++;
  }

  // How long each step takes (steps that ENDED in the period)
  const checking: number[] = [], deciding: number[] = [], approving: number[] = [], preparing: number[] = [], hearing: number[] = [];
  for (const x of checks) {
    const a = acts.get(x.l.id) || [];
    if (inP(x.c.at) && checkOk(ctx, x.c.actor)) checking.push(hoursBetween(x.l.created_at, x.c.at));
    if (!ownerOk(ctx, x.l)) continue;
    if (x.c.verdict === 'Correct') {
      const rec = a.find(r => r.action === 'recommendation' && r.created_at >= x.c.at && /^Recommended/.test(r.detail || ''));
      const end = rec?.created_at || x.l.decided_at;
      if (end && inP(end) && end >= x.c.at) deciding.push(hoursBetween(x.c.at, end));
    }
    if (ctx.tier !== 'BDO') {
      for (const ap of a.filter(r => r.action === 'approval' && inP(r.created_at))) {
        const rec = [...a].reverse().find(r => r.action === 'recommendation' && r.created_at <= ap.created_at && /^Recommended/.test(r.detail || ''));
        if (rec) approving.push(hoursBetween(rec.created_at, ap.created_at));
      }
    }
    const sub = submittedAt(x.l, a);
    if (x.l.decision === 'Go' && x.l.decided_at && sub && inP(sub) && sub >= x.l.decided_at) preparing.push(hoursBetween(x.l.decided_at, sub));
    const o = outcome(a);
    if (sub && o && o.stage !== 'Banked' && inP(o.at) && o.at >= sub) hearing.push(hoursBetween(sub, o.at));
  }
  const row = (step: string, hint: string, list: number[], targetHours: number, who?: string): TimingRow => {
    const usual = median(list);
    return { step, hint, usualHours: usual, targetHours, n: list.length, slow: usual === null ? null : usual > targetHours, who };
  };
  const timings: TimingRow[] = [
    row('Checking', 'Came in → checked', checking, T.checkHours),
    row('Deciding Go / No-go', 'Checked → decision proposed', deciding, T.decideDays * 24),
    ...(ctx.tier === 'BDO' ? [] : [row('Waiting for approval', 'Proposed → approved', approving, T.approveHours, 'Approvers')]),
    row('Preparing to submit', 'Go → submitted', preparing, T.prepareDays * 24),
    row('Hearing back', 'Submitted → won or lost', hearing, T.resultDays * 24)
  ];

  // Stuck now (items past their step target)
  const stuck: StuckRow[] = [];
  const push = (l: Lead, at: string, start: string | null, targetH: number, owner: string | null, tab: string, ownerLabel?: string) => {
    if (!start) return;
    const over = (now - Date.parse(start)) / HOUR - targetH;
    if (over <= 0) return;
    stuck.push({ lead: { id: l.id, ref_code: l.ref_code, title: l.title }, at, overDays: Math.max(1, Math.round(over / 24)), severe: over >= targetH, owner, ownerLabel, tab });
  };
  let stuckNotChecked = 0;
  for (const l of leads) {
    if (l.verification === 'Unverified' && isOpen(l)) { if ((now - Date.parse(l.created_at)) / HOUR > T.checkHours) stuckNotChecked++; continue; }
    if (!ownerOk(ctx, l) || !isOpen(l)) continue;
    const a = acts.get(l.id) || [];
    if (l.verification === 'Correct' && l.decision === 'Undecided' && ['None', 'Returned'].includes(l.approval_status)) {
      push(l, 'Deciding Go / No-go', firstCheck(l, a)?.at ?? null, T.decideDays * 24, l.assigned_to, 'decision');
    } else if (l.approval_status === 'Pending') {
      push(l, 'Waiting for approval', l.recommended_at, T.approveHours, null, 'decision', 'Approvers');
    } else if (l.decision === 'Go' && !['Submitted', 'Clarification'].includes(l.stage)) {
      const dl = daysLeft(l.deadline);
      if (dl !== null && dl <= T.submitBeforeDeadlineDays) {
        stuck.push({ lead: { id: l.id, ref_code: l.ref_code, title: l.title }, at: 'Preparing to submit', overDays: Math.max(1, T.submitBeforeDeadlineDays - dl + 1), severe: dl < 0, owner: l.assigned_to, tab: 'work' });
      } else push(l, 'Preparing to submit', l.decided_at, T.prepareDays * 24, l.assigned_to, 'work');
    } else if (['Submitted', 'Clarification'].includes(l.stage)) {
      push(l, 'Hearing back', submittedAt(l, a), T.resultDays * 24, l.assigned_to, 'overview');
    }
  }
  stuck.sort((x, y) => y.overDays - x.overDays);

  return {
    top: { cameIn, cameInManual, checked: checkedNow.length, added: checkedNow.filter(x => x.c.verdict === 'Correct').length, notChecked: notChecked.length, oldestNotCheckedDays: Number.isFinite(oldestMs) ? Math.floor((now - oldestMs) / DAY) : null },
    crawler: {
      setAside: checkedNow.filter(x => x.c.verdict !== 'Correct').length, byPerson,
      oldest: [...notChecked].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, 3).map(l => ({ id: l.id, ref_code: l.ref_code, title: l.title, days: Math.floor((now - Date.parse(l.created_at)) / DAY) })),
      mine: mineVerdicts
    },
    results: { added: resAdded, go, submitted, won, lost, parked },
    timings, stuck, stuckNotChecked
  };
}

// ---------------- Team rows ----------------
export interface TeamRow { id: string; checked: number; workingOn: number; overdue: number; overdueTasks: number; questions: number; returned: number; lastAction: string | null }
export function teamRows(input: { people: string[]; leads: Lead[]; activity: Activity[]; requests: InputRequest[]; tasks: Task[]; period: Period; today: string }): { rows: TeamRow[]; noOwner: number; approvalsWaiting: number } {
  const { leads, period } = input;
  const acts = groupActivity(input.activity);
  const visible = new Set(leads.map(l => l.id));
  const inP = (iso: string) => { const t = Date.parse(iso); return t >= period.fromMs && t < period.toMs; };
  const checks = leads.map(l => firstCheck(l, acts.get(l.id))).filter((c): c is Check => !!c && inP(c.at));
  const lastAction = new Map<string, string>();
  for (const a of input.activity) if (a.actor && visible.has(a.lead_id) && (lastAction.get(a.actor) || '') < a.created_at) lastAction.set(a.actor, a.created_at);
  const open = leads.filter(isOpenWork);
  const rows = input.people.map(id => {
    const mine = open.filter(l => l.assigned_to === id);
    const overdueTasks = input.tasks.filter(t => t.assignee === id && (t.status === 'Open' || t.status === 'In progress') && t.due_on && t.due_on < input.today && (t.lead_id == null || visible.has(t.lead_id))).length;
    const questions = input.requests.filter(r => !r.cancelled && visible.has(r.lead_id)).reduce((n, r) => n + r.recipients.filter(x => x.user_id === id && x.status === 'Pending').length, 0);
    return {
      id, checked: checks.filter(c => c.actor === id).length, workingOn: mine.length,
      overdue: mine.filter(isOverdue).length, overdueTasks, questions,
      returned: mine.filter(l => l.approval_status === 'Returned').length, lastAction: lastAction.get(id) ?? null
    };
  });
  return { rows, noOwner: open.filter(l => !l.assigned_to).length, approvalsWaiting: leads.filter(l => l.approval_status === 'Pending' && isOpen(l)).length };
}
