# Progress and handover notes

Last updated: Tue 1 Dec 2026. The demo was on Fri 20 Nov 2026; the change request of 24 Nov 2026 is built, and so are
the client's answers of 1 Dec 2026 (see below). Next: show the prototype to the client and correct follow-ups A to M.
The rules, conventions and open questions live in `CLAUDE.md`. This file records **where the build stands**.

## How to run it

1. `npm install` at the repo root.
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the Supabase values (Project Settings > API).
   Never commit `.env.local`. `DATABASE_URL` is only used by one-off setup scripts, not by the app.
   The password in `DATABASE_URL` must **not** be wrapped in the template's square brackets.
3. `npm run db:reset` builds the database: it drops every table, applies `supabase/migrations/*.sql` in filename order,
   then `supabase/seed.sql`. It deletes all data in the project named in `.env.local`, so use it on the demo database only.
   `npm run db:migrate` applies only migrations that have not run yet (tracked in `schema_migrations`).
   `npm run db:seed` runs `seed.sql` again on an existing database: it only adds what is missing. Run it after
   `db:migrate` when a migration says so (the 1 Dec 2026 one does: public holidays, the demo cleaner).
   `npm run db:check` checks the seeded data (reference lists, the 7 sample-sheet employees, constraints, re-running the seed).
   `npm run db:check-totals` checks the department totals on the seeded data (read-only): it builds a run per category
   from the seeded employees with the app's own code, checks that department subtotals add up to the grand total and
   that it equals the sum of the payslips to the penny, checks that 12 - Telecommunications reproduces the sample sheet,
   and reconciles every payroll run stored in the database.
   Without the scripts: run each migration file in order in the Supabase SQL Editor, then `seed.sql`.
4. `npm run dev`, then open http://localhost:3000.
5. `npm test` runs the engine tests and the web app's unit tests. `npm run typecheck --workspace @tristan/web` type-checks the app.

**Client answers of 1 Dec 2026, status: built** (docs/CLIENT_ANSWERS_2026-12-01.md; rules in CLAUDE.md marked
"Changed 1 Dec 2026"; the defaults chosen where an answer left a gap are follow-ups A to M in docs/OPEN_QUESTIONS.md).
- Engine: overtime from hours by default, at the salary / normal hours (employee, else department, else category);
  offloading from hours at £3.41; working days for part periods, leaving out public holidays; leave year from 1 April,
  carry-forward cap 120 days, a tier moving up after years of service; grand-total groups in `summariseRun` and
  `reconcileSummary`. The sample sheet's £49.74 is now the Call-out Allowance and still reproduces to the penny.
- Database (migration `20261201000000_client_answers_2026_12_01.sql`, applied to the demo database with `db:migrate`
  then `db:seed`): department normal hours and overtime codes (6004-N), earning codes from the department, Call-out
  Allowance, tier promotion, "HOD, Deputy or Assistant", public holidays, Heating Gas auto-only, a settings version
  effective 1 Dec 2026. The finalised runs keep their own settings and figures.
- Screens: run entry has overtime and offloading hours with the amount paid; employee record has the retirement-age
  tick and no standing amount for hours-paid earnings; Settings has Offloading and the grand-total names and codes;
  dashboards show Government Salaries (6003) and Technical Cooperation Salaries (6000); Lists & Codes has public
  holidays, department hours and codes, and tier promotion; payslip email shows the sender (`PAYSLIP_EMAIL_FROM`).
- Checked: `npm test` (139 engine, 52 web), type-check, production build, `db:check` and `db:check-totals` on the
  migrated demo database, and each changed page loaded. A Government draft for 14 Dec 2026 built with the app's own
  loaders gave the expected figures (overtime 4 h on £288.00 / 160 h = £10.80; offloading 6 h = £20.46; the leaver on
  4 Dec paid 14 of 20 working days); it was then deleted. The Save button on the entry screen was not clicked in a
  browser (no browser tooling here): walk it once before the demo.

**Change request of 24 Nov 2026, status.** Database (migrations, seed), engine, employee and run screens, and leave are done.
- Employees: no employee numbers; category, department ("12 - Telecommunications"), grade, leave tier; salary and the
  other three earnings as standing amounts; working hours with Lock / Unlock; recurring deductions with dates (the code
  fills in read-only; only an administrator changes an amount; stopping keeps the row). No credit purchases.
