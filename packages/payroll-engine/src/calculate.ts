import { hoursTimesRate, percentOf } from './money';
import type { Category, PayrollSettings } from './settings';

export type OvertimeKind = 'weekday' | 'saturday' | 'sunday' | 'public_holiday';

// Engine keys: stable names shared with earning_types.engine_key and deduction_types.engine_key in the database.
// Labels and accounting codes are data and can change; these keys do not.
export const SALARY_KEY = 'salary';
export const OVERTIME_KEY = 'overtime';
export const OFFLOADING_KEY = 'offloading';
export const TRANSFERS_KEY = 'transfers';
export const COMMISSION_KEY = 'transfer_commission';

/** An earning or deduction line. `key` identifies its type; amounts are pence. */
export interface PayLine {
  key: string;
  label: string;
  amount: number;
}

/** A recurring deduction due this run. `id` is the source row, so a carried-forward shortfall can be written back to it. */
export interface RecurringDeductionInput {
  id?: string;
  key: string;
  label: string;
  /** Pence per pay period. */
  amount: number;
  /** Shortfall from earlier runs, added to this run's amount. */
  carriedForward?: number;
}

export interface EmployeeInput {
  category: Category;
  /** Full-period amounts, in pence, before any part-period scaling. Salary has key 'salary'. */
  earnings: PayLine[];
  /**
   * Pays pension only (no tax, community service, medical tax or Disaster Fund). Client, 1 Dec 2026: staff who have
   * reached retirement age. TODO(client): what is the retirement age? A tick on the employee record for now.
   */
  exemptFromTaxCommunityMedical: boolean;
  /**
   * The employee's department is exempt from employer pension. Employee pension is still deducted.
   * TODO(client): does the exemption cover the employee share too?
   */
  employerPensionExempt?: boolean;
  /** In the order they should be taken (display order). When pay runs out, the last ones are cut first. */
  recurringDeductions: RecurringDeductionInput[];
  /** Hours worked by kind. Only change pay when overtimeMode = 'hours'. Hours may be fractional (e.g. 1.5). */
  overtimeHours?: { kind: OvertimeKind; hours: number }[];
  /**
   * Normal hours in a full period, for the overtime hourly rate: the employee's working hours, else the department's
   * normal hours. Omitted: the category's standardHoursPerPeriod.
   */
  normalHoursPerPeriod?: number | null;
  /** Offloading hours this run. Only change pay when offloadingMode = 'hours'. */
  offloadingHours?: number;
  /** For starters and leavers. Omit for a full period. */
  proRata?: { daysWorked: number; daysInPeriod: number };
}

export interface DeductionLine extends PayLine {
  /** The recurring deduction row this came from, if any. */
  sourceId?: string;
}

export interface CarriedForward {
  sourceId?: string;
  key: string;
  /** Pence not collected this run, due on the next. */
  amount: number;
}

export interface PayslipResult {
  /** After part-period scaling and (in 'hours' mode) the calculated overtime. Lines at £0.00 are kept; the payslip hides them. */
  earnings: PayLine[];
  /** All earnings. */
  totalPay: number;
  /** Statutory lines first (in settings order), then recurring deductions (with Commission after Transfers). */
  deductions: DeductionLine[];
  totalDeductions: number;
  netPay: number;
  employerPension: number;
  /** Recurring deductions not fully collected because pay ran out. TODO(client): cap and carry forward, or allow negative? */
  carriedForward: CarriedForward[];
}

const sum = (lines: { amount: number }[]) => lines.reduce((s, l) => s + l.amount, 0);

/**
 * The largest transfer t, up to `due`, such that t plus its commission fits in `room`.
 * Commission is always the set percentage of what is actually transferred.
 */
function largestTransferWithin(due: number, room: number, bps: number): number {
  const fits = (t: number) => t + percentOf(t, bps) <= room;
  if (fits(due)) return due;
  let t = Math.min(due, Math.floor((room * 10000) / (10000 + bps)));
  while (t > 0 && !fits(t)) t--;
  while (t < due && fits(t + 1)) t++;
  return Math.max(0, t);
}

