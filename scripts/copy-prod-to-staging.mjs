#!/usr/bin/env node
// Copy the LIVE CRM data into the STAGING Supabase project, so you can test a new release locally with real data.
//
//   node scripts/copy-prod-to-staging.mjs
//
// Reads two connection strings from the environment (never commit them; type them in the terminal or keep them in
// .env.staging.local, which Git ignores):
//   PROD_DB_URL     Supabase (live)    → Project Settings → Database → Connection string → "Session pooler" (URI)
//   STAGING_DB_URL  Supabase (staging) → same place in the staging project
//
// Safety:
//   • The live database is opened READ-ONLY (every statement runs in a read-only transaction). Nothing is ever written to it.
//   • It refuses to run if both strings point at the same project, and asks you to type the staging project ref.
//   • In STAGING it first empties the CRM tables, then copies auth.users / auth.identities (so the same people can sign
//     in and owners/assignments stay linked) and every public table that exists in both databases.
//   • Run supabase/schema.sql and update-2 … update-9 in STAGING first, so its tables match the new code.
//
// Needs the "pg" package (dev only, never part of the website):  npm install --no-save pg
import readline from 'node:readline/promises';
import { stdin, stdout, env, exit } from 'node:process';

let pg;
try { pg = (await import('pg')).default; } catch { console.error('Install the Postgres driver first:  npm install --no-save pg'); exit(1); }

const PROD = env.PROD_DB_URL, STAGING = env.STAGING_DB_URL;
if (!PROD || !STAGING) { console.error('Set PROD_DB_URL and STAGING_DB_URL first (see the top of this file).'); exit(1); }
const ref = (u) => { try { const x = new URL(u); return (x.username.split('.')[1] || x.hostname.split('.')[0]) + '@' + x.hostname + ':' + x.port + x.pathname; } catch { return u; } };
if (ref(PROD) === ref(STAGING) || PROD === STAGING) { console.error('PROD_DB_URL and STAGING_DB_URL point at the same database. Stopping.'); exit(1); }

// Supabase pooler user names look like "postgres.<project-ref>"; a direct host looks like db.<project-ref>.supabase.co
const stagingRef = new URL(STAGING).username.split('.')[1] || new URL(STAGING).hostname.replace(/^db\./, '').split('.')[0];
const rl = readline.createInterface({ input: stdin, output: stdout });
console.log(`\nThis EMPTIES the CRM tables in STAGING (${ref(STAGING)}) and fills them with a copy of LIVE (${ref(PROD)}).`);
console.log('The live database is only read.');
const typed = (await rl.question(`Type the staging project ref (${stagingRef}) to continue: `)).trim();
rl.close();
if (typed !== stagingRef) { console.error('Did not match. Nothing was changed.'); exit(1); }

const src = new pg.Client({ connectionString: PROD, ssl: PROD.includes('localhost') || PROD.includes('/tmp') ? false : { rejectUnauthorized: false } });
const dst = new pg.Client({ connectionString: STAGING, ssl: STAGING.includes('localhost') || STAGING.includes('/tmp') ? false : { rejectUnauthorized: false } });
await src.connect(); await dst.connect();
await src.query('set default_transaction_read_only = on');
await src.query('begin transaction read only');

const tablesIn = async (c, schema) => (await c.query(
  `select table_name from information_schema.tables where table_schema = $1 and table_type = 'BASE TABLE' order by table_name`, [schema])).rows.map(r => r.table_name);
const colsOf = async (c, schema, t) => (await c.query(
  `select column_name, is_generated, data_type from information_schema.columns where table_schema = $1 and table_name = $2 and is_generated = 'NEVER' order by ordinal_position`, [schema, t])).rows;

// Tables that are specific to one environment and must not be copied.
const SKIP = new Set(['google_connections', 'user_pins', 'api_tokens', 'lead_files']); // secrets and stored files stay in their own environment
const plan = [['auth', 'users'], ['auth', 'identities']];
const srcPublic = new Set(await tablesIn(src, 'public'));
for (const t of await tablesIn(dst, 'public')) if (srcPublic.has(t) && !SKIP.has(t)) plan.push(['public', t]);

const q = (s) => '"' + s.replace(/"/g, '""') + '"';
let total = 0;
try {
  await dst.query('begin');
  await dst.query("set local session_replication_role = 'replica'"); // no triggers / FK checks while copying (Supabase's own restore method)
  // Empty staging CRM data first (auth users only if we copy them successfully below).
  for (const [s, t] of plan.filter(([s]) => s === 'public').reverse()) await dst.query(`delete from ${q(s)}.${q(t)}`);
  for (const [s, t] of plan) {
    const dcols = new Set((await colsOf(dst, s, t)).map(c => c.column_name));
    const scols = (await colsOf(src, s, t)).map(c => c.column_name).filter(c => dcols.has(c) && !(s === 'public' && t === 'lead_messages' && c === 'file_id'));
    if (!scols.length) continue;
    const rows = (await src.query(`select ${scols.map(q).join(', ')} from ${q(s)}.${q(t)}`)).rows;
    if (s === 'auth') await dst.query(`delete from ${q(s)}.${q(t)} where ${t === 'users' ? 'id' : 'user_id'} = any($1::uuid[])`, [rows.map(r => r[t === 'users' ? 'id' : 'user_id'])]);
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const vals = []; const ph = chunk.map((r, ri) => '(' + scols.map((c, ci) => { vals.push(r[c]); return '$' + (ri * scols.length + ci + 1); }).join(', ') + ')');
      await dst.query(`insert into ${q(s)}.${q(t)} (${scols.map(q).join(', ')}) overriding system value values ${ph.join(', ')} on conflict do nothing`, vals);
    }
    total += rows.length;
    console.log(`  ${s}.${t}: ${rows.length}`);
  }
  // Identity counters: continue after the copied ids (so new rows in staging never collide).
  const ids = (await dst.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and is_identity = 'YES'`)).rows;
  for (const { table_name, column_name } of ids) {
    await dst.query(`select setval(pg_get_serial_sequence($1, $2), greatest(coalesce((select max(${q(column_name)}) from public.${q(table_name)}), 0), 1))`, ['public.' + table_name, column_name]);
  }
  // Reference numbers (OPP-YYYY-NNNN) continue after the live ones.
  const seq = await dst.query(`select 1 from pg_class where relname = 'lead_ref_seq'`);
  if (seq.rowCount) { const v = await src.query(`select last_value from public.lead_ref_seq`); await dst.query(`select setval('public.lead_ref_seq', $1)`, [v.rows[0].last_value]); }
  await dst.query('commit');
  console.log(`\nDone: ${total} rows copied into STAGING. The live database was not changed.`);
  console.log('Next: in the STAGING Supabase project set Authentication → URL Configuration → Site URL to http://localhost:3000.');
} catch (e) {
  await dst.query('rollback').catch(() => {});
  console.error('\nStopped, STAGING was left as it was:', e.message);
  if (/permission denied.*auth/i.test(e.message)) console.error('Your staging connection cannot write auth.users. Use the "postgres" connection string (Session pooler) from the staging project.');
  exit(1);
} finally {
  await src.query('rollback').catch(() => {});
  await src.end(); await dst.end();
}
