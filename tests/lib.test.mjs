import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveLeadType, normalizeIngestRow } from '../lib/leadtype.ts';
import { parseFeed, scoreNews } from '../lib/rss.ts';

test('lead type comes from category and title', () => {
  assert.equal(deriveLeadType('Govt Tender - India', 'Supply of ECG machines'), 'Tender');
  assert.equal(deriveLeadType('Intl Govt Tender (partner-led)', 'RFP: assessment of digital readiness'), 'RFP / EOI');
  assert.equal(deriveLeadType('CSR - India', 'Request for Proposals: technology partner'), 'RFP / EOI');
  assert.equal(deriveLeadType('CSR - India', 'HCLTech Grant (next edition)'), 'CSR');
  assert.equal(deriveLeadType('International Grant', 'Call for proposals on NCDs'), 'Grant');
  assert.equal(deriveLeadType('Govt Tender - India', 'anything', 'CSR'), 'CSR');
});

test('crawler rows are cleaned before saving', () => {
  const r = normalizeIngestRow({ uid: 'R1', title: '  Kiosks  for  PHCs ', category: 'Govt Tender - India', deadline: '2026-10-28', fit_score: '81.4', url: 'javascript:alert(1)', found_on: 'yesterday' }, '2026-10-08');
  assert.ok(r.ok);
  assert.equal(r.lead.title, 'Kiosks for PHCs');
  assert.equal(r.lead.fit_score, 81);
  assert.equal(r.lead.url, null);
  assert.equal(r.lead.found_on, '2026-10-08');
  assert.equal(normalizeIngestRow({ title: 'x' }, '2026-10-08').ok, false);
  const bad = normalizeIngestRow({ uid: 'R2', title: 'y', deadline: '31/10/2026', fit_score: 'n/a' }, '2026-10-08');
  assert.ok(bad.ok && bad.lead.deadline === null && bad.lead.fit_score === null);
});

test('Google News RSS items are parsed and the publisher is split from the title', () => {
  const xml = `<rss><channel><item><title>Kiosks for 40 PHCs - The Hindu</title><link>https://news.google.com/rss/articles/abc?oc=5</link><guid isPermaLink="false">abc</guid><pubDate>Mon, 05 Oct 2026 07:00:00 GMT</pubDate><description>&lt;a href="x"&gt;Kiosks for 40 PHCs&lt;/a&gt;&amp;nbsp;&lt;font&gt;The Hindu&lt;/font&gt;</description><source url="https://thehindu.com">The Hindu</source></item>
  <entry><title>Atom story</title><link href="https://example.org/a"/><id>tag:1</id><updated>2026-10-04T10:00:00Z</updated><summary>Short</summary></entry></channel></rss>`;
  const items = parseFeed(xml, 'Feed');
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Kiosks for 40 PHCs');
  assert.equal(items[0].source, 'The Hindu');
  assert.equal(items[0].guid, 'abc');
  assert.equal(items[0].published_at, '2026-10-05T07:00:00.000Z');
  assert.equal(items[1].url, 'https://example.org/a');
  assert.equal(items[1].source, 'Feed');
});

test('relevance hint favours domain + opportunity words', () => {
  assert.ok(scoreNews('NHM invites tender for telemedicine kiosks') >= 3);
  assert.equal(scoreNews('City marathon draws record crowd'), 0);
});

test('stripDaysLeft removes stale countdowns', async () => {
  const { stripDaysLeft } = await import('../lib/leadtype.ts');
  assert.equal(stripDaysLeft('High EMD; 12 days left.'), 'High EMD.');
  assert.equal(stripDaysLeft('Lab partner needed (only 5 days left before the deadline)'), 'Lab partner needed');
  assert.equal(stripDaysLeft('Turnover bar ₹20 Cr'), 'Turnover bar ₹20 Cr');
});

