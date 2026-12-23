// update 13: the daily search. Searches the web with Firecrawl, reads promising pages and files open calls in New Opportunities.
// Credits are spread evenly over each key's own month. What is found but not read today waits for the next run.
import { isDemo, firecrawlCreditsPerKey, firecrawlKeys } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { supabaseAdmin } from './supabase/admin';
import { check, ingestLeads, NotAllowed, requireAdmin } from './data';
import { dayStartIST, logUsage, usageSince } from './api-usage';
import { demoFirecrawl } from './demo-api';
import { todayIST } from './format';
import { judge, keyAllowance, nextMonth, pickTerms, readOrder, READ_COST, READ_PROMPT, READ_SCHEMA, SEARCH_COST, STARTER_TERMS, urlKey, worthReading, type KeyState } from './crawl-plan';
import type { SearchPage, SearchRun, SearchTerm } from './types';

const BASE = 'https://api.firecrawl.dev/v2';
/** Vercel stops the request at 60 s: begin no new work after this, so results are always saved. */
const WORK_MS = 28_000;
/** Searching stops here, so every run has time left to read pages. Searches not reached go first next time. */
const SEARCH_MS = 11_000;
const NO_SITES = ['youtube.com', 'facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'wikipedia.org', 'indiamart.com', 'justdial.com', 'amazon.in', 'quora.com'];
export const MAX_TRIES = 3;

// ---------------- storage ----------------
function demoSearch() {
  const st = demo();
  if (!st.search) {
    st.search = { terms: STARTER_TERMS.map((query, i) => ({ id: i + 1, query, active: true, last_run_at: null, last_new: 0 })), pages: [], runs: [] };
    saveDemo(st);
  }
  return st.search;
}
async function allTerms(): Promise<SearchTerm[]> {
  if (isDemo()) return demoSearch().terms;
  return check(await supabaseAdmin().from('search_terms').select('*').order('id')) as SearchTerm[];
}
async function saveTerm(id: number, patch: Partial<SearchTerm>) {
  if (isDemo()) { Object.assign(demoSearch().terms.find(t => t.id === id) || {}, patch); saveDemo(); return; }
  check(await supabaseAdmin().from('search_terms').update(patch).eq('id', id).select('id'));
}
async function pagesBy(status: SearchPage['status'] | null, limit: number): Promise<SearchPage[]> {
  if (isDemo()) {
    const p = demoSearch().pages.filter(x => !status || x.status === status);
    return (status === 'Waiting' ? [...p] : [...p].reverse()).slice(0, limit);
  }
  let q = supabaseAdmin().from('search_pages').select('*').order('found_at', { ascending: status === 'Waiting' }).limit(limit);
  if (status) q = q.eq('status', status);
  return check(await q) as SearchPage[];
}
async function addPages(rows: SearchPage[]): Promise<number> {
  if (!rows.length) return 0;
  if (isDemo()) {
    const s = demoSearch(); const have = new Set(s.pages.map(p => p.url_key)); const fresh = rows.filter(r => !have.has(r.url_key));
    s.pages.push(...fresh); saveDemo(); return fresh.length;
  }
  return (check(await supabaseAdmin().from('search_pages').upsert(rows, { onConflict: 'url_key', ignoreDuplicates: true }).select('url_key')) || []).length;
}
async function savePage(key: string, patch: Partial<SearchPage>) {
  if (isDemo()) { Object.assign(demoSearch().pages.find(p => p.url_key === key) || {}, patch); saveDemo(); return; }
  check(await supabaseAdmin().from('search_pages').update(patch).eq('url_key', key).select('url_key'));
}
/** Pages already filed as opportunities by the team or the other crawler. */
async function knownLeadUrls(): Promise<Set<string>> {
  const rows = isDemo() ? demo().leads.filter(l => l.visibility !== 'Private')
    : check(await supabaseAdmin().from('leads').select('url').eq('visibility', 'Team').not('url', 'is', null).order('id', { ascending: false }).limit(20000)) as { url: string | null }[];
  return new Set(rows.map(r => (r.url ? urlKey(r.url) : null)).filter((k): k is string => !!k));
}
async function openRun(trigger: SearchRun['trigger']): Promise<number | null> {
  const now = new Date().toISOString();
  if (isDemo()) {
    const st = demo(); const s = demoSearch(); const id = nextSeq(st);
    s.runs.unshift({ id, started_at: now, finished_at: null, trigger, searches: 0, new_pages: 0, pages_read: 0, added: 0, credits: 0, note: null }); saveDemo(); return id;
  }
  const sb = supabaseAdmin();
  // a run that was cut off (more than 5 minutes old) must not block the next one
  await sb.from('search_runs').update({ finished_at: now, note: 'Stopped before finishing. Unread pages were kept.' }).is('finished_at', null).lt('started_at', new Date(Date.now() - 3e5).toISOString());
  const res = await sb.from('search_runs').insert({ trigger }).select('id').single();
  if (res.error) { if (res.error.code === '23505') return null; throw new Error(res.error.message); }
  return (res.data as { id: number }).id;
}
async function closeRun(id: number, patch: Partial<SearchRun>) {
  const p = { ...patch, finished_at: new Date().toISOString() };
  if (isDemo()) { Object.assign(demoSearch().runs.find(r => r.id === id) || {}, p); saveDemo(); return; }
  check(await supabaseAdmin().from('search_runs').update(p).eq('id', id).select('id'));
}

// ---------------- Firecrawl ----------------
interface Answer { status: number; data: Record<string, unknown> }
async function firecrawl(key: string, path: string, body?: unknown): Promise<Answer> {
  if (isDemo()) return demoFirecrawl(key, path, body);
  try {
    const r = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(body ? 22_000 : 8_000),
      headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined
    });
    return { status: r.status, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch { return { status: 0, data: { error: 'No answer from Firecrawl in time' } }; }
}
const keys = () => (isDemo() ? ['demo-key-one', 'demo-key-two', 'demo-key-six', 'demo-key-ten'] : firecrawlKeys());
export const keyHint = (k: string) => `…${k.slice(-3)}`;

export interface KeyView extends KeyState { hint: string; allowance: number; plan: number }

/** Asks Firecrawl (free) how much is left on each key and when it refreshes. */
async function keyStates(now = new Date()): Promise<KeyView[]> {
  const list = keys(); if (!list.length) return [];
  const [today, month] = await Promise.all([usageSince('firecrawl', dayStartIST(now)), usageSince('firecrawl', new Date(now.getTime() - 30 * 864e5).toISOString())]);
  return Promise.all(list.map(async (k, i) => {
    const slot = i + 1; const per = firecrawlCreditsPerKey();
    const spentToday = today.filter(u => u.key_slot === slot).reduce((n, u) => n + u.credits, 0);
    const a = await firecrawl(k, '/team/credit-usage');
    const d = (a.data.data || {}) as Record<string, unknown>;
    const said = Number(d.remainingCredits ?? NaN);
    // If Firecrawl does not say, count from our own log.
    const remaining = Number.isFinite(said) ? said : Math.max(0, per - month.filter(u => u.key_slot === slot).reduce((n, u) => n + u.credits, 0));
    const reject = a.status === 401 || a.status === 403;
    const st: KeyState = { slot, remaining, resetsAt: typeof d.billingPeriodEnd === 'string' ? d.billingPeriodEnd : null, spentToday, ok: !reject,
      note: reject ? 'Firecrawl does not accept this key' : Number.isFinite(said) ? null : 'Balance not confirmed by Firecrawl; counted by the CRM' };
    return { ...st, hint: keyHint(k), plan: Number(d.planCredits) > 0 ? Number(d.planCredits) : per, allowance: keyAllowance(st, now), resetsAt: st.resetsAt || nextMonth(now) };
  }));
}

export interface CrawlResult { ran: boolean; note: string; searches: number; new_pages: number; pages_read: number; added: number; credits: number }

/** One run. The daily jobs call this with a secret; admins can start one by hand. */
export async function runSearch(trigger: SearchRun['trigger']): Promise<CrawlResult> {
  const out: CrawlResult = { ran: false, note: '', searches: 0, new_pages: 0, pages_read: 0, added: 0, credits: 0 };
  const secrets = keys();
  if (!secrets.length) return { ...out, note: 'Firecrawl is not set up here (no FIRECRAWL_API_KEYS).' };
  const started = Date.now(); const now = new Date(); const today = todayIST();
  const runId = await openRun(trigger);
  if (runId === null) return { ...out, note: 'Another search is already running. Try again in a few minutes.' };
  out.ran = true;
  const problems = new Set<string>();
  try {
    const st = await keyStates(now);
    const left = new Map(st.map(k => [k.slot, k.allowance]));
    const spare = new Map(st.map(k => [k.slot, k.ok ? k.remaining : 0]));
    const total = () => [...left.values()].reduce((a, b) => a + b, 0);
    /** Runs jobs two at a time per key, always on a key that can still afford one. */
    const work = async <T,>(jobs: T[], until: number, cost: number, what: string, call: (key: string, job: T) => Promise<Answer>, label: (job: T) => string, done: (job: T, a: Answer) => Promise<void>) => {
      const queue = [...jobs];
      const lane = async (slot: number) => {
        while (queue.length && Date.now() - started < until && (left.get(slot) || 0) >= cost && (spare.get(slot) || 0) >= cost) {
          const job = queue.shift()!;
          left.set(slot, left.get(slot)! - cost); spare.set(slot, spare.get(slot)! - cost);
          const a = await call(secrets[slot - 1]!, job);
          const d = (a.data.data || {}) as Record<string, unknown>; const meta = (d.metadata || {}) as Record<string, unknown>;
          const ok = a.status === 200 && a.data.success !== false;
          const told = Number(a.data.creditsUsed ?? meta.creditsUsed ?? NaN);
          const credits = Number.isFinite(told) ? told : ok ? cost : 0;
          left.set(slot, left.get(slot)! + cost - credits); spare.set(slot, spare.get(slot)! + cost - credits);
          out.credits += credits;
          await logUsage({ provider: 'firecrawl', key_slot: slot, what, detail: label(job).slice(0, 300), credits, ok, user_id: null });
          if ([401, 402, 403, 429].includes(a.status)) {   // this key is refused, empty or busy: another key takes the job
            left.set(slot, 0); queue.unshift(job);
            problems.add(`Key ${slot} ${a.status === 429 ? 'was asked too often' : a.status === 402 ? 'has no credits left' : 'was refused'}`);
            return;
          }
          await done(job, a);
        }
      };
      await Promise.all(st.flatMap(k => [lane(k.slot), lane(k.slot)]));
    };

    // 1. search
    const terms = pickTerms(await allTerms(), total(), now);
    const known = await knownLeadUrls();
    await work(terms, SEARCH_MS, SEARCH_COST, 'Search', (key, t) => firecrawl(key, '/search', { query: t.query, limit: 10, sources: [{ type: 'web' }], lane: 'instant', tbs: 'qdr:w', excludeDomains: NO_SITES, ...(/india|nhm|national health mission|birac|sanjeevani|state government/i.test(t.query) ? { country: 'IN' } : {}) }), t => t.query, async (t, a) => {
      if (a.status !== 200) { problems.add('Some searches got no answer'); return; }
      const web = ((a.data.data || {}) as { web?: unknown }).web;
      const rows = new Map<string, SearchPage>();
      for (const r of (Array.isArray(web) ? web : []) as Record<string, unknown>[]) {
        const url = String(r.url || ''); const key = urlKey(url); if (!key) continue;
        const title = String(r.title || '').slice(0, 300), snippet = String(r.description || '').slice(0, 600);
        const w = worthReading(title, snippet); const dup = known.has(key);
        rows.set(key, { url_key: key, url: url.slice(0, 2000), title, snippet, term_id: t.id, status: dup || !w.ok ? 'Skipped' : 'Waiting', reason: dup ? 'Already in the CRM' : w.reason || null, tries: 0, found_at: new Date().toISOString(), read_at: null });
      }
      const n = await addPages([...rows.values()]);
      out.searches++; out.new_pages += n;
      await saveTerm(t.id, { last_run_at: new Date().toISOString(), last_new: n });
    });

    // 2. read the waiting pages, best-looking first. After two weeks unread, a page moves to "Left out" where anyone can still add it.
    const old = new Date(Date.now() - 14 * 864e5).toISOString(); const queue = await pagesBy('Waiting', 1000);
    for (const p of queue.filter(x => x.found_at < old)) await savePage(p.url_key, { status: 'Skipped', reason: 'Not read: no credits were left for it within two weeks' });
    const waiting: SearchPage[] = [];
    for (const p of queue.filter(x => x.found_at >= old)) {   // the rules may have improved since the page was found
      const w = worthReading(p.title, p.snippet);
      if (w.ok) waiting.push(p); else await savePage(p.url_key, { status: 'Skipped', reason: w.reason });
    }
    waiting.splice(0, waiting.length, ...readOrder(waiting));
    const add: { page: SearchPage; row: Record<string, unknown> }[] = [];
    await work(waiting, WORK_MS, READ_COST, 'Read page', (key, p) => firecrawl(key, '/scrape', { url: p.url, onlyMainContent: true, timeout: 20_000, parsers: [{ type: 'pdf', maxPages: 3 }], formats: [{ type: 'json', schema: READ_SCHEMA, prompt: READ_PROMPT }] }), p => p.url, async (p, a) => {
      out.pages_read++;
      const json = ((a.data.data || {}) as { json?: unknown }).json;
      if (a.status !== 200 || !json || typeof json !== 'object') {
        const tries = p.tries + 1;
        await savePage(p.url_key, { tries, status: tries >= MAX_TRIES ? 'Failed' : 'Waiting', reason: 'The page could not be read', read_at: new Date().toISOString() });
        return;
      }
      const v = judge(json as Record<string, unknown>, { url: p.url, title: p.title, key: p.url_key }, today);
      if (v.add) add.push({ page: p, row: { ...v.row, found_on: today } });
      else await savePage(p.url_key, { status: 'Skipped', reason: v.reason, read_at: new Date().toISOString() });
    });

    // 3. file them with the same rules as every other crawler delivery (no duplicates, the team's own fields stay)
    if (add.length) {
      const r = await ingestLeads(add.map(x => x.row), 'Daily Firecrawl search');
      out.added = r.inserted;
      const refused = new Map(r.rejected.map(x => [x.index, x.reason]));
      for (const [i, x] of add.entries()) await savePage(x.page.url_key, refused.has(i)
        ? { status: 'Skipped', reason: `Not accepted: ${refused.get(i)}`, read_at: new Date().toISOString() }
        : { status: 'Added', reason: 'Sent to New Opportunities (or matched one already there)', read_at: new Date().toISOString() });
    }
    const still = (await pagesBy('Waiting', 1000)).length;
    if (still) problems.add(`${still} page${still === 1 ? '' : 's'} waiting for the next run`);
    if (!st.some(k => k.ok)) problems.add('No key was accepted by Firecrawl');
    else if (!out.searches && !out.pages_read) problems.add('Nothing to do: today’s credits are used or every search already ran today');
    out.note = [...problems].join('. ');
    return out;
  } catch (e) { out.note = `Stopped: ${(e as Error).message}`; throw e; }
  finally { await closeRun(runId, { searches: out.searches, new_pages: out.new_pages, pages_read: out.pages_read, added: out.added, credits: out.credits, note: out.note.slice(0, 500) || null }); }
}

// ---------------- admin page ----------------
export async function runSearchAsAdmin() { await requireAdmin(); return runSearch('manual'); }

export interface SearchOverview { installed: boolean; configured: boolean; keys: KeyView[]; terms: SearchTerm[]; runs: SearchRun[]; pages: SearchPage[]; waiting: number }
export async function searchOverview(show: SearchPage['status'] | null): Promise<SearchOverview> {
  await requireAdmin();
  const none = { installed: false, configured: keys().length > 0, keys: [], terms: [], runs: [], pages: [], waiting: 0 };
  if (!isDemo() && (await supabaseAdmin().from('search_terms').select('id').limit(1)).error) return none;   // update-13.sql not run yet
  const [k, terms, pages, waiting] = await Promise.all([keyStates(), allTerms(), pagesBy(show, show === 'Skipped' ? 400 : 100), pagesBy('Waiting', 1000)]);
  const runs = isDemo() ? demoSearch().runs.slice(0, 10) : check(await supabaseAdmin().from('search_runs').select('*').order('id', { ascending: false }).limit(10)) as SearchRun[];
  return { installed: true, configured: keys().length > 0, keys: k, terms, runs,
    // pages that were read, or look like a call, come before the obvious misses
    pages: [...pages].sort((a, b) => Number(/do not mention/.test(a.reason || '')) - Number(/do not mention/.test(b.reason || ''))).slice(0, 100), waiting: waiting.length };
}

export async function addTerm(query: string): Promise<void> {
  const s = await requireAdmin();
  const q = query.replace(/\s+/g, ' ').trim();
  if (q.length < 3 || q.length > 200) throw new Error('Write a search of 3 to 200 letters.');
  if ((await allTerms()).some(t => t.query.toLowerCase() === q.toLowerCase())) throw new Error('That search is already in the list.');
  if (isDemo()) { const d = demoSearch(); d.terms.push({ id: Math.max(0, ...d.terms.map(t => t.id)) + 1, query: q, active: true, last_run_at: null, last_new: 0 }); saveDemo(); return; }
  check(await supabaseAdmin().from('search_terms').insert({ query: q, created_by: s.user.id }).select('id'));
}
export async function setTerm(id: number, active: boolean): Promise<void> { await requireAdmin(); await saveTerm(id, { active }); }

/** Pages the rules left out, or that nobody has read yet, go to New Opportunities for a person to check. */
export async function addPagesAnyway(keys: string[]): Promise<number> {
  await requireAdmin();
  const want = [...new Set(keys)].slice(0, 100);
  if (!want.length) throw new Error('Tick at least one page first.');
  const found = isDemo() ? demoSearch().pages.filter(p => want.includes(p.url_key)) : [] as SearchPage[];
  // small batches: the keys are web addresses and travel in the request line
  if (!isDemo()) for (let i = 0; i < want.length; i += 10) found.push(...check(await supabaseAdmin().from('search_pages').select('*').in('url_key', want.slice(i, i + 10))) as SearchPage[]);
  const pages = found.filter(p => p.status !== 'Added');
  if (!pages.length) throw new NotAllowed('Those pages were already added.');
  const r = await ingestLeads(pages.map(p => ({ uid: `fc:${p.url_key}`.slice(0, 200), title: p.title || p.url, category: 'Uncategorised', url: p.url, source: 'Firecrawl: added by hand', summary: p.snippet, priority: 'Review', next_step: 'Open the source page: the details were not read automatically.' })), 'Added from the search list');
  for (const p of pages) await savePage(p.url_key, { status: 'Added', reason: 'Added by hand' });
  return r.inserted;
}
