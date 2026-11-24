1. What changes compared with the current CLAUDE.md
Three workforce categories, not two: Government, Expatriate, Contractor. Fish Factory stays gone.
Employee numbers are removed everywhere (screens, payslip PDF, CSV import, seed data). They are replaced by the Salary Voucher number (section 2). Keep an internal uuid for each employee.
Credit purchases are removed completely: the tab, table, screen, engine logic, seed data and tests. Island Store, Stores and similar purchases are ordinary recurring deductions that come off every run.
The payslip hides every line that is £0.00, including statutory lines. Before this change, statutory lines always showed.
Heating Gas is £40 (was £20).
Placeholder department codes are gone. The real list is in section 12.
Earnings are four fixed-amount elements: Salary, Overtime Allowance, Offloading Allowance, Responsibility Allowance (section 4).
Overtime is a fixed amount for now. Keep the 1.5x and 2x multiplier code, but switch it off with a setting overtimeMode ('fixed' default, 'hours' for the old behaviour).
Leave tiers (15, 21, 25 days) and accumulation rules replace the old leave rule (section 7).
Deductions and earnings carry accounting codes (section 5 and 12).
2. Salary Voucher number
It is the pay period number, 1 to 13. Government uses 4 working weeks, 20 working days and 13 periods a year, which is why the numbers run 1 to 13.
It belongs to the payroll run and is printed on every payslip in that run. It is a dropdown of 1 to 13. The administrator can edit it, and the payroll officer can pick it at run set-up.
Default value: Government pay dates repeat every 28 days from the anchor date 16 Nov 2026. The voucher number is the position of the pay date inside its December to November tax year. Check: 15 Dec 2025 is 1, 16 Nov 2026 is 13, 14 Dec 2026 is 1 again. Keep the anchor date and the 28-day length in settings, not in code.
If the computed number would be above 13, make it a blocking pre-run check that asks the administrator to set it by hand. Never crash.
Expatriate and Contractor are paid monthly. TODO(client): do they use 1 to 12 or 1 to 13? Default for now: month position in the tax year (Dec = 1 up to Nov = 12), editable.
3. Employee record

Fields: name; category (Government / Expatriate / Contractor); department (dropdown shown as 1 - Administration & Finance); pay grade (dropdown of levels A1 to E11, showing the band); salary (typed by hand, in pence); leave tier (dropdown: New Recruit 15, Standard 21, HOD 25); start and end dates; optional personal email; working hours per period with a lock (section 6); standing amounts for the four earnings; recurring deductions.

