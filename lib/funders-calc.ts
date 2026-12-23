// update 13: sums over DaanVeda's CSR rows. Pure functions with no imports, so Node can test them directly.
export interface ProjectRow { sector?: string | null; state?: string | null; financial_year?: string | null; amount_spent?: string | number | null; csr_project_name?: string | null; district?: string | null }
export interface YearSplit { year: string; total: number; health: number; sectors: { name: string; spent: number; projects: number; health: boolean }[] }

export const isHealth = (sector: string | null | undefined): boolean => /health/i.test(sector || '');
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

export function splitByYear(rows: ProjectRow[]): YearSplit[] {
  const years = new Map<string, Map<string, { spent: number; projects: number }>>();
  for (const p of rows) {
    const y = p.financial_year || 'Year not given', name = p.sector || 'Sector not given';
    const m = years.get(y) || new Map(); years.set(y, m);
    const s = m.get(name) || { spent: 0, projects: 0 }; m.set(name, s);
    s.spent += num(p.amount_spent); s.projects++;
  }
  return [...years].map(([year, m]) => {
    const sectors = [...m].map(([name, v]) => ({ name, ...v, health: isHealth(name) })).sort((a, b) => b.spent - a.spent);
    return { year, sectors, total: sectors.reduce((n, s) => n + s.spent, 0), health: sectors.filter(s => s.health).reduce((n, s) => n + s.spent, 0) };
  }).sort((a, b) => b.year.localeCompare(a.year));
}

/** ₹ in crore or lakh, the way the team reads it. */
export function rupees(v: unknown): string {
  const n = Number(v);
  if (v == null || v === '' || !Number.isFinite(n)) return 'Not given';
  if (n >= 1e7) return `₹${(n / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 })} lakh`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/** "2024-25" -> "2023-24" */
export function yearBefore(fy: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(fy); if (!m) return null;
  const y = Number(m[1]) - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

/** DaanVeda's company data uses the old spelling of some states. */
export const STATES: [string, string][] = [['Andhra Pradesh', 'Andhra Pradesh'], ['Assam', 'Assam'], ['Bihar', 'Bihar'], ['Chhattisgarh', 'Chhattisgarh'], ['Delhi', 'Delhi'], ['Goa', 'Goa'], ['Gujarat', 'Gujarat'], ['Haryana', 'Haryana'],
  ['Himachal Pradesh', 'Himachal Pradesh'], ['Jammu and Kashmir', 'Jammu & Kashmir'], ['Jharkhand', 'Jharkhand'], ['Karnataka', 'Karnataka'], ['Kerala', 'Kerala'], ['Madhya Pradesh', 'Madhya Pradesh'], ['Maharashtra', 'Maharashtra'],
  ['Meghalaya', 'Meghalaya'], ['Odisha', 'Orissa'], ['Punjab', 'Punjab'], ['Rajasthan', 'Rajasthan'], ['Sikkim', 'Sikkim'], ['Tamil Nadu', 'Tamil Nadu'], ['Telangana', 'Telangana'], ['Tripura', 'Tripura'], ['Uttar Pradesh', 'Uttar Pradesh'], ['Uttarakhand', 'Uttarakhand'], ['West Bengal', 'West Bengal']];
export const stateName = (raw: string): string => STATES.find(([, v]) => v === raw)?.[0] || raw;
/** "Goa,Kerala,Nec/ Not Mentioned" -> clean list */
export function listOf(v: unknown): string[] {
  return [...new Set(String(v ?? '').split(',').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !/^nec\/|not mentioned|^pan india|^ja mmu/i.test(x)).map(stateName))];
}
