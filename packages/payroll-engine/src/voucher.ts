// Salary Voucher number: the pay period number printed on every payslip in a run (1 to 13 for Government, 1 to 12 for monthly staff, by default).
import { addDays, daysBetween, parseMonthDay, yearContaining } from './dates';
import type { Category, PayrollSettings } from './settings';

export interface SalaryVoucher {
  /** The default number. May be above `max`: then an administrator must set it by hand. */
  number: number;
  /** True when `number` is above the category's settings.salaryVoucher.max (a blocking pre-run check). */
  aboveMax: boolean;
  /** False when the pay date is not one of the category's regular pay dates (cycle basis only). */
  onCycle: boolean;
}

/**
 * The default Salary Voucher number for a pay date: its position in the voucher year
 * (settings.salaryVoucher.yearStart, default 1 December). Government: pay dates every cycleLengthDays from
 * the anchor date, so with the defaults 15 Dec 2025 = 1, 16 Nov 2026 = 13 and 14 Dec 2026 = 1.
 * Monthly categories: the month's position (Dec = 1 to Nov = 12). Never throws on a valid date and settings.
 */
export function salaryVoucherFor(payDate: string, settings: PayrollSettings, category: Category = 'government'): SalaryVoucher {
  const yearStart = settings.salaryVoucher.yearStart;
  const max = settings.salaryVoucher.max[category];
  const year = yearContaining(payDate, yearStart);
  const rule = settings.categories[category].voucher;

  if (rule.basis === 'month') {
    const start = parseMonthDay(yearStart);
    const [py, pm, pd] = payDate.split('-').map(Number);
    const [sy, sm] = year.start.split('-').map(Number);
    const months = (py - sy) * 12 + (pm - sm) - (pd < start.day ? 1 : 0);
    const number = months + 1;
    return { number, aboveMax: number > max, onCycle: true };
  }

  const length = rule.cycleLengthDays;
  if (!Number.isInteger(length) || length < 1) throw new Error('The pay cycle length must be a whole number of days.');
  const offset = daysBetween(rule.anchorPayDate, payDate);
  const onCycle = ((offset % length) + length) % length === 0;
  // The first regular pay date on or after the start of the voucher year.
  const first = addDays(rule.anchorPayDate, Math.ceil(daysBetween(rule.anchorPayDate, year.start) / length) * length);
  const sinceFirst = daysBetween(first, payDate);
  const number = sinceFirst < 0 ? 1 : Math.floor(sinceFirst / length) + 1;
  return { number, aboveMax: number > max, onCycle };
}
