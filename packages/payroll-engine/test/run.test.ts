import { describe, it, expect } from 'vitest';
import {
  buildRun, checkRun, compareRuns, countDays, deductionsDue, defaultSettings, salaryVoucherFor, totalsOf,
  type RunEmployee, type RunRecurringDeduction,
} from '../src';
import { earnings, p } from './sample';

// Government 4-weekly period ending on the sample pay date (16 Nov 2026): 20 Oct to 16 Nov = 28 days.
const period = { start: '2026-10-20', end: '2026-11-16' };

const ded = (over: Partial<RunRecurringDeduction> = {}): RunRecurringDeduction => ({
  id: 'd-posb', key: 'posb', label: 'POSB', amount: p('40.00'), startDate: null, endDate: null, carriedForward: 0, ...over,
});
const emp = (over: Partial<RunEmployee> = {}): RunEmployee => ({
  id: 'e1', category: 'government', departmentId: 'dept-12', employerPensionExempt: false,
  earnings: earnings(p('271.86'), p('49.74')),
  exemptFromTaxCommunityMedical: false, startDate: '2020-01-06', endDate: null,
  recurringDeductions: [ded()], ...over,
});

const calendar = { ...defaultSettings, proRataBasis: 'calendar_days' as const };

describe('countDays', () => {
  it('counts calendar days inclusively', () => {
    expect(countDays('2026-10-20', '2026-11-16', 'calendar_days')).toBe(28);
    expect(countDays('2026-11-09', '2026-11-16', 'calendar_days')).toBe(8);
  });
  it('counts Monday to Friday only for working days', () => {
    expect(countDays('2026-10-20', '2026-11-16', 'working_days')).toBe(20);
    expect(countDays('2026-11-14', '2026-11-15', 'working_days')).toBe(0); // a Saturday and Sunday
  });
  it('leaves public holidays out of working days (client, 1 Dec 2026), but not out of calendar days', () => {
    const holidays = ['2026-12-25', '2026-12-26', '2027-01-01']; // Friday, Saturday, Friday
    expect(countDays('2026-12-15', '2027-01-11', 'working_days', holidays)).toBe(18); // 20 weekdays less 2 holidays
    expect(countDays('2026-12-15', '2027-01-11', 'calendar_days', holidays)).toBe(28);
  });
});

describe('recurring deductions: start and end dates', () => {
  it('taken in every run whose period overlaps the dates', () => {
    const due = deductionsDue([
      ded({ id: 'open' }),
      ded({ id: 'starts-inside', startDate: '2026-11-10' }),
      ded({ id: 'ends-inside', endDate: '2026-10-25' }),
      ded({ id: 'not-started', startDate: '2026-11-17' }),
      ded({ id: 'ended', endDate: '2026-10-19' }),
    ], period);
    expect(due.map((d) => d.id)).toEqual(['open', 'starts-inside', 'ends-inside']);
  });
  it('an ended deduction still collects its carried-forward shortfall, and nothing more', () => {
    const [d] = deductionsDue([ded({ endDate: '2026-10-19', carriedForward: 1500 })], period);
    expect(d).toMatchObject({ amount: 0, carriedForward: 1500 });
  });
});

