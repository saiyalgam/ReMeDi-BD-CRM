// DEMO_MODE=1 runs the CRM locally with sample data and no login (never set it on Vercel).
export const isDemo = (): boolean => process.env.DEMO_MODE === '1';

export function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

export function supabaseSecretKey(): string | null {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

/** DaanVeda API key. Server code only: never import this into a client component or send it to the browser. */
export function daanvedaConfig(): { key: string; base: string } | null {
  const key = process.env.DAANVEDA_API_KEY;
  return key ? { key, base: process.env.DAANVEDA_API_BASE || 'https://api.daanveda.com/v1' } : null;
}

/** DaanVeda credits the whole team may spend per calendar month (update 13). */
export function daanvedaCap(): number {
  const n = Number(process.env.DAANVEDA_MONTHLY_CAP);
  return Number.isFinite(n) && n > 0 ? n : 300;
}

/** Firecrawl keys, comma separated (update 13). Server code only. A key is only ever shown as "Key 1 (…a3f)". */
export function firecrawlKeys(): string[] {
  return [...new Set((process.env.FIRECRAWL_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean))];
}
export function firecrawlCreditsPerKey(): number {
  const n = Number(process.env.FIRECRAWL_CREDITS_PER_KEY);
  return Number.isFinite(n) && n > 0 ? n : 1000;
}

/**
 * Which environment this is (update 9). 'staging' shows a banner on every page so nobody mistakes the test copy for the
 * live CRM. Set APP_ENV=staging in .env.local on your computer and in Vercel → Preview. Leave it unset in Production.
 */
export function appEnv(): 'production' | 'staging' | 'demo' {
  if (isDemo()) return 'demo';
  return process.env.APP_ENV === 'staging' ? 'staging' : 'production';
}