export function calculatePayslip(emp: EmployeeInput, settings: PayrollSettings): PayslipResult {
  const rules = settings.categories[emp.category];
  if (!rules) throw new Error(`No payroll rules for category "${emp.category}".`);

  // Starters/leavers: the earnings in proRataEarningKeys are paid by days worked, rounded half-up.
  const scaled = new Set(settings.proRataEarningKeys);
  const scale = (amt: number) =>
    emp.proRata ? Math.floor((amt * emp.proRata.daysWorked * 2 + emp.proRata.daysInPeriod) / (emp.proRata.daysInPeriod * 2)) : amt;
  const earnings: PayLine[] = emp.earnings.map((e) => ({ ...e, amount: scaled.has(e.key) ? scale(e.amount) : e.amount }));

  // A calculated earning replaces the typed amount on its line (or is added if the line is missing).
  const setEarning = (key: string, label: string, amount: number) => {
    const line = earnings.find((e) => e.key === key);
    if (line) line.amount = amount;
    else earnings.push({ key, label, amount });
  };

  // overtimeMode 'hours': hourly rate from the FULL-period salary, so pro-rata does not change it. Normal hours come
  // from the employee, else the department (both passed in as normalHoursPerPeriod), else the category setting.
  // In 'fixed' mode, hours do not change pay.
  if (settings.overtimeMode === 'hours') {
    const fullSalary = sum(emp.earnings.filter((e) => e.key === SALARY_KEY));
    const normalHours = emp.normalHoursPerPeriod && emp.normalHoursPerPeriod > 0 ? emp.normalHoursPerPeriod : rules.standardHoursPerPeriod;
    let overtimePay = 0;
    for (const ot of emp.overtimeHours ?? []) {
      const bps = ot.kind === 'sunday' || ot.kind === 'public_holiday'
        ? settings.overtime.sundayAndHolidayBps
        : settings.overtime.weekdayAndSaturdayBps;
      // pay = salary x hours x multiplier / normal hours, rounded once per entry
      overtimePay += percentOf(Math.round((fullSalary * ot.hours) / normalHours), bps);
    }
    setEarning(OVERTIME_KEY, 'Overtime Allowance', overtimePay);
  }

  // offloadingMode 'hours': hours x the hourly rate (client, 1 Dec 2026: £3.41). Not pro-rated: the hours are the run's.
  if (settings.offloadingMode === 'hours') {
    setEarning(OFFLOADING_KEY, 'Offloading Allowance', hoursTimesRate(emp.offloadingHours ?? 0, settings.offloadingHourlyRate));
  }

  const totalPay = sum(earnings);
  const base = new Set(settings.percentBaseEarningKeys);
  const percentBase = settings.deductionsApplyToAllEarnings ? totalPay : sum(earnings.filter((e) => base.has(e.key)));

  // Statutory deductions: each percentage calculated separately on the base, then flat amounts.
  const deductions: DeductionLine[] = [];
  let employerPension = 0;
  for (const r of rules.percent) {
    if (!r.enabled || (r.exemptable && emp.exemptFromTaxCommunityMedical)) continue;
    deductions.push({ key: r.code, label: r.label, amount: percentOf(percentBase, r.bps) });
    if (r.employerBps && !emp.employerPensionExempt) employerPension += percentOf(percentBase, r.employerBps);
  }
  for (const f of rules.flat) {
    if (!f.enabled || (f.exemptable && emp.exemptFromTaxCommunityMedical)) continue;
    deductions.push({ key: f.code, label: f.label, amount: f.amount });
  }

  // Recurring deductions, in order, never taking net pay below zero. What does not fit is carried forward.
  // Statutory deductions are never cut: if they alone exceed pay, net pay goes negative and the run is blocked.
  // TODO(client): cap and carry forward (current), or allow negative? Which deductions are cut first?
  let room = Math.max(0, totalPay - sum(deductions));
  const carriedForward: CarriedForward[] = [];
  for (const r of emp.recurringDeductions) {
    const due = r.amount + (r.carriedForward ?? 0);
    const withCommission = r.key === TRANSFERS_KEY && settings.transferCommissionBps > 0;
    const taken = withCommission ? largestTransferWithin(due, room, settings.transferCommissionBps) : Math.min(due, room);
    deductions.push({ key: r.key, label: r.label, amount: taken, sourceId: r.id });
    room -= taken;
    // Transfers carry a commission, as its own line (the ledger keeps it separate, code 4833-1).
    if (withCommission && taken > 0) {
      const commission = percentOf(taken, settings.transferCommissionBps);
      deductions.push({ key: COMMISSION_KEY, label: 'Commission', amount: commission, sourceId: r.id });
      room -= commission;
    }
    if (due > taken) carriedForward.push({ sourceId: r.id, key: r.key, amount: due - taken });
  }

  const totalDeductions = sum(deductions);
  return { earnings, totalPay, deductions, totalDeductions, netPay: totalPay - totalDeductions, employerPension, carriedForward };
}
