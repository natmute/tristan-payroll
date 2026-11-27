import { describe, it, expect } from 'vitest';
import { defaultSettings, salaryVoucherFor, type PayrollSettings } from '../src';

const n = (date: string, s: PayrollSettings = defaultSettings, c: 'government' | 'expatriate' | 'contractor' = 'government') =>
  salaryVoucherFor(date, s, c);

describe('Salary Voucher: Government, every 28 days from 16 Nov 2026, voucher year from 1 December', () => {
  it('the change request checks: 15 Dec 2025 = 1, 16 Nov 2026 = 13, 14 Dec 2026 = 1', () => {
    expect(n('2025-12-15')).toEqual({ number: 1, aboveMax: false, onCycle: true });
    expect(n('2026-11-16')).toEqual({ number: 13, aboveMax: false, onCycle: true });
    expect(n('2026-12-14')).toEqual({ number: 1, aboveMax: false, onCycle: true });
  });
  it('counts through the year', () => {
    expect(n('2026-01-12').number).toBe(2);
    expect(n('2026-10-19').number).toBe(12);
    expect(n('2027-01-11').number).toBe(2);
  });
  it('a year with 14 pay dates (Dec 2036 to Nov 2037): the 14th is flagged above the maximum, no crash', () => {
    expect(n('2036-12-01').number).toBe(1);
    expect(n('2037-11-02')).toMatchObject({ number: 13, aboveMax: false });
    expect(n('2037-11-30')).toEqual({ number: 14, aboveMax: true, onCycle: true });
  });
  it('a pay date off the cycle is flagged, and still gets a number', () => {
    expect(n('2026-11-17')).toEqual({ number: 13, aboveMax: false, onCycle: false });
    expect(n('2026-12-05')).toEqual({ number: 1, aboveMax: false, onCycle: false });
  });
  it('anchor, cycle length, voucher year start and maximum are settings', () => {
    const s: PayrollSettings = structuredClone(defaultSettings);
    s.salaryVoucher.yearStart = '04-06'; // what the sample sheet's "S/V 9" on 16 Nov 2026 would fit
    expect(n('2026-11-16', s).number).toBe(9);
    s.salaryVoucher.max.government = 8;
    expect(n('2026-11-16', s).aboveMax).toBe(true);
    const fortnightly: PayrollSettings = structuredClone(defaultSettings);
    fortnightly.categories.government.voucher = { basis: 'cycle', anchorPayDate: '2026-11-16', cycleLengthDays: 14 };
    expect(n('2026-12-14', fortnightly).number).toBe(1);
    expect(n('2026-12-28', fortnightly).number).toBe(2);
  });
});

describe('Salary Voucher: Expatriate and Contractor, month position (Dec = 1 to Nov = 12)', () => {
  it('monthly staff run 1 to 12, Government 1 to 13 (decided 27 Nov 2026)', () => {
    expect(defaultSettings.salaryVoucher.max).toEqual({ government: 13, expatriate: 12, contractor: 12 });
  });
  it('a number above 12 is flagged for monthly staff (for example a voucher year start moved mid-month)', () => {
    const s: PayrollSettings = structuredClone(defaultSettings);
    s.salaryVoucher.max.expatriate = 11;
    expect(n('2026-11-20', s, 'expatriate')).toMatchObject({ number: 12, aboveMax: true });
    expect(n('2026-11-20', s, 'contractor')).toMatchObject({ number: 12, aboveMax: false });
  });
  it('December is 1, November is 12', () => {
    expect(n('2026-12-20', defaultSettings, 'expatriate')).toEqual({ number: 1, aboveMax: false, onCycle: true });
    expect(n('2026-11-20', defaultSettings, 'contractor').number).toBe(12);
    expect(n('2027-05-20', defaultSettings, 'contractor').number).toBe(6);
  });
});
