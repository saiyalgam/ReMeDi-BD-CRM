-- Update 8 (9 Dec 2026): allow lead type 'Private' (private company / system-integrator leads).
-- Rerunnable: drops and recreates the check constraint.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.leads'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%lead_type%';
  if c is not null then execute format('alter table public.leads drop constraint %I', c); end if;
end $$;
alter table public.leads add constraint leads_lead_type_check
  check (lead_type in ('Tender', 'RFP / EOI', 'Grant', 'CSR', 'Private'));
