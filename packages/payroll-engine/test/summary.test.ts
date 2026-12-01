import { describe, it, expect } from 'vitest';
import { addTotals as addUp, buildRun, formatPounds, defaultSettings, reconcileSummary, summariseRun, sumPayslips, type RunEmployee, type RunSummary } from '../src';
import { SHEET, earnings, p, toInput } from './sample';

// A mixed run: the 7 sample-sheet employees (department 12), plus Government staff in two other departments,
// one of them exempt from employer pension, and Expatriate and Contractor staff spread over departments.
const period = { start: '2026-10-20', end: '2026-11-16' };
const gov = (id: string, departmentId: string, salary: string, extra: Partial<RunEmployee> = {}): RunEmployee => ({
  id, category: 'government', departmentId, employerPensionExempt: false, earnings: earnings(p(salary), 0, p('15.00')),
  exemptFromTaxCommunityMedical: false, startDate: '2015-01-05', endDate: null,
  recurringDeductions: [{ id: `${id}-isl`, key: 'island_store', label: 'Island Store', amount: p('12.00'), startDate: null, endDate: null, carriedForward: 0 }],
  ...extra,
});
const sheet: RunEmployee[] = SHEET.map((row, i) => {
  const input = toInput(row);
  return {
    id: `t${i + 1}`, category: 'government', departmentId: 'dept-12', employerPensionExempt: false,
    earnings: input.earnings, exemptFromTaxCommunityMedical: input.exemptFromTaxCommunityMedical,
    startDate: '2010-01-04', endDate: null,
    recurringDeductions: input.recurringDeductions.map((d, j) => ({ id: `t${i + 1}-${j}`, key: d.key, label: d.label, amount: d.amount, startDate: null, endDate: null, carriedForward: 0 })),
  };
});
const lines = [
  ...buildRun([...sheet, gov('g1', 'dept-3', '360.00'), gov('g2', 'dept-3', '410.50'), gov('g3', 'dept-13', '520.00', { employerPensionExempt: true })], period, defaultSettings),
  ...buildRun([
    gov('x1', 'dept-8', '3500.00', { category: 'expatriate' }),
    gov('x2', 'dept-9', '2800.00', { category: 'expatriate', startDate: '2026-11-01' }),
    gov('c1', 'dept-4', '3100.00', { category: 'contractor' }),
    gov('c2', 'dept-3', '2650.00', { category: 'contractor' }),
  ], { start: '2026-10-21', end: '2026-11-20' }, defaultSettings),
];
const summary = summariseRun(lines);

describe('summariseRun', () => {
  it('department subtotals add up to the grand total, every column to the penny', () => {
    expect(addUp(summary.byDepartment.map((d) => d.totals))).toEqual(summary.grand);
  });

  it('category subtotals add up to the grand total, and each category\'s departments add up to it', () => {
    expect(addUp(summary.byCategory.map((c) => c.totals))).toEqual(summary.grand);
    for (const c of summary.byCategory) expect(addUp(c.byDepartment.map((d) => d.totals))).toEqual(c.totals);
  });

  it('the grand total equals the sum of all payslips', () => {
    const sum = (f: (r: (typeof lines)[number]['result']) => number) => lines.reduce((s, l) => s + f(l.result), 0);
    expect(summary.grand.headcount).toBe(lines.length);
    expect(summary.grand.totalEarnings).toBe(sum((r) => r.totalPay));
    expect(summary.grand.totalDeductions).toBe(sum((r) => r.totalDeductions));
    expect(summary.grand.netPay).toBe(sum((r) => r.netPay));
    expect(summary.grand.employerPension).toBe(sum((r) => r.employerPension));
    expect(summary.grand.totalEarnings - summary.grand.totalDeductions).toBe(summary.grand.netPay);
    // Itemised lines add up to the totals.
    const items = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);
    expect(items(summary.grand.earnings)).toBe(summary.grand.totalEarnings);
    expect(items(summary.grand.deductions)).toBe(summary.grand.totalDeductions);
  });

  it('Telecommunications on its own reproduces the sample sheet', () => {
    const t = summary.byDepartment.find((d) => d.departmentId === 'dept-12')!.totals;
    expect(t.headcount).toBe(7);
    expect(t.totalEarnings).toBe(p('3452.84'));
    expect(t.netPay).toBe(p('1630.52'));
    expect(t.employerPension).toBe(p('258.96'));
  });

  it('a department may hold staff from several categories; categories come in a fixed order', () => {
    expect(summary.byCategory.map((c) => c.category)).toEqual(['government', 'expatriate', 'contractor']);
    expect(summary.byDepartment.find((d) => d.departmentId === 'dept-3')!.totals.headcount).toBe(3); // 2 Government + 1 Contractor
    const govDepts = summary.byCategory[0].byDepartment.map((d) => d.departmentId);
    expect(govDepts).toEqual(['dept-12', 'dept-3', 'dept-13']);
  });

  it('an exempt department shows no employer pension, but its staff still pay employee pension', () => {
    const t = summary.byDepartment.find((d) => d.departmentId === 'dept-13')!.totals;
    expect(t.employerPension).toBe(0);
    expect(t.deductions.pension).toBeGreaterThan(0);
  });

  it('an empty run gives zero totals and no sections', () => {
    expect(summariseRun([])).toEqual({
      grand: { headcount: 0, earnings: {}, deductions: {}, totalEarnings: 0, totalDeductions: 0, netPay: 0, employerPension: 0 },
      byDepartment: [], byCategory: [], byGroup: [],
    });
  });
});

