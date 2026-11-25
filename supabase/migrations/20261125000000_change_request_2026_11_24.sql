-- Change request of 24 Nov 2026 (docs/CHANGE_REQUEST_2026-11-24.md): database side.
-- Three categories, real departments, earning and deduction types with codes, pay grades A1 to E11,
-- leave tiers, reasons and leave taken, Salary Voucher number on runs. Employee numbers and credit purchases removed.
-- Conventions: money = integer pence (bigint). Leave = days (numeric, halves allowed). Reference lists are seed data.
--
-- Prototype demo data cannot be carried over (finalised demo runs are locked and use the old categories),
-- so this migration needs empty tables. Use `npm run db:reset` (demo database only).

do $$ begin
  if exists (select 1 from employees) or exists (select 1 from pay_runs) then
    raise exception 'This migration needs an empty database. Run npm run db:reset (demo data only).';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Credit purchases: removed completely. Purchases are now ordinary recurring deductions.
-- ---------------------------------------------------------------------------
drop table if exists credit_purchases;
alter table payslips drop column if exists credit_carried_forward;

-- ---------------------------------------------------------------------------
-- Three categories: Government, Expatriate, Contractor.
-- ---------------------------------------------------------------------------
alter table employees drop constraint if exists employees_category_check;
alter table employees add constraint employees_category_check
  check (category in ('government', 'expatriate', 'contractor'));
alter table pay_runs drop constraint if exists pay_runs_category_check;
alter table pay_runs add constraint pay_runs_category_check
  check (category in ('government', 'expatriate', 'contractor'));

delete from category_pay_cycles;
alter table category_pay_cycles drop constraint if exists category_pay_cycles_category_check;
alter table category_pay_cycles add constraint category_pay_cycles_category_check
  check (category in ('government', 'expatriate', 'contractor'));
-- Four-weekly cycles: pay dates repeat every cycle_length_days from anchor_pay_date. A setting, not code.
alter table category_pay_cycles add column if not exists cycle_length_days int
  check (cycle_length_days between 1 and 366);

-- ---------------------------------------------------------------------------
-- Departments: the client's real numbered list (seed). Numbers have gaps; a new department takes any free number.
-- Categories no longer live on departments: expatriates and contractors work in real departments too.
-- ---------------------------------------------------------------------------
alter table departments drop column if exists category;
alter table departments drop column if exists code;
alter table departments add column number int not null unique check (number > 0);
alter table departments add column salary_code text;
-- TODO(client): Administration & Finance has two codes (6003-1 and 6800-1). The second one is kept here until Paul says which applies.
alter table departments add column second_code text;
alter table departments add column employer_pension_code text;   -- empty when employer_pension_exempt
-- TODO(client): departments 13, 14, 15 and 18 are "exempted". Employer share only, or the employee share too? Employee pension is still deducted.
alter table departments add column employer_pension_exempt boolean not null default false;
alter table departments add column active boolean not null default true;

-- ---------------------------------------------------------------------------
-- Pay grades: levels A1 to E11 in bands A to E. A label only: it does not set the salary.
-- TODO(client): is there a salary scale per grade?
-- ---------------------------------------------------------------------------
alter table pay_grades drop column if exists name;
alter table pay_grades drop column if exists code;
alter table pay_grades add column band text not null;
alter table pay_grades add column level int not null check (level > 0);
alter table pay_grades add column code text generated always as (band || level::text) stored unique;
alter table pay_grades add column active boolean not null default true;
alter table pay_grades add constraint pay_grades_band_level_key unique (band, level);

-- ---------------------------------------------------------------------------
-- Leave tiers and reasons (admin-editable lookups in Lists & Codes).
-- ---------------------------------------------------------------------------
-- RLS (full build): everyone signed in may read; only administrators may write.
create table leave_tiers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  annual_days   int not null check (annual_days between 0 and 366),
  display_order int not null,
  active        boolean not null default true
);

