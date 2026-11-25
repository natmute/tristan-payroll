// Totals by department and category for a payroll run. The Government budget is departmental, so every
// screen that shows totals takes them from here: the UI never adds up numbers itself.
import type { PayslipResult } from './calculate';
import { CATEGORIES, type Category } from './settings';

/** All amounts in pence. Earnings and deductions are itemised by their key. */
export interface Totals {
  headcount: number;
  earnings: Record<string, number>;
  deductions: Record<string, number>;
  totalEarnings: number;
  totalDeductions: number;
  netPay: number;
  employerPension: number;
}

export interface DepartmentTotals {
  departmentId: string | null;
  totals: Totals;
}

export interface RunSummary {
  /** Every line, all categories. */
  grand: Totals;
  /** Every department, all categories together. In the order departments first appear in the lines. */
  byDepartment: DepartmentTotals[];
  /** Each category present (Government, Expatriate, Contractor order), with its own department subtotals. */
  byCategory: { category: Category; totals: Totals; byDepartment: DepartmentTotals[] }[];
}

/** The parts of a run line this needs. A RunLine fits, and so do payslips from different runs ("All staff"). */
export interface SummaryLine {
  departmentId: string | null;
  input: { category: Category };
  result: PayslipResult;
}

const emptyTotals = (): Totals => ({
  headcount: 0, earnings: {}, deductions: {}, totalEarnings: 0, totalDeductions: 0, netPay: 0, employerPension: 0,
});

function add(t: Totals, r: PayslipResult) {
  t.headcount += 1;
  for (const e of r.earnings) t.earnings[e.key] = (t.earnings[e.key] ?? 0) + e.amount;
  for (const d of r.deductions) t.deductions[d.key] = (t.deductions[d.key] ?? 0) + d.amount;
  t.totalEarnings += r.totalPay;
  t.totalDeductions += r.totalDeductions;
  t.netPay += r.netPay;
  t.employerPension += r.employerPension;
}

function byDepartmentOf(lines: SummaryLine[]): DepartmentTotals[] {
  const map = new Map<string | null, Totals>();
  for (const l of lines) {
    if (!map.has(l.departmentId)) map.set(l.departmentId, emptyTotals());
    add(map.get(l.departmentId)!, l.result);
  }
  return [...map].map(([departmentId, totals]) => ({ departmentId, totals }));
}

export function summariseRun(lines: SummaryLine[]): RunSummary {
  const grand = emptyTotals();
  for (const l of lines) add(grand, l.result);
  const byCategory = CATEGORIES
    .map((category) => {
      const own = lines.filter((l) => l.input.category === category);
      const totals = emptyTotals();
      for (const l of own) add(totals, l.result);
      return { category, totals, byDepartment: byDepartmentOf(own) };
    })
    .filter((c) => c.totals.headcount > 0);
  return { grand, byDepartment: byDepartmentOf(lines), byCategory };
}
