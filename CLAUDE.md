Tristan da Cunha Government Payroll (prototype)

Client: Government of Tristan da Cunha (Paul). Built by Datagrove Tech. Phase: prototype for the demo on Fri 20 Nov 2026. Keep the code simple. A Government IT person should be able to maintain it later.

Stack
Next.js (App Router) + TypeScript + Tailwind, in apps/web
Supabase (Postgres, Storage). For the prototype there is no real auth; a role switcher (admin, payroll officer, employee) is used instead. Real auth and RLS come in the full build.
Payroll engine: packages/payroll-engine. Pure TypeScript with no database, UI or network code and zero runtime dependencies. Fully unit-tested with Vitest.
Payslip PDFs: @react-pdf/renderer.
npm workspaces. Run all tests with npm test.
Hard conventions
Money is integer pence (number holding whole pence). Never floats for money. Convert to pounds only for display.
Rates are basis points (13% = 1300, 7.5% = 750). No float rates.
Each percentage deduction is calculated separately on total pay and rounded to the nearest penny, half-up (money.ts).
Never invent a payroll rule. If something is unclear, make it a setting, choose a safe default, and leave // TODO(client): <question> in the code. Also add it to the list below.
All business rules are editable settings (PayrollSettings), never hard-coded in UI or DB code.
Reference lists (departments, earning types, deduction types and their codes, pay grades, leave tiers, leave reasons) are seed data in lookup tables, managed by the administrator in Lists & Codes. Never hard-code them in screens or engine code.
The "Prototype, demo data" banner and payslip footer were removed on 20 Nov 2026 at the request of Datagrove Tech. Seed data still uses fictional names only, so take care when showing this to anyone who might mistake it for live data.
Small steps, one commit per step, clear messages.
UI: clean and professional, blue primary colour.
Confidentiality: the repo stays private. Never commit the client's real spreadsheets, payslips or employee data. Use only the anonymised sample figures below, with fictional names. The client's reference data (department list, codes, grades, leave tiers) is configuration, not employee data, and may be seeded. The client's spreadsheet files themselves are never committed.
Business rules (from client)
The change request of 24 Nov 2026 is saved verbatim in docs/CHANGE_REQUEST_2026-11-24.md. Rules marked "Changed 24 Nov 2026" replace earlier ones. Items marked "CONFLICT, pending decision" are not yet in force: the earlier rule stands until Datagrove decides.
The client answered most open questions on 1 Dec 2026, saved verbatim in docs/CLIENT_ANSWERS_2026-12-01.md. docs/OPEN_QUESTIONS.md records how each answer was read, plus follow-up questions A to K. Not yet built: until each answer is implemented, the rules below (and their TODO(client) markers) describe what the code does now. Answers in short: leave year 1 Apr to 31 Mar; carry-forward cap 120 days; New Recruit moves to Standard after 5 years; deputies and assistants get 25 days; Heating Gas for Expatriate and Contractor only; no pension for Expatriate and Contractor; overtime by hours (1.5x, or 2x on Sundays and public holidays), normal hours per department (138 / 120 / 160, cleaners 24 to 82); Offloading £3.41 an hour, code 6005-1; £49.74 is a call-out allowance; staff past retirement age pay pension only; Responsibility uses 6003-N, Overtime 6004-N; 6800-1 Cleaners, 6000-13 Technical Cooperation, 6000-15 Expat Child Safeguarding; pro-rata by working days excluding public holidays; YTD wanted; grand totals split into Government Salaries (6003) and Technical Cooperation Salaries (6000); sender finance@tdc-gov.com; leave reasons have no codes; grades are labels only; recurring deductions above net pay: keep the cap.
Currency GBP. Tax year runs December to November. Records kept 7 years.
Three workforce categories: Government, Expatriate, Contractor. (Fish Factory was in the proposal but was removed on the client call. Ignore it.) Changed 24 Nov 2026: was two (Government, and Expats and Contractors).
Government staff are paid every 4 weeks. Expatriate and Contractor staff are paid monthly, around the 20th.
Government (standard), on total pay: income tax 13%, employee pension 7.5% (employer also 7.5%), community service 3%, medical tax 4%, plus a flat £2.00 disaster fund. Then recurring per-employee deductions (see Deductions and codes below).
Tax is flat and not cumulative. The client says tax is "calculated on each earning" at 13%: each pay period stands alone, with no bands, tax codes or personal allowances. The proposal's "PAYE Settings" screen must still let an admin edit the rate (see Admin settings below).
Expatriate and Contractor: no income tax, no medical tax, £12.50 Community Development Fee, £40.00 heating gas. Pension is a setting, default off (unknown). The rule set is kept per category in settings so Expatriate and Contractor can differ later. Changed 24 Nov 2026: heating gas was £20.00.
Earnings are four fixed-amount elements, each a £ amount typed per employee: Salary, Overtime Allowance, Offloading Allowance, Responsibility Allowance. The employee's standing amount pre-fills each run and can be edited per run. They are earning_types rows (name, display order, code, active). The old fixed "Allowance" (£49.74 per 4-week period in the sample data) maps to Responsibility Allowance in the test fixtures (TODO(client)). Starters and leavers are paid by days worked. Changed 24 Nov 2026: was salary plus one fixed allowance.
Overtime is a fixed amount: setting overtimeMode, default 'fixed'. Hours may be recorded for information but do not change pay. The multiplier code stays for overtimeMode = 'hours': 1.5x on weekdays and Saturdays, 2x on Sundays and public holidays. Changed 24 Nov 2026: overtime used to be hours x multiplier.
Credit purchases are removed completely: tab, table, screen, engine logic, seed data and tests. Island Store, Stores and similar purchases are ordinary recurring deductions taken every run. Changed 24 Nov 2026: the outstanding credit balance used to be deducted from the next salary.
Employee numbers are removed everywhere (screens, payslip PDF, seed data). Each employee keeps an internal uuid. The payslip shows the run's Salary Voucher number instead. Changed 24 Nov 2026.
Pay grades are levels A1 to E11 in bands A to E (band = first letter). A grade is a label only and does not set the salary (TODO(client)).
Leave tiers are an admin-editable lookup, chosen by hand per employee: New Recruit 15 days, Standard 21 days, HOD 25 days. Unused annual leave carries into the next leave year, with no cap for now. Sick leave is 25 days a year, resets each year and never accumulates. Changed 24 Nov 2026: was 15 days (21 after 5 years, automatic), or 25 for heads of department, deputies and assistants.
Payslips hide every earning and deduction line that is £0.00, statutory lines included. Totals always show. Changed 24 Nov 2026: statutory lines used to show even at £0.00 (setting payslipShowAllLines is retired).
Departments, earnings and deductions carry accounting codes (section 12 of the change request). Changed 24 Nov 2026: placeholder department codes are gone; the real numbered department list is seeded.
Added by the change request of 24 Nov 2026
Salary Voucher number (S/V): the pay period number, 1 to 13 for Government and 1 to 12 for Expatriate and Contractor (decided 27 Nov 2026 by Datagrove; the maximum per category is setting salaryVoucher.max). It belongs to the payroll run and is printed on every payslip in that run. Dropdown 1 to the category's maximum: the payroll officer picks it at run set-up, and the administrator can edit it (a finalised run stays immutable). Government default: pay dates repeat every 28 days from the anchor 16 Nov 2026, and the number is the pay date's position in its December to November tax year (15 Dec 2025 = 1, 16 Nov 2026 = 13, 14 Dec 2026 = 1). The anchor and the 28-day length are settings, not code. If the computed number is above 13, a blocking pre-run check asks the administrator to set it by hand; never crash. Expatriate and Contractor default: month position in the tax year (Dec = 1 to Nov = 12), editable. See the S/V open question below: the sample sheet disagrees.
Employee record: name; category; department (dropdown shown as "1 - Administration & Finance"); pay grade (showing the band); salary (pence); leave tier; start and end dates; optional personal email; working hours per period with a lock; standing amounts for the four earnings; recurring deductions.
Working hours: each employee has working_hours_per_period and hours_locked. Locked: the value pre-fills every run and cannot be changed during run entry. Unlocked: the payroll officer enters hours each run. Administrator and payroll officer can both lock and unlock. Hours do not change pay while overtimeMode = 'fixed'.
Deductions and codes: deduction_types rows (name, code, kind auto or recurring, display order, active). The user picks the name and the code fills in. Only the administrator can change a code, in Lists & Codes, and every code change is audited. Codes are not unique (2503-19 and 4800-16 are each shared by two deductions); do not enforce uniqueness.
Recurring deductions: the picker on the employee lists only recurring kinds. Each row has a type, an amount and an optional start and end date, and is taken every payroll run automatically. This is how month-end purchases work now. The administrator can edit the amount at any time. If recurring deductions exceed net pay, cap at net pay and carry the rest forward (TODO(client)).
Transfers and Commission are two separate lines. The user enters the transfer amount; the Commission line (code 4833-1) is added automatically at transferCommissionBps (default 300).
Heating Gas is a flat £40 (4000 pence), auto-applied to Expatriate and Contractor only for now. Government staff can have it as a recurring deduction (TODO(client)).
Community Development Fee is its own deduction row with no code until the client answers (TODO(client)).
Deduction names: Prescription (the old custom "Medical"; never merge it with the 4% medical tax), Internet Charges (was Internet Rental), Freight Charges (was Freight), Stores (was PWD Stores), FTN Sales (the sheet's "FTN" column). Misc is removed. CONFLICT, pending decision: this changes the client's payslip line order in the Sample data notes below (which still lists Misc and the old names), and the change request's section 12 lists the deductions in a different order. Which order does the payslip follow?
Leave entry: administrators enter leave taken by hand (days, date, reason). No requests, approvals or calendars (Premium, out of scope). Reasons are the admin-editable lookup leave_reasons, seeded "Annual leave" and "Sick leave" with an empty code. Leave year start is setting leaveYearStart, default 1 December. Leave in Lieu is a number of days the administrator enters on the leave balance, with no pay effect. Leave arithmetic is a pure engine function, leaveBalance(...), with tests.
Payslip: header shows the Salary Voucher number (no employee number), name, category, department as "N - Name", pay period and pay date. Employer pension shows as an "employer contribution" line only when it is not zero. A leave block always shows accumulated annual leave days and Leave in Lieu. Three buttons on the payslip view and the payslip list: Save in system (PDF to Supabase Storage with a payslip_files row, audited), Download PDF, and Send email (PDF attachment to the personal email on file; if there is none, the payroll officer may type an address for that send only; stubbed until a provider is chosen; audited). A finalised run is immutable and the buttons act on its stored snapshot.
Totals by department (very critical: the Government budget is departmental, each department pays its own salaries). The department page shows, for a selected payroll run (default the latest): headcount, the total of each earning element, each deduction type itemised, total earnings, total deductions, net pay and employer pension. Period: per payroll run for now. All sums come from one engine function, summariseRun(lines), returning byDepartment, byCategory and grand; the UI never adds up numbers itself. Tests prove department subtotals add up to the grand total, and the grand total equals the sum of all payslips, to the penny. Budget versus actual is out of scope.
Dashboards (decided 25 Nov 2026 by Datagrove: follow the change request): both the Administrator and the Payroll officer dashboards show the Government grand total plus a subtotal row per department, then Expatriate and Contractor sections with their own subtotals, then one "All staff" grand total, all itemised. The Payroll officer also keeps next pay dates, their runs and data to fix. A run belongs to one category, so the run selector is one dropdown per category, each defaulting to that category's latest run (a whole-category run before a one-department run). A "totals reconcile" indicator shows the engine's reconcileSummary result. npm run db:check-totals checks the totals on the seeded data.
Departments: the real numbered list is seeded. Numbers have gaps (19 to 27); keep them, and a new department takes any free number. Each department has a salary expense code and an employer pension code. Administration & Finance uses 6003-1 for now (TODO(client)). CONFLICT, pending decision: the change request makes departments 13, 14, 15 and 18 exempt from employer pension (per-department setting employerPensionExempt, seeded true for those four; employee pension still deducted). This changes "employer also 7.5%" above.
Lists & Codes (administrator only; the payroll officer can view only): departments, deduction types and codes, earning types and codes, pay grades, leave tiers, leave reasons. Add, rename and deactivate; never hard-delete anything that has been used. Every change goes to the audit log with before, after and a reason. Built 26 Nov 2026 at /lists, driven by one definition per list in apps/web/lib/lists.ts (audit actions list.<list>.<verb>). Delete is offered only for unused rows; foreign keys and the guard_lookup_delete trigger refuse the rest, including keys that appear only inside payslip JSON. Engine-calculated deduction types are switched off in Settings, not deactivated here; an earning type cannot be deactivated while employees have a standing amount for it (it would silently stop being paid). Department and pay grade editing moved here; the old URLs redirect.
Client context (from the questionnaire, calls and proposal DG-2026-TDC-001)
Scale: about 200 employees. About 6 staff run payroll day to day.
Three categories (above). Every employee has a category and a department. The real numbered department list and codes came with the change request of 24 Nov 2026 and are seeded. Changed 24 Nov 2026: was "only 2 departments/categories" with fake placeholder codes.
Approver for each stage: the CFO. Post-handover technical administrator: the CFO and/or Finance manager.
Payslips are emailed as a PDF attachment (not a portal link, not password-protected). Email sending is stubbed in the prototype. Employee email is optional: admins must be able to download a payslip PDF and hand it out when an employee has no email.
Payslip logo: the Tristan da Cunha coat of arms (supplied by Datagrove Tech, in apps/web/public/logo.png, also embedded in apps/web/lib/logo.ts for the PDF). It is used on the payslip, the PDF, the header and the tab icon. TODO(client): confirm the coat of arms may be used on payslips, and whether a different payslip look will be supplied.
Data protection: UK GDPR and the Data Protection Act 2018 apply to employee records. Hosting is UK/EU region. Data is encrypted at rest and in transit.
Connectivity is Starlink. Keep pages light and tolerate slow or dropped connections.
Roles: administrator, payroll officer, employee. Employees only ever see their own data.
Audit log: all admin actions, including settings changes and payroll runs, are logged with timestamp and user. The prototype logs the role-switcher user.
An earlier clickable concept prototype exists at https://tdcpayroll.netlify.app (8 screens). Paul has seen it. Keep screen names and navigation consistent unless told otherwise.
Screens promised in the proposal
Admin dashboard: total employees, gross payroll, tax collected, pending actions, start a payroll run.
Department management: create departments, assign employees, set each category's pay cycle.
PAYE / tax settings: admin edits tax rate, pension, community service, medical, fixed fees and thresholds with no developer needed. Every change is logged with a timestamp.
Payslip view: full breakdown of earnings, deductions and net pay. Download PDF and resend to the employee's email.
Employee portal: payslip history, PDF download, leave balances, deduction history.
Scope: Standard tier
In: payroll engine, admin dashboard, pay, overtime, bonus, allowances, deductions, PDF payslips with auto-email, admin settings panel, cloud storage, role-based security, employee self-service portal (payslips, leave balances, deductions).
Out (Premium, not bought): automated leave workflow, loan tracking dashboard, custom reporting and analytics.
Out (explicit exclusions): third-party HR/accounting/ERP integrations, iOS/Android apps, hardware or on-site work, running payroll for the client, migrating historical payroll data from old records or spreadsheets, ongoing tax updates after the support period.
Anything not listed is out. If new requirements appear, flag them rather than quietly building them.
Timeline (agreed with Paul by email)
Prototype ready Fri 20 Nov 2026. Review call Sat 21 or Mon 23 Nov to agree final prototype scope.
Full build starts Tue 24 Nov 2026, up to 7 weeks (to Fri 8 Jan 2027). Week 8 is testing, admin training and handover. Final delivery Fri 15 Jan 2027.
Handover (plan for it from day one)
Client receives full source code, architecture and technical documentation, remote admin training, deployment and hosting setup guidance, and a User Manual (requested by Paul).
Hosting, domain and email accounts must be registered in the Government's name before go-live. Do not tie the code to Datagrove-owned accounts.
Admin-editable settings matter because the client must handle future rate changes without a developer.
Out of scope (prototype)

Integrations, mobile apps, loan tracking, automated leave workflow, analytics, real email sending (stubbed), real auth/RLS, accounting journal export (see Sample data notes).

Sample data: Telecommunications Department, pay date 16 Nov 2026 (anonymised)

Source: the client's salary sheet. 7 employees, all on the 4-weekly cycle. The sheet reconciles to the penny with the rules above, with no half-penny ties. Amounts below are in pounds for readability. The engine and tests use pence. Use these as Vitest fixtures with fictional names. Since 24 Nov 2026 the "Allow" column maps to the Responsibility Allowance earning (TODO(client)), and the fixtures must still reproduce every figure to the penny.

Percentage deductions are calculated on Total. Pension 7.5%, community service (C/Serv) 3%, income tax 13%, medical tax 4%, plus £2.00 disaster fund (D/Fund).

#	Salary	Allow	Total	Pension	D/Fund	C/Serv	Tax	Med tax	Custom deductions	Net
1	333.96	0.00	333.96	25.05	0.00	0.00	0.00	0.00	POSB 10.00; Transfers 20.00 + 0.60 commission	278.31
2	271.86	49.74	321.60	24.12	2.00	9.65	41.81	12.86	POSB 40.00; Freight 50.00	141.16
3	843.18	49.74	892.92	66.97	2.00	26.79	116.08	35.72	Electricity 68.16; Medical 5.00; Internet 18.00	554.20
4	454.02	49.74	503.76	37.78	2.00	15.11	65.49	20.15	Medical 20.00; POSB 153.78; PWD Stores 40.00; Transfers 10.00 + 0.30 commission; Internet 8.00	131.15
5	547.58	49.74	597.32	44.80	2.00	17.92	77.65	23.89	Medical 5.00; POSB 110.00; PWD Stores 30.00; Transfers 50.00 + 1.50 commission; Agriculture 30.00; Freight 100.00	104.56
6	454.02	49.74	503.76	37.78	2.00	15.11	65.49	20.15	Medical 5.00; POSB 50.00; Island Store 15.00; Internet 8.00	285.23
7	249.78	49.74	299.52	22.46	2.00	8.99	38.94	11.98	Electricity 14.24; Medical 5.00; POSB 50.00; Island Store 10.00	135.91
Total	3154.40	298.44	3452.84	258.96	12.00	93.57	405.46	124.75		1630.52

Employer pension is also 258.96 (7.5% of total pay).

Notes on the sample sheet
"Medical" in the sheet's custom-deduction column is a separate item from the 4% medical tax. The ledger calls it "Prescriptions". Do not merge them.
Employee 1 (333.96, no allowance) pays pension only, with no tax, community service, medical tax or disaster fund. This supports the default disasterFundAppliesToExempt = off.
Transfers include a 3% commission on the amount transferred (20.00 becomes 20.60, 10.00 becomes 10.30, 50.00 becomes 51.50). The sheet's ledger block shows Transfers 80.00 and Commission 2.40 separately.
Payslip line order in the client's current format: Salary, Allowance, Total, Pension, D/Fund, C/Service, Tax, Medical Tax, Elec, Medical, POSB, I/Store, PWD Stores, Transfers, Agric, Misc, Freight, Internet Rental, then the net as "Sub.Total". Follow this order on the payslip PDF. Since 24 Nov 2026 the earnings are Salary, Overtime Allowance, Offloading Allowance, Responsibility Allowance, in that order. The deduction renames and the removal of Misc are a CONFLICT, pending decision (see Deduction names above).
Current paper process: each employee also gets a signed receipt slip ("No.1 Telcoms" etc.) showing the net amount. The PDF could carry an optional signature block. Ask the client.
Accounting journal ("Audit Trail Template"): the client posts each run to their accounting package as debit/credit journal lines (nominal code, department code, tax code T9, reference "Telecoms Salaries", project TDC-012, cost code LAB1). Telecommunications appears as department code 12 (for example 6003-12). This is an integration, so the journal export stays out of scope. Codes now live as data on departments, earning types and deduction types (seeded, editable in Lists & Codes). Never hard-code them. Keep each deduction type as its own named item.
Open questions for the client (each one is a setting or flag with a TODO in code). docs/OPEN_QUESTIONS.md is the client-facing version of this list, in plain English with the current default for each; keep the two in step.
From the change request of 24 Nov 2026 (its section 13):
1. Leave reason codes (Paul to send). Seeded "Annual leave" and "Sick leave" with an empty code.
2. Leave in Lieu: a day count or a £ payout? Built as days entered by the administrator, with no pay effect.
3. Pension exemption for departments 13, 14, 15 and 18: employer share only, or the employee share too? Employee pension is still deducted by default.
4. Heating Gas £40: who pays? Auto for Expatriate and Contractor only; Government staff can have it as a recurring deduction.
5. Expatriate versus Contractor: any rule differences? Do they pay pension (default off)? (Voucher range decided 27 Nov 2026: 1 to 12.)
6. Overtime formula and the normal hours per day or week. Overtime is a fixed amount for now (overtimeMode = 'fixed').
7. What is the Offloading Allowance? Is the old £49.74 allowance one of the four earnings (mapped to Responsibility Allowance in the fixtures)? Which earnings attract the percentage deductions? Setting deductionsApplyToAllEarnings, default on.
8. Codes for Overtime, Offloading, Responsibility, Leave in Lieu and the Community Development Fee. Is the Community Development Fee the same as Community Service (4101-1)? It is stored as its own row with no code until answered.
9. Administration & Finance has two salary codes (6003-1 and 6800-1). Which applies? Using 6003-1.
10. Department 19 (used in 2503-19) does not exist. Are the shared codes intended (2503-19 for Disaster Fund and POSB, 4800-16 for Heating Gas and Island Store)? Uniqueness is not enforced.
11. Leave tier: move from New Recruit to Standard automatically after 5 years? Do deputies and assistants count as HOD? Is there a cap on carried-forward annual leave (none for now)? Leave year start (setting leaveYearStart, default 1 December)?
12. Recurring deductions larger than net pay: cap at net pay and carry the rest forward (current default)?
13. Email provider and sender address. Email stays stubbed until chosen.
14. Department totals per pay run (current) or per calendar month? Do Expatriate and Contractor belong inside the Government grand total? Are budget figures per department wanted (out of scope for now)?
15. Is there a salary scale per pay grade? Grades are labels only for now.
Added while building the database (25 Nov 2026):
Are half days of leave allowed? The leave_taken table accepts halves (e.g. 2.5) for now.
Carried-forward leave needs an opening balance per employee at go-live (leave_balances.carried_forward_days for the leave year starting 1 Dec). Who supplies those figures, given that migrating historical records is out of scope?
Earlier questions still open:
Fixture employee on 333.96 pays pension only, with no tax, community or medical. What is the rule? For now this is the employee flag exemptFromTaxCommunityMedical. Does the £2 disaster fund apply to them? Setting disasterFundAppliesToExempt, default off. (The sample sheet shows £0 disaster fund for them, and the ledger total of £12 is 6 × £2.)
Overtime hourly rate (only used when overtimeMode = 'hours'): what basis (hours per week/period)? Setting standardHoursPerPeriod.
Starters/leavers pro-rata: calendar days or working days? Setting proRataBasis.
Rounding when exactly half a penny: half-up assumed (no fixture hits a tie, checked against the sample sheet).
Are 4-weekly and monthly rates identical? Assumed yes.
Expatriate and Contractor flat fees (CDF £12.50, heating gas £40): full amount for part-period starters, or pro-rata? Assumed full.
Transfers: is the 3% commission a fixed rule? Setting transferCommissionBps, default 300 (seen in the sample, to be confirmed).
Ledger labels do not match between the salary sheet and the audit-trail template (for example Freight 150.00 appears as "Internet & TV Licences", Internet 34.00 as "Miscellaneous", and Transfers as "PWD Mechanical"). Only matters if a journal export is added later.
How does a pay period relate to the pay date? Assumed: the period ends on the pay date and starts the day after the previous pay date (28 days for four-weekly). Both dates are editable when setting up a run.
What net-pay change against the previous run should be flagged? Setting netChangeWarningBps, default 1000 (10%).
Working-days pro-rata: are public holidays excluded? Currently only weekends are (setting proRataBasis = working_days).
Which date decides the tax year for year-to-date totals: the pay date (assumed) or the work period? Setting taxYearStartMonth, default 12 (December). The client's paper payslip has no year-to-date figures; they were added because the questionnaire gives a December to November tax year. Confirm they want them.
Overtime hours (only when overtimeMode = 'hours') are typed in per run (weekday, Saturday, Sunday, public holiday). Does the client want a timesheet import or an approval step for overtime? A hard stop of 300 hours per period is only a typing-mistake guard, not a rule.
What counts as "needs attention" on the CFO's dashboard? The current list is a sensible default.
What should each role see first on its dashboard? Assumed: the Administrator (approver) sees approvals, finance figures, settings and activity; the Payroll officer sees next pay dates, their own runs and data to fix; the Employee sees their own portal. (The dashboard totals were decided on 25 Nov 2026; see Dashboards above.)
Data residency: where does the Government want data held, and where does the Starlink traffic exit? The Supabase project is in eu-west-1 (Ireland). The region cannot be changed later without a migration.
S/V on the salary sheet is the Salary Voucher number (change request section 2). But the sample sheet shows "S/V 9" for pay date 16 Nov 2026, while the change request says 16 Nov 2026 is voucher 13. S/V 9 fits a count starting on 6 Apr 2026 (16 Nov 2026 minus 8 × 28 days), the UK tax-year start. Which is right? The voucher number is editable per run either way.
On the salary sheet, employee 4's row is marked "CREDIT" in the cash column. What does that mean (for example, paid by credit instead of cash)? Not modelled.
The paper payslip labels the net line "Sub.Total". Should the payslip and PDF use that wording instead of "Net pay"? The prototype uses "Net pay".
Do they want to keep the signed receipt slips? The payment summary and receipt slips have a signature on/off option, default on.
Answered by the change request of 24 Nov 2026: credit balance larger than net pay (credit purchases removed; see question 12 for recurring deductions); expat pension (now question 5); deductionsApplyToOvertime (replaced by deductionsApplyToAllEarnings, question 7); the "FTN" column (it is FTN Sales, a recurring deduction, code 4830-12); payslipShowAllLines (£0.00 lines are now always hidden).
Day plan (tracked)
[x] Mon: scaffold, CLAUDE.md, engine with passing tests
[x] Tue: Supabase schema, seed, employees, departments, grades
[x] Wed: payroll run, payslip PDF, credit purchases (removed 24 Nov 2026), expat rules
[ ] Thu: dashboard, settings page, portal, polish, deploy (Vercel). Built and tested; deploy is prepared in docs/DEPLOY.md but not yet done
[ ] Fri: buffer and rehearsal
Where we are: see docs/PROGRESS.md (status, what is built, what is next, how to run). Ideas outside scope go in docs/PARKED_IDEAS.md. Screen-by-screen notes for the User Manual are in docs/USER_MANUAL_NOTES.md; update them when a screen changes.
