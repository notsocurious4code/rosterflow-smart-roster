-- RosterFlow shared workspace schema.
-- Apply this file in the Supabase SQL editor (or `supabase db push`) once per project.
-- Every table is protected by row-level security. The anon role cannot read or write.
-- Signed-in users share one operations workspace. Create users in Authentication → Users.

begin;

create table if not exists public.pods (
  id text primary key,
  name text not null check (char_length(btrim(name)) > 0)
);

create table if not exists public.pod_leads (
  pod_id text primary key references public.pods(id) on delete cascade,
  name text not null check (char_length(btrim(name)) > 0)
);

create table if not exists public.brands (
  id text primary key,
  name text not null check (char_length(btrim(name)) > 0),
  industry text not null check (char_length(btrim(industry)) > 0),
  account_lead text not null check (char_length(btrim(account_lead)) > 0),
  pod_id text not null references public.pods(id) on delete restrict,
  status text not null check (status in ('active', 'paused'))
);

create table if not exists public.processes (
  id text primary key,
  brand_id text not null references public.brands(id) on delete restrict,
  name text not null check (char_length(btrim(name)) > 0),
  code text not null check (code in ('CS', 'ACC', 'NDR', 'Retention', 'Operations')),
  channel text not null check (channel in ('Voice', 'Chat', 'Email', 'Back office')),
  shared boolean not null,
  required_headcount integer not null check (required_headcount >= 0),
  saturday_headcount integer not null check (saturday_headcount >= 0),
  hours text not null check (char_length(btrim(hours)) > 0),
  closed_on_holidays boolean not null
);

create table if not exists public.process_open_days (
  process_id text not null references public.processes(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  primary key (process_id, weekday)
);

create table if not exists public.employees (
  id text primary key,
  name text not null check (char_length(btrim(name)) > 0),
  role text not null check (char_length(btrim(role)) > 0),
  email text not null unique check (position('@' in email) > 1),
  brand_id text references public.brands(id) on delete restrict,
  process_id text not null references public.processes(id) on delete restrict,
  pod_id text not null references public.pods(id) on delete restrict,
  dedicated boolean not null,
  status text not null check (status in ('active', 'on-leave', 'training')),
  shift_preference text not null check (shift_preference in ('M', 'A', 'N', 'O', 'L')),
  hired_on date not null,
  note text,
  check (dedicated = false or brand_id is not null)
);

create table if not exists public.employee_skills (
  employee_id text not null references public.employees(id) on delete cascade,
  skill text not null check (char_length(btrim(skill)) > 0),
  primary key (employee_id, skill)
);

create table if not exists public.process_allocations (
  employee_id text not null references public.employees(id) on delete cascade,
  process_id text not null references public.processes(id) on delete restrict,
  primary key (employee_id, process_id)
);

create table if not exists public.employee_weekly_offs (
  employee_id text not null references public.employees(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  primary key (employee_id, weekday)
);

create table if not exists public.employee_leave_dates (
  employee_id text not null references public.employees(id) on delete cascade,
  leave_date date not null,
  primary key (employee_id, leave_date)
);

create table if not exists public.employee_comp_off_dates (
  employee_id text not null references public.employees(id) on delete cascade,
  comp_off_date date not null,
  primary key (employee_id, comp_off_date)
);

create table if not exists public.public_holidays (
  holiday_date date primary key,
  name text not null default 'Public holiday'
);

create table if not exists public.workspace_settings (
  id text primary key check (id = 'default'),
  organisation text not null,
  site text not null,
  timezone text not null,
  min_rest_hours integer not null check (min_rest_hours >= 0),
  max_consecutive_days integer not null check (max_consecutive_days >= 1),
  shifts jsonb not null,
  notify_conflicts boolean not null,
  notify_coverage boolean not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.rosters (
  kind text primary key check (kind in ('draft', 'published')),
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  data_version integer not null,
  generated boolean not null,
  unavailable_applied boolean not null,
  scenario_summary text,
  rules jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.roster_assignments (
  roster_kind text not null references public.rosters(kind) on delete cascade,
  bucket text not null check (bucket in ('current', 'prior')),
  employee_id text not null references public.employees(id) on delete restrict,
  work_date date not null,
  shift text not null check (shift in ('M', 'A', 'N', 'O', 'L')),
  brand_id text,
  process_id text,
  kind text not null,
  primary key (roster_kind, bucket, employee_id, work_date)
);

create table if not exists public.roster_conflicts (
  roster_kind text not null references public.rosters(kind) on delete cascade,
  conflict_id text not null,
  type text not null,
  severity text not null check (severity in ('high', 'medium', 'low')),
  status text not null check (status in ('open', 'acknowledged', 'resolved')),
  employee_id text,
  brand_id text,
  work_date date not null,
  summary text not null,
  detail text not null,
  primary key (roster_kind, conflict_id)
);

create index if not exists brands_pod_id_idx on public.brands (pod_id);
create index if not exists processes_brand_id_idx on public.processes (brand_id);
create index if not exists employees_pod_id_idx on public.employees (pod_id);
create index if not exists process_allocations_process_id_idx on public.process_allocations (process_id);
create index if not exists roster_assignments_employee_idx on public.roster_assignments (employee_id, work_date);

-- Authenticated users share this workspace. Anonymous visitors have no table grants
-- and no RLS policies, so they cannot read or write operational data.
revoke all on schema public from anon;
grant usage on schema public to authenticated, service_role;

do $$
declare
  table_name text;
  tables text[] := array[
    'pods',
    'pod_leads',
    'brands',
    'processes',
    'process_open_days',
    'employees',
    'employee_skills',
    'process_allocations',
    'employee_weekly_offs',
    'employee_leave_dates',
    'employee_comp_off_dates',
    'public_holidays',
    'workspace_settings',
    'rosters',
    'roster_assignments',
    'roster_conflicts'
  ];
begin
  foreach table_name in array tables loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
    execute format('revoke all on table public.%I from anon, public', table_name);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_authenticated_select', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_authenticated_insert', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_authenticated_update', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_authenticated_delete', table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using (true)',
      table_name || '_authenticated_select',
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (true)',
      table_name || '_authenticated_insert',
      table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (true) with check (true)',
      table_name || '_authenticated_update',
      table_name
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (true)',
      table_name || '_authenticated_delete',
      table_name
    );
  end loop;
end $$;

commit;
