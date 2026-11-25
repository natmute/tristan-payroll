// Leave balances. Days, not money. Half days are allowed (e.g. 2.5), and halves add up exactly.
import { daysBetween, nextYear, yearContaining, type YearRange } from './dates';
import type { LeaveSettings } from './settings';

export interface LeaveTakenEntry {
  date: string;
  days: number;
  /** From the leave reason: which balance the days come off. */
  countsAgainst: 'annual' | 'sick' | 'none';
}

export interface LeaveBalanceInput {
  /** From the employee's leave tier (New Recruit 15, Standard 21, HOD 25). */
  annualDaysPerYear: number;
  /** Employment start date. No entitlement for leave years that end before it. */
  startDate: string;
  /** Opening balance: unused annual days carried into the leave year that contains `carriedIntoYear`. */
  carriedForwardDays: number;
  carriedIntoYear: string;
  /** Entered by an administrator. No pay effect. TODO(client): days or a £ payout? */
  leaveInLieuDays: number;
  taken: LeaveTakenEntry[];
  /** The balance is worked out for the leave year containing this date. */
  asOf: string;
}

export interface LeaveBalance {
  leaveYear: YearRange;
  annual: {
    /** Unused days from earlier leave years (negative if more was taken than was due). */
    broughtForward: number;
    entitlement: number;
    taken: number;
    remaining: number;
  };
  sick: { entitlement: number; taken: number; remaining: number };
  leaveInLieuDays: number;
}

/**
 * Annual leave accumulates: unused days roll into the next leave year (capped by settings.carryForwardCapDays,
 * no cap by default). Sick leave resets every leave year and never accumulates.
 * The entitlement for every year is the employee's current tier. TODO(client): should a tier change apply to past years?
 */
export function leaveBalance(input: LeaveBalanceInput, settings: LeaveSettings): LeaveBalance {
  const current = yearContaining(input.asOf, settings.yearStart);
  let year = yearContaining(input.carriedIntoYear, settings.yearStart);
  if (year.start > current.start) throw new Error('The date asked for is before the leave year of the opening balance.');

  const entitlementFor = (y: YearRange): number => {
    if (input.startDate > y.end) return 0;
    if (!settings.proRataFirstYear || input.startDate <= y.start) return input.annualDaysPerYear;
    // Started during this leave year: the share of the year left, to the nearest half day.
    const share = (input.annualDaysPerYear * (daysBetween(input.startDate, y.end) + 1)) / (daysBetween(y.start, y.end) + 1);
    return Math.round(share * 2) / 2;
  };
  const takenIn = (y: YearRange, kind: LeaveTakenEntry['countsAgainst']) =>
    input.taken.filter((t) => t.countsAgainst === kind && t.date >= y.start && t.date <= y.end).reduce((s, t) => s + t.days, 0);

  let broughtForward = input.carriedForwardDays;
  while (year.start < current.start) {
    broughtForward = broughtForward + entitlementFor(year) - takenIn(year, 'annual');
    if (settings.carryForwardCapDays !== null) broughtForward = Math.min(broughtForward, settings.carryForwardCapDays);
    year = nextYear(year);
  }

  const entitlement = entitlementFor(current);
  const annualTaken = takenIn(current, 'annual');
  const sickTaken = takenIn(current, 'sick');
  return {
    leaveYear: current,
    annual: { broughtForward, entitlement, taken: annualTaken, remaining: broughtForward + entitlement - annualTaken },
    sick: { entitlement: settings.sickDays, taken: sickTaken, remaining: settings.sickDays - sickTaken },
    leaveInLieuDays: input.leaveInLieuDays,
  };
}
