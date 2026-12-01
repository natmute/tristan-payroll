// Building a payroll run: who is included, part-period pay, pre-run checks, and the comparison
// with the previous run. Pure functions only. No database, UI or network code.
import {
  calculatePayslip, SALARY_KEY,
  type EmployeeInput, type OvertimeKind, type PayLine, type PayslipResult, type RecurringDeductionInput,
} from './calculate';
import { DAY_MS, toIso, toUtc } from './dates';
import type { Category, PayrollSettings } from './settings';
import type { SalaryVoucher } from './voucher';

/** Inclusive dates, "YYYY-MM-DD". */
export interface Period {
  start: string;
  end: string;
}

export interface RunRecurringDeduction {
  id: string;
  key: string;
  label: string;
  /** Pence per pay period. */
  amount: number;
  /** Optional dates. The deduction is taken in every run whose period overlaps them. */
  startDate: string | null;
  endDate: string | null;
  /** Shortfall from earlier runs, in pence. Still collected after the end date. */
  carriedForward: number;
}

export interface RunEmployee {
  id: string;
  category: Category;
  departmentId: string | null;
  /** The department is exempt from employer pension (see EmployeeInput.employerPensionExempt). */
  employerPensionExempt: boolean;
  /** This run's earnings for a full period (the standing amounts, edited for this run if needed). */
  earnings: PayLine[];
  /** Normal hours in a full period (employee, else department), for the overtime hourly rate. Null: the category's. */
  normalHoursPerPeriod?: number | null;
  /** Offloading hours this run (offloadingMode = 'hours'). */
  offloadingHours?: number;
  exemptFromTaxCommunityMedical: boolean;
  startDate: string;
  endDate: string | null;
  /** In display order. */
  recurringDeductions: RunRecurringDeduction[];
  overtimeHours?: { kind: OvertimeKind; hours: number }[];
}

/** One payslip line of a run. `input` is everything the calculation used, so it can be reproduced. */
export interface RunLine {
  employeeId: string;
  departmentId: string | null;
  input: EmployeeInput;
  result: PayslipResult;
}

/**
 * Days in an inclusive range. 'working_days' counts Monday to Friday, leaving out public holidays
 * (client, 1 Dec 2026). `publicHolidays` are "YYYY-MM-DD" dates from the list in Lists & Codes.
 */
export function countDays(
  startIso: string, endIso: string, basis: PayrollSettings['proRataBasis'], publicHolidays: readonly string[] = [],
): number {
  const holidays = new Set(publicHolidays);
  let n = 0;
  for (let t = toUtc(startIso); t <= toUtc(endIso); t += DAY_MS) {
    if (basis === 'calendar_days') { n++; continue; }
    const dow = new Date(t).getUTCDay();
    if (dow >= 1 && dow <= 5 && !holidays.has(toIso(t))) n++;
  }
  return n;
}

/**
 * The recurring deductions due in a period. A deduction is due when its dates overlap the period
 * (TODO(client): confirm overlap, not the pay date, decides). A deduction that has ended but still has a
 * carried-forward shortfall is collected until the shortfall is paid. One that has not started yet is not due.
 */
export function deductionsDue(list: RunRecurringDeduction[], period: Period): RecurringDeductionInput[] {
  const due: RecurringDeductionInput[] = [];
  for (const d of list) {
    if (d.startDate && d.startDate > period.end) continue;
    const ended = !!d.endDate && d.endDate < period.start;
    if (ended && d.carriedForward <= 0) continue;
    due.push({ id: d.id, key: d.key, label: d.label, amount: ended ? 0 : d.amount, carriedForward: d.carriedForward });
  }
  return due;
}

/**
 * Turns employees into payslip lines for a period. Employees who started after the period ended,
 * or left before it began, are left out. Starters and leavers are paid by days worked
 * (on working days, public holidays are not counted).
 */
