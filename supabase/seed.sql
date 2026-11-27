-- Seed data. Applied after the migrations by `npm run db:reset`. Safe to re-run (adds only what is missing).
-- Reference data (departments, codes, earning and deduction types, grades, leave tiers and reasons) is the client's
-- configuration from section 12 of docs/CHANGE_REQUEST_2026-11-24.md. It is data: never copy it into screens or engine code.
-- Employees are FICTIONAL. Money is integer pence. Do not add real client data here.

-- ---------------------------------------------------------------------------
-- Departments (section 12). Spelling fixed: "Administration", "Education".
-- ---------------------------------------------------------------------------
insert into departments (number, name, salary_code, second_code, employer_pension_code, employer_pension_exempt) values
  -- TODO(client): Administration & Finance has two codes, 6003-1 and 6800-1, for salary and employer pension. Using 6003-1.
  ( 1, 'Administration & Finance',        '6003-1',  '6800-1', '6003-1',  false),
  ( 2, 'Post Office',                     '6003-2',  null,     '6003-2',  false),
  ( 3, 'PWD General',                     '6003-3',  null,     '6003-3',  false),
  ( 4, 'PWD Mechanical',                  '6003-4',  null,     '6003-4',  false),
  ( 5, 'PWD Electrical & Plumbing',       '6003-5',  null,     '6003-5',  false),
  ( 6, 'Fisheries',                       '6003-6',  null,     '6003-6',  false),
  ( 7, 'Conservation',                    '6003-7',  null,     '6003-7',  false),
  ( 8, 'Medical',                         '6003-8',  null,     '6003-8',  false),
  ( 9, 'Education',                       '6003-9',  null,     '6003-9',  false),
  (10, 'Agriculture',                     '6003-10', null,     '6003-10', false),
  (11, 'Police, Customs and Immigration', '6003-11', null,     '6003-11', false),
  (12, 'Telecommunications',              '6003-12', null,     '6003-12', false),
  -- "Exempted" in the client's pension-by-department list. TODO(client): employer share only, or employee too?
  (13, 'Technical Co-operation',          '6003-13', null,     null,      true),
  (14, 'Capacity Building',               '6003-14', null,     null,      true),
  (15, 'Child Safeguarding',              '6003-15', null,     null,      true),
  (16, 'Island Store',                    '6003-16', null,     '6003-16', false),
  (17, 'Prince Philip Hall',              '6003-17', null,     '6003-17', false),
  (18, 'Tristan House',                   '6003-18', null,     null,      true),
  -- Numbers 19 to 27 are not used. Keep the gap.
  (28, 'PWD Stores',                      '6003-28', null,     '6003-28', false),
  (29, 'Creche',                          '6003-29', null,     '6003-29', false),
  (30, 'Disaster Management',             '6003-30', null,     '6003-30', false),
  (31, 'Tourism',                         '6003-31', null,     '6003-31', false)
on conflict (number) do nothing;

