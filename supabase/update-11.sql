-- ReMeDi Opportunity CRM, update 11 (Dec 2026), phase 1 of the "Work CRM" look:
--   1. Private items: leads.visibility ('Team' | 'Private'), leads.created_by and lead_viewers (people invited
--      to a private item). A private item, and everything attached to it (history, chat, files, checks,
--      tasks, input requests ...), is visible only to its owner, its creator, the people invited and ADMINS.
--      CXOs and Managers do not see other people's private items. Existing items stay 'Team' (no change).
--   2. Discussion attachments: lead_messages.file_id links a chat message to a file in lead_files.
--
-- Run AFTER update-10.sql. Safe to run more than once (it never deletes data).
-- Run it on STAGING first, test, then on PRODUCTION.

-- ===============================================================
-- 1. Private items
-- ===============================================================
alter table public.leads add column if not exists visibility text not null default 'Team';
alter table public.leads add column if not exists created_by uuid references public.profiles (id) on delete set null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'leads_visibility_check') then
    alter table public.leads add constraint leads_visibility_check check (visibility in ('Team', 'Private'));
  end if;
end $$;
create index if not exists leads_visibility_idx on public.leads (visibility) where visibility = 'Private';

create table if not exists public.lead_viewers (
  lead_id    bigint not null references public.leads (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  added_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (lead_id, user_id)
);
alter table public.lead_viewers enable row level security;

-- Who may see one item. Security definer so it can read the item even inside the policies below.
-- Require membership and an existing item. EXISTS also keeps an empty owner from granting access.
create or replace function public.can_see_lead(p_lead bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team_member()
     and exists (select 1 from public.leads l where l.id = p_lead and (
           l.visibility = 'Team'
        or l.assigned_to = auth.uid()
        or l.created_by = auth.uid()
        or public.is_admin()
        or exists (select 1 from public.lead_viewers v where v.lead_id = l.id and v.user_id = auth.uid())));
$$;
revoke execute on function public.can_see_lead(bigint) from public, anon;
grant execute on function public.can_see_lead(bigint) to authenticated;

-- Owner, creator or admin of a private item manage who else sees it, and may switch it between Team and Private.
create or replace function public.can_manage_lead_privacy(p_lead bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team_member() and (public.is_admin() or exists (
    select 1 from public.leads l where l.id = p_lead and (l.assigned_to = auth.uid() or l.created_by = auth.uid())));
$$;
revoke execute on function public.can_manage_lead_privacy(bigint) from public, anon;
grant execute on function public.can_manage_lead_privacy(bigint) to authenticated;

-- Creator is stamped on insert; only owner / creator / admin may change visibility; creator never changes.
create or replace function public.leads_guard_v11() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    return new;
  end if;
  if new.created_by is distinct from old.created_by and auth.uid() is not null and not public.is_admin() then
    raise exception 'The creator of an item cannot be changed';
  end if;
  if new.visibility is distinct from old.visibility and auth.uid() is not null
     and not (public.is_admin() or old.assigned_to is not distinct from auth.uid() or old.created_by is not distinct from auth.uid()) then
    raise exception 'Only the owner, the creator or an admin can make an item private or share it with the team';
  end if;
  if new.visibility is distinct from old.visibility then
    insert into public.lead_activity (lead_id, actor, action, detail)
    values (new.id, auth.uid(), 'updated', case when new.visibility = 'Private' then 'Made private' else 'Shared with the team' end);
  end if;
  return new;
end $$;
drop trigger if exists leads_guard_v11 on public.leads;
create trigger leads_guard_v11 before insert or update on public.leads for each row execute function public.leads_guard_v11();

-- Restrictive policies are ANDed with the existing ones: nothing that was allowed before becomes more open.
drop policy if exists leads_private_v11 on public.leads;
create policy leads_private_v11 on public.leads as restrictive for all to authenticated
  using (visibility = 'Team' or assigned_to = auth.uid() or created_by = auth.uid() or public.is_admin()
         or exists (select 1 from public.lead_viewers v where v.lead_id = id and v.user_id = auth.uid()))
  with check (visibility = 'Team' or assigned_to = auth.uid() or created_by = auth.uid() or public.is_admin()
         or exists (select 1 from public.lead_viewers v where v.lead_id = id and v.user_id = auth.uid()));

-- Every table that hangs off an item gets the same rule. Tables that do not exist yet are skipped.
do $$
declare t record;
begin
  for t in select * from (values
      ('lead_activity', false), ('lead_messages', false), ('lead_files', false), ('lead_requirements', false),
      ('lead_risks', false), ('lead_scores', false), ('lead_deadlines', false), ('lead_documents', false),
      ('doc_requests', false), ('lead_partners', false), ('input_requests', false),
      ('opportunity_drive_folders', false), ('opportunity_drive_files', false),
      ('tasks', true), ('integration_events', true)) as x(tbl, nullable)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop policy if exists %I on public.%I', t.tbl || '_private_v11', t.tbl);
      execute format('create policy %I on public.%I as restrictive for all to authenticated using (%s) with check (%s)',
        t.tbl || '_private_v11', t.tbl,
        case when t.nullable then 'lead_id is null or public.can_see_lead(lead_id)' else 'public.can_see_lead(lead_id)' end,
        case when t.nullable then 'lead_id is null or public.can_see_lead(lead_id)' else 'public.can_see_lead(lead_id)' end);
    end if;
  end loop;
end $$;

-- Input request recipients hang off input_requests.
do $$ begin
  if to_regclass('public.input_request_recipients') is not null then
    drop policy if exists input_request_recipients_private_v11 on public.input_request_recipients;
    create policy input_request_recipients_private_v11 on public.input_request_recipients as restrictive for all to authenticated
      using (exists (select 1 from public.input_requests r where r.id = request_id and public.can_see_lead(r.lead_id)))
      with check (exists (select 1 from public.input_requests r where r.id = request_id and public.can_see_lead(r.lead_id)));
  end if;
end $$;

drop policy if exists lead_viewers_read on public.lead_viewers;
create policy lead_viewers_read on public.lead_viewers for select to authenticated
  using (public.is_team_member() and public.can_see_lead(lead_id));
drop policy if exists lead_viewers_add on public.lead_viewers;
create policy lead_viewers_add on public.lead_viewers for insert to authenticated
  with check (public.is_team_member() and public.can_manage_lead_privacy(lead_id) and added_by = auth.uid());
drop policy if exists lead_viewers_remove on public.lead_viewers;
create policy lead_viewers_remove on public.lead_viewers for delete to authenticated
  using (public.is_team_member() and public.can_manage_lead_privacy(lead_id));
grant select, insert, delete on public.lead_viewers to authenticated;
revoke all on public.lead_viewers from anon;

create or replace function public.lead_viewers_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  -- The whole item is being deleted (cascade): nothing to record.
  if not exists (select 1 from public.leads where id = coalesce(new.lead_id, old.lead_id)) then return null; end if;
  select coalesce(full_name, email) into who from public.profiles where id = coalesce(new.user_id, old.user_id);
  insert into public.lead_activity (lead_id, actor, action, detail)
  values (coalesce(new.lead_id, old.lead_id), auth.uid(), 'updated',
          case when tg_op = 'INSERT' then 'Invited ' else 'Removed ' end || coalesce(who, 'someone') || case when tg_op = 'INSERT' then ' to this private item' else ' from this private item' end);
  return null;
end $$;
drop trigger if exists lead_viewers_history on public.lead_viewers;
create trigger lead_viewers_history after insert or delete on public.lead_viewers for each row execute function public.lead_viewers_history();

-- ===============================================================
-- 2. Files attached to discussion messages
-- ===============================================================
alter table public.lead_messages add column if not exists file_id bigint references public.lead_files (id) on delete set null;

-- A new attachment must be a ready file that the author uploaded to this item.
create or replace function public.lead_messages_file_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.deleted_at is not null then new.file_id := null; end if;
  if tg_op = 'INSERT' and new.file_id is not null and not exists (
    select 1 from public.lead_files f
    where f.id = new.file_id and f.lead_id = new.lead_id and f.uploaded_by = new.author and f.status = 'Ready'
  ) then
    raise exception 'Attach a file you uploaded to this item';
  end if;
  if tg_op = 'UPDATE' and new.file_id is distinct from old.file_id and new.deleted_at is null
     and not (new.file_id is null and not exists (select 1 from public.lead_files f where f.id = old.file_id)) then
    raise exception 'The attachment of a message cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists lead_messages_file_check on public.lead_messages;
create trigger lead_messages_file_check before insert or update on public.lead_messages for each row execute function public.lead_messages_file_check();

-- Saving a question, its recipients and any private access grants is one operation.
-- Runs as the caller so the policies on the underlying tables still apply.
create or replace function public.create_input_request_v11(p_lead bigint, p_recipients uuid[], p_question text, p_due_on date)
returns bigint language plpgsql security invoker set search_path = public as $$
declare
  item_visibility text;
  request_id bigint;
  recipients uuid[];
begin
  if not public.is_team_member() or not public.has_perm('opp.read') then
    raise exception 'Your role cannot ask for input';
  end if;
  select array_agg(distinct person) into recipients
    from unnest(p_recipients) as targets(person) where person <> auth.uid();
  if coalesce(cardinality(recipients), 0) = 0 then
    raise exception 'Pick at least one other person to ask';
  end if;
  if p_question is null or btrim(p_question) = '' or char_length(p_question) > 1000 then
    raise exception 'Write a question of up to 1000 characters';
  end if;
  select visibility into item_visibility from public.leads where id = p_lead;
  if not found then raise exception 'Opportunity not found'; end if;

  if item_visibility = 'Private' then
    if not public.can_manage_lead_privacy(p_lead) then
      raise exception 'Ask the owner or creator to request input on this private opportunity';
    end if;
    insert into public.lead_viewers (lead_id, user_id, added_by)
      select p_lead, person, auth.uid() from unnest(recipients) as targets(person)
      on conflict (lead_id, user_id) do nothing;
  end if;

  insert into public.input_requests (lead_id, asked_by, question, due_on)
    values (p_lead, auth.uid(), btrim(p_question), p_due_on)
    returning id into request_id;
  insert into public.input_request_recipients (request_id, user_id)
    select request_id, person from unnest(recipients) as targets(person);
  return request_id;
end $$;
revoke execute on function public.create_input_request_v11(bigint, uuid[], text, date) from public, anon;
grant execute on function public.create_input_request_v11(bigint, uuid[], text, date) to authenticated;