export function buildRun(employees: RunEmployee[], period: Period, settings: PayrollSettings, publicHolidays: readonly string[] = []): RunLine[] {
  if (period.end < period.start) throw new Error('Period end is before period start.');
  const daysInPeriod = countDays(period.start, period.end, settings.proRataBasis, publicHolidays);
  if (daysInPeriod === 0) throw new Error('The period has no payable days.');

  const lines: RunLine[] = [];
  for (const e of employees) {
    if (e.startDate > period.end) continue;
    if (e.endDate && e.endDate < period.start) continue;

    const from = e.startDate > period.start ? e.startDate : period.start;
    const to = e.endDate && e.endDate < period.end ? e.endDate : period.end;
    const daysWorked = countDays(from, to, settings.proRataBasis, publicHolidays);

    const input: EmployeeInput = {
      category: e.category,
      earnings: e.earnings.map((x) => ({ ...x })),
      exemptFromTaxCommunityMedical: e.exemptFromTaxCommunityMedical,
      employerPensionExempt: e.employerPensionExempt,
      recurringDeductions: deductionsDue(e.recurringDeductions, period),
      overtimeHours: e.overtimeHours,
      normalHoursPerPeriod: e.normalHoursPerPeriod ?? null,
      offloadingHours: e.offloadingHours,
      proRata: daysWorked < daysInPeriod ? { daysWorked, daysInPeriod } : undefined,
    };
    lines.push({ employeeId: e.id, departmentId: e.departmentId, input, result: calculatePayslip(input, settings) });
  }
  return lines;
}

// ---- Pre-run checks ----

export interface Issue {
  code: 'no_salary' | 'negative_net' | 'part_period' | 'no_deductions' | 'carried_forward' | 'net_change'
    | 'voucher_missing' | 'voucher_out_of_range' | 'voucher_off_cycle';
  /** null for an issue with the run as a whole (e.g. the Salary Voucher number). */
  employeeId: string | null;
  /** Does not include the employee's name. The screen adds it. */
  message: string;
}

export interface CheckResult {
  blocking: Issue[];
  warnings: Issue[];
}

/** The run's Salary Voucher number: the one chosen, and the default the engine worked out (salaryVoucherFor). */
export interface VoucherCheck {
  selected: number | null;
  computed: SalaryVoucher;
  max: number;
}

const salaryOf = (l: RunLine) => l.input.earnings.filter((e) => e.key === SALARY_KEY).reduce((s, e) => s + e.amount, 0);

/** Blocking errors stop approval. Warnings are shown for the approver to read. */
export function checkRun(lines: RunLine[], changes: Comparison['changes'] = [], voucher?: VoucherCheck): CheckResult {
  const blocking: Issue[] = [];
  const warnings: Issue[] = [];

  if (voucher) {
    const { selected, computed, max } = voucher;
    if (selected === null) {
      blocking.push({
        code: 'voucher_missing', employeeId: null,
        message: computed.aboveMax
          ? `The Salary Voucher number works out as ${computed.number}, above ${max}. An administrator must set it by hand.`
          : 'Choose the Salary Voucher number.',
      });
    } else if (!Number.isInteger(selected) || selected < 1 || selected > max) {
      blocking.push({ code: 'voucher_out_of_range', employeeId: null, message: `The Salary Voucher number must be 1 to ${max}.` });
    }
    if (!computed.onCycle) {
      warnings.push({ code: 'voucher_off_cycle', employeeId: null, message: 'The pay date is not on the usual pay cycle. Check the Salary Voucher number.' });
    }
  }

  for (const l of lines) {
    const id = l.employeeId;
    if (salaryOf(l) === 0) blocking.push({ code: 'no_salary', employeeId: id, message: 'Has no salary set.' });
    if (l.result.netPay < 0) blocking.push({ code: 'negative_net', employeeId: id, message: 'Net pay is negative: statutory deductions are more than pay.' });
    if (l.input.proRata) {
      warnings.push({
        code: 'part_period', employeeId: id,
        message: `Part period: paid for ${l.input.proRata.daysWorked} of ${l.input.proRata.daysInPeriod} days (new starter or leaver).`,
      });
    }
    if (l.input.recurringDeductions.length === 0) {
      warnings.push({ code: 'no_deductions', employeeId: id, message: 'Has no recurring deductions.' });
    }
    if (l.result.carriedForward.length > 0) {
      warnings.push({ code: 'carried_forward', employeeId: id, message: 'Deductions are more than net pay: the rest carries forward to the next run.' });
    }
  }
  for (const c of changes.filter((x) => x.flagged)) {
    warnings.push({ code: 'net_change', employeeId: c.employeeId, message: `Net pay changed a lot since the previous run: ${c.reasons.join(', ')}.` });
  }
  return { blocking, warnings };
}