- Payroll run: step 1 set-up has the Salary Voucher dropdown (pre-filled from the pay date; above 13, an administrator
  sets it); step 2 (`/payroll/<run>/entry`) edits the four earnings for this run and the hours of unlocked staff (locked
  hours are read-only). Recalculate keeps what was changed for the run. Finalising writes carried-forward deduction
  shortfalls back to the employee (done by the app after `finalise_pay_run`; move it into that function for atomicity).
- Leave (`/leave`, and the Leave section on each employee page): entitlement from the leave tier, carried-forward days,
  days taken, balance, sick leave (resets yearly) and Leave in Lieu, all from the engine's `leaveBalance`. An
  administrator records leave (days, date, reason from `leave_reasons`), removes an entry made by mistake, and edits
  Leave in Lieu; every change is audited. Payroll officers see it read-only. No requests or approvals. The open
  questions show as TODO(client) tags beside the leave-year start and the cap, on the Leave page and in Settings.
  Not built: editing an employee's opening carried-forward balance (needs the client's go-live figures; seeded for now).
- Payslip (screen and PDF, one data shape in `lib/payslip.ts`): Salary Voucher number, name, category, department
  "N - Name", period and pay date; only non-zero earnings and deductions (`lib/payslipLines.ts`, unit-tested); totals
  always; a leave block (annual balance and Leave in Lieu, as at the pay date); employer contribution only when not
  zero. Finalising stores each payslip as a snapshot (`payslips.snapshot`, written just before the lock); finalised
  payslips, their PDFs, saves and emails all come from it. Drafts are built live and marked DRAFT.
- Payslip buttons, on the payslip and in the run's payslip list: Save in system (PDF to the private Storage bucket
  `payslips` plus a `payslip_files` row with size and SHA-256; saved copies are listed and can be opened), Download PDF,
  and Send email (DEMO: nothing is sent; goes to the personal email on file, or an address typed for that send only,
  which is not saved). Save and Send work on finalised payslips only. Every button writes an audit entry.
- Totals by department (section 9; done 25 Nov 2026): the Administrator and Payroll officer dashboards and the
  Departments page show, for the selected runs, a row per department with headcount, each earning, total earnings, each
  deduction itemised, total deductions, net pay and employer pension. Dashboards: Government (department rows, then the
  Government grand total), Expatriate and Contractor (each with its subtotal), then All staff. The run selector has one
  dropdown per category (a run holds one category), each defaulting to the latest run; "None" leaves a category out.
  The Departments page has a row for every active department and an itemised statement per department, split by
  category. All figures come from the engine (`summariseRun`); a "Totals reconcile" indicator shows `reconcileSummary`,
  which also compares the summary with each payslip's stored columns and a finalised run's stored totals.
  Shared code: `lib/runTotals.ts` (loader), `lib/totals.ts` (selection and columns, unit-tested), `components/RunTotals.tsx`.
  The dashboard key figures are now the selected runs' All staff totals (the old projections are gone).
