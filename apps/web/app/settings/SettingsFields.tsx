import type { Category, PayrollSettings } from '@tristan/payroll-engine';
import { CATEGORIES, formatPounds } from '@tristan/payroll-engine';
import { CATEGORY_LABELS } from '@/lib/format';
import { pct } from '@/lib/payroll';
import { Card, Chip } from '@/components/ui';

// Inputs are named like pct__government__tax so the save action can read every one back.
const box = 'w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right text-sm tabular-nums';
const rate = (bps: number) => pct(bps).replace('%', '');
const mult = (bps: number) => rate(bps / 100); // 15000 -> "1.5"

function Confirm({ children = 'Needs client confirmation' }: { children?: string }) {
  return <Chip tone="amber">{children}</Chip>;
}

function Check({ name, label, on }: { name: string; label: string; on: boolean }) {
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" name={name} defaultChecked={on} className="h-4 w-4 rounded border-slate-300" />
      <span>{label}</span>
    </label>
  );
}

function Num({ name, label, value, suffix, prefix, wide }: { name: string; label: string; value: string; suffix?: string; prefix?: string; wide?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      {prefix}
      <input name={name} aria-label={label} defaultValue={value} inputMode="decimal" className={wide ? box.replace('w-24', 'w-28') : box} />
      {suffix}
    </span>
  );
}

