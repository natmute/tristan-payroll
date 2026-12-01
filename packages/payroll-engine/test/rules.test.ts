import { describe, it, expect } from 'vitest';
import {
  calculatePayslip, defaultSettings, formatPounds, parsePounds, percentOf, withDefaults,
  type EmployeeInput, type PayrollSettings, type PayslipResult,
} from '../src';
import { earnings, p } from './sample';

const gov: EmployeeInput = {
  category: 'government', earnings: earnings(27186, 4974),
  exemptFromTaxCommunityMedical: false, recurringDeductions: [],
};
const STATUTORY_271 = 2412 + 965 + 4181 + 1286 + 200; // pension, community, tax, medical tax, disaster fund on 321.60
/** Overtime and Offloading as typed amounts (the rule before 1 Dec 2026), for tests about the amounts themselves. */
const typed: PayrollSettings = { ...defaultSettings, overtimeMode: 'fixed', offloadingMode: 'fixed' };
const amt = (r: PayslipResult, key: string) => r.deductions.find((d) => d.key === key)?.amount;
const earning = (r: PayslipResult, key: string) => r.earnings.find((e) => e.key === key)?.amount;

describe('money helpers', () => {
  it('rounds half-up on exact half pennies', () => {
    expect(percentOf(10, 500)).toBe(1); // 0.5p -> 1p
    expect(percentOf(9, 500)).toBe(0); // 0.45p -> 0p
  });
  it('formats and parses pounds without floats', () => {
    expect(formatPounds(32160)).toBe('321.60');
    expect(formatPounds(5)).toBe('0.05');
    expect(parsePounds('49.74')).toBe(4974);
    expect(parsePounds('2')).toBe(200);
    expect(() => parsePounds('abc')).toThrow();
  });
});

describe('earnings', () => {
  it('all earnings add up to total pay, and every percentage deduction is on the total (default)', () => {
    const r = calculatePayslip({ ...gov, earnings: earnings(p('400.00'), p('50.00'), p('30.00'), p('20.00')) }, typed);
    expect(r.totalPay).toBe(p('500.00'));
    expect(amt(r, 'tax')).toBe(p('65.00'));
    expect(amt(r, 'pension')).toBe(p('37.50'));
    expect(amt(r, 'community')).toBe(p('15.00'));
    expect(amt(r, 'medical')).toBe(p('20.00'));
  });
  it('deductionsApplyToAllEarnings off: percentages only on Salary and the fixed allowances', () => {
    const s: PayrollSettings = { ...typed, deductionsApplyToAllEarnings: false };
    const r = calculatePayslip({ ...gov, earnings: earnings(p('400.00'), p('50.00'), p('30.00'), p('20.00')) }, s);
    expect(r.totalPay).toBe(p('500.00'));
    expect(amt(r, 'tax')).toBe(p('58.50')); // 13% of 450.00
  });
});

describe('government full line-up', () => {
  it('totals, net and employer pension for 271.86 + 49.74', () => {
    const r = calculatePayslip(gov, defaultSettings);
    expect(r.totalDeductions).toBe(STATUTORY_271);
    expect(r.netPay).toBe(32160 - STATUTORY_271);
    expect(r.employerPension).toBe(2412);
  });
  it('a department exempt from employer pension: no employer contribution, employee pension still deducted', () => {
    const r = calculatePayslip({ ...gov, employerPensionExempt: true }, defaultSettings);
    expect(r.employerPension).toBe(0);
    expect(amt(r, 'pension')).toBe(2412);
  });
  it('Heating Gas is not taken from Government staff (client, 1 Dec 2026: Expatriate and Contractor only)', () => {
    expect(amt(calculatePayslip(gov, defaultSettings), 'heating_gas')).toBeUndefined();
  });
  it('a retired employee (the pension-only tick) pays pension only, on all earnings', () => {
    const r = calculatePayslip({ ...gov, exemptFromTaxCommunityMedical: true }, defaultSettings);
    expect(r.deductions.map((d) => [d.key, d.amount])).toEqual([['pension', 2412]]);
  });
});

