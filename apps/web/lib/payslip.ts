import 'server-only';
import { sumYearToDate, taxYearOf, type Category, type PayslipResult, type YearToDate, type YtdSlip } from '@tristan/payroll-engine';
import { db } from './supabase';
import { CATEGORY_LABELS, deptLabel } from './format';
import { loadSettings, pct, type LineRow, type RunRow } from './payroll';
import { gradeLabel, loadReference, typeKey } from './reference';

// One shape feeds both the on-screen payslip and the PDF, so they can never disagree.

export type PayslipLine = {
  key: string;
  label: string;
  amount: number;
  /** Extra detail for the screen. */
  detail?: string;
};

export type PayslipData = {
  lineId: string;
  employeeId: string;
  runId: string;
  /** True until the run is finalised. The PDF says so. */
  draft: boolean;
  runStatus: RunRow['status'];
  /** Printed on every payslip in the run (replaces the old employee number). */
  salaryVoucher: number | null;
  category: Category;
  categoryLabel: string;
  employee: { name: string; department: string; grade: string; jobTitle: string; email: string | null };
  payDate: string;
  periodStart: string;
  periodEnd: string;
  /** Only lines that are not £0.00. */
  earnings: PayslipLine[];
  total: number;
  /** Only lines that are not £0.00, in the order set in Lists & Codes. Commission is its own line after Transfers. */
  deductions: PayslipLine[];
  net: number;
  employerPension: number;
  partPeriod: { daysWorked: number; daysInPeriod: number } | null;
  /** Deductions that did not fit in net pay and are taken next run. */
  carriedForward: PayslipLine[];
  /** Rates that were applied, for the screen. */
  rates: string[];
  /** Totals for the tax year up to and including this payslip: finalised payslips plus this one. */
  ytd: { taxYear: string; totals: YearToDate };
};

export async function buildPayslip(lineId: string): Promise<PayslipData | null> {
  const supabase = db();
  const { data: line, error } = await supabase.from('payslips').select('*').eq('id', lineId).maybeSingle<LineRow>();
  if (error) throw new Error(error.message);
  if (!line) return null;

  type Emp = {
    first_name: string; last_name: string; personal_email: string | null; job_title: string | null;
    pay_grades: { code: string; band: string } | null;
  };
  const [run, emp, ref, settings, dept] = await Promise.all([
    supabase.from('pay_runs').select('*').eq('id', line.pay_run_id).single<RunRow>(),
    supabase.from('employees').select('first_name, last_name, personal_email, job_title, pay_grades(code, band)')
      .eq('id', line.employee_id).single<Emp>(),
    loadReference(),
    loadSettings(), // today's settings: only the tax-year start month is read, for the year-to-date block
    // The department the payslip was made in, not the employee's current one.
    line.department_id
      ? supabase.from('departments').select('number, name').eq('id', line.department_id).maybeSingle<{ number: number; name: string }>()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (run.error) throw new Error(run.error.message);
  if (emp.error) throw new Error(emp.error.message);
  const r: PayslipResult = line.result;
  const category = run.data.category;

  // Names come from Lists & Codes, so a renamed deduction shows its current name; the stored label is the fallback.
  const deductionName = (key: string, fallback: string) => ref.deductionTypes.find((t) => typeKey(t) === key)?.name ?? fallback;
  const earningName = (key: string, fallback: string) => ref.earningTypes.find((t) => typeKey(t) === key)?.name ?? fallback;

  // Lines at £0.00 are hidden (change request, 24 Nov 2026). Totals always show.
  const earnings: PayslipLine[] = r.earnings
    .filter((e) => e.amount !== 0)
    .sort((a, b) => ref.earningOrder(a.key) - ref.earningOrder(b.key))
    .map((e) => ({ key: e.key, label: earningName(e.key, e.label), amount: e.amount }));
  const deductions: PayslipLine[] = r.deductions
    .filter((d) => d.amount !== 0)
    .map((d, i) => ({ d, i }))
    .sort((a, b) => ref.deductionOrder(a.d.key) - ref.deductionOrder(b.d.key) || a.i - b.i)
    .map(({ d }) => ({ key: d.key, label: deductionName(d.key, d.label), amount: d.amount }));
  const carriedForward = r.carriedForward.map((c) => ({ key: c.key, label: deductionName(c.key, c.key), amount: c.amount }));

  // Year to date: this employee's finalised payslips in the same tax year (by pay date), up to this one, plus this one.
  const year = taxYearOf(run.data.pay_date, settings.taxYearStartMonth);
  const { data: past, error: pastError } = await supabase.from('payslips')
    .select('id, total_pay, total_deductions, net_pay, result, pay_runs!inner(pay_date, status)')
    .eq('employee_id', line.employee_id).eq('pay_runs.status', 'finalised')
    .gte('pay_runs.pay_date', year.start).lte('pay_runs.pay_date', run.data.pay_date)
    .returns<{ id: string; total_pay: number; total_deductions: number; net_pay: number; result: PayslipResult }[]>();
  if (pastError) throw new Error(pastError.message);
  const amountOf = (res: PayslipResult, key: string) => res.deductions.filter((d) => d.key === key).reduce((s, d) => s + d.amount, 0);
  const slipOf = (gross: number, ded: number, net: number, res: PayslipResult): YtdSlip =>
    ({ gross, tax: amountOf(res, 'tax'), pension: amountOf(res, 'pension'), deductions: ded, net });
  const earlier = (past ?? []).filter((x) => x.id !== lineId).map((x) => slipOf(x.total_pay, x.total_deductions, x.net_pay, x.result));
  const ytdTotals = sumYearToDate([...earlier, slipOf(line.total_pay, line.total_deductions, line.net_pay, r)]);

  const rules = run.data.settings_snapshot?.categories[category];
  const rates = (rules?.percent ?? []).filter((p) => p.enabled).map((p) => `${deductionName(p.code, p.label)} ${pct(p.bps)}`);

  return {
    lineId, employeeId: line.employee_id, runId: run.data.id, draft: run.data.status !== 'finalised', runStatus: run.data.status,
    salaryVoucher: run.data.salary_voucher,
    category, categoryLabel: CATEGORY_LABELS[category],
    employee: {
      name: `${emp.data.first_name} ${emp.data.last_name}`,
      department: deptLabel(dept.data), grade: emp.data.pay_grades ? gradeLabel(emp.data.pay_grades) : '-',
      jobTitle: emp.data.job_title ?? '-', email: emp.data.personal_email,
    },
    payDate: run.data.pay_date, periodStart: run.data.period_start, periodEnd: run.data.period_end,
    earnings, total: r.totalPay, deductions, net: r.netPay, employerPension: r.employerPension,
    partPeriod: line.inputs.proRata ?? null, carriedForward, rates,
    ytd: { taxYear: year.label, totals: ytdTotals },
  };
}

/** For the PDF file name: "Payslip SV13 2026-11-16 Alice Marlow.pdf". */
export const payslipFileName = (p: PayslipData) =>
  `Payslip ${p.salaryVoucher ? `SV${p.salaryVoucher} ` : ''}${p.payDate} ${p.employee.name}.pdf`.replace(/[^A-Za-z0-9 ._-]/g, '');