-- RLS (full build): everyone signed in may read; only administrators may write.
create table leave_reasons (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  code           text,  -- TODO(client): Paul will send the leave reason codes.
  -- Which balance a day taken for this reason comes off. Sick leave resets yearly; annual leave carries forward.
  counts_against text not null check (counts_against in ('annual', 'sick', 'none')),
  display_order  int not null,
  active         boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Employees: no employee number (the uuid stays). Section 3 fields.
-- Salary moves to employee_earnings with the other three earnings.
-- ---------------------------------------------------------------------------
alter table employees drop column if exists employee_no;
alter table employees drop column if exists allowance;
alter table employees drop column if exists salary;
alter table employees drop column if exists leave_tier;
alter table employees rename column email to personal_email;   -- optional
-- TODO(client): should the tier move from New Recruit to Standard automatically after 5 years? Do deputies and assistants count as HOD? Chosen by hand for now.
alter table employees add column leave_tier_id uuid not null references leave_tiers(id);
-- Hours do not change pay while overtimeMode = 'fixed'. Locked: pre-fills every run and cannot be changed during run entry.
alter table employees add column working_hours_per_period numeric(6,2) check (working_hours_per_period > 0);
alter table employees add column hours_locked boolean not null default false;
alter table employees add constraint employees_locked_hours_check
  check (not hours_locked or working_hours_per_period is not null);
create index if not exists employees_department_idx on employees(department_id);

-- ---------------------------------------------------------------------------
-- Earnings: four fixed-amount elements (Salary, Overtime, Offloading, Responsibility).
-- ---------------------------------------------------------------------------
-- RLS (full build): everyone signed in may read; only administrators may write.
create table earning_types (
  id                   uuid primary key default gen_random_uuid(),
  -- Stable name the engine and settings use (e.g. 'salary'). Labels and codes can change; this does not.
  engine_key           text unique,
  name                 text not null unique,
  code                 text,  -- TODO(client): codes for Overtime, Offloading and Responsibility allowances.
  -- Salary posts to its department's salary code instead of a code of its own.
  code_from_department boolean not null default false,
  display_order        int not null,
  active               boolean not null default true
);

-- Each employee's standing amount per earning, per pay period. Pre-fills each run; editable per run (kept in payslips.inputs).
-- RLS (full build): administrators and payroll officers; an employee reads only their own rows.
create table employee_earnings (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references employees(id) on delete cascade,
  earning_type_id uuid not null references earning_types(id),
  amount          bigint not null check (amount >= 0),   -- pence per pay period
  unique (employee_id, earning_type_id)
);

-- ---------------------------------------------------------------------------
-- Deductions and codes. Codes are NOT unique (2503-19 and 4800-16 are each shared by two deductions).
-- TODO(client): confirm the shared codes are intended (department 19 does not exist).
-- ---------------------------------------------------------------------------
drop table if exists custom_deductions;
drop table if exists deduction_types;

-- RLS (full build): everyone signed in may read; only administrators may write (and change codes).
create table deduction_types (
  id            uuid primary key default gen_random_uuid(),
  -- Stable name the engine and settings use for the deductions it calculates (e.g. 'tax', 'transfers').
  engine_key    text unique,
  name          text not null unique,
  code          text,
  -- auto = calculated by the engine; recurring = in the employee's picker; Heating Gas is both.
  kind          text not null check (kind in ('auto', 'recurring', 'auto_and_recurring')),
  display_order int not null,
  active        boolean not null default true
);

-- Taken every payroll run automatically between the optional dates. Only recurring kinds may be picked (checked by the app).
-- RLS (full build): administrators and payroll officers; an employee reads only their own rows.
create table recurring_deductions (
  id                uuid primary key default gen_random_uuid(),
  employee_id       uuid not null references employees(id) on delete cascade,
  deduction_type_id uuid not null references deduction_types(id),
  amount            bigint not null check (amount > 0),   -- pence per pay period
  start_date        date,
  end_date          date,
  -- TODO(client): when deductions exceed net pay, the shortfall is capped and carried into the next run. Kept here.
  carried_forward   bigint not null default 0 check (carried_forward >= 0),
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index recurring_deductions_employee_idx on recurring_deductions(employee_id);

-- ---------------------------------------------------------------------------
-- Payroll runs: Salary Voucher number 1 to 13, required once a run leaves Draft.
-- TODO(client): do Expatriate and Contractor use 1 to 12 or 1 to 13? Default month position (Dec = 1 to Nov = 12).
-- ---------------------------------------------------------------------------
alter table pay_runs add column salary_voucher int check (salary_voucher between 1 and 13);
alter table pay_runs add constraint pay_runs_salary_voucher_required
  check (status = 'draft' or salary_voucher is not null);

-- The employee's department when the payslip was made, so department totals for a run never move.
alter table payslips add column department_id uuid references departments(id);
create index if not exists payslips_department_idx on payslips(department_id);

-- ---------------------------------------------------------------------------
-- Leave: balances (carry-forward and Leave in Lieu) and leave taken, entered by hand by an administrator.
-- Arithmetic lives in the engine (leaveBalance). Sick leave resets yearly and is never stored as a balance.
-- ---------------------------------------------------------------------------
drop table if exists leave_balances;

-- RLS (full build): administrators write; payroll officers read; an employee reads only their own row.
create table leave_balances (
  employee_id          uuid primary key references employees(id) on delete cascade,
  -- Unused annual leave days carried into the leave year that starts on carried_into_year (the opening balance at go-live).
  -- TODO(client): is there a cap on carried-forward leave? None for now.
  carried_forward_days numeric(6,1) not null default 0,
  carried_into_year    date not null,
  -- TODO(client): Leave in Lieu as days or a £ payout? Days, entered by an administrator, no pay effect.
  leave_in_lieu_days   numeric(6,1) not null default 0 check (leave_in_lieu_days >= 0),
  updated_at           timestamptz not null default now()
);

-- RLS (full build): administrators write; payroll officers read; an employee reads only their own rows.
create table leave_taken (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references employees(id) on delete cascade,
  leave_reason_id uuid not null references leave_reasons(id),
  taken_on        date not null,
  -- TODO(client): are half days allowed? Halves are accepted for now.
  days            numeric(5,1) not null check (days > 0),
  note            text,
  entered_by      text not null,
  created_at      timestamptz not null default now()
);
create index leave_taken_employee_idx on leave_taken(employee_id, taken_on);

-- ---------------------------------------------------------------------------
-- Finalise without credit purchases: store totals, lock the run, write the audit entry, in one transaction.
-- TODO(engine step): write each recurring deduction's carried-forward shortfall back to recurring_deductions here.
-- ---------------------------------------------------------------------------
create or replace function finalise_pay_run(p_run uuid, p_actor_role text, p_actor_name text, p_at timestamptz default now()) returns void
language plpgsql as $$
declare
  r pay_runs;
begin
  select * into r from pay_runs where id = p_run for update;
  if not found then raise exception 'Payroll run not found.'; end if;
  if r.status <> 'approved' then raise exception 'Only an approved run can be finalised.'; end if;

  update pay_runs set
    status = 'finalised', finalised_at = p_at, finalised_by = p_actor_name,
    total_gross      = (select coalesce(sum(total_pay), 0)        from payslips where pay_run_id = p_run),
    total_deductions = (select coalesce(sum(total_deductions), 0) from payslips where pay_run_id = p_run),
    total_net        = (select coalesce(sum(net_pay), 0)          from payslips where pay_run_id = p_run),
    employer_pension = (select coalesce(sum(employer_pension), 0) from payslips where pay_run_id = p_run)
  where id = p_run;

  insert into audit_log (at, actor_role, actor_name, action, entity, entity_id, detail)
  values (p_at, p_actor_role, p_actor_name, 'run.finalise', 'pay_run', p_run::text,
          jsonb_build_object('pay_date', r.pay_date, 'category', r.category, 'salary_voucher', r.salary_voucher));
end $$;
revoke execute on function finalise_pay_run(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function finalise_pay_run(uuid, text, text, timestamptz) to service_role;

-- Lock down the new tables the same way as the rest: RLS on, no policies, server-only access.
alter table leave_tiers          enable row level security;
alter table leave_reasons        enable row level security;
alter table earning_types        enable row level security;
alter table employee_earnings    enable row level security;
alter table deduction_types      enable row level security;
alter table recurring_deductions enable row level security;
alter table leave_balances       enable row level security;
alter table leave_taken          enable row level security;
grant all on leave_tiers, leave_reasons, earning_types, employee_earnings, deduction_types,
  recurring_deductions, leave_balances, leave_taken to service_role;