describe('Expatriate and Contractor', () => {
  const monthly = (category: 'expatriate' | 'contractor'): EmployeeInput =>
    ({ ...gov, category, earnings: earnings(p('2400.00')) });

  for (const category of ['expatriate', 'contractor'] as const) {
    it(`${category}: £2,400.00 gives net £2,347.50 (CDF 12.50 + Heating Gas 40.00; no tax, medical tax or pension)`, () => {
      const r = calculatePayslip(monthly(category), defaultSettings);
      expect(r.deductions.map((d) => [d.key, d.amount])).toEqual([['cdf', 1250], ['heating_gas', 4000]]);
      expect(r.netPay).toBe(p('2347.50'));
      expect(r.employerPension).toBe(0);
    });
  }
  it('Heating Gas is £40 by default for both', () => {
    expect(defaultSettings.categories.expatriate.flat.find((f) => f.code === 'heating_gas')?.amount).toBe(4000);
    expect(defaultSettings.categories.contractor.flat.find((f) => f.code === 'heating_gas')?.amount).toBe(4000);
  });
  it('the rule sets are separate: switching pension on for Contractor leaves Expatriate alone', () => {
    const s: PayrollSettings = structuredClone(defaultSettings);
    s.categories.contractor.percent[0].enabled = true;
    expect(amt(calculatePayslip(monthly('contractor'), s), 'pension')).toBe(p('180.00'));
    expect(calculatePayslip(monthly('contractor'), s).employerPension).toBe(p('180.00'));
    expect(amt(calculatePayslip(monthly('expatriate'), s), 'pension')).toBeUndefined();
  });
  it('an unknown category is an error, not a silent zero', () => {
    expect(() => calculatePayslip({ ...gov, category: 'expat_contractor' as never }, defaultSettings)).toThrow(/category/);
  });
});

describe('overtime', () => {
  // salary 1600.00 / 160 h = 10.00 per hour
  const base: EmployeeInput = { ...gov, earnings: earnings(160000, 0, p('25.00')) };
  const hours = (s: PayrollSettings, list: EmployeeInput['overtimeHours']) => calculatePayslip({ ...base, overtimeHours: list }, s);
  const hoursMode = defaultSettings;

  it("'hours' is the default (client, 1 Dec 2026)", () => {
    expect(defaultSettings.overtimeMode).toBe('hours');
  });
  it("'fixed': the typed Overtime Allowance is paid; hours do not change pay", () => {
    const r = hours({ ...defaultSettings, overtimeMode: 'fixed' }, [{ kind: 'sunday', hours: 10 }]);
    expect(earning(r, 'overtime')).toBe(p('25.00'));
    expect(r.totalPay).toBe(160000 + 2500);
  });
  it("'hours' with no hours entered pays no overtime, whatever amount was typed", () => {
    expect(earning(hours(hoursMode, []), 'overtime')).toBe(0);
  });
  it("the hourly rate uses the employee's (or department's) normal hours when given", () => {
    // 1600.00 / 80 h = 20.00 per hour; 2 weekday hours x 1.5 = 60.00
    const r = calculatePayslip({ ...base, normalHoursPerPeriod: 80, overtimeHours: [{ kind: 'weekday', hours: 2 }] }, hoursMode);
    expect(earning(r, 'overtime')).toBe(6000);
  });
  it('most departments work 138 hours: 454.02 / 138 x 4 h x 1.5 = 19.74', () => {
    const r = calculatePayslip(
      { ...gov, earnings: earnings(45402), normalHoursPerPeriod: 138, overtimeHours: [{ kind: 'weekday', hours: 4 }] }, hoursMode);
    expect(earning(r, 'overtime')).toBe(1974); // 45402 x 4 / 138 = 1316.0 pence, x 1.5 = 1974
  });
  it("'hours': weekday and Saturday are 1.5x, replacing the typed amount", () => {
    const r = hours(hoursMode, [{ kind: 'weekday', hours: 2 }, { kind: 'saturday', hours: 2 }]);
    expect(earning(r, 'overtime')).toBe(3000 + 3000);
  });
  it("'hours': Sunday and public holiday are 2x, and count towards percentage deductions", () => {
    const r = hours(hoursMode, [{ kind: 'sunday', hours: 3 }, { kind: 'public_holiday', hours: 1 }]);
    expect(earning(r, 'overtime')).toBe(6000 + 2000);
    expect(amt(r, 'tax')).toBe(percentOf(168000, 1300));
  });
});

describe('offloading', () => {
  it("'hours' (default): offloading hours x £3.41, rounded half-up, replacing any typed amount", () => {
    const r = calculatePayslip({ ...gov, earnings: earnings(27186, 0, 0, p('99.00')), offloadingHours: 2.5 }, defaultSettings);
    expect(earning(r, 'offloading')).toBe(853); // 2.5 x 341 = 852.5 -> 853
    expect(r.totalPay).toBe(27186 + 853);
  });
  it('no offloading hours pays nothing', () => {
    expect(earning(calculatePayslip(gov, defaultSettings), 'offloading')).toBe(0);
  });
  it("the rate is a setting, and 'fixed' pays the typed amount", () => {
    expect(earning(calculatePayslip({ ...gov, offloadingHours: 10 }, { ...defaultSettings, offloadingHourlyRate: 400 }), 'offloading')).toBe(4000);
    expect(earning(calculatePayslip({ ...gov, earnings: earnings(27186, 0, 0, p('12.00')), offloadingHours: 10 }, typed), 'offloading')).toBe(1200);
  });
});