test('planUpdate: crawler only extends deadlines; reviewed files refresh the assessment', async () => {
  const { normalizeIngestRow, planUpdate } = await import('../lib/leadtype.ts');
  const existing = { uid: 'R1', deadline: '2026-10-11', fit_score: 24, priority: 'Skip', eligibility: 'Via partner', rfp_status: 'Requested', decision: 'Undecided' };
  const row = { uid: 'R1', title: 'WHO LTA', deadline: '2026-10-18', fit_score: 38, priority: 'Watch', eligibility: 'Direct', rfp_status: 'Available', decision: 'No-go', decision_reason: 'Out of scope', source: 'UNGM' };
  const lead = normalizeIngestRow(row, '2026-10-12').lead;
  const ins = planUpdate(existing, lead, row, 'insert');
  assert.equal(ins.deadline, '2026-10-18');
  assert.match(ins.deadline_note, /2026-10-11 to 2026-10-18/);
  assert.equal(ins.fit_score, undefined);            // crawler never overwrites a filled field
  const earlier = planUpdate(existing, normalizeIngestRow({ ...row, deadline: '2026-10-05' }, '2026-10-12').lead, row, 'insert');
  assert.equal(earlier.deadline, undefined);         // an older listing never pulls the deadline back
  const up = planUpdate(existing, lead, row, 'update');
  assert.equal(up.fit_score, 38); assert.equal(up.eligibility, 'Direct'); assert.equal(up.decision, 'No-go');
  assert.equal(up.rfp_status, undefined);            // the team's "Requested" wins
  const decided = planUpdate({ ...existing, decision: 'Go' }, lead, row, 'update');
  assert.equal(decided.decision, undefined);         // never overrides a team decision
});

// ---------------- update 13 ----------------
import { readFileSync } from 'node:fs';
import { judge, keyAllowance, pickTerms, readOrder, STARTER_TERMS, urlKey, worthReading } from '../lib/crawl-plan.ts';
import { listOf, rupees, splitByYear, yearBefore } from '../lib/funders-calc.ts';

test('credits last until each key refreshes, and are never overspent', () => {
  const start = Date.parse('2026-12-01T02:00:00Z'); const resetsAt = new Date(start + 30 * 864e5).toISOString();
  let remaining = 1000; const spent = [];
  for (let d = 0; d < 30; d++) {
    const now = new Date(start + d * 864e5 + 1000); const n = keyAllowance({ slot: 1, remaining, resetsAt, spentToday: 0, ok: true }, now);
    // the second run of the day gets only what the first left over
    assert.ok(keyAllowance({ slot: 1, remaining: remaining - n, resetsAt, spentToday: n, ok: true }, new Date(now.getTime() + 72e5)) <= 1);
    remaining -= n; spent.push(n);
  }
  assert.ok(remaining >= 20 && remaining <= 25, `left ${remaining}`);
  assert.ok(Math.max(...spent) - Math.min(...spent) <= 2, spent.join());
  assert.equal(keyAllowance({ slot: 1, remaining: 900, resetsAt, spentToday: 0, ok: false }, new Date(start)), 0);
  assert.equal(keyAllowance({ slot: 1, remaining: 15, resetsAt, spentToday: 0, ok: true }, new Date(start)), 0);
});

test('every search gets its turn', () => {
  let terms = STARTER_TERMS.map((query, i) => ({ id: i + 1, query, active: i !== 0, last_run_at: null }));
  const seen = new Set(); let days = 0; const t0 = Date.parse('2026-12-01T02:00:00Z');
  while (seen.size < terms.length - 1 && days < 10) {
    const now = new Date(t0 + days++ * 864e5);
    for (const t of pickTerms(terms, 130, now)) { seen.add(t.id); t.last_run_at = now.toISOString(); }
  }
  assert.ok(days <= 2, `took ${days} days`); assert.ok(!seen.has(1));
  assert.equal(pickTerms(terms, 1, new Date()).length, 0);
});