describe('buildRun', () => {
  it('a full-period employee matches the plain calculation (no part period), with its department kept', () => {
    const [l] = buildRun([emp()], period, defaultSettings);
    expect(l.input.proRata).toBeUndefined();
    expect(l.departmentId).toBe('dept-12');
    expect(l.result.totalPay).toBe(p('321.60'));
    expect(l.result.netPay).toBe(p('141.16') + p('50.00')); // sheet employee 2 without Freight
  });

  it('calendar-days basis: a starter on 9 Nov is paid 8 of 28 days, rounded half-up', () => {
    const [l] = buildRun([emp({ startDate: '2026-11-09', recurringDeductions: [] })], period, calendar);
    expect(l.input.proRata).toEqual({ daysWorked: 8, daysInPeriod: 28 });
    expect(l.result.earnings.find((e) => e.key === 'salary')!.amount).toBe(7767); // 27186 x 8 / 28 = 7767.43
    expect(l.result.earnings.find((e) => e.key === 'call_out')!.amount).toBe(1421); // 4974 x 8 / 28 = 1421.14
    expect(l.result.totalPay).toBe(9188);
  });

  it('calendar-days basis: a leaver on 5 Nov is paid 17 of 28 days', () => {
    const [l] = buildRun([emp({ endDate: '2026-11-05' })], period, calendar);
    expect(l.input.proRata).toEqual({ daysWorked: 17, daysInPeriod: 28 });
  });

  it('working days (default): weekdays for the ratio', () => {
    const [l] = buildRun([emp({ startDate: '2026-11-09' })], period, defaultSettings);
    expect(l.input.proRata).toEqual({ daysWorked: 6, daysInPeriod: 20 }); // 9-13 Nov and 16 Nov
  });

  it('working days: public holidays are left out of both the days worked and the days in the period', () => {
    const xmas = { start: '2026-12-15', end: '2027-01-11' };
    const [l] = buildRun([emp({ endDate: '2026-12-31' })], xmas, defaultSettings, ['2026-12-25', '2027-01-01']);
    expect(l.input.proRata).toEqual({ daysWorked: 12, daysInPeriod: 18 }); // 13 weekdays to 31 Dec less Christmas Day
  });

  it('passes the normal hours and offloading hours to the calculation', () => {
    const [l] = buildRun([emp({ normalHoursPerPeriod: 138, offloadingHours: 3 })], period, defaultSettings);
    expect(l.input.normalHoursPerPeriod).toBe(138);
    expect(l.result.earnings.find((e) => e.key === 'offloading')!.amount).toBe(1023); // 3 x 3.41
  });

  it('leaves out someone who starts after the period or left before it', () => {
    const lines = buildRun(
      [emp({ id: 'a', startDate: '2026-11-17' }), emp({ id: 'b', endDate: '2026-10-19' }), emp({ id: 'c' })],
      period, defaultSettings,
    );
    expect(lines.map((l) => l.employeeId)).toEqual(['c']);
  });

  it('includes someone who leaves on the first day and someone who starts on the last day', () => {
    const lines = buildRun([emp({ id: 'a', endDate: '2026-10-20' }), emp({ id: 'b', startDate: '2026-11-16' })], period, defaultSettings);
    expect(lines.map((l) => [l.employeeId, l.input.proRata?.daysWorked])).toEqual([['a', 1], ['b', 1]]);
  });

  it('employerPensionExempt from the department reaches the calculation', () => {
    const [l] = buildRun([emp({ employerPensionExempt: true })], period, defaultSettings);
    expect(l.result.employerPension).toBe(0);
  });

  it('rejects a backwards period', () => {
    expect(() => buildRun([emp()], { start: '2026-11-16', end: '2026-10-20' }, defaultSettings)).toThrow();
  });
});

describe('checkRun', () => {
  const voucher = (selected: number | null, payDate = '2026-11-16') =>
    ({ selected, computed: salaryVoucherFor(payDate, defaultSettings), max: defaultSettings.salaryVoucher.max.government });

  it('blocks a missing salary and negative net pay', () => {
    const lines = buildRun(
      [emp({ id: 'a', earnings: earnings(0, 0) }), emp({ id: 'b', category: 'expatriate', earnings: earnings(p('30.00')), recurringDeductions: [] })],
      period, defaultSettings,
    );
    const { blocking } = checkRun(lines);
    expect(blocking.map((i) => [i.employeeId, i.code])).toEqual(expect.arrayContaining([['a', 'no_salary'], ['b', 'negative_net']]));
  });

  it('warns about a starter, no deductions and deductions carried forward, but does not block', () => {
    const lines = buildRun(
      [emp({ id: 'a', startDate: '2026-11-09' }), emp({ id: 'b', recurringDeductions: [] }), emp({ id: 'c', recurringDeductions: [ded({ amount: p('900.00') })] })],
      period, defaultSettings,
    );
    const r = checkRun(lines);
    expect(r.blocking).toEqual([]);
    expect(r.warnings.map((i) => [i.employeeId, i.code])).toEqual(expect.arrayContaining([['a', 'part_period'], ['b', 'no_deductions'], ['c', 'carried_forward']]));
  });

  it('a clean run with its voucher chosen has no issues', () => {
    expect(checkRun(buildRun([emp()], period, defaultSettings), [], voucher(13))).toEqual({ blocking: [], warnings: [] });
  });

  it('blocks a run with no Salary Voucher number, or one out of range', () => {
    const lines = buildRun([emp()], period, defaultSettings);
    expect(checkRun(lines, [], voucher(null)).blocking.map((i) => [i.employeeId, i.code])).toEqual([[null, 'voucher_missing']]);
    expect(checkRun(lines, [], voucher(14)).blocking.map((i) => i.code)).toEqual(['voucher_out_of_range']);
  });

  it('a computed number above 13 asks the administrator to set it by hand, and does not crash', () => {
    const v = voucher(null, '2037-11-30'); // the 14th four-weekly pay date of the Dec 2036 to Nov 2037 year
    expect(v.computed).toMatchObject({ number: 14, aboveMax: true });
    const [issue] = checkRun(buildRun([emp()], period, defaultSettings), [], v).blocking;
    expect(issue.message).toMatch(/14, above 13\. An administrator must set it by hand/);
  });

  it('warns when the pay date is off the usual cycle', () => {
    expect(checkRun([], [], voucher(13, '2026-11-17')).warnings.map((i) => i.code)).toEqual(['voucher_off_cycle']);
  });
});

