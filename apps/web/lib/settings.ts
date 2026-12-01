import 'server-only';
import { CATEGORIES, parseMonthDay, type PayrollSettings } from '@tristan/payroll-engine';
import { db } from './supabase';
import { CATEGORY_LABELS, gbp } from './format';
import { FormError, checked, isoDate, pence, scaled, text, whole } from './form';
import { pct } from './payroll';

export type VersionRow = {
  id: string; effective_from: string; settings: PayrollSettings; reason: string; created_by: string; created_at: string;
};

/** Newest first: the version that takes effect last comes first. */
export async function loadVersions(): Promise<VersionRow[]> {
  const { data, error } = await db().from('settings_versions').select('*')
    .order('effective_from', { ascending: false }).order('created_at', { ascending: false }).returns<VersionRow[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** "12-01" style yearly start date, checked. */
function monthDay(raw: string, label: string): string {
  try {
    parseMonthDay(raw);
  } catch {
    throw new FormError(`${label} must be a day of the year written MM-DD, for example 12-01 for 1 December.`);
  }
  return raw;
}

// The form names its inputs like pct__government__tax, so one function can read them all back.
export function applyForm(base: PayrollSettings, fd: FormData): PayrollSettings {
  const next: PayrollSettings = structuredClone(base);
  for (const cat of CATEGORIES) {
    const rules = next.categories[cat];
    const where = CATEGORY_LABELS[cat];
    rules.standardHoursPerPeriod = whole(text(fd, `hours__${cat}`), `${where}: standard hours per period`, 1, 400);
    for (const p of rules.percent) {
      p.bps = scaled(text(fd, `pct__${cat}__${p.code}`), 100, `${where}: ${p.label} rate`, 10_000);
      p.enabled = checked(fd, `on__${cat}__${p.code}`);
      p.exemptable = checked(fd, `exempt__${cat}__${p.code}`);
      if (p.employerBps !== undefined) p.employerBps = scaled(text(fd, `employer__${cat}__${p.code}`), 100, `${where}: employer ${p.label} rate`, 10_000);
    }
    for (const f of rules.flat) {
      f.amount = pence(text(fd, `flat__${cat}__${f.code}`), `${where}: ${f.label}`, { allowZero: true });
      f.enabled = checked(fd, `flaton__${cat}__${f.code}`);
      f.exemptable = checked(fd, `flatexempt__${cat}__${f.code}`);
    }
    if (rules.voucher.basis === 'cycle') {
      rules.voucher = {
        basis: 'cycle',
        anchorPayDate: isoDate(text(fd, `voucher_anchor__${cat}`), `${where}: a known pay date`),
        cycleLengthDays: whole(text(fd, `voucher_length__${cat}`), `${where}: days between pay dates`, 1, 366),
      };
    }
  }
  const mode = text(fd, 'overtimeMode');
  if (mode !== 'fixed' && mode !== 'hours') throw new FormError('Choose how overtime is paid.');
  next.overtimeMode = mode;
  next.overtime.weekdayAndSaturdayBps = scaled(text(fd, 'ot_weekday'), 10_000, 'Overtime multiplier (weekdays and Saturdays)', 50_000);
  next.overtime.sundayAndHolidayBps = scaled(text(fd, 'ot_sunday'), 10_000, 'Overtime multiplier (Sundays and public holidays)', 50_000);
  const offloading = text(fd, 'offloadingMode');
  if (offloading !== 'fixed' && offloading !== 'hours') throw new FormError('Choose how offloading is paid.');
  next.offloadingMode = offloading;
  next.offloadingHourlyRate = pence(text(fd, 'offloadingHourlyRate'), 'Offloading rate per hour', { allowZero: true });
  next.totalsGroups = next.totalsGroups.map((g, i) => {
    const label = text(fd, `group_label__${i}`).trim();
    if (!label) throw new FormError(`Grand total ${i + 1} needs a name.`);
    return { ...g, label, code: text(fd, `group_code__${i}`).trim() };
  });
  const basis = text(fd, 'proRataBasis');
  if (basis !== 'calendar_days' && basis !== 'working_days') throw new FormError('Choose how part periods are counted.');
  next.proRataBasis = basis;
  next.deductionsApplyToAllEarnings = checked(fd, 'deductionsApplyToAllEarnings');
  next.taxYearStartMonth = whole(text(fd, 'taxYearStartMonth'), 'Tax year start month', 1, 12);
  next.transferCommissionBps = scaled(text(fd, 'transferCommission'), 100, 'Transfer commission', 10_000);
  next.netChangeWarningBps = scaled(text(fd, 'netChangeWarning'), 100, 'Net pay change warning', 100_000);
  next.salaryVoucher = {
    yearStart: monthDay(text(fd, 'voucher_year_start'), 'Salary Voucher year start'),
    max: {
      government: whole(text(fd, 'voucher_max_government'), 'Highest Salary Voucher number (Government)', 1, 13),
      expatriate: whole(text(fd, 'voucher_max_expatriate'), 'Highest Salary Voucher number (Expatriate)', 1, 13),
      contractor: whole(text(fd, 'voucher_max_contractor'), 'Highest Salary Voucher number (Contractor)', 1, 13),
    },
  };
  const cap = text(fd, 'leave_cap');
  next.leave = {
    sickDays: whole(text(fd, 'leave_sick'), 'Sick leave days', 0, 366),
    yearStart: monthDay(text(fd, 'leave_year_start'), 'Leave year start'),
    carryForwardCapDays: cap === '' ? null : whole(cap, 'Most annual leave days carried forward', 0, 999),
    proRataFirstYear: checked(fd, 'leave_prorata'),
  };
  return next;
}

const onOff = (b: boolean) => (b ? 'on' : 'off');

/** Plain-English list of what changed between two versions. Used on screen and in the audit log. */
export function describeChanges(before: PayrollSettings, after: PayrollSettings): string[] {
  const out: string[] = [];
  for (const cat of CATEGORIES) {
    const a = after.categories[cat];
    const b = before.categories[cat];
    const where = CATEGORY_LABELS[cat];
    if (a.standardHoursPerPeriod !== b.standardHoursPerPeriod) out.push(`${where}: standard hours ${b.standardHoursPerPeriod} to ${a.standardHoursPerPeriod}`);
    for (const p of a.percent) {
      const o = b.percent.find((x) => x.code === p.code);
      if (!o) continue;
      if (o.bps !== p.bps) out.push(`${where}: ${p.label} rate ${pct(o.bps)} to ${pct(p.bps)}`);
      if (o.employerBps !== p.employerBps) out.push(`${where}: employer ${p.label} rate ${pct(o.employerBps ?? 0)} to ${pct(p.employerBps ?? 0)}`);
      if (o.enabled !== p.enabled) out.push(`${where}: ${p.label} ${onOff(o.enabled)} to ${onOff(p.enabled)}`);
      if (o.exemptable !== p.exemptable) out.push(`${where}: ${p.label} ${p.exemptable ? 'no longer charged' : 'now charged'} to exempt employees`);
    }
    for (const f of a.flat) {
      const o = b.flat.find((x) => x.code === f.code);
      if (!o) continue;
      if (o.amount !== f.amount) out.push(`${where}: ${f.label} ${gbp(o.amount)} to ${gbp(f.amount)}`);
      if (o.enabled !== f.enabled) out.push(`${where}: ${f.label} ${onOff(o.enabled)} to ${onOff(f.enabled)}`);
      if (o.exemptable !== f.exemptable) out.push(`${where}: ${f.label} ${f.exemptable ? 'no longer charged' : 'now charged'} to exempt employees`);
    }
    if (JSON.stringify(a.voucher) !== JSON.stringify(b.voucher) && a.voucher.basis === 'cycle' && b.voucher.basis === 'cycle') {
      out.push(`${where}: Salary Voucher pay dates every ${b.voucher.cycleLengthDays} days from ${b.voucher.anchorPayDate} to every ${a.voucher.cycleLengthDays} days from ${a.voucher.anchorPayDate}`);
    }
  }
  const mult = (bps: number) => `${pct(bps / 100)}`.replace('%', 'x');
  if (before.overtimeMode !== after.overtimeMode) out.push(`Overtime paid ${before.overtimeMode === 'fixed' ? 'as a fixed amount' : 'from hours'} to ${after.overtimeMode === 'fixed' ? 'as a fixed amount' : 'from hours'}`);
  if (before.overtime.weekdayAndSaturdayBps !== after.overtime.weekdayAndSaturdayBps) out.push(`Overtime weekdays and Saturdays ${mult(before.overtime.weekdayAndSaturdayBps)} to ${mult(after.overtime.weekdayAndSaturdayBps)}`);
  if (before.overtime.sundayAndHolidayBps !== after.overtime.sundayAndHolidayBps) out.push(`Overtime Sundays and public holidays ${mult(before.overtime.sundayAndHolidayBps)} to ${mult(after.overtime.sundayAndHolidayBps)}`);
  if (before.offloadingMode !== after.offloadingMode) out.push(`Offloading paid ${before.offloadingMode === 'fixed' ? 'as a fixed amount' : 'from hours'} to ${after.offloadingMode === 'fixed' ? 'as a fixed amount' : 'from hours'}`);
  if (before.offloadingHourlyRate !== after.offloadingHourlyRate) out.push(`Offloading rate per hour ${gbp(before.offloadingHourlyRate)} to ${gbp(after.offloadingHourlyRate)}`);
  after.totalsGroups.forEach((g, i) => {
    const b = before.totalsGroups[i];
    if (b && (b.label !== g.label || b.code !== g.code)) out.push(`Grand total "${b.label}" (${b.code}) to "${g.label}" (${g.code})`);
  });
  if (before.proRataBasis !== after.proRataBasis) out.push(`Part periods counted by ${before.proRataBasis === 'calendar_days' ? 'calendar' : 'working'} days to ${after.proRataBasis === 'calendar_days' ? 'calendar' : 'working'} days`);
  if (before.deductionsApplyToAllEarnings !== after.deductionsApplyToAllEarnings) out.push(`Percentage deductions on all earnings: ${onOff(before.deductionsApplyToAllEarnings)} to ${onOff(after.deductionsApplyToAllEarnings)}`);
  if (before.taxYearStartMonth !== after.taxYearStartMonth) out.push(`Tax year starts in month ${before.taxYearStartMonth} to month ${after.taxYearStartMonth}`);
  if (before.transferCommissionBps !== after.transferCommissionBps) out.push(`Transfer commission ${pct(before.transferCommissionBps)} to ${pct(after.transferCommissionBps)}`);
  if (before.netChangeWarningBps !== after.netChangeWarningBps) out.push(`Net pay change warning ${pct(before.netChangeWarningBps)} to ${pct(after.netChangeWarningBps)}`);
  if (before.salaryVoucher.yearStart !== after.salaryVoucher.yearStart) out.push(`Salary Voucher year starts ${before.salaryVoucher.yearStart} to ${after.salaryVoucher.yearStart}`);
  for (const c of CATEGORIES) {
    if (before.salaryVoucher.max[c] !== after.salaryVoucher.max[c]) out.push(`Highest Salary Voucher number (${CATEGORY_LABELS[c]}) ${before.salaryVoucher.max[c]} to ${after.salaryVoucher.max[c]}`);
  }
  if (before.leave.sickDays !== after.leave.sickDays) out.push(`Sick leave days ${before.leave.sickDays} to ${after.leave.sickDays}`);
  if (before.leave.yearStart !== after.leave.yearStart) out.push(`Leave year starts ${before.leave.yearStart} to ${after.leave.yearStart}`);
  if (before.leave.carryForwardCapDays !== after.leave.carryForwardCapDays) out.push(`Most annual leave carried forward ${before.leave.carryForwardCapDays ?? 'no cap'} to ${after.leave.carryForwardCapDays ?? 'no cap'}`);
  if (before.leave.proRataFirstYear !== after.leave.proRataFirstYear) out.push(`First-year annual leave pro-rated: ${onOff(before.leave.proRataFirstYear)} to ${onOff(after.leave.proRataFirstYear)}`);
  return out;
}