// ---- Comparison with the previous run ----

export interface RunTotals {
  gross: number;
  deductions: number;
  net: number;
}

export interface Comparison {
  current: RunTotals;
  previous: RunTotals;
  changes: {
    employeeId: string;
    previousNet: number;
    currentNet: number;
    /** Change in net pay as basis points of the previous net (1000 = 10%). */
    bps: number;
    flagged: boolean;
    reasons: string[];
  }[];
  /** In this run but not the previous one. */
  added: string[];
  /** In the previous run but not this one. */
  removed: string[];
}

export function totalsOf(lines: RunLine[]): RunTotals {
  return lines.reduce(
    (t, l) => ({ gross: t.gross + l.result.totalPay, deductions: t.deductions + l.result.totalDeductions, net: t.net + l.result.netPay }),
    { gross: 0, deductions: 0, net: 0 },
  );
}

const keyOf = (items: { key: string; amount: number }[]) => JSON.stringify(items.map((d) => [d.key, d.amount]).sort());
const allowancesKey = (l: RunLine) => keyOf(l.input.earnings.filter((e) => e.key !== SALARY_KEY && e.amount !== 0));
const deductionsKey = (l: RunLine) => keyOf(l.input.recurringDeductions);
const carriedIn = (l: RunLine) => l.input.recurringDeductions.reduce((s, d) => s + (d.carriedForward ?? 0), 0);
const carriedOut = (l: RunLine) => l.result.carriedForward.reduce((s, d) => s + d.amount, 0);

/** Employees whose net pay moved by more than `thresholdBps` are flagged, with the likely reasons. */
export function compareRuns(current: RunLine[], previous: RunLine[], thresholdBps: number): Comparison {
  const prev = new Map(previous.map((l) => [l.employeeId, l]));
  const cur = new Map(current.map((l) => [l.employeeId, l]));
  const changes: Comparison['changes'] = [];

  for (const c of current) {
    const p = prev.get(c.employeeId);
    if (!p || p.result.netPay === c.result.netPay) continue;
    const bps = p.result.netPay === 0 ? 10000 : Math.round(((c.result.netPay - p.result.netPay) * 10000) / p.result.netPay);

    const reasons: string[] = [];
    if (salaryOf(p) !== salaryOf(c)) reasons.push('salary changed');
    if (allowancesKey(p) !== allowancesKey(c)) reasons.push('allowances changed');
    if (deductionsKey(p) !== deductionsKey(c)) reasons.push('deductions changed');
    if (carriedIn(p) !== carriedIn(c) || carriedOut(p) !== carriedOut(c)) reasons.push('carried-forward deductions');
    if (!!p.input.proRata !== !!c.input.proRata) reasons.push(c.input.proRata ? 'part period' : 'back to a full period');
    if (JSON.stringify(p.input.overtimeHours ?? []) !== JSON.stringify(c.input.overtimeHours ?? [])) reasons.push('overtime hours changed');
    if ((p.input.offloadingHours ?? 0) !== (c.input.offloadingHours ?? 0)) reasons.push('offloading hours changed');
    if (p.input.exemptFromTaxCommunityMedical !== c.input.exemptFromTaxCommunityMedical) reasons.push('exemption changed');
    if (reasons.length === 0) reasons.push('rates or settings changed');

    changes.push({
      employeeId: c.employeeId, previousNet: p.result.netPay, currentNet: c.result.netPay,
      bps, flagged: Math.abs(bps) > thresholdBps, reasons,
    });
  }

  return {
    current: totalsOf(current),
    previous: totalsOf(previous),
    changes,
    added: current.filter((l) => !prev.has(l.employeeId)).map((l) => l.employeeId),
    removed: previous.filter((l) => !cur.has(l.employeeId)).map((l) => l.employeeId),
  };
}