-- Pay cycles. Government every 28 days from the anchor 16 Nov 2026 (the sample sheet's pay date);
-- Expatriate and Contractor monthly around the 20th.
insert into category_pay_cycles (category, cycle, pay_day_of_month, anchor_pay_date, cycle_length_days) values
  ('government', 'four_weekly', null, '2026-11-16', 28),
  ('expatriate', 'monthly',     20,   null,         null),
  ('contractor', 'monthly',     20,   null,         null)
on conflict (category) do nothing;

-- ---------------------------------------------------------------------------
-- Earning types (section 12). All fixed amounts.
-- TODO(client): codes for Overtime, Offloading and Responsibility. What is the Offloading Allowance?
-- ---------------------------------------------------------------------------
insert into earning_types (engine_key, name, code, code_from_department, display_order) values
  ('salary',         'Salary',                   null, true,  1),
  ('overtime',       'Overtime Allowance',       null, false, 2),
  ('offloading',     'Offloading Allowance',     null, false, 3),
  ('responsibility', 'Responsibility Allowance', null, false, 4)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Deduction types and codes (section 12). Codes are shared on purpose in the client's list; not unique.
-- display_order follows the client's paper payslip order where the line existed there (CLAUDE.md: the ordering
-- conflict is pending a decision, and the order is editable in Lists & Codes). New lines go where they fit best.
-- engine_key links the deductions the engine calculates (and Transfers, which triggers Commission) to settings.
-- ---------------------------------------------------------------------------
insert into deduction_types (engine_key, name, code, kind, display_order) values
  ('pension',             'Pension',                   '2230',    'auto',                10),
  ('disaster',            'Disaster Fund',             '2503-19', 'auto',                20),
  ('community',           'Community Service',         '4101-1',  'auto',                30),
  ('tax',                 'Income Tax',                '4100-1',  'auto',                40),
  ('medical',             'Medical Tax',               '4102-8',  'auto',                50),
  -- TODO(client): code for the Community Development Fee. Is it the same as Community Service (4101-1)?
  ('cdf',                 'Community Development Fee', null,      'auto',                60),
  -- TODO(client): who pays Heating Gas? Auto for Expatriate and Contractor; Government staff may have it as a recurring deduction.
  ('heating_gas',         'Heating Gas',               '4800-16', 'auto_and_recurring',  70),
  (null,                  'Electricity',               '4960-5',  'recurring',           80),
  -- The sheet's custom "Medical" column. Never merge it with Medical Tax.
  (null,                  'Prescription',              '4502-8',  'recurring',           90),
  (null,                  'POSB',                      '2503-19', 'recurring',          100),
  (null,                  'Island Store',              '4800-16', 'recurring',          110),
  (null,                  'Stores',                    '4953-28', 'recurring',          120),
  (null,                  'Stores Fuel',               '4600-28', 'recurring',          130),
  ('transfers',           'Transfers',                 '2502-1',  'recurring',          140),
  -- Added by the engine at transferCommissionBps of the transfer amount. TODO(client): is 3% a fixed rule?
  ('transfer_commission', 'Commission',                '4833-1',  'auto',               150),
  (null,                  'Agriculture',               '4459-10', 'recurring',          160),
  (null,                  'Freight Charges',           '4810-1',  'recurring',          170),
  (null,                  'Internet Charges',          '4550-12', 'recurring',          180),
  (null,                  'FTN Sales',                 '4830-12', 'recurring',          190),
  (null,                  'Accom Tristan House',       '4830-18', 'recurring',          200),
  (null,                  'Gvt Loan Debtors',          '1110',    'recurring',          210)
on conflict (name) do nothing;

-- Pay grades A1 to E11 (band = first letter). Labels only.
insert into pay_grades (band, level)
select b.band, l.level
from unnest(array['A', 'B', 'C', 'D', 'E']) as b(band)
cross join generate_series(1, 11) as l(level)
on conflict (band, level) do nothing;

-- Leave tiers and reasons.
insert into leave_tiers (name, annual_days, display_order) values
  ('New Recruit', 15, 1),
  ('Standard',    21, 2),
  ('HOD',         25, 3)
on conflict (name) do nothing;

-- TODO(client): Paul will send the reason codes.
insert into leave_reasons (name, code, counts_against, display_order) values
  ('Annual leave', null, 'annual', 1),
  ('Sick leave',   null, 'sick',   2)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Settings: the first version, exactly the engine's defaultSettings (packages/payroll-engine/src/settings.ts):
