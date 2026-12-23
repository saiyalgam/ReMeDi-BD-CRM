'use server';
// update 13: funder data (DaanVeda) and the daily search (Firecrawl). Permission is checked again inside lib/.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as crawl from '@/lib/crawl';
import * as funders from '@/lib/funders';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
async function go(path: string, fn: () => Promise<string | void>) {
  let msg = '', key = 'msg';
  try { msg = (await fn()) || ''; } catch (e) { key = 'err'; msg = e instanceof Error ? e.message : String(e); }
  revalidatePath('/', 'layout');
  redirect(msg ? `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(msg)}` : path);
}

export async function funderSearchAction(fd: FormData) {
  const q = funders.readSearch(k => str(fd, k));
  const p = new URLSearchParams({ name: q.name, sector: q.sector, state: q.state, min: String(q.min) });
  await go(`/funders?${p}`, () => funders.searchFunders(q));
}
const cinOf = (fd: FormData) => { const c = str(fd, 'cin').toUpperCase(); return funders.CIN.test(c) ? c : null; };
export async function funderBriefAction(fd: FormData) { const c = cinOf(fd); if (c) await go(`/funders/${c}`, () => funders.fetchBrief(c)); }
export async function funderPeopleAction(fd: FormData) { const c = cinOf(fd); if (c) await go(`/funders/${c}`, () => funders.fetchPeople(c)); }
export async function funderEmailAction(fd: FormData) { const c = cinOf(fd); if (c) await go(`/funders/${c}`, () => funders.saveEmail(c, Number(str(fd, 'index')))); }
export async function funderAddAction(fd: FormData) { const c = cinOf(fd); if (c) await go(`/funders/${c}`, () => funders.addFunder(c)); }

export async function searchRunAction() {
  await go('/settings/search', async () => {
    const r = await crawl.runSearchAsAdmin();
    if (!r.ran) throw new Error(r.note);
    return `Done: ${r.searches} searches, ${r.pages_read} pages read, ${r.added} new opportunities, ${r.credits} credits. ${r.note}`;
  });
}
export async function termAddAction(fd: FormData) { await go('/settings/search', async () => { await crawl.addTerm(str(fd, 'query')); return 'Search added. It runs in the next daily search.'; }); }
export async function termToggleAction(fd: FormData) { await go('/settings/search', async () => { await crawl.setTerm(Number(str(fd, 'id')), str(fd, 'active') === '1'); return 'Saved.'; }); }
export async function pagesAddAction(fd: FormData) {
  const show = str(fd, 'show') === 'Waiting' ? 'Waiting' : str(fd, 'show') === 'Failed' ? 'Failed' : 'Skipped';
  await go(`/settings/search?show=${show}`, async () => { const n = await crawl.addPagesAnyway(fd.getAll('key').map(String)); return `${n} sent to New Opportunities.`; });
}