describe('reconcileSummary', () => {
  const payslips = lines.map((l) => l.result);
  const copy = (): RunSummary => structuredClone(summary);

  it('passes on a real run, to the penny', () => {
    const r = reconcileSummary(summary, payslips);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.checks).toBeGreaterThan(8);
  });

  it('passes on an empty run', () => {
    expect(reconcileSummary(summariseRun([]), []).ok).toBe(true);
  });

  it('notices a department subtotal one penny out', () => {
    const s = copy();
    s.byDepartment[0].totals.netPay += 1;
    const r = reconcileSummary(s, payslips);
    expect(r.ok).toBe(false);
    expect(r.problems.join(' ')).toMatch(/Department subtotals against the grand total: net pay/);
  });

  it('notices an itemised deduction one penny out in a category department', () => {
    const s = copy();
    s.byCategory[1].byDepartment[0].totals.deductions.cdf += 1;
    const r = reconcileSummary(s, payslips);
    expect(r.ok).toBe(false);
    expect(r.problems.join(' ')).toMatch(/expatriate departments against the expatriate subtotal: deduction "cdf"/);
  });

  it('notices when the payslips do not add up to the grand total, or one is missing', () => {
    const tampered = payslips.map((p, i) => (i === 3 ? { ...p, netPay: p.netPay - 1 } : p));
    expect(reconcileSummary(summary, tampered).problems).toEqual([
      `Grand total net pay against the sum of payslip net pay: £${formatPounds(summary.grand.netPay)} against £${formatPounds(summary.grand.netPay - 1)}.`,
    ]);
    expect(reconcileSummary(summary, payslips.slice(1)).problems.some((p) => p.startsWith('Grand total headcount'))).toBe(true);
  });

  it('checks a finalised run\'s stored totals against its category', () => {
    const gov = summary.byCategory[0].totals;
    const stored = { category: 'government' as const, totalEarnings: gov.totalEarnings, totalDeductions: gov.totalDeductions, netPay: gov.netPay, employerPension: gov.employerPension };
    expect(reconcileSummary(summary, payslips, [stored]).ok).toBe(true);
    const r = reconcileSummary(summary, payslips, [{ ...stored, employerPension: stored.employerPension + 1 }]);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatch(/^Stored government run employer pension against the summary/);
  });
});

describe('sumPayslips', () => {
  it('adds up payslip totals with a count; missing fields count as zero', () => {
    expect(sumPayslips([{ totalPay: 101, netPay: 90 }, { totalPay: 202, totalDeductions: 5, netPay: 197, employerPension: 7 }]))
      .toEqual({ count: 2, totalPay: 303, totalDeductions: 5, netPay: 287, employerPension: 7 });
    expect(sumPayslips([])).toEqual({ count: 0, totalPay: 0, totalDeductions: 0, netPay: 0, employerPension: 0 });
  });
});

describe('grand-total groups (client, 1 Dec 2026)', () => {
  const grouped = summariseRun(lines, defaultSettings.totalsGroups);
  const payslips = lines.map((l) => l.result);
  const cat = (c: string) => grouped.byCategory.find((x) => x.category === c)!.totals;

  it('Government Salaries (6003) is the Government total; Technical Cooperation Salaries (6000) is Expatriate plus Contractor', () => {
    expect(grouped.byGroup.map((g) => [g.group.label, g.group.code])).toEqual([
      ['Government Salaries', '6003'], ['Technical Cooperation Salaries', '6000'],
    ]);
    expect(grouped.byGroup[0].totals).toEqual(cat('government'));
    expect(grouped.byGroup[1].totals).toEqual(addUp([cat('expatriate'), cat('contractor')]));
  });

  it('the groups add up to the grand total, and reconcileSummary checks it', () => {
    expect(addUp(grouped.byGroup.map((g) => g.totals))).toEqual(grouped.grand);
    expect(reconcileSummary(grouped, payslips).ok).toBe(true);
  });

  it('a category left out of every group is reported', () => {
    const partial = summariseRun(lines, [defaultSettings.totalsGroups[0]]);
    const r = reconcileSummary(partial, payslips);
    expect(r.ok).toBe(false);
    expect(r.problems.join(' ')).toMatch(/Grand-total groups/);
  });
});