test('the same page has one key, and unsafe links have none', () => {
  assert.equal(urlKey('https://www.a.in/x/?utm_source=q&b=2&a=1#top'), urlKey('http://a.in/x?a=1&b=2'));
  assert.notEqual(urlKey('https://a.in/x?id=1'), urlKey('https://a.in/x?id=2'));
  assert.equal(urlKey('javascript:alert(1)'), null);
});

test('found pages are added or left out with a reason', () => {
  const page = { url: 'https://nhm.gov.in/t/1', title: 'Page', key: 'nhm.gov.in/t/1' }; const today = '2026-12-23';
  const base = { page_kind: 'one opportunity', open_for_applications: true, health_related: true, title: 'Telemedicine kits', kind: 'Tender', fit: 88, deadline: '2027-01-20', country: 'India' };
  const ok = judge(base, page, today); assert.ok(ok.add);
  const n = normalizeIngestRow(ok.row, today); assert.ok(n.ok); assert.equal(n.lead.deadline, '2027-01-20'); assert.equal(n.lead.lead_type, 'Tender'); assert.equal(n.lead.priority, 'Apply');
  assert.equal(judge({ ...base, deadline: '2026-12-01' }, page, today).add, false);
  assert.equal(judge({ ...base, health_related: false }, page, today).add, false);
  assert.equal(judge({ ...base, page_kind: 'list of opportunities' }, page, today).add, false);
  const none = judge({ ...base, deadline: 'soon', fit: undefined }, page, today); assert.ok(none.add); assert.equal(none.row.deadline, ''); assert.equal(none.row.fit_score, null);
  assert.equal(judge({ ...base, open_for_applications: false }, page, today).add, true);
  assert.ok(worthReading('Supply of ECG machines tender', '').ok); assert.ok(!worthReading('Office chairs tender', '').ok);
  // real titles from the first live run
  for (const t of ['119 Govt Medical College tenders in Rajasthan 2026', 'Medical Services Tenders – 27 Open Tenders in South Africa', 'Healthcare tender jobs']) assert.ok(!worthReading(t, '').ok, t);
  for (const t of ['RFP-2026-126 - Digital Health Pilot', 'Tenders are invited for supply of ECG machines']) assert.ok(worthReading(t, '').ok, t);
});

test('the most promising pages are read first', () => {
  const p = (title, url_key, found_at) => ({ title, url_key, found_at });
  const o = readOrder([p('Budget news', 'x.com/1', '1'), p('ECG tender', 'x.com/2', '3'), p('ECG tender', 'nhm.gov.in/3', '4'), p('ECG tender', 'x.com/4', '2')]);
  assert.deepEqual(o.map(x => x.url_key), ['nhm.gov.in/3', 'x.com/4', 'x.com/2', 'x.com/1']);
});

test('the database seeds the same searches as demo mode', () => {
  const sql = readFileSync(new URL('../supabase/update-13.sql', import.meta.url), 'utf8');
  for (const t of STARTER_TERMS) assert.ok(sql.includes(`'${t}'`), t);
});

test('CSR sums by year and sector', () => {
  const y = splitByYear([{ financial_year: '2023-24', sector: 'Health Care', amount_spent: '5' }, { financial_year: '2024-25', sector: 'Health Care', amount_spent: '30' }, { financial_year: '2024-25', sector: 'Education', amount_spent: '70' }, { financial_year: '2024-25', sector: 'Education', amount_spent: null }]);
  assert.deepEqual([y[0].year, y[0].total, y[0].health, y[0].sectors[0].name], ['2024-25', 100, 30, 'Education']);
  assert.equal(rupees('753205341.63'), '₹75.32 Cr'); assert.equal(rupees(null), 'Not given'); assert.equal(yearBefore('2024-25'), '2023-24'); assert.equal(yearBefore('2000-01'), '1999-00');
  assert.deepEqual(listOf('Orissa,Nec/ Not Mentioned,Goa,Goa'), ['Odisha', 'Goa']);
});
