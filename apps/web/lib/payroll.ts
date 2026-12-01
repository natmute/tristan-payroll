import 'server-only';
import { salaryVoucherFor, withDefaults } from '@tristan/payroll-engine';
import type {
  Category, PayLine, PayrollSettings, PayslipResult, RunEmployee, RunLine, Period, VoucherCheck,
} from '@tristan/payroll-engine';
import { db } from './supabase';
import { fetchAll } from './fetchAll';
import { typeKey, type DeductionType, type EarningType } from './reference';
import type { StoredInputs } from './runEntry';

export type RunStatus = 'draft' | 'in_review' | 'approved' | 'finalised';

export type RunRow = {
  id: string; category: Category; department_id: string | null;
  period_start: string; period_end: string; pay_date: string; status: RunStatus;
  salary_voucher: number | null;
  settings_snapshot: PayrollSettings | null;
  submitted_by: string | null; submitted_at: string | null;
  approved_by: string | null; approved_at: string | null; approval_note: string | null;
  finalised_by: string | null; finalised_at: string | null;
  total_gross: number | null; total_deductions: number | null; total_net: number | null; employer_pension: number | null;
  created_at: string;
};

export type LineRow = {
  id: string; pay_run_id: string; employee_id: string; department_id: string | null;
  inputs: StoredInputs; result: PayslipResult;
  total_pay: number; total_deductions: number; net_pay: number; employer_pension: number;
  /** The payslip as shown and printed, stored when the run was finalised (PayslipData from lib/payslip). Null on drafts. */
  snapshot: unknown | null;
};

export const STATUS_LABELS: Record<RunStatus, string> = {
  draft: 'Draft', in_review: 'In review', approved: 'Approved', finalised: 'Finalised',
};
export const STATUS_TONES: Record<RunStatus, 'grey' | 'amber' | 'blue' | 'green'> = {
  draft: 'grey', in_review: 'amber', approved: 'blue', finalised: 'green',
};

export const toLine = (l: LineRow): RunLine => ({ employeeId: l.employee_id, departmentId: l.department_id, input: l.inputs, result: l.result });

/** The settings a run uses: its own copy once it has one, otherwise the version in force on its pay date. */
export async function runSettings(run: RunRow): Promise<PayrollSettings> {
  return run.settings_snapshot ? withDefaults(run.settings_snapshot) : loadSettings(run.pay_date);
}

/** The settings version in force on `forDate` (default today). Changes apply from their effective date onwards. */
export async function loadSettings(forDate: string = new Date().toISOString().slice(0, 10)): Promise<PayrollSettings> {
  const { data, error } = await db().from('settings_versions').select('settings')
    .lte('effective_from', forDate)
    .order('effective_from', { ascending: false }).order('created_at', { ascending: false })
    .limit(1).maybeSingle<{ settings: Partial<PayrollSettings> }>();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('No payroll settings are in force on ' + forDate + '.');
  return withDefaults(data.settings);
}

/** The Salary Voucher check for a run: the number chosen, and the default the engine works out from the pay date. */
export function voucherCheck(run: Pick<RunRow, 'pay_date' | 'category' | 'salary_voucher'>, settings: PayrollSettings): VoucherCheck {
  return {
    selected: run.salary_voucher,
    computed: salaryVoucherFor(run.pay_date, settings, run.category),
    max: settings.salaryVoucher.max[run.category],
  };
}

/** Hours set on the employee record, and whether they are locked. */
export type HoursSetting = { hours: number | null; locked: boolean };

type EmployeeRow = {
  id: string; category: Category; department_id: string | null; exempt_from_tax_community_medical: boolean;
  start_date: string; end_date: string | null; active: boolean;
  working_hours_per_period: number | string | null; hours_locked: boolean;
  departments: { employer_pension_exempt: boolean; normal_hours_per_period: number | string | null } | null;
};
type EarningRow = { employee_id: string; earning_type_id: string; amount: number };
type DeductionRow = {
  id: string; employee_id: string; deduction_type_id: string; amount: number;
  start_date: string | null; end_date: string | null; carried_forward: number;
};

