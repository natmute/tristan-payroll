import { describe, it, expect } from 'vitest';
import { defaultSettings, leaveBalance, serviceAnniversary, type LeaveBalanceInput, type LeaveSettings } from '../src';

// The mechanism is tested on a December leave year with no cap (the settings before 1 Dec 2026), so the dates below
// stay readable. The client's answers of 1 Dec 2026 (April leave year, 120-day cap, New Recruit to Standard after
// 5 years) have their own tests at the end.
const settings: LeaveSettings = { ...defaultSettings.leave, yearStart: '12-01', carryForwardCapDays: null };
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

describe('leaveBalance: the client answers of 1 Dec 2026', () => {
  const client = defaultSettings.leave;
  const april: LeaveBalanceInput = { ...base, carriedIntoYear: '2026-04-01', asOf: '2026-12-01' };

  it('the leave year runs 1 April to 31 March', () => {
    expect(client.yearStart).toBe('04-01');
    expect(leaveBalance(april, client).leaveYear).toEqual({ start: '2026-04-01', end: '2027-03-31' });
  });

  it('carried-forward annual leave is capped at 120 days', () => {
    expect(client.carryForwardCapDays).toBe(120);
    const b = leaveBalance({ ...april, carriedForwardDays: 110, asOf: '2027-04-01' }, client);
    expect(b.annual.broughtForward).toBe(120); // 110 + 21 unused = 131, capped
  });

  it('New Recruit moves to Standard from the leave year in which 5 years of service are completed', () => {
    const recruit = { ...april, annualDaysPerYear: 15, startDate: '2022-07-11', promotion: { afterYears: 5, annualDaysPerYear: 21 } };
    const now = leaveBalance(recruit, client); // leave year Apr 2026 to Mar 2027: not yet 5 years
    expect(now.annual.entitlement).toBe(15);
    expect(now.promotion).toEqual({ on: '2027-07-11', annualDaysPerYear: 21 });
    const later = leaveBalance({ ...recruit, asOf: '2027-04-01' }, client); // Apr 2027 to Mar 2028 contains 11 Jul 2027
    expect(later.annual.entitlement).toBe(21);
    expect(later.annual.broughtForward).toBe(4 + 15); // the earlier year was still at 15
  });

  it('someone already past 5 years gets the higher figure; no promotion means none', () => {
    const long = { ...april, annualDaysPerYear: 15, startDate: '2015-03-02', promotion: { afterYears: 5, annualDaysPerYear: 21 } };
    expect(leaveBalance(long, client).annual.entitlement).toBe(21);
    expect(leaveBalance(april, client).promotion).toBeNull();
  });

  it('a service anniversary of 29 February falls on 28 February in other years', () => {
    expect(serviceAnniversary('2024-02-29', 5)).toBe('2029-02-28');
    expect(serviceAnniversary('2024-02-29', 4)).toBe('2028-02-29');
    expect(serviceAnniversary('2022-07-11', 5)).toBe('2027-07-11');
  });
});
