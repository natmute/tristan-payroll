-- Client answers of 1 Dec 2026 (docs/CLIENT_ANSWERS_2026-12-01.md): database side.
-- Department normal hours and overtime codes, earning codes from the department, a Call-out Allowance, leave tiers
-- that move up after years of service, public holidays, Heating Gas for Expatriate and Contractor only.
--
-- Safe on the demo database (it keeps the finalised run): it changes the schema and updates rows that exist.
-- New reference rows (the Call-out Allowance, public holidays) live in supabase/seed.sql: after `npm run db:migrate`,
-- run `npm run db:seed`, which only adds what is missing. On `npm run db:reset` the seed runs anyway.

-- ---------------------------------------------------------------------------
-- Departments: normal hours per pay period (overtime hourly rate) and the overtime code (6004-N).
-- ---------------------------------------------------------------------------
-- Client: 138 hours per 4 weeks for most departments, 120 for Education, 160 for PWD General, Electrical & Plumbing,
-- Agriculture and Mechanical. Cleaners vary (24 to 82): set on each cleaner's record (working hours per period).
-- TODO(client): normal hours for 13, 14, 15, 17 and 18 (not in the client's list). Empty: the category setting is used.
alter table departments add column if not exists normal_hours_per_period numeric(6,2) check (normal_hours_per_period > 0);
alter table departments add column if not exists overtime_code text;

update departments set normal_hours_per_period = case
    when number = 9 then 120
    when number in (3, 4, 5, 10) then 160
    when number in (1, 2, 6, 7, 8, 11, 12, 16, 28, 29, 30, 31) then 138
  end
where normal_hours_per_period is null;
-- Client: "Overtime 6004-1 up to Dept 31".
update departments set overtime_code = '6004-' || number where overtime_code is null and number <= 31;
-- second_code is now "Other salary code": 6800-1 Cleaners (department 1), 6000-13 Technical Cooperation (Expatriate
-- and Contractor), 6000-15 Expat Child Safeguarding.
update departments set second_code = '6000-13' where number = 13 and second_code is null;
update departments set second_code = '6000-15' where number = 15 and second_code is null;

-- ---------------------------------------------------------------------------
-- Earning types: a code can come from the department (Salary and Responsibility: 6003-N; Overtime: 6004-N).
-- Replaces the yes/no column code_from_department.
-- ---------------------------------------------------------------------------
alter table earning_types add column if not exists department_code text
  check (department_code in ('salary_code', 'overtime_code'));
update earning_types set department_code = 'salary_code' where code_from_department and department_code is null;
alter table earning_types drop column if exists code_from_department;
-- Client: Responsibility uses the department salary codes (6003-N); Overtime 6004-N; Offloading 6005-1, always
-- Administration & Finance.
update earning_types set department_code = 'salary_code', code = null where engine_key = 'responsibility';
update earning_types set department_code = 'overtime_code', code = null where engine_key = 'overtime';
update earning_types set code = '6005-1' where engine_key = 'offloading' and code is null;
-- Client: "The rate of 49.74 is normally a call out allowance". Its own earning, after Responsibility.
-- Also in seed.sql (skipped there by name when this has run). TODO(client): its code.
insert into earning_types (engine_key, name, code, department_code, display_order)
values ('call_out', 'Call-out Allowance', null, null, 5)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Leave tiers: a tier can move up after some years of service (New Recruit to Standard after 5 years).
-- Deputies and assistants get 25 days, like heads of department.
-- ---------------------------------------------------------------------------
alter table leave_tiers add column if not exists promote_after_years int check (promote_after_years between 1 and 60);
alter table leave_tiers add column if not exists promote_to_tier_id uuid references leave_tiers(id);
alter table leave_tiers add constraint leave_tiers_promotion_check
  check ((promote_after_years is null) = (promote_to_tier_id is null) and promote_to_tier_id is distinct from id);
update leave_tiers set promote_after_years = 5, promote_to_tier_id = (select id from leave_tiers where name = 'Standard')
where name = 'New Recruit' and promote_to_tier_id is null and exists (select 1 from leave_tiers where name = 'Standard');
update leave_tiers set name = 'HOD, Deputy or Assistant' where name = 'HOD';

-- Opening leave balances move to the new leave year (1 April). The demo balances were "carried into 1 Dec 2025";
-- read them as carried into the leave year that started 1 Apr 2026. Real opening balances come from the client.
update leave_balances set carried_into_year = date '2026-04-01' where carried_into_year = date '2025-12-01';

-- ---------------------------------------------------------------------------
-- Public holidays: left out of working days for starters and leavers. Administrator-managed in Lists & Codes.
-- ---------------------------------------------------------------------------
-- RLS (full build): everyone signed in may read; only administrators may write.
create table if not exists public_holidays (
  id           uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  name         text not null,
  active       boolean not null default true
);
alter table public_holidays enable row level security;
grant all on public_holidays to service_role;

-- ---------------------------------------------------------------------------
-- Heating Gas: Expatriate and Contractor only (client). No longer offered as a recurring deduction; any Government
-- employee who had it stops having it from the next run (the row is kept, inactive, for the record).
-- ---------------------------------------------------------------------------
update deduction_types set kind = 'auto' where engine_key = 'heating_gas';
update recurring_deductions set active = false
where active and deduction_type_id in (select id from deduction_types where engine_key = 'heating_gas');

-- ---------------------------------------------------------------------------
-- Demo employees only (fictional, fixed seed ids 00000000-0000-4000-8000-0000000000NN):
-- - the sample sheet's £49.74 "Allow" is the Call-out Allowance, not Responsibility;
-- - overtime and offloading now come from hours entered on each run, so their standing £ amounts go;
-- - Government working hours follow the department's normal hours.
-- ---------------------------------------------------------------------------
update employee_earnings set earning_type_id = (select id from earning_types where engine_key = 'call_out')
where employee_id::text like '00000000-0000-4000-8000-%' and amount = 4974
  and earning_type_id = (select id from earning_types where engine_key = 'responsibility');
delete from employee_earnings
where employee_id::text like '00000000-0000-4000-8000-%'
  and earning_type_id in (select id from earning_types where engine_key in ('overtime', 'offloading'));
update employees e set working_hours_per_period = d.normal_hours_per_period
from departments d
where e.department_id = d.id and e.category = 'government' and d.normal_hours_per_period is not null
  and e.id::text like '00000000-0000-4000-8000-%';

-- ---------------------------------------------------------------------------
-- Settings: a new version from 1 Dec 2026 with the client's answers, on a database that already has settings.
-- (A new database gets them from seed.sql.) Older versions and finalised runs keep what they had.
-- ---------------------------------------------------------------------------
insert into settings_versions (effective_from, reason, created_by, settings)
select date '2026-12-01', 'Client answers of 1 Dec 2026', 'Setup',
  s.settings
    || jsonb_build_object(
      'overtimeMode', 'hours',
      'offloadingMode', 'hours',
      'offloadingHourlyRate', 341,
      'proRataBasis', 'working_days',
      'proRataEarningKeys', jsonb_build_array('salary', 'responsibility', 'call_out'),
      'percentBaseEarningKeys', jsonb_build_array('salary', 'responsibility', 'call_out'),
      'totalsGroups', '[{"label":"Government Salaries","code":"6003","categories":["government"]},{"label":"Technical Cooperation Salaries","code":"6000","categories":["expatriate","contractor"]}]'::jsonb,
      'leave', (s.settings -> 'leave') || '{"yearStart":"04-01","carryForwardCapDays":120}'::jsonb
    )
from (
  select settings from settings_versions order by effective_from desc, created_at desc limit 1
) s
where not exists (select 1 from settings_versions where reason = 'Client answers of 1 Dec 2026');