-- three categories, Heating Gas £40, overtime as a fixed amount, leave from the leave tiers, the voucher settings.
-- apps/web/lib/seedSettings.test.ts fails if the two ever differ.
-- ---------------------------------------------------------------------------
insert into settings_versions (effective_from, reason, created_by, settings)
select date '2020-01-01', 'Initial settings', 'Setup', '{
  "categories": {
    "government": {
      "standardHoursPerPeriod": 160,
      "percent": [
        {"code":"tax","label":"Income tax","bps":1300,"enabled":true,"exemptable":true},
        {"code":"pension","label":"Employee pension","bps":750,"enabled":true,"exemptable":false,"employerBps":750},
        {"code":"community","label":"Community service","bps":300,"enabled":true,"exemptable":true},
        {"code":"medical","label":"Medical tax","bps":400,"enabled":true,"exemptable":true}
      ],
      "flat": [
        {"code":"disaster","label":"Disaster fund","amount":200,"enabled":true,"exemptable":true}
      ],
      "voucher": {"basis":"cycle","anchorPayDate":"2026-11-16","cycleLengthDays":28}
    },
    "expatriate": {
      "standardHoursPerPeriod": 173,
      "percent": [
        {"code":"pension","label":"Employee pension","bps":750,"enabled":false,"exemptable":false,"employerBps":750}
      ],
      "flat": [
        {"code":"cdf","label":"Community Development Fee","amount":1250,"enabled":true,"exemptable":false},
        {"code":"heating_gas","label":"Heating Gas","amount":4000,"enabled":true,"exemptable":false}
      ],
      "voucher": {"basis":"month"}
    },
    "contractor": {
      "standardHoursPerPeriod": 173,
      "percent": [
        {"code":"pension","label":"Employee pension","bps":750,"enabled":false,"exemptable":false,"employerBps":750}
      ],
      "flat": [
        {"code":"cdf","label":"Community Development Fee","amount":1250,"enabled":true,"exemptable":false},
        {"code":"heating_gas","label":"Heating Gas","amount":4000,"enabled":true,"exemptable":false}
      ],
      "voucher": {"basis":"month"}
    }
  },
  "overtimeMode": "fixed",
  "overtime": {"weekdayAndSaturdayBps":15000,"sundayAndHolidayBps":20000},
  "proRataBasis": "calendar_days",
  "proRataEarningKeys": ["salary","responsibility"],
  "deductionsApplyToAllEarnings": true,
  "percentBaseEarningKeys": ["salary","responsibility"],
  "transferCommissionBps": 300,
  "netChangeWarningBps": 1000,
  "leave": {"sickDays":25,"yearStart":"12-01","carryForwardCapDays":null,"proRataFirstYear":false},
  "taxYearStartMonth": 12,
  "salaryVoucher": {"yearStart":"12-01","max":{"government":13,"expatriate":12,"contractor":12}}
}'::jsonb
where not exists (select 1 from settings_versions);

-- ---------------------------------------------------------------------------
-- Employees: 24, all FICTIONAL. Seeded with fixed ids (00000000-0000-4000-8000-0000000000NN) so the seed can be re-run.
--  1-7  Telecommunications sample sheet rows 1-7 (pay date 16 Nov 2026). Exact figures; the sheet's "Allow" column is
--       the Responsibility Allowance (TODO(client): confirm the old £49.74 allowance is that one). Do not change them.
--  8    mid-period starter (30 Nov 2026, inside the period 17 Nov to 14 Dec 2026)
--  9-10 Expatriate, 11-12 Contractor (monthly). 13 has no email. 22 is a leaver (4 Dec 2026). 3 is the HOD.
-- Salaries other than 1-7 are invented (fictional), per pay period (4 weeks for Government, a month otherwise).
-- ---------------------------------------------------------------------------
create temporary table seed_people (
  n int, first_name text, last_name text, email text, category text, dept int, grade text, job_title text,
  tier text, start_date date, end_date date, exempt boolean, hours numeric, locked boolean,
  salary bigint, overtime bigint, offloading bigint, responsibility bigint
) on commit drop;

