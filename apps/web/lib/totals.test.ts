import { describe, it, expect } from 'vitest';
import type { Totals } from '@tristan/payroll-engine';
import { NONE, chooseRuns, columnAmount, runParams, selectionQuery, totalsColumns, type RunChoice } from './totals';

const run = (id: string, category: RunChoice['category'], pay_date: string, extra: Partial<RunChoice> = {}): RunChoice => ({
  id, category, pay_date, department_id: null, created_at: `${pay_date}T09:00:00Z`, status: 'draft', salary_voucher: null, ...extra,
});
const RUNS = [
  run('g-oct', 'government', '2026-10-19', { status: 'finalised' }),
  run('g-nov', 'government', '2026-11-16'),
  run('g-nov-12', 'government', '2026-11-16', { department_id: 'dept-12', created_at: '2026-11-16T12:00:00Z' }),
  run('x-nov', 'expatriate', '2026-11-20'),
  run('x-oct', 'expatriate', '2026-10-20', { status: 'finalised' }),
  run('c-dept', 'contractor', '2026-11-20', { department_id: 'dept-4' }),
];

describe('chooseRuns', () => {
  it('defaults to the latest run of each category, preferring a whole-category run', () => {
    const s = chooseRuns(RUNS, {});
    expect(s.government?.id).toBe('g-nov'); // not the newer department-only run on the same date
    expect(s.expatriate?.id).toBe('x-nov');
    expect(s.contractor?.id).toBe('c-dept'); // the only run there is
  });

  it('uses the run named in the address, and "none" leaves a category out', () => {
    const s = chooseRuns(RUNS, { government: 'g-oct', expatriate: NONE });
    expect(s.government?.id).toBe('g-oct');
    expect(s.expatriate).toBeNull();
    expect(s.contractor?.id).toBe('c-dept');
  });

  it('ignores a run id from another category or one that no longer exists', () => {
    expect(chooseRuns(RUNS, { government: 'x-nov' }).government?.id).toBe('g-nov');
    expect(chooseRuns(RUNS, { government: 'deleted' }).government?.id).toBe('g-nov');
  });

  it('gives nothing for a category with no runs', () => {
    expect(chooseRuns([], {})).toEqual({ government: null, expatriate: null, contractor: null });
  });
});

describe('runParams and selectionQuery', () => {
  it('reads one value per category and ignores everything else', () => {
    expect(runParams({ government: 'g1', expatriate: ['a', 'b'], dept: 'd', contractor: '' })).toEqual({ government: 'g1' });
  });

  it('names every category, so a link keeps exactly what is shown', () => {
    const s = chooseRuns(RUNS, { expatriate: NONE });
    expect(selectionQuery(s, { dept: 'dept-12' })).toBe('government=g-nov&expatriate=none&contractor=c-dept&dept=dept-12');
  });
});

describe('totalsColumns', () => {
  const grand: Totals = {
    headcount: 3, totalEarnings: 0, totalDeductions: 0, netPay: 0, employerPension: 0,
    earnings: { responsibility: 4974, salary: 100000, overtime: 0 },
    deductions: { 'uuid-posb': 5000, tax: 1300, gone: 200, pension: 750, cdf: 0 },
  };
  const earningTypes = [
    { id: 'e1', engine_key: 'salary', name: 'Salary', display_order: 1 },
    { id: 'e2', engine_key: 'overtime', name: 'Overtime Allowance', display_order: 2 },
    { id: 'e4', engine_key: 'responsibility', name: 'Responsibility Allowance', display_order: 4 },
  ];
  const deductionTypes = [
    { id: 'd1', engine_key: 'pension', name: 'Pension', display_order: 10 },
    { id: 'd4', engine_key: 'tax', name: 'Income Tax', display_order: 40 },
    { id: 'uuid-posb', engine_key: null, name: 'POSB', display_order: 100 },
  ];

  it('lists earnings then deductions in the Lists & Codes order, hiding £0.00 columns', () => {
    const cols = totalsColumns(grand, earningTypes, deductionTypes, { gone: 'Misc' });
    expect(cols.map((c) => c.label)).toEqual(['Salary', 'Responsibility Allowance', 'Pension', 'Income Tax', 'POSB', 'Misc']);
    expect(cols.map((c) => c.kind)).toEqual(['earning', 'earning', 'deduction', 'deduction', 'deduction', 'deduction']);
  });

  it('reads a column amount from a row, £0.00 when the row has none', () => {
    const [salary, , pension] = totalsColumns(grand, earningTypes, deductionTypes);
    expect(columnAmount(grand, salary)).toBe(100000);
    expect(columnAmount(grand, pension)).toBe(750);
    expect(columnAmount({ ...grand, deductions: {} }, pension)).toBe(0);
  });
});