/** The employee's standing earnings for a full period: every active earning type, in display order, £0.00 when not set. */
export function standingEarnings(employeeId: string, rows: EarningRow[], types: EarningType[]): PayLine[] {
  return types.filter((t) => t.active).map((t) => ({
    key: typeKey(t),
    label: t.name,
    amount: rows.find((r) => r.employee_id === employeeId && r.earning_type_id === t.id)?.amount ?? 0,
  }));
}

/**
 * Employees in a category (and optionally one department), ready for the engine: standing earnings, recurring deductions
 * in display order, and the department's employer-pension exemption. With a period: only those employed during it.
 */
export async function loadRunEmployees(opts: { category?: Category; departmentId?: string | null; period?: Period; activeOnly?: boolean }) {
  const supabase = db();
  let q = supabase.from('employees')
    .select('id, category, department_id, exempt_from_tax_community_medical, start_date, end_date, active, working_hours_per_period, hours_locked, departments(employer_pension_exempt, normal_hours_per_period)');
  if (opts.category) q = q.eq('category', opts.category);
  if (opts.departmentId) q = q.eq('department_id', opts.departmentId);
  if (opts.period) q = q.lte('start_date', opts.period.end);
  if (opts.activeOnly) q = q.eq('active', true);
  const { data, error } = await q.returns<EmployeeRow[]>();
  if (error) throw new Error(error.message);
  // Active staff, plus leavers who were still employed during the period.
  const emps = (data ?? []).filter((e) => !opts.period || ((e.active || e.end_date !== null) && (!e.end_date || e.end_date >= opts.period.start)));

  const [earnings, deductions, earningTypes, deductionTypes] = await Promise.all([
    fetchAll<EarningRow>((a, b) => supabase.from('employee_earnings').select('employee_id, earning_type_id, amount').range(a, b).returns<EarningRow[]>()),
    fetchAll<DeductionRow>((a, b) => supabase.from('recurring_deductions')
      .select('id, employee_id, deduction_type_id, amount, start_date, end_date, carried_forward').eq('active', true).range(a, b).returns<DeductionRow[]>()),
    supabase.from('earning_types').select('*').order('display_order').returns<EarningType[]>(),
    supabase.from('deduction_types').select('*').order('display_order').returns<DeductionType[]>(),
  ]);
  if (earningTypes.error) throw new Error(earningTypes.error.message);
  if (deductionTypes.error) throw new Error(deductionTypes.error.message);
  const dTypes = new Map((deductionTypes.data ?? []).map((t) => [t.id, t]));

  const hours = new Map<string, HoursSetting>();
  const employees: RunEmployee[] = emps.map((e) => {
    const own = e.working_hours_per_period === null ? null : Number(e.working_hours_per_period);
    const dept = e.departments?.normal_hours_per_period == null ? null : Number(e.departments.normal_hours_per_period);
    hours.set(e.id, { hours: own, locked: e.hours_locked });
    return {
      id: e.id,
      category: e.category,
      departmentId: e.department_id,
      employerPensionExempt: e.departments?.employer_pension_exempt ?? false,
      // The overtime hourly rate: the employee's working hours (cleaners have their own), else the department's normal hours.
      normalHoursPerPeriod: own ?? dept,
      earnings: standingEarnings(e.id, earnings, earningTypes.data ?? []),
      exemptFromTaxCommunityMedical: e.exempt_from_tax_community_medical,
      startDate: e.start_date,
      endDate: e.end_date,
      recurringDeductions: deductions
        .filter((d) => d.employee_id === e.id && dTypes.has(d.deduction_type_id))
        .sort((a, b) => dTypes.get(a.deduction_type_id)!.display_order - dTypes.get(b.deduction_type_id)!.display_order)
        .map((d) => {
          const t = dTypes.get(d.deduction_type_id)!;
          return {
            id: d.id, key: typeKey(t), label: t.name, amount: Number(d.amount),
            startDate: d.start_date, endDate: d.end_date, carriedForward: Number(d.carried_forward),
          };
        }),
    };
  });
  return { employees, hours };
}

