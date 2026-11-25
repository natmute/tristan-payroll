import { describe, it, expect } from 'vitest';
import { defaultSettings, leaveBalance, type LeaveBalanceInput, type LeaveSettings } from '../src';

const settings = defaultSettings.leave; // 25 sick days, leave year from 1 December, no cap
const base: LeaveBalanceInput = {
  annualDaysPerYear: 21, startDate: '2015-03-02',
  carriedForwardDays: 4, carriedIntoYear: '2025-12-01', leaveInLieuDays: 1.5, taken: [], asOf: '2025-12-10',
};
const annual = (date: string, days: number) => ({ date, days, countsAgainst: 'annual' as const });
const sick = (date: string, days: number) => ({ date, days, countsAgainst: 'sick' as const });

describe('leaveBalance', () => {
  it('first leave year: opening balance + tier entitlement - taken; Leave in Lieu passed through', () => {
    const b = leaveBalance({ ...base, taken: [annual('2026-03-09', 5), annual('2026-08-17', 2.5)] }, settings);
    expect(b.leaveYear).toEqual({ start: '2025-12-01', end: '2026-11-30' });
    expect(b.annual).toEqual({ broughtForward: 4, entitlement: 21, taken: 7.5, remaining: 17.5 });
    expect(b.leaveInLieuDays).toBe(1.5);
  });

  it('unused annual leave rolls into the next year, with no cap by default', () => {
    const b = leaveBalance({ ...base, asOf: '2026-12-14', taken: [annual('2026-03-09', 5), annual('2026-12-07', 3)] }, settings);
    expect(b.leaveYear.start).toBe('2026-12-01');
    expect(b.annual).toEqual({ broughtForward: 4 + 21 - 5, entitlement: 21, taken: 3, remaining: 20 + 21 - 3 });
  });

  it('rolls over several years', () => {
    const b = leaveBalance({ ...base, asOf: '2028-12-01', taken: [annual('2026-06-01', 21), annual('2027-06-01', 11)] }, settings);
    // Leave years Dec 2025, Dec 2026 (11 taken) and Dec 2027 (none taken) all roll into Dec 2028.
    expect(b.annual.broughtForward).toBe(4 + (21 - 21) + (21 - 11) + 21);
  });

  it('a cap on carried-forward days is a setting', () => {
    const capped: LeaveSettings = { ...settings, carryForwardCapDays: 10 };
    expect(leaveBalance({ ...base, asOf: '2026-12-14' }, capped).annual.broughtForward).toBe(10);
  });

  it('sick leave resets each leave year and never accumulates', () => {
    const taken = [sick('2026-02-02', 2), sick('2026-11-30', 1), sick('2026-12-01', 3)];
    const thisYear = leaveBalance({ ...base, asOf: '2026-11-30', taken }, settings);
    expect(thisYear.sick).toEqual({ entitlement: 25, taken: 3, remaining: 22 });
    const nextYear = leaveBalance({ ...base, asOf: '2026-12-01', taken }, settings);
    expect(nextYear.sick).toEqual({ entitlement: 25, taken: 3, remaining: 22 });
    expect(nextYear.annual.broughtForward).toBe(4 + 21); // sick days never touch annual leave
  });

  it('leave with no balance effect is ignored', () => {
    const b = leaveBalance({ ...base, taken: [{ date: '2026-01-05', days: 2, countsAgainst: 'none' }] }, settings);
    expect(b.annual.taken).toBe(0);
    expect(b.sick.taken).toBe(0);
  });

  it('a starter gets nothing for years before they started, and the full tier for their first year by default', () => {
    const starter = { ...base, startDate: '2026-11-30', carriedForwardDays: 0, annualDaysPerYear: 15 };
    expect(leaveBalance({ ...starter, asOf: '2026-11-30' }, settings).annual.entitlement).toBe(15);
    expect(leaveBalance({ ...starter, startDate: '2026-12-02', asOf: '2026-12-10' }, settings).annual.broughtForward).toBe(0);
  });

  it('first-year pro-rata is a setting: the share of the year left, to the nearest half day', () => {
    const pr: LeaveSettings = { ...settings, proRataFirstYear: true };
    // Starts 1 June 2026: 183 of 365 days left in the year to 30 Nov 2026. 21 x 183 / 365 = 10.53 -> 10.5
    expect(leaveBalance({ ...base, startDate: '2026-06-01', carriedForwardDays: 0 }, pr).annual.entitlement).toBe(10.5);
  });

  it('the leave year start is a setting', () => {
    const april: LeaveSettings = { ...settings, yearStart: '04-01' };
    expect(leaveBalance({ ...base, carriedIntoYear: '2025-04-01', asOf: '2025-12-10' }, april).leaveYear)
      .toEqual({ start: '2025-04-01', end: '2026-03-31' });
  });

  it('refuses a date before the opening balance year', () => {
    expect(() => leaveBalance({ ...base, asOf: '2025-11-30' }, settings)).toThrow();
  });
});