describe('starters and leavers', () => {
  it('Salary, Responsibility and Call-out are paid by days worked; Overtime and Offloading are per run, not scaled', () => {
    const r = calculatePayslip(
      { ...gov, earnings: earnings(100000, 5000, 3000, 2000, 1000), proRata: { daysWorked: 14, daysInPeriod: 28 } }, typed);
    expect(r.earnings.map((e) => e.amount)).toEqual([50000, 3000, 2000, 500, 2500]);
    expect(r.totalPay).toBe(58000);
  });
});

describe('recurring deductions: cap at net pay and carry forward', () => {
  const after = 32160 - STATUTORY_271; // 216.12 left after statutory deductions
  const ded = (key: string, amount: number, extra: object = {}) => ({ id: `row-${key}`, key, label: key, amount, ...extra });

  it('taken in full when they fit', () => {
    const r = calculatePayslip({ ...gov, recurringDeductions: [ded('posb', 5000), ded('island_store', 1500)] }, defaultSettings);
    expect(r.netPay).toBe(after - 6500);
    expect(r.carriedForward).toEqual([]);
  });
  it('net pay never goes below zero: earlier deductions are taken in full, the rest carries forward', () => {
    const r = calculatePayslip({ ...gov, recurringDeductions: [ded('posb', 15000), ded('island_store', 10000), ded('electricity', 5000)] }, defaultSettings);
    expect(r.netPay).toBe(0);
    expect(amt(r, 'posb')).toBe(15000);
    expect(amt(r, 'island_store')).toBe(after - 15000);
    expect(amt(r, 'electricity')).toBe(0);
    expect(r.carriedForward).toEqual([
      { sourceId: 'row-island_store', key: 'island_store', amount: 10000 - (after - 15000) },
      { sourceId: 'row-electricity', key: 'electricity', amount: 5000 },
    ]);
  });
  it('a shortfall carried in is added to the amount due', () => {
    const r = calculatePayslip({ ...gov, recurringDeductions: [ded('posb', 5000, { carriedForward: 1234 })] }, defaultSettings);
    expect(amt(r, 'posb')).toBe(6234);
  });
  it('a capped transfer keeps Commission at 3% of what is actually transferred', () => {
    const r = calculatePayslip({ ...gov, recurringDeductions: [ded('posb', 20000), ded('transfers', 5000)] }, defaultSettings);
    const t = amt(r, 'transfers')!;
    expect(amt(r, 'transfer_commission')).toBe(percentOf(t, 300));
    expect(r.netPay).toBeGreaterThanOrEqual(0);
    expect(r.netPay).toBeLessThanOrEqual(1); // within a penny of zero
    expect(r.carriedForward).toEqual([{ sourceId: 'row-transfers', key: 'transfers', amount: 5000 - t }]);
  });
  it('statutory deductions are never cut', () => {
    const tiny: EmployeeInput = { ...gov, category: 'expatriate', earnings: earnings(3000), recurringDeductions: [ded('posb', 1000)] };
    const r = calculatePayslip(tiny, defaultSettings);
    expect(r.netPay).toBe(3000 - 1250 - 4000);
    expect(amt(r, 'posb')).toBe(0);
  });
});

describe('withDefaults', () => {
  it('maps older saved settings: old category dropped, new ones filled, renamed setting kept, retired one gone', () => {
    const old = {
      ...structuredClone(defaultSettings),
      categories: { government: defaultSettings.categories.government, expat_contractor: defaultSettings.categories.expatriate },
      deductionsApplyToOvertime: false, payslipShowAllLines: true,
      leave: { annualDays: 15, annualDaysLongService: 21, longServiceYears: 5, annualDaysSenior: 25, sickDays: 30 },
    } as unknown as Partial<PayrollSettings>;
    delete (old as Record<string, unknown>).deductionsApplyToAllEarnings;
    const s = withDefaults(old);
    expect(Object.keys(s.categories)).toEqual(['government', 'expatriate', 'contractor']);
    expect(s.deductionsApplyToAllEarnings).toBe(false);
    expect('payslipShowAllLines' in s).toBe(false);
    expect('deductionsApplyToOvertime' in s).toBe(false);
    expect(s.leave).toEqual({ ...defaultSettings.leave, sickDays: 30 });
  });
  it('keeps saved values', () => {
    expect(withDefaults({ ...defaultSettings, transferCommissionBps: 500 }).transferCommissionBps).toBe(500);
  });
  it('an older single Salary Voucher maximum stays for Government; monthly staff get 12', () => {
    const old = { ...structuredClone(defaultSettings), salaryVoucher: { yearStart: '04-06', max: 13 } } as unknown as PayrollSettings;
    expect(withDefaults(old).salaryVoucher).toEqual({ yearStart: '04-06', max: { government: 13, expatriate: 12, contractor: 12 } });
  });
});
