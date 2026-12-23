-- ReMeDi Opportunity CRM, update 10 (Dec 2026): chat per opportunity, file storage, personal API tokens, role tours.
--   1. lead_messages      : a chat thread on each opportunity (@mentions, edit / delete your own message).
--   2. lead_files         : files attached to an opportunity, stored in the PRIVATE Supabase Storage bucket
--                           "opportunity-files". Nobody can read the bucket directly; the CRM checks this table
--                           (row-level security below) and then hands out a 60-second download link.
--   3. api_tokens         : personal API tokens with scopes, expiry and revoke. Only a SHA-256 hash is stored.
--
-- Run AFTER update-9.sql. Safe to run more than once (forward recovery: it never deletes data).
-- Run it on STAGING first, test, then on PRODUCTION.

-- ===============================================================
-- 1. Chat
-- ===============================================================
create table if not exists public.lead_messages (
  id          bigint generated always as identity primary key,
  lead_id     bigint not null references public.leads (id) on delete cascade,
  author      uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  body        text not null check (length(trim(body)) between 1 and 4000),
  mentions    uuid[] not null default '{}',
  reply_to    bigint references public.lead_messages (id) on delete set null,
  via_api     boolean not null default false,
  edited_at   timestamptz,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists lead_messages_lead_idx on public.lead_messages (lead_id, id);
create index if not exists lead_messages_mentions_idx on public.lead_messages using gin (mentions);
alter table public.lead_messages enable row level security;

drop policy if exists lead_messages_read on public.lead_messages;
create policy lead_messages_read on public.lead_messages for select to authenticated using (public.has_perm('opp.read'));
drop policy if exists lead_messages_insert on public.lead_messages;
create policy lead_messages_insert on public.lead_messages for insert to authenticated
  with check (public.has_perm('opp.read') and author = auth.uid() and deleted_at is null and edited_at is null);
-- You edit or delete only your own message (delete = blank it and stamp deleted_at; the row stays for the record).
drop policy if exists lead_messages_own_update on public.lead_messages;
create policy lead_messages_own_update on public.lead_messages for update to authenticated
  using (author = auth.uid() and deleted_at is null) with check (author = auth.uid());

create or replace function public.lead_messages_guard() returns trigger
language plpgsql as $$
begin
  if new.lead_id <> old.lead_id or new.author <> old.author or new.created_at <> old.created_at or new.via_api <> old.via_api
     or new.reply_to is distinct from old.reply_to then
    raise exception 'Only the text of a message can change';
  end if;
  if old.deleted_at is not null then raise exception 'This message was deleted'; end if;
  if new.deleted_at is not null then new.body := '(deleted)'; new.mentions := '{}';
  elsif new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end $$;
drop trigger if exists lead_messages_guard on public.lead_messages;
create trigger lead_messages_guard before update on public.lead_messages for each row execute function public.lead_messages_guard();

grant select, insert, update on public.lead_messages to authenticated;
revoke all on public.lead_messages from anon;

-- ===============================================================
-- 2. Files (private bucket)
-- ===============================================================
-- The bucket is private and has NO storage policies: only the server (secret key) can read or write objects,
-- and it does so only after the lead_files checks below pass for the signed-in person.
insert into storage.buckets (id, name, public, file_size_limit)
values ('opportunity-files', 'opportunity-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create table if not exists public.lead_files (
  id            bigint generated always as identity primary key,
  lead_id       bigint not null references public.leads (id) on delete cascade,
  storage_path  text not null unique,
  name          text not null check (length(trim(name)) between 1 and 200),
  size_bytes    bigint not null check (size_bytes between 1 and 52428800),
  mime_type     text not null,
  restricted    boolean not null default false,
  note          text check (note is null or length(note) <= 500),
  status        text not null default 'Uploading' check (status in ('Uploading', 'Ready', 'Deleted')),
  uploaded_by   uuid not null references public.profiles (id) on delete set null default auth.uid(),
  via_api       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists lead_files_lead_idx on public.lead_files (lead_id, created_at);
alter table public.lead_files enable row level security;

-- Same rule as tender documents: docs.read to see, docs.read_restricted for restricted files, docs.edit to add.
drop policy if exists lead_files_read on public.lead_files;
create policy lead_files_read on public.lead_files for select to authenticated
  using (public.has_perm('docs.read') and (not restricted or public.has_perm('docs.read_restricted')));
drop policy if exists lead_files_insert on public.lead_files;
create policy lead_files_insert on public.lead_files for insert to authenticated
  with check (public.has_perm('docs.edit') and uploaded_by = auth.uid() and status = 'Uploading'
              and (not restricted or public.has_perm('docs.read_restricted')));
drop policy if exists lead_files_update on public.lead_files;
create policy lead_files_update on public.lead_files for update to authenticated
  using (public.has_perm('docs.edit') and (not restricted or public.has_perm('docs.read_restricted')))
  with check (public.has_perm('docs.edit') and (not restricted or public.has_perm('docs.read_restricted')));

create or replace function public.lead_files_guard() returns trigger
language plpgsql as $$
begin
  if new.lead_id <> old.lead_id or new.storage_path <> old.storage_path or new.size_bytes <> old.size_bytes
     or new.mime_type <> old.mime_type or new.uploaded_by is distinct from old.uploaded_by or new.created_at <> old.created_at then
    raise exception 'Only the name, note, restriction and status of a file can change';
  end if;
  if old.status = 'Deleted' then raise exception 'This file was deleted'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists lead_files_guard on public.lead_files;
create trigger lead_files_guard before update on public.lead_files for each row execute function public.lead_files_guard();

-- History rows on the opportunity
create or replace function public.lead_files_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status = 'Ready' and old.status = 'Uploading' then
    insert into public.lead_activity (lead_id, actor, action, detail)
    values (new.lead_id, new.uploaded_by, 'document', 'Uploaded file: ' || new.name || case when new.restricted then ' (restricted)' else '' end);
  elsif tg_op = 'UPDATE' and new.status = 'Deleted' and old.status <> 'Deleted' then
    insert into public.lead_activity (lead_id, actor, action, detail) values (new.lead_id, auth.uid(), 'document', 'Deleted file: ' || new.name);
  end if;
  return new;
end $$;
drop trigger if exists lead_files_history on public.lead_files;
create trigger lead_files_history after update on public.lead_files for each row execute function public.lead_files_history();

grant select, insert, update on public.lead_files to authenticated;
revoke all on public.lead_files from anon;

-- ===============================================================
-- 3. Personal API tokens
-- ===============================================================
create table if not exists public.api_tokens (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  name          text not null check (length(trim(name)) between 1 and 80),
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),   -- SHA-256 of the token; the token itself is never stored
  prefix        text not null check (length(prefix) between 8 and 16),        -- first characters, to recognise it in the list
  scopes        text[] not null check (array_length(scopes, 1) > 0 and scopes <@ array[
                  'opportunities:read', 'chat:read', 'chat:write', 'files:read', 'files:write', 'requests:read', 'requests:write']::text[]),
  expires_at    timestamptz not null check (expires_at <= created_at + interval '91 days'),
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists api_tokens_user_idx on public.api_tokens (user_id);
alter table public.api_tokens enable row level security;

-- People see, create and revoke only their own tokens; an admin can see and revoke anyone's.
drop policy if exists api_tokens_read on public.api_tokens;
create policy api_tokens_read on public.api_tokens for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists api_tokens_insert on public.api_tokens;
create policy api_tokens_insert on public.api_tokens for insert to authenticated
  with check (user_id = auth.uid() and public.is_team_member() and revoked_at is null and expires_at > now());
drop policy if exists api_tokens_revoke on public.api_tokens;
create policy api_tokens_revoke on public.api_tokens for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

create or replace function public.api_tokens_guard() returns trigger
language plpgsql as $$
begin
  -- From the app only revoking is possible; the server (no auth.uid) may also stamp last_used_at.
  if new.user_id <> old.user_id or new.token_hash <> old.token_hash or new.scopes <> old.scopes or new.expires_at <> old.expires_at
     or new.name <> old.name or new.created_at <> old.created_at or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at) then
    raise exception 'A token can only be revoked';
  end if;
  if auth.uid() is not null and new.last_used_at is distinct from old.last_used_at then raise exception 'Not allowed'; end if;
  return new;
end $$;
drop trigger if exists api_tokens_guard on public.api_tokens;
create trigger api_tokens_guard before update on public.api_tokens for each row execute function public.api_tokens_guard();

grant select, insert, update on public.api_tokens to authenticated;
revoke all on public.api_tokens from anon;

-- Audit (the update-3 audit_row trigger) for the new tables
do $$
declare t text;
begin
  if exists (select 1 from pg_proc where proname = 'audit_row') then
    foreach t in array array['lead_files', 'api_tokens'] loop
      execute format('drop trigger if exists %I_audit on public.%I', t, t);
      execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t, t);
    end loop;
  end if;
end $$;

-- Role tours (update 10) reuse user_onboarding.seen_features; no change needed.
