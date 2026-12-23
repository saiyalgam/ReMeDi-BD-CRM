// update 13: DaanVeda funder data. Every paid call checks the monthly cap first, is logged, and its answer is kept for 30 days.
import { daanvedaCap, daanvedaConfig, isDemo } from './env';
import { demo, saveDemo } from './demo';
import { supabaseAdmin } from './supabase/admin';
import { check, ingestLeads, requirePerm } from './data';
import { logUsage, monthStartIST, sumCredits, usageSince } from './api-usage';
import { demoDaanveda } from './demo-api';
import { saveContact, listContacts } from './outreach';
import { listOf, rupees, splitByYear, STATES, yearBefore, type ProjectRow } from './funders-calc';

export interface Company {
  cin: string; company_name: string; industry: string | null; hq_city: string | null; hq_state: string | null; states: string | null; sectors: string | null;
  last_csr_spent: string | null; last_csr_done_year: string | null; average_csr_amount_spent: string | null; implementation_partner: string | null; linkedin_url: string | null;
}
export interface Person { full_name: string; title: string; location: string | null; linkedin_url: string | null }
export interface Brief { company: Company; domain: string | null; projects: ProjectRow[]; years: string[]; partial: boolean }
export interface FunderSearch { name: string; sector: string; state: string; min: number }
interface Kept<T> { data: T; fetched_at: string }

const KEEP_MS = 30 * 864e5;
export const CIN = /^[LUF]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
const PERM = 'opp.create';

// ---------------- kept answers ----------------
async function kept<T>(key: string): Promise<Kept<T> | null> {
  if (isDemo()) { const c = demo().funderCache?.[key]; return c ? { data: c.payload as T, fetched_at: c.fetched_at } : null; }
  const res = await supabaseAdmin().from('funder_cache').select('payload,fetched_at').eq('key', key).maybeSingle();
  if (res.error) throw new Error(/funder_cache/.test(res.error.message) ? 'Funder data is not installed yet: an admin needs to run supabase/update-13.sql.' : res.error.message);
  const c = res.data as { payload: T; fetched_at: string } | null;
  return c && Date.now() - Date.parse(c.fetched_at) < KEEP_MS ? { data: c.payload, fetched_at: c.fetched_at } : null;
}
async function keep(key: string, payload: unknown, userId: string) {
  const fetched_at = new Date().toISOString();
  if (isDemo()) { const st = demo(); (st.funderCache ||= {})[key] = { payload, fetched_at }; saveDemo(st); return; }
  check(await supabaseAdmin().from('funder_cache').upsert({ key, payload, fetched_by: userId, fetched_at }).select('key'));
}
const searchKey = (q: FunderSearch) => 'search:' + JSON.stringify([q.name.toLowerCase(), q.sector, q.state, q.min]);

