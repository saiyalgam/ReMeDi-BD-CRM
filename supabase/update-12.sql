-- ReMeDi Opportunity CRM, update 12 (Dec 2026): Team and Insights scoped by hierarchy.
--   1. my_tier()          : the signed-in person's level: Admin, CXO (CEO, CTO), Manager (VP, GM) or BDO (everyone else).
--   2. in_my_scope(user)  : whom the signed-in person may see on Team / Insights:
--                           Admin and CXO -> everyone; Manager -> themselves and BD Executives; BDO -> themselves.
--   3. team_last_seen()   : last sign-in time (from auth.users) for the people in scope. Returns only the id and the
--                           time: never emails or other account data. This is how the Team page shows "Last seen".
-- No tables or columns change. Item numbers keep coming from rows the person can already read (row-level security),
-- so other people's private items are never counted.
--
-- Run AFTER update-11.sql. Safe to run more than once. Run it on STAGING first, test, then on PRODUCTION.

create or replace function public.my_tier() returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 'Admin'
    when public.my_org_role() in ('CEO', 'CTO') then 'CXO'
    when public.my_org_role() in ('VP', 'GM') then 'Manager'
    else 'BDO' end;
$$;

create or replace function public.in_my_scope(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team_member() and (
    p_user = auth.uid()
    or public.my_tier() in ('Admin', 'CXO')
    or (public.my_tier() = 'Manager' and exists (
          select 1 from public.profiles p
          where p.id = p_user and p.role <> 'admin'
            and coalesce(p.org_role, 'BD Executive') not in ('CEO', 'CTO', 'VP', 'GM'))));
$$;

create or replace function public.team_last_seen()
returns table (user_id uuid, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select u.id, u.last_sign_in_at from auth.users u
  where public.in_my_scope(u.id) and public.is_email_allowed(coalesce(u.email, ''));  -- only people on the access list
$$;

revoke all on function public.my_tier() from public, anon;
revoke all on function public.in_my_scope(uuid) from public, anon;
revoke all on function public.team_last_seen() from public, anon;
grant execute on function public.my_tier() to authenticated;
grant execute on function public.in_my_scope(uuid) to authenticated;
grant execute on function public.team_last_seen() to authenticated;
