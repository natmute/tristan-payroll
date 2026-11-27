# User Manual notes

Notes for writing the User Manual Paul asked for. They describe each screen as a user meets it: who can use it, what it
shows and the steps for each task. Screens are listed in the order of the menu. Last updated 26 November 2026.

Roles: **Administrator** (the CFO or Finance manager: approves and finalises runs, changes settings and lists),
**Payroll officer** (sets up and prepares runs), **Employee** (sees only their own portal).

## Dashboard

Opens first for staff. Both the Administrator and the Payroll officer see **Totals by department**; the rest differs.

- Administrator: "Waiting for you" (runs to approve or finalise), key figures, totals by department, settings in force,
  recent activity, data to fix, recent payroll runs.
- Payroll officer: next pay date for each category with a Start a run button, their runs in progress, data to fix,
  key figures, totals by department, recent payroll runs.

### Totals by department

Each department pays its own salaries, so the figures are broken down by department.

- **Choosing the runs.** At the top there is one dropdown per category (Government run, Expatriate run, Contractor run).
  Each starts at that category's latest run. Pick another run, or "None (leave out)", and the totals update straight away. A greyed-out dropdown ("No runs yet") means that category has no payroll runs.
  Each option shows the pay date, the Salary Voucher number and the status (Draft, In review, Approved, Finalised).
  Draft and in-review figures can still change; finalised figures cannot.
- **Key figures** (tiles): employees paid, gross payroll, total deductions, net payroll, tax collected and pending
  actions for the Administrator; employees paid, gross, net and "to fix" for the Payroll officer.
  They are the All staff totals of the runs chosen.
- **Tables.** Government first: one row per department, then the **Government grand total**. Then Expatriate and
  Contractor, each with its own subtotal. Last, **All staff**: one row per category and the All staff grand total.
  Columns: staff, each earning, total earnings, each deduction, total deductions, net pay, employer pension. Amounts
  are in pounds; a dash means nothing. On a narrow screen the table scrolls sideways and the department column stays.
- **"Totals reconcile"** (green, next to the heading) means the system has checked that the department rows add up to
  the totals, and the totals equal the sum of the payslips, to the penny. If it ever shows red ("Totals do not
  reconcile"), do not use the figures; report it.
- Click a department name to open its statement on the Departments page.

Needs client confirmation (shown on screen): whether Expatriate and Contractor belong inside the Government total,
and whether totals should be per calendar month instead of per run.

## Employees

List, filters, and each employee's record: category, department, pay grade, leave tier, the four earnings (standing
amounts that pre-fill each run), working hours with Lock / Unlock, recurring deductions with optional start and end
dates, and leave. There are no employee numbers.

## Departments

- **Totals by department** for the runs chosen (same dropdowns as the dashboard): one row for every active department,
  even when nobody was paid in it (shown as dashes), and a grand total.
- **Statement.** Click a department name: its figures listed down the page, one column per category and a department
  total. Lines that are £0.00 for that department are left out. Close returns to the table.
- **Departments and codes**: the pay cycle for each category and a card per department with its codes and headcount.
  Departments are added and changed in Lists & Codes ("Add department" and "Edit in Lists & Codes" go there).

## Payroll

1. **New payroll run** (Payroll officer or Administrator): choose the category; the pay date, period and Salary Voucher
   number are filled in. Check them and press Create draft run. Voucher numbers run 1 to 13 for Government and 1 to 12 for
   Expatriate and Contractor. If the number works out above that, only an Administrator can set it.
2. **Earnings and hours for this run**: change any of the four earnings for this run only, and enter hours for
   employees whose hours are not locked (numbers only, such as 160 or 37.5; letters cannot be typed). Save.
3. **Review**: pre-run checks (blocking errors must be fixed), comparison with the previous run, every payslip line.
   Submit for approval.
4. **Approve** and **Finalise** (Administrator). A finalised run can no longer be changed.

## Payslip

Header: Salary Voucher number, name, category, department ("12 - Telecommunications"), pay period and pay date. Only
earnings and deductions that are not £0.00 are listed; totals always show; employer contribution when not zero; leave
block. Three buttons, on the payslip and on the run's payslip list:
- **Save in system**: stores the PDF and records who saved it.
- **Download PDF**: to print or hand out, for example to staff with no email.
- **Send email**: to the personal email on file, or an address typed for this send only. (Sending is switched off until
  an email service is chosen.)

## Leave

Administrators record leave taken by hand (days, date, reason). Each employee's balance shows entitlement from their
leave tier, carried-forward days, taken, balance, sick leave (resets each year) and Leave in Lieu. Payroll officers
view only. No requests or approvals.

## Settings (Tax & Deduction Settings)

Rates, fixed fees, overtime, leave and voucher settings (including the highest voucher number per category: 13, 12, 12). Each change is a new version with an effective date and a
reason; a run uses the version in force on its pay date. Administrators edit; Payroll officers view.

## Lists & Codes

The reference lists and accounting codes the system uses. Six lists:

| List | What it holds | "Used by" counts |
|---|---|---|
| Departments | number, name, salary code, second code, employer pension code, exempt from employer pension | employees |
| Deduction types and codes | name, code, display order (and whether the system calculates it) | employee deductions |
| Earning types and codes | name, code, whether it uses the department's salary code, display order | employees with an amount |
| Pay grades | band letter and level (the code, such as B4, is made from them) | employees |
| Leave tiers | name, annual leave days, display order | employees |
| Leave reasons | name, code, which balance it comes off, display order | leave entries |

Who: the **Administrator** changes the lists. The **Payroll officer** can open every list but sees "View only" and no
buttons. Employees cannot open it.

Tasks (Administrator):
- **Add**: open the list, fill in "Add a ..." at the bottom, give a reason, press Add. Leave Display order blank to put
  the new item last. A new deduction type is always a recurring one, picked per employee.
- **Rename or change a code**: press Change on the row, edit, give a reason, Save changes. Choosing a deduction for an
  employee fills in its code, so a code change applies from then on. Codes do not have to be unique.
- **Deactivate**: on the item's page, give a reason and press Deactivate. The item stays in the system and in past
  records but is no longer offered (for example, for new employees or when recording leave). Reactivate the same way.
  Two exceptions, explained on screen: deductions the system calculates (tax, pension and so on) are switched on and
  off in Settings instead; and an earning type cannot be deactivated while any employee has an amount for it.
- **Delete**: only for an item added by mistake that nothing uses yet. Anything that has been used, or that the
  payroll engine relies on, is never deleted; deactivate it instead.

Every change needs a reason and appears in the **Audit Log** under the area "Lists & Codes", with the item, what it
was before, what it is now, who changed it and the reason.

## Audit Log (Administrator)

Every change with who and when. Filter by area (Payroll runs, Settings, Employees, Deductions, Lists & Codes, Payslips,
Leave, Role switches), by who and by date. Entries cannot be edited or deleted.

## Employee portal

Latest payslip, time off, pension, pay history and deductions. Employees see only their own finalised payslips.