insert into seed_people values
  ( 1, 'Alice',   'Marlow',    'alice.marlow@example.test',    'government', 12, 'A3', 'Telecoms Assistant',      'Standard',    '2016-04-04', null, true,  160, true,   33396,    0,    0,    0),
  ( 2, 'Ben',     'Whitcombe', 'ben.whitcombe@example.test',   'government', 12, 'A2', 'Telecoms Assistant',      'Standard',    '2021-02-15', null, false, 160, true,   27186,    0,    0, 4974),
  ( 3, 'Carol',   'Thorne',    'carol.thorne@example.test',    'government', 12, 'C4', 'Head of Telecommunications', 'HOD',      '2009-01-12', null, false, 160, true,   84318,    0,    0, 4974),
  ( 4, 'David',   'Ashby',     'david.ashby@example.test',     'government', 12, 'B3', 'Telecoms Technician',     'Standard',    '2014-09-01', null, false, 160, true,   45402,    0,    0, 4974),
  ( 5, 'Elena',   'Fairfax',   'elena.fairfax@example.test',   'government', 12, 'B6', 'Telecoms Technician',     'Standard',    '2012-06-18', null, false, 160, false,  54758,    0,    0, 4974),
  ( 6, 'Frank',   'Hollis',    'frank.hollis@example.test',    'government', 12, 'B3', 'Telecoms Technician',     'Standard',    '2018-11-05', null, false, 160, true,   45402,    0,    0, 4974),
  ( 7, 'Grace',   'Penhallow', 'grace.penhallow@example.test', 'government', 12, 'A1', 'Telecoms Assistant',      'New Recruit', '2022-07-11', null, false, 160, true,   24978,    0,    0, 4974),
  ( 8, 'Harriet', 'Starling',  'harriet.starling@example.test','government',  1, 'B2', 'Finance Clerk',           'New Recruit', '2026-11-30', null, false, 150, false,  31200,    0,    0,    0),
  ( 9, 'Isaac',   'Brandt',    'isaac.brandt@example.test',    'expatriate',  8, 'E9', 'Medical Officer',         'Standard',    '2026-01-05', null, false, 173, true,  350000,    0,    0,    0),
  (10, 'Joanna',  'Kessler',   'joanna.kessler@example.test',  'expatriate',  9, 'E5', 'Visiting Teacher',        'Standard',    '2026-03-02', null, false, 173, true,  280000,    0,    0,    0),
  (11, 'Owen',    'Barker',    'owen.barker@example.test',     'contractor',  4, 'D8', 'Marine Engineer',         'Standard',    '2025-09-01', null, false, 173, true,  310000,    0,    0,    0),
  (12, 'Priya',   'Nolan',     'priya.nolan@example.test',     'contractor',  5, 'D5', 'Electrical Contractor',   'Standard',    '2026-05-18', null, false, null, false, 265000,   0,    0,    0),
  (13, 'Martin',  'Hale',      null,                           'government',  2, 'A4', 'Postal Clerk',            'Standard',    '2011-03-07', null, false, 140, true,   30500,    0,    0,    0),
  (14, 'Callum',  'Reeve',     'callum.reeve@example.test',    'government',  3, 'A2', 'Labourer',                'New Recruit', '2024-02-12', null, false, 160, false,  28800, 4500, 3000,    0),
  (15, 'Nadia',   'Frost',     'nadia.frost@example.test',     'government',  3, 'B4', 'Plant Operator',          'Standard',    '2015-08-24', null, false, 160, true,   36200,    0, 3000,    0),
  (16, 'Simon',   'Ellery',    'simon.ellery@example.test',    'government',  6, 'C2', 'Fisheries Officer',       'Standard',    '2010-04-19', null, false, 160, true,   52000,    0,    0, 4974),
  (17, 'Ruth',    'Calder',    'ruth.calder@example.test',     'government',  7, 'B5', 'Conservation Officer',    'Standard',    '2017-01-09', null, false, 150, true,   41000,    0,    0,    0),
  (18, 'Tessa',   'Vaughan',   'tessa.vaughan@example.test',   'government',  8, 'C3', 'Nurse',                   'Standard',    '2013-10-14', null, false, 160, false,  48800, 6000,    0,    0),
  (19, 'Leo',     'Pritchard', 'leo.pritchard@example.test',   'government',  9, 'A5', 'Teaching Assistant',      'New Recruit', '2023-09-04', null, false, 120, true,   32000,    0,    0,    0),
  (20, 'Gareth',  'Lyle',      'gareth.lyle@example.test',     'government', 11, 'B6', 'Police Officer',          'Standard',    '2008-06-02', null, false, 160, false,  43500, 3500,    0,    0),
  (21, 'Maya',    'Linden',    'maya.linden@example.test',     'government', 13, 'C5', 'Project Officer',         'Standard',    '2019-05-13', null, false, 160, true,   56000,    0,    0,    0),
  (22, 'Victor',  'Dunmore',   'victor.dunmore@example.test',  'government', 16, 'A3', 'Store Assistant',         'Standard',    '2012-02-20', '2026-12-04', false, 160, true, 29800, 0, 1500,    0),
  (23, 'Rosa',    'Kemble',    'rosa.kemble@example.test',     'government', 18, 'A2', 'Housekeeper',             'Standard',    '2016-07-25', null, false, 140, true,   27600,    0,    0,    0),
  (24, 'Amy',     'Holt',      'amy.holt@example.test',        'government', 29, 'A1', 'Creche Worker',           'New Recruit', '2025-04-07', null, false, 120, true,   26000,    0,    0,    0);