// ---------------- DaanVeda ----------------
export async function credits(): Promise<{ used: number; cap: number; ready: boolean }> {
  const ready = isDemo() || !!daanvedaConfig();
  try { return { used: sumCredits(await usageSince('daanveda', monthStartIST())), cap: daanvedaCap(), ready }; }
  catch { return { used: 0, cap: daanvedaCap(), ready: false }; }   // update-13.sql not run yet
}
async function dv(path: string, body: Record<string, unknown>, maxCost: number, what: string, detail: string, userId: string): Promise<Record<string, unknown>> {
  const cfg = daanvedaConfig();
  if (!isDemo() && !cfg) throw new Error('DaanVeda is not set up here. An admin needs to add DAANVEDA_API_KEY.');
  const c = await credits();
  if (!c.ready) throw new Error('Funder data is not installed yet: an admin needs to run supabase/update-13.sql.');
  if (c.used + maxCost > c.cap) throw new Error(`This would pass the monthly limit of ${c.cap} DaanVeda credits (${c.used} used). Ask an admin.`);
  let status = 0, data: Record<string, unknown> = {};
  for (let i = 0; i < 2; i++) {
    if (isDemo()) ({ status, data } = demoDaanveda(path, body));
    else {
      try {
        const r = await fetch(cfg!.base.replace(/\/$/, '') + path, { method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(25_000),
          headers: { 'X-API-Key': cfg!.key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
        status = r.status; data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      } catch { status = 0; data = {}; }
    }
    if (status !== 503) break;
    if (i === 0) await new Promise(f => setTimeout(f, 2500));
  }
  const bill = (data.billing_receipt || {}) as Record<string, unknown>;
  const spent = Number(data.credits_charged ?? bill.credits_charged ?? 0) || 0;
  await logUsage({ provider: 'daanveda', key_slot: null, what, detail: detail.slice(0, 300), credits: spent, ok: status === 200, user_id: userId });
  if (status === 200) return data;
  if (status === 202) throw new Error('DaanVeda is still looking. Try again in a minute; it does not charge twice for the same lookup.');
  if (status === 402) throw new Error('The DaanVeda account has no credits left.');
  if (status === 401 || status === 403) throw new Error('DaanVeda did not accept the key. An admin needs to check DAANVEDA_API_KEY.');
  if (status === 404) throw new Error('DaanVeda has no record for that.');
  if (status === 0 || status === 503 || status === 429) throw new Error('DaanVeda is not answering right now. Try again later.');
  throw new Error(`DaanVeda refused the request: ${String(data.error || status).slice(0, 160)}`);
}
const rowsIn = (d: Record<string, unknown>) => (Array.isArray(d.rows) ? d.rows : []) as Record<string, unknown>[];
const COMPANY_FIELDS = ['cin', 'company_name', 'industry', 'hq_city', 'hq_state', 'states', 'sectors', 'last_csr_spent', 'last_csr_done_year', 'average_csr_amount_spent', 'implementation_partner', 'linkedin_url'] as const;
const toCompany = (r: Record<string, unknown>) => Object.fromEntries(COMPANY_FIELDS.map(k => [k, r[k] == null ? null : String(r[k])])) as unknown as Company;

// ---------------- search ----------------
export function readSearch(get: (k: string) => string): FunderSearch {
  const min = Number(get('min'));
  return {
    name: get('name').replace(/\s+/g, ' ').trim().slice(0, 80),
    sector: ['Health', 'Any'].includes(get('sector')) ? get('sector') : 'Health',
    state: STATES.some(([s]) => s === get('state')) ? get('state') : '',
    min: [0, 1, 5, 10, 50, 100].includes(min) ? min : 0
  };
}
export async function keptSearch(q: FunderSearch): Promise<Kept<{ rows: Company[]; more: boolean }> | null> { await requirePerm(PERM, 'use funder data'); return kept(searchKey(q)); }

export async function searchFunders(q: FunderSearch): Promise<void> {
  const s = await requirePerm(PERM, 'use funder data');
  if (await kept(searchKey(q))) return;
  const filters: Record<string, unknown>[] = [];
  if (CIN.test(q.name.toUpperCase())) filters.push({ field: 'cin', op: 'eq', value: q.name.toUpperCase() });
  else {
    if (q.name) filters.push({ field: 'company_name', op: 'contains', value: q.name });
    if (q.sector === 'Health') filters.push({ field: 'sectors', op: 'contains', value: 'health' });
    if (q.state) filters.push({ field: 'states', op: 'contains', value: STATES.find(([n]) => n === q.state)![1] });
    if (q.min) filters.push({ field: 'last_csr_spent', op: 'gte', value: q.min * 1e7 });
  }
  const d = await dv('/fundraising/search', { dataset: 'csr_companies', filters, limit: 25 }, 0.5, 'Funder search', [q.name, q.sector, q.state, q.min ? `₹${q.min} Cr+` : ''].filter(Boolean).join(' · '), s.user.id);
  await keep(searchKey(q), { rows: rowsIn(d).map(toCompany).filter(c => c.cin && c.company_name), more: !!d.has_more }, s.user.id);
}

// ---------------- one funder ----------------
export async function keptBrief(cin: string): Promise<Kept<Brief> | null> { await requirePerm(PERM, 'use funder data'); return kept(`brief:${cin}`); }
export async function keptPeople(cin: string): Promise<Kept<Person[]> | null> { await requirePerm(PERM, 'use funder data'); return kept(`people:${cin}`); }

/** Company record (0.5) and its projects of the last two CSR years (0.5 per 100 rows, at most 4 pages). */
export async function fetchBrief(cin: string): Promise<void> {
  const s = await requirePerm(PERM, 'use funder data');
  if (!CIN.test(cin)) throw new Error('That is not a company number (CIN).');
  if (await kept(`brief:${cin}`)) return;
  const rec = await dv('/fundraising/record', { dataset: 'csr_companies', id: cin }, 2.5, 'Funder record', cin, s.user.id);
  const company = toCompany((rec.record || {}) as Record<string, unknown>);
  if (!company.company_name) throw new Error('DaanVeda has no CSR record for that company.');
  const domain = String(((rec.detail || {}) as Record<string, unknown>).domain || '').toLowerCase();
  const last = company.last_csr_done_year || ''; const years = [last, yearBefore(last)].filter((y): y is string => !!y);
  const projects: ProjectRow[] = []; let cursor: unknown, partial = false;
  for (let page = 0; page < 4; page++) {
    const body = { dataset: 'csr_projects', filters: [{ field: 'company_cin', op: 'eq', value: cin }, ...(years.length ? [{ field: 'financial_year', op: 'in', value: years }] : [])], limit: 100, ...(cursor ? { cursor } : {}) };
    let d: Record<string, unknown>;
    try { d = await dv('/fundraising/search', body, 0.5, 'Funder projects', `${company.company_name}, page ${page + 1}`, s.user.id); } catch { partial = true; break; }
    projects.push(...rowsIn(d).map(p => ({ sector: p.sector, state: p.state, district: p.district, financial_year: p.financial_year, amount_spent: p.amount_spent, csr_project_name: p.csr_project_name }) as ProjectRow));
    cursor = d.next_cursor;
    if (!cursor) break;
    if (page === 3) partial = true;
  }
  const brief: Brief = { company, domain: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null, projects, years, partial };
  if (partial && !projects.length) throw new Error('DaanVeda gave the company but not its projects. Try again later.');
  await keep(`brief:${cin}`, brief, s.user.id);
}

export async function fetchPeople(cin: string): Promise<void> {
  const s = await requirePerm(PERM, 'use funder data');
  const b = (await kept<Brief>(`brief:${cin}`))?.data;
  if (!b) throw new Error('Get the funder brief first.');
  if (await kept(`people:${cin}`)) return;
  const d = await dv('/people/search', { mode: 'waterfall', job_titles: ['Head of CSR', 'CSR Head', 'CSR Manager', 'Corporate Social Responsibility'], ...(b.domain ? { company_domains: [b.domain] } : { companies: [b.company.company_name] }), page: 1, page_size: 25 }, 0.5, 'CSR people', b.company.company_name, s.user.id);
  const all = (Array.isArray(d.people) ? d.people : []) as Record<string, unknown>[];
  const people = all.filter(p => p.full_name && /\bcsr\b|social (responsibility|impact)|foundation|sustainab/i.test(`${p.title || ''} ${p.headline || ''}`))
    .map(p => ({ full_name: String(p.full_name).slice(0, 120), title: String(p.title || p.headline || '').slice(0, 200), location: p.location ? String(p.location).slice(0, 120) : null, linkedin_url: /^https:\/\/([a-z]+\.)?linkedin\.com\//.test(String(p.linkedin_url || '')) ? String(p.linkedin_url) : null }));
  await keep(`people:${cin}`, people.slice(0, 10), s.user.id);
}

/** One work email (1 credit, only if found), saved straight to People & PoCs. Phone numbers and personal emails are never requested. */
export async function saveEmail(cin: string, index: number): Promise<string> {
  const s = await requirePerm(PERM, 'use funder data');
  await requirePerm('outreach.edit', 'add contacts');
  const b = (await kept<Brief>(`brief:${cin}`))?.data; const p = (await kept<Person[]>(`people:${cin}`))?.data[index];
  if (!b || !p) throw new Error('Look up the people again first.');
  if ((await listContacts()).some(c => c.email && c.name === p.full_name && c.organisation === b.company.company_name)) return `${p.full_name} is already in People & PoCs.`;
  const d = await dv('/contacts/enrich', { ...(p.linkedin_url ? { linkedin_url: p.linkedin_url } : { full_name: p.full_name, ...(b.domain ? { company_domain: b.domain } : { company: b.company.company_name }) }), fields: ['email'], mode: 'waterfall', deep: false, async: false }, 1, 'Work email', `${p.full_name}, ${b.company.company_name}`, s.user.id);
  const email = String(((d.email || {}) as Record<string, unknown>).email || '');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error(`DaanVeda has no work email for ${p.full_name}. Nothing was charged.`);
  await saveContact(null, { name: p.full_name, title: p.title, organisation: b.company.company_name, email, source: 'DaanVeda', owner: s.user.id });
  return `${p.full_name} saved in People & PoCs with a work email.`;
}

export const funderUid = (cin: string) => `dv-csr-${cin}`;
/** The funder becomes a CSR opportunity that the team reviews like any other. */
export async function addFunder(cin: string): Promise<string> {
  await requirePerm(PERM, 'add opportunities');
  const b = (await kept<Brief>(`brief:${cin}`))?.data;
  if (!b) throw new Error('Get the funder brief first.');
  const c = b.company; const y = splitByYear(b.projects)[0];
  const r = await ingestLeads([{
    uid: funderUid(cin), title: `${c.company_name}: CSR funding for health programmes`, category: 'CSR - India', lead_type: 'CSR', funder_buyer: c.company_name, country: 'India',
    amount: `CSR spend ${rupees(c.last_csr_spent)} in ${c.last_csr_done_year || 'the last year on record'}`, url: b.domain ? `https://${b.domain}` : '', source: 'DaanVeda', origin: 'manual', priority: 'Review',
    summary: `No open call: a company to approach. Funds ${listOf(c.sectors).slice(0, 8).join(', ') || 'areas not given'}.${y && y.health ? ` Health projects in ${y.year}: ${rupees(y.health)}${b.partial ? ' or more' : ''}.` : ''}`,
    next_step: 'Check the figures against the company’s annual CSR report, then find the CSR head.'
  }], 'Funder added from DaanVeda');
  return r.inserted ? 'Added to New Opportunities for review.' : 'This funder is already in the CRM.';
}