function CategoryCard({ cat, s }: { cat: Category; s: PayrollSettings }) {
  const rules = s.categories[cat];
  return (
    <Card>
      <h3 className="mb-1 text-base font-semibold text-primary-900">{CATEGORY_LABELS[cat]}</h3>
      {cat === 'government' ? (
        <p className="mb-3 text-xs text-slate-500">Tax is flat and not cumulative: each pay period stands alone. No bands, tax codes or allowances.</p>
      ) : (
        <p className="mb-3 text-xs text-slate-500">No tax and no medical. Fixed fees apply each period.</p>
      )}
      <div className="space-y-3">
        {rules.percent.map((p) => (
          <div key={p.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 pb-3">
            <span className="w-44 text-sm font-medium">{p.code === 'medical' ? 'Medical tax' : p.label}</span>
            <Num name={`pct__${cat}__${p.code}`} label={`${p.label} rate`} value={rate(p.bps)} suffix="%" />
            {p.employerBps !== undefined && (
              <span className="text-sm text-slate-600">Employer <Num name={`employer__${cat}__${p.code}`} label={`Employer ${p.label} rate`} value={rate(p.employerBps)} suffix="%" /></span>
            )}
            <Check name={`on__${cat}__${p.code}`} label="On" on={p.enabled} />
            <Check name={`exempt__${cat}__${p.code}`} label="Not charged to exempt employees" on={p.exemptable} />
            {cat !== 'government' && p.code === 'pension' && <span className="text-xs text-slate-500">Off: Expatriate and Contractor staff do not pay pension.</span>}
          </div>
        ))}
        {rules.flat.map((f) => (
          <div key={f.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 pb-3">
            <span className="w-44 text-sm font-medium">{f.label}</span>
            <Num name={`flat__${cat}__${f.code}`} label={`${f.label} amount`} value={formatPounds(f.amount)} prefix="£" />
            <Check name={`flaton__${cat}__${f.code}`} label="On" on={f.enabled} />
            <Check name={`flatexempt__${cat}__${f.code}`} label="Not charged to exempt employees" on={f.exemptable} />
            {(f.code === 'disaster' || f.code === 'cdf') && <Confirm />}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="w-44 text-sm font-medium">Standard hours per period</span>
          <Num name={`hours__${cat}`} label="Standard hours per period" value={String(rules.standardHoursPerPeriod)} />
          <span className="text-xs text-slate-500">
            For the overtime hourly rate only when neither the employee nor their department has normal hours of its own.
          </span>
          {cat !== 'government' && <Confirm />}
        </div>
        {rules.voucher.basis === 'cycle' ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="w-44 text-sm font-medium">Salary Voucher pay dates</span>
            <span className="text-sm">every <Num name={`voucher_length__${cat}`} label="Days between pay dates" value={String(rules.voucher.cycleLengthDays)} suffix="days" /></span>
            <span className="text-sm">from <input type="date" name={`voucher_anchor__${cat}`} aria-label="A known pay date" defaultValue={rules.voucher.anchorPayDate} className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" /></span>
            <span className="text-xs text-slate-500">Used to work out the default voucher number.</span>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Salary Voucher default: the month&apos;s position in the voucher year (December = 1 with a 1 December start). <Confirm /></p>
        )}
      </div>
    </Card>
  );
}

export function SettingsFields({ s }: { s: PayrollSettings }) {
  return (
    <div className="space-y-4">
      <CategoryCard cat="government" s={s} />
      <CategoryCard cat="expatriate" s={s} />
      <CategoryCard cat="contractor" s={s} />

      <Card>
        <h3 className="mb-3 text-base font-semibold text-primary-900">Overtime</h3>
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="overtimeMode" className="w-72">Overtime is paid</label>
          <select id="overtimeMode" name="overtimeMode" defaultValue={s.overtimeMode} className="rounded border border-slate-300 bg-white px-2 py-1">
            <option value="fixed">As a fixed amount typed per employee (hours do not change pay)</option>
            <option value="hours">From hours worked, using the multipliers below</option>
          </select>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          From hours: the hourly rate is the salary for the period divided by the normal hours (the employee&apos;s own, else the
          department&apos;s in Lists &amp; Codes, else the category&apos;s standard hours above).{' '}
          {/* TODO(client): confirm the hourly rate is the period salary divided by the normal hours. */}
          <Confirm>To confirm: hourly rate</Confirm>
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span>Weekdays and Saturdays <Num name="ot_weekday" label="Overtime multiplier weekdays and Saturdays" value={mult(s.overtime.weekdayAndSaturdayBps)} suffix="x" /></span>
          <span>Sundays and public holidays <Num name="ot_sunday" label="Overtime multiplier Sundays and public holidays" value={mult(s.overtime.sundayAndHolidayBps)} suffix="x" /></span>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 text-base font-semibold text-primary-900">Offloading</h3>
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="offloadingMode" className="w-72">Offloading is paid</label>
          <select id="offloadingMode" name="offloadingMode" defaultValue={s.offloadingMode} className="rounded border border-slate-300 bg-white px-2 py-1">
            <option value="hours">From offloading hours entered on each run, at the rate below</option>
            <option value="fixed">As a fixed amount typed per employee</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="w-72">Offloading rate per hour</span>
          <Num name="offloadingHourlyRate" label="Offloading rate per hour" value={formatPounds(s.offloadingHourlyRate)} prefix="£" />
          {/* TODO(client): is the offloading rate the same for everyone? */}
          <Confirm>To confirm: same rate for everyone</Confirm>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 text-base font-semibold text-primary-900">Pay rules</h3>
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="proRataBasis" className="w-72">Part periods (starters and leavers) are counted by</label>
            <select id="proRataBasis" name="proRataBasis" defaultValue={s.proRataBasis} className="rounded border border-slate-300 bg-white px-2 py-1">
              <option value="calendar_days">Calendar days</option>
              <option value="working_days">Working days (Monday to Friday, leaving out public holidays)</option>
            </select>
            <span className="text-xs text-slate-500">Public holidays are kept in Lists &amp; Codes.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="taxYearStartMonth" className="w-72">Tax year starts in</label>
            <select id="taxYearStartMonth" name="taxYearStartMonth" defaultValue={s.taxYearStartMonth} className="rounded border border-slate-300 bg-white px-2 py-1">
              {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <span className="text-xs text-slate-500">year-to-date totals on payslips restart then</span>
            {/* TODO(client): does the pay date (not the work period) decide the tax year? */}
            <Confirm>To confirm: by pay date</Confirm>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Check name="deductionsApplyToAllEarnings" label="Tax, pension, community service and medical tax apply to all earnings (off: Salary, Responsibility and Call-out only)" on={s.deductionsApplyToAllEarnings} />
            <span className="text-xs text-slate-500">Staff past retirement age pay pension only: a tick on the employee record.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-72">Transfer commission</span>
            <Num name="transferCommission" label="Transfer commission" value={rate(s.transferCommissionBps)} suffix="%" />
            <Confirm />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-72">Flag net pay changes bigger than</span>
            <Num name="netChangeWarning" label="Net pay change warning" value={rate(s.netChangeWarningBps)} suffix="%" />
            <span className="text-xs text-slate-500">compared with the previous run</span>
            <Confirm />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-72">Salary Voucher year starts on (MM-DD)</span>
            <Num name="voucher_year_start" label="Salary Voucher year start" value={s.salaryVoucher.yearStart} />
            <Confirm />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-72">Salary Voucher numbers run 1 to</span>
            {CATEGORIES.map((c) => (
              <span key={c} className="flex items-center gap-1">
                <Num name={`voucher_max_${c}`} label={`Highest Salary Voucher number (${CATEGORY_LABELS[c]})`} value={String(s.salaryVoucher.max[c])} />
                <span className="text-xs text-slate-500">{CATEGORY_LABELS[c]}</span>
              </span>
            ))}
            <Confirm />
          </div>
          <p className="text-xs text-slate-500">Rounding is to the nearest penny, half up. Recurring deductions larger than net pay (rare) are capped and the rest carries forward.</p>
        </div>
      </Card>

      <Card>
        <h3 className="mb-1 text-base font-semibold text-primary-900">Grand totals on the dashboards</h3>
        <p className="mb-3 text-xs text-slate-500">Each grand total adds up the categories shown beside it. The name and code can be changed.</p>
        <div className="space-y-2 text-sm">
          {s.totalsGroups.map((g, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3">
              <input name={`group_label__${i}`} aria-label={`Grand total ${i + 1} name`} defaultValue={g.label}
                className="w-72 rounded border border-slate-300 bg-white px-2 py-1 text-sm" />
              <span className="flex items-center gap-1">Code <input name={`group_code__${i}`} aria-label={`Grand total ${i + 1} code`} defaultValue={g.code}
                className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-sm" /></span>
              <span className="text-xs text-slate-500">{g.categories.map((c) => CATEGORY_LABELS[c]).join(' and ')}</span>
            </div>
          ))}
        </div>
      </Card>


      <Card>
        <h3 className="mb-3 text-base font-semibold text-primary-900">Leave</h3>
        <div className="space-y-2 text-sm">
          <p className="text-xs text-slate-500">Annual leave days come from the leave tiers in Lists &amp; Codes, where a tier can move up after years of service (New Recruit to Standard after 5 years).</p>
          <div>Sick leave <Num name="leave_sick" label="Sick leave days" value={String(s.leave.sickDays)} suffix="days" /> a year, never carried forward</div>
          <div>Leave year starts on <Num name="leave_year_start" label="Leave year start" value={s.leave.yearStart} /> (MM-DD, for example 04-01 for 1 April)</div>
          <div>Most annual leave days carried into a new year <Num name="leave_cap" label="Most annual leave days carried forward" value={s.leave.carryForwardCapDays === null ? '' : String(s.leave.carryForwardCapDays)} suffix="days (empty: no cap)" /></div>
          <div className="flex flex-wrap items-center gap-3"><Check name="leave_prorata" label="A starter's first year of annual leave is in proportion to the days left" on={s.leave.proRataFirstYear} />{' '}
            {/* TODO(client): does a starter get a pro-rated first leave year? */}
            <Confirm>TODO(client): pro-rata for starters?</Confirm></div>
        </div>
      </Card>
    </div>
  );
}
