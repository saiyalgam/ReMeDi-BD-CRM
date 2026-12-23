-- ReMeDi Opportunity CRM, update 13 (Dec 2026): daily Firecrawl search and DaanVeda funder data.
-- Adds five new tables. It does not change or delete anything that already exists.
--   search_terms : the searches that run every day (admins edit them)
--   search_pages : every page found, and whether it was added or left out, with the reason
--   search_runs  : one row per run
--   api_usage    : credits spent on Firecrawl and DaanVeda (never the keys themselves)
--   funder_cache : DaanVeda answers kept so nobody pays twice
-- The app writes to these tables from the server only, after checking permissions. Browsers can only read.
-- Run AFTER update-12.sql. Safe to run more than once. Run it BEFORE deploying the update 13 code.

create table if not exists public.search_terms (
  id bigint generated always as identity primary key,
  query text not null unique check (length(trim(query)) between 3 and 200),
  active boolean not null default true,
  last_run_at timestamptz,
  last_new int not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.search_pages (
  url_key text primary key,
  url text not null,
  title text not null default '',
  snippet text not null default '',
  term_id bigint references public.search_terms (id) on delete set null,
  status text not null default 'Waiting' check (status in ('Waiting', 'Added', 'Skipped', 'Failed')),
  reason text,
  tries int not null default 0,
  found_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists search_pages_status_idx on public.search_pages (status, found_at);
create table if not exists public.search_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  trigger text not null default 'schedule' check (trigger in ('schedule', 'manual')),
  searches int not null default 0, new_pages int not null default 0, pages_read int not null default 0,
  added int not null default 0, credits numeric not null default 0, note text
);
-- only one run at a time
create unique index if not exists search_runs_one_open on public.search_runs ((true)) where finished_at is null;
create table if not exists public.api_usage (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('firecrawl', 'daanveda')),
  key_slot int,
  what text not null, detail text,
  credits numeric not null default 0,
  ok boolean not null default true,
  user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists api_usage_recent_idx on public.api_usage (provider, created_at desc);
create table if not exists public.funder_cache (
  key text primary key,
  payload jsonb not null,
  fetched_by uuid references public.profiles (id) on delete set null,
  fetched_at timestamptz not null default now()
);

alter table public.search_terms enable row level security;
alter table public.search_pages enable row level security;
alter table public.search_runs  enable row level security;
alter table public.api_usage    enable row level security;
alter table public.funder_cache enable row level security;
revoke all on public.search_terms, public.search_pages, public.search_runs, public.api_usage, public.funder_cache from anon, authenticated;
grant select on public.search_terms, public.search_pages, public.search_runs, public.api_usage, public.funder_cache to authenticated;
grant select, insert, update, delete on public.search_terms, public.search_pages, public.search_runs, public.api_usage, public.funder_cache to service_role;

drop policy if exists "admins read search terms" on public.search_terms;
create policy "admins read search terms" on public.search_terms for select to authenticated using (public.is_admin());
drop policy if exists "admins read search pages" on public.search_pages;
create policy "admins read search pages" on public.search_pages for select to authenticated using (public.is_admin());
drop policy if exists "admins read search runs" on public.search_runs;
create policy "admins read search runs" on public.search_runs for select to authenticated using (public.is_admin());
drop policy if exists "admins read api usage" on public.api_usage;
create policy "admins read api usage" on public.api_usage for select to authenticated using (public.is_admin());
drop policy if exists "team reads funder cache" on public.funder_cache;
create policy "team reads funder cache" on public.funder_cache for select to authenticated using (public.is_team_member());

-- the starting searches, only if the list is empty
insert into public.search_terms (query)
select q from unnest(array[
  'telemedicine tender India',
  'telemedicine kiosk tender',
  'health ATM tender India',
  'point of care diagnostic device tender India',
  'portable ECG machine tender',
  'mobile medical unit tender',
  'primary health centre equipment tender',
  'National Health Mission expression of interest',
  'NHM request for proposal PPP urban health centre',
  'digital health request for proposal India',
  'e-Sanjeevani telemedicine procurement',
  'health screening camp tender India',
  'NCD screening device tender',
  'maternal health device tender India',
  'smart health centre tender state government',
  'CSR health project call for proposals India',
  'CSR grant rural healthcare NGO apply',
  'health innovation grant India call for applications',
  'BIRAC medtech call for proposals',
  'telehealth grant call for proposals 2026',
  'telehealth grant call for proposals 2027',
  'digital health grant low and middle income countries',
  'global health innovation funding call',
  'telemedicine request for proposal Africa',
  'telemedicine procurement UNDP UNOPS',
  'World Bank digital health expression of interest',
  'UNICEF WHO medical device request for proposal',
  'tuberculosis screening device tender India'
]) as q
where not exists (select 1 from public.search_terms);
