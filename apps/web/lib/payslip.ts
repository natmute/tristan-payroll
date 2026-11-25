import 'server-only';
import { sumYearToDate, taxYearOf, type Category, type PayslipResult, type YearToDate, type YtdSlip } from '@tristan/payroll-engine';
import { db } from './supabase';
import { CATEGORY_LABELS, deptLabel } from './format';
import { loadSettings, pct, type LineRow, type RunRow } from './payroll';
import { gradeLabel, loadReference, typeKey, type Reference } from './reference';
import { loadLeaveBalances } from './leave';
import { payslipLines, type LineNames, type PayslipLine } from './payslipLines';

// One shape feeds the on-screen payslip and the PDF, so they can never disagree.
// A finalised payslip is read from its stored snapshot (payslips.snapshot), written just before the run was finalised.
// A draft is built live from the run's lines and today's names and codes.

export type { PayslipLine };

export type PayslipData = {
  lineId: string;
  employeeId: string;
  runId: string;
  /** True until the run is finalised. The PDF says so. */
  draft: boolean;
  runStatus: RunRow['status'];
  /** True when this came from the snapshot stored at finalising. */
  fromSnapshot: boolean;
  /** Printed on every payslip in the run (replaces the old employee number). */
  salaryVoucher: number | null;
  category: Category;
  categoryLabel: string;
  /** `email` is the personal email on file now (contact details are not frozen with the payslip). */
  employee: { name: string; department: string; grade: string; jobTitle: string; email: string | null };
  payDate: string;
  periodStart: string;
  periodEnd: string;
  /** Only lines that are not £0.00. */
  earnings: PayslipLine[];
  total: number;
  /** Only lines that are not £0.00, in the order set in Lists & Codes. Commission is its own line after Transfers. */
  deductions: PayslipLine[];
  totalDeductions: number;
  net: number;
  /** null when zero: then no "employer contribution" line. */
  employerPension: number | null;
  partPeriod: { daysWorked: number; daysInPeriod: number } | null;
  /** Deductions that did not fit in net pay and are taken next run. */
  carriedForward: PayslipLine[];
  /** Rates that were applied, for the screen. */
  rates: string[];
  /** Totals for the tax year up to and including this payslip: finalised payslips plus this one. */
  ytd: { taxYear: string; totals: YearToDate };
  /** Leave as at the pay date. null only if it cannot be worked out (for example, a pay date before the opening balance). */
  leave: { annualBalance: number; broughtForward: number; leaveInLieu: number; asOf: string } | null;
};

const namesFrom = (ref: Reference): LineNames => ({
  earningName: (key, fallback) => ref.earningTypes.find((t) => typeKey(t) === key)?.name ?? fallback,
  deductionName: (key, fallback) => ref.deductionTypes.find((t) => typeKey(t) === key)?.name ?? fallback,
  earningOrder: ref.earningOrder,
  deductionOrder: ref.deductionOrder,
});

