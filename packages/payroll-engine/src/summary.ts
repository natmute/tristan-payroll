// Totals by department and category for a payroll run. The Government budget is departmental, so every
// screen that shows totals takes them from here: the UI never adds up numbers itself.
import type { PayslipResult } from './calculate';
import { CATEGORIES, type Category, type TotalsGroup } from './settings';
import { formatPounds } from './money';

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
  /**
   * The grand totals the client reports (settings.totalsGroups: Government Salaries, Technical Cooperation Salaries),
   * in settings order, each adding up its categories. Groups with no payslips are left out.
   */
  byGroup: { group: TotalsGroup; totals: Totals }[];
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

export function summariseRun(lines: SummaryLine[], groups: readonly TotalsGroup[] = []): RunSummary {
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
  const byGroup = groups
    .map((group) => {
      const totals = emptyTotals();
      for (const l of lines) if (group.categories.includes(l.input.category)) add(totals, l.result);
      return { group, totals };
    })
    .filter((g) => g.totals.headcount > 0);
  return { grand, byDepartment: byDepartmentOf(lines), byCategory, byGroup };
}

/** Adds totals together field by field, itemised lines included. */
export function addTotals(list: Totals[]): Totals {
  const out = emptyTotals();
  for (const t of list) {
    out.headcount += t.headcount;
    for (const [k, v] of Object.entries(t.earnings)) out.earnings[k] = (out.earnings[k] ?? 0) + v;
    for (const [k, v] of Object.entries(t.deductions)) out.deductions[k] = (out.deductions[k] ?? 0) + v;
    out.totalEarnings += t.totalEarnings;
    out.totalDeductions += t.totalDeductions;
    out.netPay += t.netPay;
    out.employerPension += t.employerPension;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ Reconciliation

/** The totals stored on one payslip row (the database columns, kept apart from the itemised result). */
export interface PayslipTotals {
  totalPay: number;
  totalDeductions: number;
  netPay: number;
  employerPension: number;
}

/** The totals stored on a finalised run (written by the database when the run was finalised). */
/** Adds up payslip totals (a missing field counts as £0.00), with a count. For run lists that only need the totals. */
export function sumPayslips(payslips: Partial<PayslipTotals>[]): PayslipTotals & { count: number } {
  const out = { count: payslips.length, totalPay: 0, totalDeductions: 0, netPay: 0, employerPension: 0 };
  for (const p of payslips) {
    out.totalPay += p.totalPay ?? 0;
    out.totalDeductions += p.totalDeductions ?? 0;
    out.netPay += p.netPay ?? 0;
    out.employerPension += p.employerPension ?? 0;
  }
  return out;
}

export interface StoredRunTotals {
  category: Category;
  totalEarnings: number;
  totalDeductions: number;
  netPay: number;
  employerPension: number;
}

export interface Reconciliation {
  /** True when every check passed, to the penny. */
  ok: boolean;
  /** Plain-English description of each difference found. Empty when ok. */
  problems: string[];
  /** How many separate comparisons were made. */
  checks: number;
}

const money = (pence: number) => `£${formatPounds(pence)}`;
const LABELS = {
  headcount: 'headcount', totalEarnings: 'total earnings', totalDeductions: 'total deductions',
  netPay: 'net pay', employerPension: 'employer pension',
} as const;

/** Every field where `a` and `b` differ, itemised lines included. A missing line counts as £0.00. */
function differences(a: Totals, b: Totals): string[] {
  const out: string[] = [];
  for (const f of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    if (a[f] !== b[f]) out.push(f === 'headcount' ? `headcount ${a[f]} against ${b[f]}` : `${LABELS[f]} ${money(a[f])} against ${money(b[f])}`);
  }
  for (const part of ['earnings', 'deductions'] as const) {
    for (const k of new Set([...Object.keys(a[part]), ...Object.keys(b[part])])) {
      const x = a[part][k] ?? 0, y = b[part][k] ?? 0;
      if (x !== y) out.push(`${part === 'earnings' ? 'earning' : 'deduction'} "${k}" ${money(x)} against ${money(y)}`);
    }
  }
  return out;
}

/**
 * Proves a run summary adds up, to the penny:
 * - the department subtotals add up to the grand total (every column, itemised lines included);
 * - the category subtotals add up to the grand total, and each category's departments add up to that category;
 * - when there are grand-total groups, they add up to the grand total (so every category is in exactly one group);
 * - the grand total equals the sum of the payslips' own stored totals, and has one person per payslip;
 * - within the grand total, the itemised lines add up to the totals, and earnings less deductions is net pay;
 * - each finalised run's stored totals equal its category's totals in the summary.
 * Pure: the screens call it and show the answer; they never add up numbers themselves.
 */
export function reconcileSummary(summary: RunSummary, payslips: PayslipTotals[], storedRuns: StoredRunTotals[] = []): Reconciliation {
  const problems: string[] = [];
  let checks = 0;
  const compare = (what: string, a: Totals, b: Totals) => {
    checks += 1;
    for (const d of differences(a, b)) problems.push(`${what}: ${d}.`);
  };
  const same = (what: string, a: number, b: number, isMoney = true) => {
    checks += 1;
    if (a !== b) problems.push(`${what}: ${isMoney ? money(a) : a} against ${isMoney ? money(b) : b}.`);
  };
  const g = summary.grand;
  const items = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);

  compare('Department subtotals against the grand total', addTotals(summary.byDepartment.map((d) => d.totals)), g);
  compare('Category subtotals against the grand total', addTotals(summary.byCategory.map((c) => c.totals)), g);
  for (const c of summary.byCategory) {
    compare(`${c.category} departments against the ${c.category} subtotal`, addTotals(c.byDepartment.map((d) => d.totals)), c.totals);
  }
  if (summary.byGroup.length > 0) {
    compare('Grand-total groups against the grand total', addTotals(summary.byGroup.map((g) => g.totals)), g);
  }

  const slips = sumPayslips(payslips);
  same('Grand total headcount against the number of payslips', g.headcount, slips.count, false);
  same('Grand total earnings against the sum of payslip total pay', g.totalEarnings, slips.totalPay);
  same('Grand total deductions against the sum of payslip deductions', g.totalDeductions, slips.totalDeductions);
  same('Grand total net pay against the sum of payslip net pay', g.netPay, slips.netPay);
  same('Grand total employer pension against the sum of payslip employer pension', g.employerPension, slips.employerPension);

  same('Itemised earnings against total earnings', items(g.earnings), g.totalEarnings);
  same('Itemised deductions against total deductions', items(g.deductions), g.totalDeductions);
  same('Total earnings less total deductions against net pay', g.totalEarnings - g.totalDeductions, g.netPay);

  for (const category of CATEGORIES) {
    const runs = storedRuns.filter((r) => r.category === category);
    if (runs.length === 0) continue;
    const t = summary.byCategory.find((c) => c.category === category)?.totals ?? emptyTotals();
    const stored = (f: 'totalEarnings' | 'totalDeductions' | 'netPay' | 'employerPension') => runs.reduce((s, r) => s + r[f], 0);
    same(`Stored ${category} run total earnings against the summary`, stored('totalEarnings'), t.totalEarnings);
    same(`Stored ${category} run total deductions against the summary`, stored('totalDeductions'), t.totalDeductions);
    same(`Stored ${category} run net pay against the summary`, stored('netPay'), t.netPay);
    same(`Stored ${category} run employer pension against the summary`, stored('employerPension'), t.employerPension);
  }

  return { ok: problems.length === 0, problems, checks };
}
