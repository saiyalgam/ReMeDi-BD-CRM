// Demo mode only: made-up answers in the same shape as Firecrawl and DaanVeda. No network, no credits.
const H = 36e5;
export function demoFirecrawl(key: string, path: string, body?: unknown): { status: number; data: Record<string, unknown> } {
  const b = (body || {}) as Record<string, unknown>;
  if (path === '/team/credit-usage') {
    const left = { 'demo-key-one': 610, 'demo-key-two': 745, 'demo-key-six': 24, 'demo-key-ten': 902 }[key] ?? 500;
    const days = { 'demo-key-one': 11, 'demo-key-two': 16, 'demo-key-six': 2, 'demo-key-ten': 24 }[key] ?? 15;
    return { status: 200, data: { success: true, data: { remainingCredits: left, planCredits: 1000, billingPeriodEnd: new Date(Date.now() + days * 24 * H).toISOString() } } };
  }
  if (path === '/search') {
    const q = String(b.query); const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { status: 200, data: { success: true, creditsUsed: 2, data: { web: [
      { url: `https://tenders.example.org/${slug}/1`, title: `[Sample] ${q}: request for bids`, description: 'Sealed bids are invited for supply of telemedicine and diagnostic equipment to health centres.' },
      { url: `https://news.example.org/${slug}`, title: `[Sample] Article about ${q}`, description: 'A health news story that mentions a tender.' },
      { url: `https://shop.example.org/${slug}`, title: 'Buy office chairs', description: 'Furniture sale' }
    ] } } };
  }
  const url = String(b.url); const open = url.includes('tenders.example.org');
  const name = decodeURIComponent(url.split('/')[3] || '').replace(/-/g, ' ');
  return { status: 200, data: { success: true, data: { metadata: { creditsUsed: 5 }, json: open
    ? { page_kind: 'one opportunity', open_for_applications: true, health_related: true, kind: /grant|innovation|challenge/.test(name) ? 'Grant' : /csr/.test(name) ? 'CSR' : /proposal|expression/.test(name) ? 'RFP / EOI' : 'Tender', title: `[Sample] ${name.replace(/^./, c => c.toUpperCase())}: request for bids`, organisation: 'Sample Health Mission', country: 'India', deadline: new Date(Date.now() + 25 * 24 * H).toISOString().slice(0, 10), amount: '', reference_number: '', summary: 'Sample text. Supply and support of telemedicine and diagnostic equipment.', fit: 60 + (name.length % 30), fit_reason: 'Sample: matches telemedicine and portable diagnostics.' }
    : { page_kind: 'news or article', open_for_applications: false, health_related: true, title: 'Sample article' } } } };
}

const CO = [
  { cin: 'L00001MH1990PLC000001', company_name: 'Sample Pharma Limited', industry: 'Pharma & Healthcare', hq_city: 'Mumbai', hq_state: 'Maharashtra', states: 'Maharashtra,Orissa,Karnataka', sectors: 'Health Care,Education,Rural Development Projects', last_csr_spent: '420000000', last_csr_done_year: '2024-25', average_csr_amount_spent: '310000000', implementation_partner: 'Sample Rural Health Trust,Example Hospital Society' },
  { cin: 'L00002OR1985PLC000002', company_name: 'Example Steel Limited', industry: 'Metals', hq_city: 'Bhubaneswar', hq_state: 'Orissa', states: 'Orissa,Jharkhand', sectors: 'Health Care,Vocational Skills,Sanitation', last_csr_spent: '1180000000', last_csr_done_year: '2024-25', average_csr_amount_spent: '900000000', implementation_partner: 'Example Skills Foundation' }
];
export function demoDaanveda(path: string, body: Record<string, unknown>): { status: number; data: Record<string, unknown> } {
  const f = (Array.isArray(body.filters) ? body.filters : []) as { field: string; value: unknown }[];
  const val = (k: string) => f.find(x => x.field === k)?.value;
  if (path === '/fundraising/record') { const c = CO.find(x => x.cin === body.id); return c ? { status: 200, data: { record: c, detail: { domain: 'sample.example.org' }, credits_charged: 0.5 } } : { status: 404, data: {} }; }
  if (path === '/people/search') return { status: 200, data: { people: [{ full_name: 'Sample Person A', title: 'Head of CSR', location: 'Mumbai' }, { full_name: 'Sample Person B', title: 'CSR Manager', location: 'Bhubaneswar' }, { full_name: 'Sample Person C', title: 'Plant Engineer', location: 'Pune' }], credits_charged: 0.5 } };
  if (path === '/contacts/enrich') return { status: 200, data: { email: { email: `${String(body.full_name).toLowerCase().replace(/[^a-z]+/g, '.')}@sample.example.org`, status: 'valid' }, credits_charged: 1 } };
  if (body.dataset === 'csr_projects') {
    const mk = (financial_year: string, sector: string, csr_project_name: string, amount_spent: string, state = 'Orissa') => ({ financial_year, sector, csr_project_name, amount_spent, state });
    return { status: 200, data: { credits_charged: 0.5, rows: [mk('2024-25', 'Health Care', '[Sample] Mobile health vans', '95000000'), mk('2024-25', 'Health Care', '[Sample] Health centre upgrades', '64000000', 'Maharashtra'), mk('2024-25', 'Education', '[Sample] School labs', '130000000', 'Karnataka'), mk('2024-25', 'Rural Development Projects', '[Sample] Village roads', '80000000'), mk('2023-24', 'Health Care', '[Sample] Eye camps', '42000000'), mk('2023-24', 'Education', '[Sample] Scholarships', '150000000', 'Maharashtra')] } };
  }
  const name = String(val('company_name') || '').toLowerCase(); const min = Number(val('last_csr_spent') || 0); const st = String(val('states') || ''); const cin = val('cin');
  const rows = CO.filter(c => (!cin || c.cin === cin) && c.company_name.toLowerCase().includes(name) && Number(c.last_csr_spent) >= min && c.states.includes(st));
  return { status: 200, data: { rows, has_more: false, credits_charged: rows.length ? 0.5 : 0 } };
}