/** Active public holidays ("YYYY-MM-DD"), from Lists & Codes. Left out of working days for starters and leavers. */
export async function loadPublicHolidays(): Promise<string[]> {
  const { data, error } = await db().from('public_holidays').select('holiday_date').eq('active', true).returns<{ holiday_date: string }[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((h) => h.holiday_date);
}

export function lineToRow(runId: string, l: RunLine) {
  return {
    pay_run_id: runId, employee_id: l.employeeId, department_id: l.departmentId, inputs: l.input, result: l.result,
    total_pay: l.result.totalPay, total_deductions: l.result.totalDeductions, net_pay: l.result.netPay,
    employer_pension: l.result.employerPension,
  };
}

export type LineName = { name: string; department: string };

export async function loadRun(id: string) {
  const supabase = db();
  const [run, lines] = await Promise.all([
    supabase.from('pay_runs').select('*').eq('id', id).maybeSingle<RunRow>(),
    supabase.from('payslips').select('*').eq('pay_run_id', id).returns<LineRow[]>(),
  ]);
  if (run.error) throw new Error(run.error.message);
  if (lines.error) throw new Error(lines.error.message);
  if (!run.data) return null;

  const ids = (lines.data ?? []).map((l) => l.employee_id);
  const deptIds = [...new Set((lines.data ?? []).map((l) => l.department_id).filter((d): d is string => !!d))];
  const [emps, depts] = await Promise.all([
    ids.length ? supabase.from('employees').select('id, first_name, last_name').in('id', ids) : Promise.resolve({ data: [], error: null }),
    deptIds.length ? supabase.from('departments').select('id, number, name').in('id', deptIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (emps.error) throw new Error(emps.error.message);
  if (depts.error) throw new Error(depts.error.message);
  const deptName = new Map((depts.data ?? []).map((d) => [d.id as string, `${d.number} - ${d.name}`]));
  const people = new Map((emps.data ?? []).map((e) => [e.id as string, { first: e.first_name as string, last: e.last_name as string }]));
  const names = new Map<string, LineName>();
  for (const l of lines.data ?? []) {
    const p = people.get(l.employee_id);
    names.set(l.employee_id, { name: p ? `${p.first} ${p.last}` : 'Unknown employee', department: l.department_id ? deptName.get(l.department_id) ?? '-' : '-' });
  }
  // Grouped by department number, then surname. There are no employee numbers.
  const deptNo = new Map((depts.data ?? []).map((d) => [d.id as string, d.number as number]));
  const sortKey = (l: LineRow) => [deptNo.get(l.department_id ?? '') ?? 9999, people.get(l.employee_id)?.last ?? '', people.get(l.employee_id)?.first ?? ''] as const;
  const rows = (lines.data ?? []).sort((a, b) => {
    const x = sortKey(a), y = sortKey(b);
    return x[0] - y[0] || x[1].localeCompare(y[1]) || x[2].localeCompare(y[2]);
  });
  return { run: run.data, lines: rows, names };
}

/** The latest finalised run before this one, for the same category and department. */
export async function loadPreviousRun(run: RunRow) {
  let q = db().from('pay_runs').select('*').eq('category', run.category).eq('status', 'finalised').lt('pay_date', run.pay_date);
  q = run.department_id ? q.eq('department_id', run.department_id) : q.is('department_id', null);
  const { data, error } = await q.order('pay_date', { ascending: false }).limit(1).returns<RunRow[]>();
  if (error) throw new Error(error.message);
  if (!data?.length) return null;
  const { data: lines, error: e2 } = await db().from('payslips').select('*').eq('pay_run_id', data[0].id).returns<LineRow[]>();
  if (e2) throw new Error(e2.message);
  return { run: data[0], lines: lines ?? [] };
}

/** 750 -> "7.5%", 1300 -> "13%". Integer maths. */
export function pct(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  return frac === 0 ? `${whole}%` : `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}%`;
}