The pay grade is a label only. It does not set the salary. TODO(client): is there a salary scale per grade?
The leave tier is chosen by an administrator by hand. TODO(client): should it move from New Recruit to Standard automatically after 5 years of service? Do deputies and assistants count as HOD?
4. Earnings
Four elements, each a fixed £ amount typed per employee: Salary, Overtime Allowance, Offloading Allowance, Responsibility Allowance. The employee's standing amount pre-fills each run and can be edited per run.
Store them as earning_types rows (name, display order, code, active). Overtime, Offloading and Responsibility have no code yet (TODO(client)).
Overtime is a fixed amount. Hours worked may be recorded for information but do not change pay while overtimeMode = 'fixed'. TODO(client): the overtime formula and the normal hours per day or week.
The old fixed "Allowance" (£49.74 in the Telecommunications fixtures) maps to Responsibility Allowance in the test fixtures. Mark this TODO(client). The 7 fixtures must still reproduce every figure to the penny.
Which earnings attract the percentage deductions (13% tax, 7.5% pension, 3% community, 4% medical)? Setting deductionsApplyToAllEarnings, default on, TODO(client).
5. Deductions and codes
Table deduction_types: name, code, kind (auto or recurring), display order, active. The full list is in section 12.
The user picks the name and the code appears automatically. The code is read-only for everyone except the administrator, who can change it in Lists & Codes. Every code change is written to the audit log.
Codes are not unique. The client's sheet shares 2503-19 (Disaster Fund and POSB) and 4800-16 (Heating Gas and Island Store). Do not enforce uniqueness. TODO(client): confirm this is intended.
The recurring-deduction picker on the employee lists only the recurring kinds. Each row has a type, an amount, and an optional start and end date. It is taken every payroll run automatically. This is how month-end credit purchases work now. The administrator can edit the amount at any time.
Transfers and Commission are two separate lines. The user enters the transfer amount, and the Commission line (code 4833-1) is added automatically at transferCommissionBps (default 300).
Heating Gas is a flat £40, setting heatingGasPence = 4000. For now, auto-apply it to Expatriate and Contractor only. Government staff can have it as a recurring deduction. TODO(client): confirm who pays it.
Statutory rates are unchanged: income tax 13%, pension 7.5% (employer 7.5%), community service 3%, medical tax 4%, disaster fund flat £2.00 (Government).
Expatriate and Contractor: no income tax, no medical tax, £12.50 Community Development Fee, £40 heating gas, pension off. Keep the rule set per category in settings so Expatriate and Contractor can differ later. TODO(client): do they differ? Is the Community Development Fee the same as "Community Service" (4101-1)? Until answered, store it as its own row with no code.
If recurring deductions exceed net pay, keep the existing behaviour: cap at net pay and carry the rest forward. Re-point the old credit carry-forward logic at recurring deductions with the smallest possible change. TODO(client).
Renames from the old payslip: Medical (custom) becomes Prescription, Internet Rental becomes Internet Charges, Freight becomes Freight Charges, PWD Stores becomes Stores, and Misc is removed. The old "FTN" column is FTN Sales.
6. Working hours (lock and unlock)
Each employee has working_hours_per_period and hours_locked.
Locked: the value pre-fills every run and cannot be changed during run entry. Unlocked: the payroll officer enters hours each run. Administrator and payroll officer can both lock and unlock.
Departments and even people in the same department work different hours, so this is per employee. Hours do not change pay while overtimeMode = 'fixed'.
7. Leave
Tiers (admin-editable lookup): New Recruit 15 days, Standard 21 days, HOD 25 days.
Annual leave accumulates: unused days at the end of the leave year carry into the next year. No cap for now (TODO(client): is there a cap?).
Sick leave is 25 days a year, resets each year, and never accumulates.
Leave year start: setting leaveYearStart default 1 December, to match the tax year. TODO(client).
Administrators enter leave taken by hand (days, date, reason). No requests, approvals or calendars (Premium, out of scope).
Reasons are an admin-editable lookup leave_reasons. Seed only "Annual leave" and "Sick leave" with an empty code. TODO(client): Paul will send the reason codes.
The payslip shows accumulated annual leave days and Leave in Lieu. Build Leave in Lieu as a number of days the administrator enters on the leave balance. It has no pay effect. TODO(client): is it a day count or a £ payout?
Put leave arithmetic in a pure function in the engine package, leaveBalance(...), with tests.
8. Payslip
Header: Salary Voucher number (no employee number), name, category, department as N - Name, pay period, pay date.
Show only earnings and deductions that are not £0.00. Totals always show. Employer pension appears as an "employer contribution" line only when it is not zero.
A leave block always shows: accumulated annual leave days and Leave in Lieu.
Three buttons on the payslip view and the payslip list:
Save in system: generate the PDF, store it in Supabase Storage with a payslip_files row, and write an audit entry.
Download PDF.
Send email: send the PDF as an attachment to the employee's personal email on file. If there is none, the payroll officer may type an address for that send only. Email stays stubbed until the provider is chosen. Write an audit entry.
A finalised run is immutable. The buttons act on the stored snapshot.
9. Totals by department (VERY CRITICAL)

The Government budget is departmental. Each department pays its own salaries, so each needs its own totals.

Department page, for the selected payroll run (default: latest): headcount; the total of each earning element; the total of each deduction type, itemised; total earnings; total deductions; net pay; employer pension.
Administrator dashboard and Payroll officer dashboard: the Government grand totals (all departments added together) plus a subtotal row for each department, with the same columns.
Expatriate and Contractor appear as separate sections below, each with its own subtotals, and there is one "All staff" grand total. TODO(client): do they belong inside the "Government grand total"?
Period for now: per payroll run. TODO(client): per calendar month?
Write one pure function in the engine package, summariseRun(lines), returning byDepartment, byCategory and grand. The UI never adds up numbers itself.
Tests: department subtotals must add up to the grand total, and the grand total must equal the sum of all payslips, to the penny.
Out of scope: budget versus actual. TODO(client): does Paul expect budget figures per department?
10. Departments
Use the real list in section 12. Remove the placeholder flag and fake codes.
Department numbers have gaps (19 to 27). Keep them. A new department takes any free number.
Fix the spelling in the source: "Administration" and "Education".
Administration & Finance has two salary codes (6003-1 and 6800-1). Use 6003-1 and mark TODO(client).
Departments 13, 14, 15 and 18 are marked "exempted" in the client's pension-by-department list. Add a per-department setting employerPensionExempt, seeded true for those four. Employee pension is still deducted by default. TODO(client): does the exemption cover the employee share too?
11. Administrator customisation
An admin-only Lists & Codes area manages: departments, deduction types and codes, earning types and codes, pay grades, leave tiers, leave reasons.
Add, rename and deactivate. Never hard-delete anything that has been used. Every change goes to the audit log with before, after and a reason. The payroll officer can view only.
Nothing from section 12 may be hard-coded in screens or engine code. It is seed data only.
12. Reference data (seed)