describe('compareRuns', () => {
  const prev = buildRun([emp({ id: 'a' }), emp({ id: 'b' }), emp({ id: 'gone' })], period, defaultSettings);

  it('totals and who was added or removed', () => {
    const cur = buildRun([emp({ id: 'a' }), emp({ id: 'b' }), emp({ id: 'new' })], period, defaultSettings);
    const c = compareRuns(cur, prev, 1000);
    expect(c.added).toEqual(['new']);
    expect(c.removed).toEqual(['gone']);
    expect(c.changes).toEqual([]);
    expect(c.current).toEqual(totalsOf(cur));
  });

  it('flags a salary rise above the threshold with the reason', () => {
    const cur = buildRun([emp({ id: 'a', earnings: earnings(p('400.00'), p('49.74')) })], period, defaultSettings);
    const [ch] = compareRuns(cur, prev, 1000).changes;
    expect(ch.flagged).toBe(true);
    expect(ch.reasons).toEqual(['salary changed']);
    expect(ch.bps).toBeGreaterThan(1000);
  });

  it('explains a new allowance', () => {
    const cur = buildRun([emp({ id: 'a', earnings: earnings(p('271.86'), p('49.74'), 0, 0, p('30.00')) })], period, defaultSettings);
    expect(compareRuns(cur, prev, 1000).changes[0].reasons).toEqual(['allowances changed']);
  });

  it('explains offloading hours', () => {
    const cur = buildRun([emp({ id: 'a', offloadingHours: 4 })], period, defaultSettings);
    expect(compareRuns(cur, prev, 1000).changes[0].reasons).toEqual(['offloading hours changed']);
  });

  it('does not flag a small change, and explains a changed deduction', () => {
    const cur = buildRun([emp({ id: 'a', recurringDeductions: [ded({ amount: p('41.00') })] })], period, defaultSettings);
    const [ch] = compareRuns(cur, prev, 1000).changes;
    expect(ch.flagged).toBe(false);
    expect(ch.reasons).toEqual(['deductions changed']);
  });

  it('explains a carried-forward shortfall being collected', () => {
    const cur = buildRun([emp({ id: 'a', recurringDeductions: [ded({ carriedForward: p('10.00') })] })], period, defaultSettings);
    expect(compareRuns(cur, prev, 1000).changes[0].reasons).toEqual(['carried-forward deductions']);
  });

  it('a starter becoming a full-period employee is reported', () => {
    const before = buildRun([emp({ id: 'a', startDate: '2026-11-09' })], period, defaultSettings);
    const now = buildRun([emp({ id: 'a' })], period, defaultSettings);
    expect(compareRuns(now, before, 1000).changes[0].reasons).toContain('back to a full period');
  });

  it('a rate change alone is reported as settings changed', () => {
    const changed = structuredClone(defaultSettings);
    changed.categories.government.percent.find((r) => r.code === 'tax')!.bps = 1400;
    const cur = buildRun([emp({ id: 'a' })], period, changed);
    expect(compareRuns(cur, prev, 1000).changes[0].reasons).toEqual(['rates or settings changed']);
  });

  it('check run warns about flagged net changes', () => {
    const cur = buildRun([emp({ id: 'a', earnings: earnings(p('400.00'), p('49.74')) })], period, defaultSettings);
    const cmp = compareRuns(cur, prev, 1000);
    expect(checkRun(cur, cmp.changes).warnings.some((w) => w.code === 'net_change')).toBe(true);
  });
});
