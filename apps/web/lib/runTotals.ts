import 'server-only';
import { reconcileSummary, summariseRun, type Category, type PayslipResult } from '@tristan/payroll-engine';
import { db } from './supabase';
import { fetchAll } from './fetchAll';
import { loadReference } from './reference';
import { loadSettings } from './payroll';
import { chooseRuns, totalsColumns, type RunChoice, type RunParams } from './totals';

// Totals by department for the selected payroll runs (change request section 9, "VERY CRITICAL").
// Every figure comes from the engine: summariseRun adds up, reconcileSummary proves it adds up. Used by the
// Administrator and Payroll officer dashboards and the Departments page, so they always agree.
//
// A pay run belongs to one category, so the selection is one run per category (default: the latest of each).
// TODO(client): totals are per payroll run for now. Should they be per calendar month?

export type RunOption = RunChoice & {
  total_gross: number | null; total_deductions: number | null; total_net: number | null; employer_pension: number | null;
};
type Slip = {
  pay_run_id: string; department_id: string | null; result: PayslipResult;
  total_pay: number; total_deductions: number; net_pay: number; employer_pension: number;
};

/** How many recent runs the selector offers (13 Government plus 12 each for the others is about a year). */
const RUN_LIST_LIMIT = 120;

export async function loadRunTotals(params: RunParams) {
  const supabase = db();
  const [runsRes, ref, settings] = await Promise.all([
    supabase.from('pay_runs')
      .select('id, category, department_id, pay_date, created_at, status, salary_voucher, total_gross, total_deductions, total_net, employer_pension')
      .order('pay_date', { ascending: false }).order('created_at', { ascending: false })
      .limit(RUN_LIST_LIMIT).returns<RunOption[]>(),
    loadReference(),
    loadSettings(), // the grand-total groups in force today
  ]);
  if (runsRes.error) throw new Error(runsRes.error.message);
  const runs = runsRes.data ?? [];
  const selected = chooseRuns(runs, params) as Record<Category, RunOption | null>;
  const chosen = Object.values(selected).filter((r): r is RunOption => r !== null);

  const slips = chosen.length === 0 ? [] : await fetchAll<Slip>((a, b) => supabase.from('payslips')
    .select('pay_run_id, department_id, result, total_pay, total_deductions, net_pay, employer_pension')
    .in('pay_run_id', chosen.map((r) => r.id)).order('id').range(a, b).returns<Slip[]>());

  // Each payslip takes the category of its run (a run holds one category).
  const categoryOf = new Map(chosen.map((r) => [r.id, r.category]));
  // Grand totals as the client reports them (client, 1 Dec 2026): Government Salaries and Technical Cooperation Salaries.
  const summary = summariseRun(slips.map((s) => ({
    departmentId: s.department_id, input: { category: categoryOf.get(s.pay_run_id)! }, result: s.result,
  })), settings.totalsGroups);
  // The database columns on each payslip, and the totals the database stored when a run was finalised, are
  // checked against the summary. They are kept apart from the itemised result, so this is a real cross-check.
  const reconciliation = reconcileSummary(
    summary,
    slips.map((s) => ({
      totalPay: Number(s.total_pay), totalDeductions: Number(s.total_deductions),
      netPay: Number(s.net_pay), employerPension: Number(s.employer_pension),
    })),
    chosen.filter((r) => r.status === 'finalised' && r.total_gross !== null).map((r) => ({
      category: r.category, totalEarnings: Number(r.total_gross), totalDeductions: Number(r.total_deductions),
      netPay: Number(r.total_net), employerPension: Number(r.employer_pension),
    })),
  );

  // Names for lines whose type has since left Lists & Codes: the name they were paid under.
  const paidAs: Record<string, string> = {};
  for (const s of slips) for (const l of [...s.result.earnings, ...s.result.deductions]) paidAs[l.key] ??= l.label;

  return {
    runs,
    selected,
    summary,
    reconciliation,
    payslipCount: slips.length,
    columns: totalsColumns(summary.grand, ref.earningTypes, ref.deductionTypes, paidAs),
    departments: ref.departments,
    groups: settings.totalsGroups,
    /** True when something is selected and every selected run is finalised (the figures can no longer change). */
    allFinalised: chosen.length > 0 && chosen.every((r) => r.status === 'finalised'),
  };
}

export type RunTotalsData = Awaited<ReturnType<typeof loadRunTotals>>;