/** The employee's personal email on file now. */
async function currentEmail(employeeId: string): Promise<string | null> {
  const { data, error } = await db().from('employees').select('personal_email').eq('id', employeeId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.personal_email ?? null;
}

/** The payslip for one line. Finalised: from the stored snapshot. Draft (or a finalised line with no snapshot): built live. */
export async function buildPayslip(lineId: string): Promise<PayslipData | null> {
  const { data: line, error } = await db().from('payslips').select('*').eq('id', lineId).maybeSingle<LineRow>();
  if (error) throw new Error(error.message);
  if (!line) return null;
  if (line.snapshot) {
    const { data: run, error: runError } = await db().from('pay_runs').select('status').eq('id', line.pay_run_id).single();
    if (runError) throw new Error(runError.message);
    if (run.status === 'finalised') {
      const snap = line.snapshot as PayslipData;
      return { ...snap, fromSnapshot: true, employee: { ...snap.employee, email: await currentEmail(line.employee_id) } };
    }
  }
  return buildLive(line);
}

/** Built from the line's stored engine result, with today's names, department, year to date and leave. */
export async function buildLive(line: LineRow, preloaded?: { ref: Reference }): Promise<PayslipData> {
  const supabase = db();
  type Emp = {
    first_name: string; last_name: string; personal_email: string | null; job_title: string | null;
    pay_grades: { code: string; band: string } | null;
  };
  const [run, emp, ref, settings, dept] = await Promise.all([
    supabase.from('pay_runs').select('*').eq('id', line.pay_run_id).single<RunRow>(),
    supabase.from('employees').select('first_name, last_name, personal_email, job_title, pay_grades(code, band)')
      .eq('id', line.employee_id).single<Emp>(),
    preloaded?.ref ?? loadReference(),
    loadSettings(), // today's settings: only the tax-year start month and the leave settings are read
    // The department the payslip was made in, not the employee's current one.
    line.department_id
      ? supabase.from('departments').select('number, name').eq('id', line.department_id).maybeSingle<{ number: number; name: string }>()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (run.error) throw new Error(run.error.message);
  if (emp.error) throw new Error(emp.error.message);
  const r: PayslipResult = line.result;
  const category = run.data.category;
  const names = namesFrom(ref);
  const lines = payslipLines(r, names);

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
  const earlier = (past ?? []).filter((x) => x.id !== line.id).map((x) => slipOf(x.total_pay, x.total_deductions, x.net_pay, x.result));
  const ytdTotals = sumYearToDate([...earlier, slipOf(line.total_pay, line.total_deductions, line.net_pay, r)]);

  // Leave block, as at the pay date, from the engine's leaveBalance.
  let leave: PayslipData['leave'] = null;
  try {
    const b = (await loadLeaveBalances(settings.leave, run.data.pay_date, [line.employee_id])).get(line.employee_id)?.balance;
    if (b) leave = { annualBalance: b.annual.remaining, broughtForward: b.annual.broughtForward, leaveInLieu: b.leaveInLieuDays, asOf: run.data.pay_date };
  } catch {
    leave = null; // e.g. a pay date before the employee's opening leave balance
  }

  const rules = run.data.settings_snapshot?.categories[category];
  const rates = (rules?.percent ?? []).filter((p) => p.enabled).map((p) => `${names.deductionName(p.code, p.label)} ${pct(p.bps)}`);

  return {
    lineId: line.id, employeeId: line.employee_id, runId: run.data.id, draft: run.data.status !== 'finalised', runStatus: run.data.status,
    fromSnapshot: false,
    salaryVoucher: run.data.salary_voucher,
    category, categoryLabel: CATEGORY_LABELS[category],
    employee: {
      name: `${emp.data.first_name} ${emp.data.last_name}`,
      department: deptLabel(dept.data), grade: emp.data.pay_grades ? gradeLabel(emp.data.pay_grades) : '-',
      jobTitle: emp.data.job_title ?? '-', email: emp.data.personal_email,
    },
    payDate: run.data.pay_date, periodStart: run.data.period_start, periodEnd: run.data.period_end,
    ...lines,
    partPeriod: line.inputs.proRata ?? null, rates,
    ytd: { taxYear: year.label, totals: ytdTotals },
    leave,
  };
}

/**
 * The snapshots for every payslip in a run that is about to be finalised: the payslip exactly as it will be shown,
 * marked final. Written to payslips.snapshot before the run is locked.
 */
export async function buildSnapshots(lines: LineRow[]): Promise<{ id: string; snapshot: PayslipData }[]> {
  const ref = await loadReference();
  const out: { id: string; snapshot: PayslipData }[] = [];
  // A few at a time, so a slow link is not flooded with requests.
  for (let i = 0; i < lines.length; i += 5) {
    const batch = await Promise.all(lines.slice(i, i + 5).map((l) => buildLive(l, { ref })));
    for (const p of batch) out.push({ id: p.lineId, snapshot: { ...p, draft: false, runStatus: 'finalised', fromSnapshot: true } });
  }
  return out;
}

/** For the PDF file name: "Payslip SV13 2026-11-16 Alice Marlow.pdf". */
export const payslipFileName = (p: PayslipData) =>
  `Payslip ${p.salaryVoucher ? `SV${p.salaryVoucher} ` : ''}${p.payDate} ${p.employee.name}.pdf`.replace(/[^A-Za-z0-9 ._-]/g, '');
