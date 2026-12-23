-- ReMeDi Opportunity CRM, update 9 (Dec 2026): the "Work CRM v2" features inside the live CRM.
--   1. Our role + Lead Applicant / Lead Bidder Organization on each opportunity.
--   2. Profile pictures (initials colour, an illustrated character, or a small photo).
--   3. Request input: ask one or more people a question about an opportunity; each answers
--      "Yes, pursue" / "No" / "Need more info" with a note. Answers are advice, not Go approval.
--
-- Run AFTER update-8.sql. Safe to run more than once (forward recovery: it never deletes data).
-- Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- Run it on STAGING first, test, then on PRODUCTION.

-- ===============================================================
-- 1. Our role and lead organization
-- ===============================================================
alter table public.leads add column if not exists our_role text;
alter table public.leads add column if not exists our_role_other text;
alter table public.leads add column if not exists lead_applicant jsonb;   -- {"kind":"NCPL"|"ReMeDi Foundation"|"Other","name":…,"org_type":…}

alter table public.leads drop constraint if exists leads_our_role_check;
alter table public.leads add constraint leads_our_role_check check (our_role is null or our_role in (
  'Lead', 'Consortium member', 'OEM / sub-supplier', 'Technology partner', 'Supporting a partner (partner leads)', 'Other'));
alter table public.leads drop constraint if exists leads_our_role_other_check;
alter table public.leads add constraint leads_our_role_other_check
  check (our_role is distinct from 'Other' or length(coalesce(trim(our_role_other), '')) > 0);
alter table public.leads drop constraint if exists leads_lead_applicant_check;
alter table public.leads add constraint leads_lead_applicant_check check (
  lead_applicant is null
  or (lead_applicant ->> 'kind' in ('NCPL', 'ReMeDi Foundation'))
  or (lead_applicant ->> 'kind' = 'Other'
      and length(coalesce(trim(lead_applicant ->> 'name'), '')) > 0
      and length(coalesce(trim(lead_applicant ->> 'org_type'), '')) > 0));

-- Same rule as the app (lib/data.ts checkLeadPatch): changing our role or the lead organization needs opp.edit.
create or replace function public.leads_guard_v9() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.our_role is distinct from old.our_role or new.our_role_other is distinct from old.our_role_other or new.lead_applicant is distinct from old.lead_applicant)
     and not public.has_perm('opp.edit') then
    raise exception 'Your role cannot edit this opportunity';
  end if;
  return new;
end $$;
drop trigger if exists leads_guard_v9 on public.leads;
create trigger leads_guard_v9 before update on public.leads for each row execute function public.leads_guard_v9();

-- History rows: 'input' for input requests and answers.
alter table public.lead_activity drop constraint if exists lead_activity_action_check;
alter table public.lead_activity add constraint lead_activity_action_check check (action in (
  'created', 'verified', 'assigned', 'stage', 'comment', 'decision', 'edited', 'pursuit', 'updated',
  'eligibility', 'recommendation', 'approval', 'requirement', 'risk', 'score', 'deadline', 'document', 'request', 'task', 'partner', 'merge', 'meeting',
  'drive', 'input'));

-- Role / organization changes are written to the history by the database (like every other lead field).
create or replace function public.leads_after_change_v9() returns trigger
language plpgsql security definer set search_path = public as $$
declare det text[] := '{}';
begin
  if new.our_role is distinct from old.our_role or new.our_role_other is distinct from old.our_role_other then
    det := det || ('Our role: ' || coalesce(case when new.our_role = 'Other' then new.our_role_other else new.our_role end, 'not set'));
  end if;
  if new.lead_applicant is distinct from old.lead_applicant then
    det := det || ('Lead organization: ' || coalesce(
      case when new.lead_applicant ->> 'kind' = 'Other' then (new.lead_applicant ->> 'name') || ' (' || (new.lead_applicant ->> 'org_type') || ')'
           else new.lead_applicant ->> 'kind' end, 'not set'));
  end if;
  if array_length(det, 1) > 0 then
    insert into public.lead_activity (lead_id, actor, action, detail) values (new.id, auth.uid(), 'edited', array_to_string(det, '; '));
  end if;
  return new;
end $$;
drop trigger if exists leads_after_change_v9 on public.leads;
create trigger leads_after_change_v9 after update on public.leads
  for each row execute function public.leads_after_change_v9();

-- ===============================================================
-- 2. Profile pictures
-- ===============================================================
alter table public.profiles add column if not exists avatar_kind text not null default 'initials';
alter table public.profiles add column if not exists avatar_value text;        -- a character (emoji) or a small JPEG data URL
alter table public.profiles add column if not exists avatar_color text;
alter table public.profiles add column if not exists profile_setup_at timestamptz;
alter table public.profiles drop constraint if exists profiles_avatar_kind_check;
alter table public.profiles add constraint profiles_avatar_kind_check check (avatar_kind in ('initials', 'character', 'photo'));
alter table public.profiles drop constraint if exists profiles_avatar_value_check;
alter table public.profiles add constraint profiles_avatar_value_check check (
  avatar_value is null
  or (avatar_kind = 'character' and length(avatar_value) <= 16)
  or (avatar_kind = 'photo' and avatar_value like 'data:image/jpeg;base64,%' and length(avatar_value) <= 200000));
alter table public.profiles drop constraint if exists profiles_avatar_color_check;
alter table public.profiles add constraint profiles_avatar_color_check check (avatar_color is null or avatar_color ~ '^#[0-9A-Fa-f]{6}$');
-- People already edit their own row ("people edit own profile"); profiles_guard_role still stops role changes.