insert into employees
  (id, first_name, last_name, personal_email, category, department_id, pay_grade_id, job_title, leave_tier_id,
   start_date, end_date, exempt_from_tax_community_medical, working_hours_per_period, hours_locked)
select ('00000000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid,
       p.first_name, p.last_name, p.email, p.category,
       (select id from departments where number = p.dept),
       (select id from pay_grades where code = p.grade),
       p.job_title,
       (select id from leave_tiers where name = p.tier),
       p.start_date, p.end_date, p.exempt, p.hours, p.locked
from seed_people p
on conflict (id) do nothing;

-- Standing earnings. Only amounts above zero are stored; a missing row means £0.00.
insert into employee_earnings (employee_id, earning_type_id, amount)
select ('00000000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid, t.id, e.amount
from seed_people p
cross join lateral (values ('salary', p.salary), ('overtime', p.overtime),
                           ('offloading', p.offloading), ('responsibility', p.responsibility)) as e(engine_key, amount)
join earning_types t on t.engine_key = e.engine_key
where e.amount > 0
on conflict (employee_id, earning_type_id) do nothing;

-- Recurring deductions (pence per pay period). Rows 1-7 are the sample sheet; Commission on Transfers is added by the engine.
insert into recurring_deductions (employee_id, deduction_type_id, amount, start_date, end_date)
select ('00000000-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid, t.id, v.amount, v.start_date::date, v.end_date::date
from (values
  ( 1, 'POSB',              1000, null, null),
  ( 1, 'Transfers',         2000, null, null),
  ( 2, 'POSB',              4000, null, null),
  ( 2, 'Freight Charges',   5000, null, null),
  ( 3, 'Electricity',       6816, null, null),
  ( 3, 'Prescription',       500, null, null),
  ( 3, 'Internet Charges',  1800, null, null),
  ( 4, 'Prescription',      2000, null, null),
  ( 4, 'POSB',             15378, null, null),
  ( 4, 'Stores',            4000, null, null),
  ( 4, 'Transfers',         1000, null, null),
  ( 4, 'Internet Charges',   800, null, null),
  ( 5, 'Prescription',       500, null, null),
  ( 5, 'POSB',             11000, null, null),
  ( 5, 'Stores',            3000, null, null),
  ( 5, 'Transfers',         5000, null, null),
  ( 5, 'Agriculture',       3000, null, null),
  ( 5, 'Freight Charges',  10000, null, null),
  ( 6, 'Prescription',       500, null, null),
  ( 6, 'POSB',              5000, null, null),
  ( 6, 'Island Store',      1500, null, null),
  ( 6, 'Internet Charges',   800, null, null),
  ( 7, 'Electricity',       1424, null, null),
  ( 7, 'Prescription',       500, null, null),
  ( 7, 'POSB',              5000, null, null),
  ( 7, 'Island Store',      1000, null, null),
  ( 8, 'POSB',              2000, '2026-11-30', null),
  ( 9, 'Accom Tristan House', 25000, null, null),
  ( 9, 'Freight Charges',   6000, null, null),
  (10, 'Accom Tristan House', 25000, null, null),
  (10, 'Internet Charges',  1800, null, null),
  (11, 'Gvt Loan Debtors', 15000, null, '2027-03-31'),
  (12, 'Stores Fuel',       4200, null, null),
  (12, 'Electricity',       2600, null, null),
  (13, 'Electricity',       3100, null, null),
  (13, 'POSB',              2500, null, null),
  (14, 'Island Store',      4000, null, null),
  (14, 'Stores',            2500, null, null),
  (14, 'Transfers',         3000, null, null),
  (15, 'Gvt Loan Debtors', 10000, '2026-06-01', '2027-05-31'),
  (15, 'Stores Fuel',       1800, null, null),
  (16, 'FTN Sales',         3500, null, null),
  (16, 'Electricity',       4200, null, null),
  (17, 'POSB',              5000, null, null),
  (17, 'Agriculture',       2000, null, null),
  (18, 'Prescription',       500, null, null),
  (18, 'Heating Gas',       4000, null, null),
  (19, 'Internet Charges',   800, null, null),
  (19, 'Island Store',      2200, null, null),
  (20, 'Electricity',       3800, null, null),
  (20, 'Freight Charges',   7500, null, null),
  (21, 'POSB',             10000, null, null),
  (21, 'Transfers',        10000, null, null),
  (22, 'Island Store',      6000, null, null),
  (23, 'Prescription',       500, null, null),
  (23, 'POSB',              1500, null, null),
  (24, 'Agriculture',       1500, null, null),
  (24, 'Electricity',       1900, '2027-01-01', null)
) as v(n, type_name, amount, start_date, end_date)
join deduction_types t on t.name = v.type_name
where not exists (
  select 1 from recurring_deductions r
  where r.employee_id = ('00000000-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid and r.deduction_type_id = t.id
);

-- Leave balances: days carried into the leave year that started 1 Dec 2025, and Leave in Lieu (days, admin-entered).
insert into leave_balances (employee_id, carried_forward_days, carried_into_year, leave_in_lieu_days)
select ('00000000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid,
       case when p.start_date >= '2025-12-01' then 0 else (array[0, 2, 4.5, 6, 3, 10, 1, 0])[1 + p.n % 8] end,
       date '2025-12-01',
       case when p.n in (3, 14, 20) then 2 when p.n = 16 then 1.5 else 0 end
from seed_people p
on conflict (employee_id) do nothing;

-- Leave taken in the current leave year (entered by an administrator).
insert into leave_taken (employee_id, leave_reason_id, taken_on, days, note, entered_by)
select ('00000000-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid, r.id, v.taken_on::date, v.days, v.note, 'Administrator (demo)'
from (values
  ( 2, 'Annual leave', '2026-03-09',  5.0, null),
  ( 3, 'Sick leave',   '2026-02-02',  2.0, null),
  ( 3, 'Annual leave', '2026-07-13', 10.0, 'Summer leave'),
  ( 5, 'Annual leave', '2026-10-05',  3.0, null),
  (13, 'Sick leave',   '2026-09-14',  1.0, null),
  (16, 'Annual leave', '2026-08-17',  2.5, 'Half day on the 19th'),
  (20, 'Annual leave', '2026-05-11',  4.0, null)
) as v(n, reason, taken_on, days, note)
join leave_reasons r on r.name = v.reason
where not exists (
  select 1 from leave_taken t
  where t.employee_id = ('00000000-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid
    and t.taken_on = v.taken_on::date and t.leave_reason_id = r.id
);