Departments (number, name, salary expense code, employer pension code)

No.	Department	Salary code	Employer pension code
1	Administration & Finance	6003-1 and 6800-1 (TODO(client): which applies)	6003-1 and 6800-1
2	Post Office	6003-2	6003-2
3	PWD General	6003-3	6003-3
4	PWD Mechanical	6003-4	6003-4
5	PWD Electrical & Plumbing	6003-5	6003-5
6	Fisheries	6003-6	6003-6
7	Conservation	6003-7	6003-7
8	Medical	6003-8	6003-8
9	Education	6003-9	6003-9
10	Agriculture	6003-10	6003-10
11	Police, Customs and Immigration	6003-11	6003-11
12	Telecommunications	6003-12	6003-12
13	Technical Co-operation	6003-13	EXEMPT (employerPensionExempt = true)
14	Capacity Building	6003-14	EXEMPT (employerPensionExempt = true)
15	Child Safeguarding	6003-15	EXEMPT (employerPensionExempt = true)
16	Island Store	6003-16	6003-16
17	Prince Philip Hall	6003-17	6003-17
18	Tristan House	6003-18	EXEMPT (employerPensionExempt = true)
28	PWD Stores	6003-28	6003-28
29	Creche	6003-29	6003-29
30	Disaster Management	6003-30	6003-30
31	Tourism	6003-31	6003-31

Deduction types and codes (kind: auto = calculated by the engine, recurring = in the picker)

Code	Deduction	Kind
2230	Pension	auto
4459-10	Agriculture	recurring
4960-5	Electricity	recurring
2503-19	Disaster Fund	auto
2503-19	POSB	recurring
4800-16	Heating Gas	auto for Expatriate/Contractor, also recurring
4800-16	Island Store	recurring
4953-28	Stores	recurring
4600-28	Stores Fuel	recurring
4101-1	Community Service	auto
4502-8	Prescription	recurring
4830-12	FTN Sales	recurring
2502-1	Transfers	recurring
4833-1	Commission	auto
4810-1	Freight Charges	recurring
4550-12	Internet Charges	recurring
4102-8	Medical Tax	auto
4100-1	Income Tax	auto
4830-18	Accom Tristan House	recurring
1110	Gvt Loan Debtors	recurring
(none given)	Community Development Fee	auto for Expatriate/Contractor (TODO(client): code)

Earning types (all fixed amounts)

Order	Earning	Code
1	Salary	department salary code above
2	Overtime Allowance	(none given, TODO(client))
3	Offloading Allowance	(none given, TODO(client))
4	Responsibility Allowance	(none given, TODO(client))

Pay grades (Band = first letter; label only, does not set salary)

Band A: A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11
Band B: B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11
Band C: C1, C2, C3, C4, C5, C6, C7, C8, C9, C10, C11
Band D: D1, D2, D3, D4, D5, D6, D7, D8, D9, D10, D11
Band E: E1, E2, E3, E4, E5, E6, E7, E8, E9, E10, E11

Categories: Government, Expatriate, Contractor.

Salary Voucher numbers: 1 to 13.

Leave tiers: New Recruit 15 days, Standard 21 days, HOD 25 days. Sick leave 25 days. Leave reasons: Annual leave, Sick leave (codes to come).

13. Open questions (each one is a setting or flag with a TODO(client) in code)
Leave reason codes (Paul to send). 2. Leave in Lieu: days or £? 3. Pension exemption for departments 13, 14, 15, 18: employer only or both? 4. Heating Gas £40: who pays? 5. Expatriate versus Contractor: any rule differences, pension, voucher range 1 to 12 or 1 to 13? 6. Overtime formula and normal hours. 7. What Offloading Allowance is; whether the old £49.74 allowance is one of the four; which earnings attract percentage deductions. 8. Codes for Overtime, Offloading, Responsibility, Leave in Lieu and the Community Development Fee. 9. Admin & Finance has two salary codes. 10. Department 19 (used in 2503-19) does not exist; shared codes intended? 11. Leave tier: automatic after 5 years? Deputies and assistants as HOD? Cap on carried-forward leave? Leave year start? 12. Cap and carry-forward when recurring deductions exceed net pay. 13. Email provider and sender address. 14. Totals per pay run or per calendar month; are Expatriate and Contractor in the Government grand total; any budget figures wanted? 15. Salary scale per pay grade?