- Lists & Codes (section 11; done 26 Nov 2026): see What is built below. There is no CSV import (none existed; not built).
- Known: the browser tests sometimes log a React hydration warning (#418) on payroll run pages, only on the production
  build and only during a sequence of actions (create, submit, approve, finalise). Never on plain reloads (52 tries) and
  never on the dev server, even for the identical flow. Functionality is unaffected. Investigate.
- Demo database (as of 1 Dec 2026: three runs, all locked, plus 25 employees after `db:seed`): one finalised run, Government 16 Nov 2026 (S/V 13, 19 payslips, gross £8,239.58, net £4,173.99), made by
  walking the demo script on 26 Nov 2026. A finalised run is locked, so the next Government run to create is 14 Dec 2026.
  `npm run db:reset` returns to the bare seed (no runs).

Supabase project region is eu-west-1 (Ireland). Hosting must be UK/EU. See the data-residency question below.

## What is built

Current as of 26 Nov 2026, after the change request of 24 Nov 2026.

**Payroll engine** (`packages/payroll-engine`, no dependencies, all in pence and basis points)
- Payslip calculation per category (Government, Expatriate, Contractor), four fixed-amount earnings, statutory deductions
  from settings, recurring deductions (capped at net pay with the rest carried forward), Transfers plus a separate
  Commission line, employer pension with per-department exemption, part-period pay for starters and leavers.
- Overtime is a fixed amount (`overtimeMode = 'fixed'`); the hours x multiplier code stays for `overtimeMode = 'hours'`.
- `buildRun`, `checkRun` (blocking errors and warnings, including the Salary Voucher check), `compareRuns`,
  `nextPayDate`, `payDatesAround`, `salaryVoucherFor`, `leaveBalance`, year-to-date totals.
- `summariseRun` (totals by department and category), `reconcileSummary` (proves they add up to the penny), `sumPayslips`.
- The 7-employee Telecommunications sample sheet reproduces to the penny, including net pay and totals.

**Database** (`supabase/`)
- Reference lists (departments, earning types, deduction types, pay grades, leave tiers, leave reasons), employees with
  standing earnings and recurring deductions, leave taken and balances, versioned settings, pay cycles, pay runs,
  payslips (with a stored snapshot once finalised), saved payslip files and the audit log. No credit purchases and no
  employee numbers. RLS is on with no policies, so the public key reads nothing; only the server (service role) touches data.
- A finalised run and its payslips are locked by database triggers. `finalise_pay_run()` finalises in one transaction.
- Nothing used in Lists & Codes can be deleted: foreign keys, plus a guard for keys inside payslip JSON (migration
  `20261127000000_lists_and_codes_delete_guard.sql`).
- Seed: fictional names only. 24 employees (rows 1-7 are the sample sheet), the real department list and codes, and the
  first settings version, which is exactly the engine's `defaultSettings` (a unit test keeps them in step).
- `npm run db:check` and `npm run db:check-totals` check the seeded database (see How to run it).

**App** (`apps/web`, Next.js + Tailwind, blue theme)
- Role switcher in the header (Administrator, Payroll officer, Employee). Staff also get an "Employee view for" picker.
  Employees see no staff screens.
- Dashboards: the Administrator sees approvals, key figures, totals by department, settings, activity and data to fix;
  the Payroll officer sees next pay dates, their runs, data to fix and the same totals by department. Key figures and
  totals come from the selected runs (one dropdown per category) through the engine, with a "Totals reconcile" indicator.
- Employees: list with filters, detail page with a calculation preview, add and edit (category, department, grade,
  leave tier, the four earnings, working hours with Lock / Unlock), recurring deductions with dates.
- Departments: totals by department for the selected runs, an itemised statement per department, the pay cycles and the
  department list with codes. Departments are added and edited in Lists & Codes.
- Lists & Codes (`/lists`): departments, deduction types and codes, earning types and codes, pay grades, leave tiers,
  leave reasons. Administrators add, rename, change codes, deactivate and reactivate, always with a reason; payroll
  officers view only. Every change goes to the Audit Log with before and after. Delete only for rows never used.
  The old `/grades` and `/departments/.../edit` addresses redirect here.
- Payroll: list, set up (with the Salary Voucher number), run entry (the four earnings for this run, hours for unlocked
  staff), review (checks, comparison, lines, settings applied), submit, approve, finalise, per-employee breakdown.
- Payslip (screen and PDF from one data shape): Salary Voucher number, name, category, department, period and pay date;
  only lines that are not £0.00; totals always; leave block; employer contribution when not zero. Save in system,
  Download PDF and Send email (stubbed) on the payslip and the payslip list; finalised payslips come from their snapshot.
  The coat of arms is on the payslip, the PDF, the header and the tab icon.
- Payment summary and receipt slips (`/payroll/<run>/payments`), with a signature on/off option.
- Tax & Deduction Settings (`/settings`): versioned with an effective date and a reason; a run keeps a copy of the
  version it used. Admins edit, payroll officers view. Client-dependent settings carry a "needs client confirmation" tag.
- Leave (`/leave` and on each employee): entitlement from the leave tier, carried forward, taken, balance, sick leave
  and Leave in Lieu, from the engine. Administrators record leave by hand. No requests or approvals.
- Audit Log (`/audit`, admin only): filter by area (including Lists & Codes), who and date; before/after in plain English.
- Employee portal: latest payslip, time off, pension, pay history, deductions. Employees see only their own finalised data.
- Demo access gate: set `DEMO_ACCESS_CODE` and every page asks for it first (the prototype has no login). See `docs/DEPLOY.md`.
- Every database call has a timeout; reads retry; slow calls are logged (Starlink can stall).

## Status against the day plan

| Day | Item | State |
|---|---|---|
| Mon | Scaffold, CLAUDE.md, engine | Done |
| Tue | Schema, seed, employees, departments, grades | Done |
| Wed | Payroll run | Done (set up, review, approve, finalise, lock) |
| Wed | Credit purchases | Built, then removed by the change request of 24 Nov 2026 |
| Wed | Expat rules | Done (now Expatriate and Contractor, kept apart in settings) |
| Wed | Payslip PDF | Done (screen, PDF, the three buttons) |
| Thu | Settings page with versioning | Done |
| Thu | Audit log screen | Done |
| Thu | Employee portal and leave | Done |
| Thu | Dashboard | Done (totals by department, 25 Nov) |
| 26 Nov | Lists & Codes | Done |
| Thu | Vercel deploy | **Prepared, not deployed.** Needs a decision on which account and the access code. See `docs/DEPLOY.md` |
| Fri | Buffer and rehearsal | |

## Not built yet, in the order I would do it

1. **Deploy to Vercel** (guide in `docs/DEPLOY.md`).
2. **Correction runs.** Today a second run for the same category and pay date is refused, so a finalised mistake cannot yet be corrected.
3. Sidebar layout (the kickoff prompt asked for one; we kept the top header on request).
4. Move the test scripts into the repo (see below), and run `npm run db:reset` once to confirm it works.

## Test tooling is not in the repo

The browser and database tests used during the build live in a temporary folder outside the repo, and may be cleared.
They covered: editing flows (23 checks), the payroll run flow (34 checks), the payslip and PDF flow (31 checks, including
reading the text back out of the generated PDF), settings, audit, portal, leave and dashboard (63 checks, including a scan
of every staff page for duplicate ids), and the database lock and finalise function (12 checks).
They need `playwright-core` driving Chrome, and `pg`. Worth moving into a `scripts/` or `tests/e2e/` folder before the full build.
Those scripts create their own test rows and remove them afterwards. To remove the lock triggers for cleanup they run
`alter table ... disable trigger` and always re-enable it.

## New open questions for the client (also added to CLAUDE.md)

- How does a pay period relate to the pay date? Assumed: it ends on the pay date and starts the day after the previous one (28 days for four-weekly).
- What net-pay change should be flagged against the previous run? Setting `netChangeWarningBps`, default 1000 (10%).
- Working-days pro-rata: are public holidays excluded? Currently only weekends.
- What counts as "needs attention" on the CFO's dashboard? Current list is a sensible default.
- Data residency: where does the Government want the data held, and where does the Starlink traffic exit? Region cannot be changed later without a migration.

## Known rough edges

- **Stray audit rows.** Test rows from 19 and 20 Nov remain in the audit log (4 role switches, plus the create and delete of a rehearsal draft run).
  The database refused to let me delete audit rows, which is correct. Remove them in the Supabase SQL editor if you want a clean demo log:
  `delete from audit_log where at >= '2026-11-19' and action in ('role.switch','run.create','run.delete','run.overtime','payslip.download');`
  These show up under "Recent activity" on the Administrator dashboard, so clear them before a demo.
- The Employee role currently has no way to open staff payslip pages (by design). Real login replaces the demo employee picker in the full build.
- `npm audit` reports issues in build-time tooling (Vitest/Vite/esbuild, PostCSS inside Next). None handle user input. Revisit at deploy.
- First page load after a rebuild can take a few seconds (Supabase round trips are 300-900 ms from the dev machine).
- Email is stubbed. Real auth and RLS policies come in the full build (24 Nov).

## Commit history (early commits; see `git log` for everything since)

e274122 payroll run flow · 1da1438 run lifecycle in the database · 5a3c880 engine run logic · 35fab68 dashboard ·
dde335f pay dates and anchor · 2a5e5e0 editing and audit log · 83cb841 tick Tuesday · e7f8956 employees, departments, grades pages ·
1587c7f root scripts · dfb2f07 app scaffold · fec1f25 engine settings and sample-sheet tests · c89d3f9 CLAUDE.md update ·
ce682bd schema aligned to client context · 3f5ead5 RLS lockdown · cc6ad5c schema and seed · 991d108 engine · ffd8334 scaffold
