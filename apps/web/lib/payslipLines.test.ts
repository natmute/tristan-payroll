import { describe, it, expect } from 'vitest';
import { calculatePayslip, defaultSettings, type EmployeeInput } from '@tristan/payroll-engine';
import { payslipLines, type LineNames } from './payslipLines';

// Names and order as seeded in Lists & Codes (only the ones these tests need).
const DEDUCTIONS: Record<string, [string, number]> = {
  pension: ['Pension', 10], disaster: ['Disaster Fund', 20], community: ['Community Service', 30], tax: ['Income Tax', 40],
  medical: ['Medical Tax', 50], cdf: ['Community Development Fee', 60], heating_gas: ['Heating Gas', 70],
  posb: ['POSB', 100], island_store: ['Island Store', 110], transfers: ['Transfers', 140], transfer_commission: ['Commission', 150],
};
const EARNINGS: Record<string, [string, number]> = {
  salary: ['Salary', 1], overtime: ['Overtime Allowance', 2], offloading: ['Offloading Allowance', 3], responsibility: ['Responsibility Allowance', 4],
};
const names: LineNames = {
  earningName: (k, f) => EARNINGS[k]?.[0] ?? f,
  deductionName: (k, f) => DEDUCTIONS[k]?.[0] ?? f,
  earningOrder: (k) => EARNINGS[k]?.[1] ?? 1e5,
  deductionOrder: (k) => DEDUCTIONS[k]?.[1] ?? 1e5,
};
const earnings = (salary: number, responsibility = 0, overtime = 0, offloading = 0) => [
  { key: 'salary', label: 'Salary', amount: salary },
  { key: 'overtime', label: 'Overtime Allowance', amount: overtime },
  { key: 'offloading', label: 'Offloading Allowance', amount: offloading },
  { key: 'responsibility', label: 'Responsibility Allowance', amount: responsibility },
];
const slip = (input: Partial<EmployeeInput>) => payslipLines(calculatePayslip({
  category: 'government', earnings: earnings(27186, 4974), exemptFromTaxCommunityMedical: false, recurringDeductions: [], ...input,
}, defaultSettings), names);
const labels = (lines: { label: string }[]) => lines.map((l) => l.label);

describe('payslip lines: £0.00 lines are hidden', () => {
  it('earnings at £0.00 (Overtime and Offloading) are left off; totals always show', () => {
    const p = slip({});
    expect(labels(p.earnings)).toEqual(['Salary', 'Responsibility Allowance']);
    expect(p.total).toBe(32160);
    expect(p.totalDeductions).toBe(2412 + 200 + 965 + 4181 + 1286);
    expect(p.net).toBe(32160 - p.totalDeductions);
  });

  it('a Government payslip lists the statutory lines in the set order, with names from Lists & Codes', () => {
    expect(labels(slip({}).deductions)).toEqual(['Pension', 'Disaster Fund', 'Community Service', 'Income Tax', 'Medical Tax']);
  });

  it('an Expatriate (no income tax, no medical tax, pension off) shows no tax, medical or pension lines and no employer contribution', () => {
    const p = slip({ category: 'expatriate', earnings: earnings(240000) });
    expect(labels(p.deductions)).toEqual(['Community Development Fee', 'Heating Gas']);
    expect(p.deductions.some((d) => d.key === 'tax')).toBe(false);
    expect(p.employerPension).toBeNull();
    expect(p.totalDeductions).toBe(1250 + 4000);
    expect(p.net).toBe(240000 - 5250);
  });

  it('the exempt employee (sample sheet 1: pension only) shows no income tax, community service, medical tax or disaster fund line', () => {
    const p = slip({
      earnings: earnings(33396), exemptFromTaxCommunityMedical: true,
      recurringDeductions: [{ key: 'posb', label: 'POSB', amount: 1000 }, { key: 'transfers', label: 'Transfers', amount: 2000 }],
    });
    expect(labels(p.deductions)).toEqual(['Pension', 'POSB', 'Transfers', 'Commission']);
    expect(p.deductions.map((d) => d.amount)).toEqual([2505, 1000, 2000, 60]);
    expect(p.net).toBe(27831); // the sheet's 278.31
    expect(p.employerPension).toBe(2505);
  });

  it('a recurring deduction cut to £0.00 because pay ran out is hidden, and shown as carried forward instead', () => {
    const p = slip({ recurringDeductions: [{ id: 'r1', key: 'posb', label: 'POSB', amount: 30000 }, { id: 'r2', key: 'island_store', label: 'Island Store', amount: 5000 }] });
    expect(labels(p.deductions)).toContain('POSB');
    expect(labels(p.deductions)).not.toContain('Island Store');
    expect(p.carriedForward).toEqual([
      { key: 'posb', label: 'POSB', amount: 30000 - (32160 - 9044) },
      { key: 'island_store', label: 'Island Store', amount: 5000 },
    ]);
    expect(p.net).toBe(0);
  });

  it('employer contribution is left off when the department is exempt (zero), but employee pension still shows', () => {
    const p = slip({ employerPensionExempt: true });
    expect(p.employerPension).toBeNull();
    expect(labels(p.deductions)).toContain('Pension');
  });

  it('a payslip with nothing at all to pay still has its totals', () => {
    const p = slip({ category: 'contractor', earnings: earnings(0) });
    expect(p.earnings).toEqual([]);
    expect(p.total).toBe(0);
    expect(p.net).toBe(-5250);
  });
});