-- ===============================================================
-- 3. Request input
-- ===============================================================
create table if not exists public.input_requests (
  id         bigint generated always as identity primary key,
  lead_id    bigint not null references public.leads (id) on delete cascade,
  asked_by   uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  question   text not null check (length(trim(question)) between 1 and 1000),
  due_on     date,
  cancelled  boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists input_requests_lead_idx on public.input_requests (lead_id, created_at);

create table if not exists public.input_request_recipients (
  request_id  bigint not null references public.input_requests (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  status      text not null default 'Pending' check (status in ('Pending', 'Answered')),
  answer      text check (answer is null or answer in ('Yes, pursue', 'No', 'Need more info')),
  note        text check (note is null or length(note) <= 1000),
  answered_at timestamptz,
  primary key (request_id, user_id),
  check ((status = 'Pending' and answer is null) or (status = 'Answered' and answer is not null)),
  check (answer is distinct from 'Need more info' or length(coalesce(trim(note), '')) > 0)
);
create index if not exists input_request_recipients_user_idx on public.input_request_recipients (user_id, status);

alter table public.input_requests enable row level security;
alter table public.input_request_recipients enable row level security;

-- Everyone who can see opportunities can see the requests and answers on them (same as the activity history).
drop policy if exists input_requests_read on public.input_requests;
create policy input_requests_read on public.input_requests for select to authenticated using (public.has_perm('opp.read'));
drop policy if exists input_requests_insert on public.input_requests;
create policy input_requests_insert on public.input_requests for insert to authenticated
  with check (public.has_perm('opp.read') and asked_by = auth.uid() and cancelled = false);
-- Only the person who asked may withdraw (the only update allowed is cancelled = true).
drop policy if exists input_requests_withdraw on public.input_requests;
create policy input_requests_withdraw on public.input_requests for update to authenticated
  using (asked_by = auth.uid()) with check (asked_by = auth.uid());

drop policy if exists input_recipients_read on public.input_request_recipients;
create policy input_recipients_read on public.input_request_recipients for select to authenticated using (public.has_perm('opp.read'));
drop policy if exists input_recipients_insert on public.input_request_recipients;
create policy input_recipients_insert on public.input_request_recipients for insert to authenticated with check (
  status = 'Pending' and user_id <> auth.uid()
  and exists (select 1 from public.input_requests r where r.id = request_id and r.asked_by = auth.uid() and not r.cancelled));
-- A person answers only their own row, once.
drop policy if exists input_recipients_answer on public.input_request_recipients;
create policy input_recipients_answer on public.input_request_recipients for update to authenticated
  using (user_id = auth.uid() and status = 'Pending') with check (user_id = auth.uid() and status = 'Answered');

-- Freeze everything except "cancelled" on requests, and stamp answered_at.
create or replace function public.input_requests_guard() returns trigger
language plpgsql as $$
begin
  if new.lead_id <> old.lead_id or new.asked_by <> old.asked_by or new.question <> old.question
     or new.due_on is distinct from old.due_on or new.created_at <> old.created_at or (old.cancelled and not new.cancelled) then
    raise exception 'Only withdrawing a request is allowed';
  end if;
  return new;
end $$;
drop trigger if exists input_requests_guard on public.input_requests;
create trigger input_requests_guard before update on public.input_requests for each row execute function public.input_requests_guard();

create or replace function public.input_recipients_guard() returns trigger
language plpgsql as $$
begin
  if new.request_id <> old.request_id or new.user_id <> old.user_id then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.input_requests r where r.id = new.request_id and r.cancelled) then raise exception 'This request was withdrawn'; end if;
  new.answered_at := now();
  return new;
end $$;
drop trigger if exists input_recipients_guard on public.input_request_recipients;
create trigger input_recipients_guard before update on public.input_request_recipients for each row execute function public.input_recipients_guard();

-- History rows on the opportunity (written by the database, like every other history row).
create or replace function public.input_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; lid bigint; q text;
begin
  if tg_table_name = 'input_requests' then
    if tg_op = 'INSERT' then
      insert into public.lead_activity (lead_id, actor, action, detail)
      values (new.lead_id, new.asked_by, 'input', 'Asked for input' || coalesce(' (by ' || to_char(new.due_on, 'DD Mon') || ')', '') || ': ' || left(new.question, 300));
    elsif new.cancelled and not old.cancelled then
      insert into public.lead_activity (lead_id, actor, action, detail) values (new.lead_id, auth.uid(), 'input', 'Withdrew a request: ' || left(new.question, 200));
    end if;
  else
    if tg_op = 'UPDATE' and new.status = 'Answered' and old.status = 'Pending' then
      select r.lead_id, r.question into lid, q from public.input_requests r where r.id = new.request_id;
      insert into public.lead_activity (lead_id, actor, action, detail)
      values (lid, new.user_id, 'input', 'Answered: ' || new.answer || coalesce(' · ' || nullif(trim(new.note), ''), '') || ' (advice, not Go approval)');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists input_requests_history on public.input_requests;
create trigger input_requests_history after insert or update on public.input_requests for each row execute function public.input_history();
drop trigger if exists input_recipients_history on public.input_request_recipients;
create trigger input_recipients_history after update on public.input_request_recipients for each row execute function public.input_history();

grant select, insert, update on public.input_requests to authenticated;
grant select, insert, update on public.input_request_recipients to authenticated;
revoke all on public.input_requests from anon;
revoke all on public.input_request_recipients from anon;
