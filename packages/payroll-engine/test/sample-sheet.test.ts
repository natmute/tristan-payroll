import { describe, it, expect } from 'vitest';
import { calculatePayslip, defaultSettings, summariseRun, type PayslipResult, type PayrollSettings } from '../src';
import { SHEET, p, toInput } from './sample';

// The 7 Telecommunications fixtures must reproduce every figure on the sheet to the penny.
const results = SHEET.map((r) => calculatePayslip(toInput(r), defaultSettings));
const line = (r: PayslipResult, key: string) => r.deductions.find((d) => d.key === key)?.amount ?? 0;

describe('sample sheet: every figure to the penny', () => {
  SHEET.forEach((row, i) => {
    it(`employee ${i + 1}: total ${row.salary} + ${row.allow}, net ${row.net}`, () => {
      const r = results[i];
      expect(r.totalPay).toBe(p(row.salary) + p(row.allow));
      expect(line(r, 'pension')).toBe(p(row.pension));
      expect(line(r, 'disaster')).toBe(p(row.dfund));
      expect(line(r, 'community')).toBe(p(row.cserv));
      expect(line(r, 'tax')).toBe(p(row.tax));
      expect(line(r, 'medical')).toBe(p(row.medtax));
      for (const [key, , amt] of row.deductions) expect(line(r, key)).toBe(p(amt));
      expect(r.netPay).toBe(p(row.net));
      expect(r.employerPension).toBe(p(row.pension));
      expect(r.carriedForward).toEqual([]);
    });
  });

  it('the old £49.74 Allowance is the Call-out Allowance; the other allowances are £0.00', () => {
    const r = results[1];
    expect(r.earnings.map((e) => [e.key, e.amount])).toEqual([
      ['salary', 27186], ['overtime', 0], ['offloading', 0], ['responsibility', 0], ['call_out', 4974],
    ]);
  });

  it('the exempt employee (333.96, no allowance) pays pension only: no tax, community service, medical tax or disaster fund', () => {
    const keys = results[0].deductions.map((d) => d.key);
    expect(keys).toEqual(['pension', 'posb', 'transfers', 'transfer_commission']);
  });

  it('column totals match the sheet, through summariseRun', () => {
    const { grand } = summariseRun(results.map((result, i) => ({ departmentId: 'dept-12', input: { category: 'government' as const }, result, i })));
    expect(grand.headcount).toBe(7);
    expect(grand.earnings.salary).toBe(p('3154.40'));
    expect(grand.earnings.call_out).toBe(p('298.44'));
    expect(grand.totalEarnings).toBe(p('3452.84'));
    expect(grand.deductions.pension).toBe(p('258.96'));
    expect(grand.deductions.disaster).toBe(p('12.00'));
    expect(grand.deductions.community).toBe(p('93.57'));
    expect(grand.deductions.tax).toBe(p('405.46'));
    expect(grand.deductions.medical).toBe(p('124.75'));
    // The ledger block keeps Transfers and Commission separate: 80.00 and 2.40.
    expect(grand.deductions.transfers).toBe(p('80.00'));
    expect(grand.deductions.transfer_commission).toBe(p('2.40'));
    expect(grand.netPay).toBe(p('1630.52'));
    expect(grand.employerPension).toBe(p('258.96'));
  });
});

describe('Transfers and Commission', () => {
  const commission = (s: PayrollSettings) => calculatePayslip(toInput(SHEET[0]), s).deductions.find((d) => d.key === 'transfer_commission');

  it('Transfers 20.00 gives Commission 0.60, as its own line right after Transfers', () => {
    const r = results[0];
    const i = r.deductions.findIndex((d) => d.key === 'transfers');
    expect(r.deductions[i].amount).toBe(2000);
    expect(r.deductions[i + 1]).toMatchObject({ key: 'transfer_commission', label: 'Commission', amount: 60 });
  });
  it('10.00 gives 0.30 and 50.00 gives 1.50', () => {
    expect(line(results[3], 'transfer_commission')).toBe(30);
    expect(line(results[4], 'transfer_commission')).toBe(150);
  });
  it('the rate is a setting; 0 adds no Commission line', () => {
    expect(commission({ ...defaultSettings, transferCommissionBps: 500 })?.amount).toBe(100);
    expect(commission({ ...defaultSettings, transferCommissionBps: 0 })).toBeUndefined();
  });
});
