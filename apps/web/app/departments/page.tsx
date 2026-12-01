import Link from 'next/link';
import { CATEGORIES, type Category, type Totals } from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { isAdmin } from '@/lib/role';
import { CATEGORY_LABELS, CYCLE_LABELS, amount, deptLabel } from '@/lib/format';
import { loadRunTotals, type RunTotalsData } from '@/lib/runTotals';
import { columnAmount, runParams, selectionQuery } from '@/lib/totals';
import type { Department } from '@/lib/reference';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, Chip, EmptyState, ErrorBox, PageTitle } from '@/components/ui';
import { ReconcileBadge, RunPicker, TotalsTable, departmentName, departmentNumber, type TotalsRow } from '@/components/RunTotals';

export const dynamic = 'force-dynamic';

type Cycle = { category: Category; cycle: string; pay_day_of_month: number | null };

/**
 * One department's figures for the selected runs, one column per category and the department total, itemised.
 * Each column is a Totals object from summariseRun: nothing is added up here.
 */
function Statement({ data, id }: { data: RunTotalsData; id: string }) {
  const parts = CATEGORIES
    .map((c) => ({ c, t: data.summary.byCategory.find((x) => x.category === c)?.byDepartment.find((d) => d.departmentId === id)?.totals }))
    .filter((x): x is { c: Category; t: Totals } => !!x.t);
  const total = data.summary.byDepartment.find((d) => d.departmentId === id)?.totals;
  const cols: { head: string; t: Totals; strong?: boolean }[] = [
    ...parts.map((p) => ({ head: CATEGORY_LABELS[p.c], t: p.t })),
    ...(total ? [{ head: 'Department total', t: total, strong: true }] : []),
  ];
  const row = (label: string, value: (t: Totals) => string, strong = false) => (
    <tr key={label} className={strong ? 'border-t border-slate-300 bg-slate-50 font-semibold' : ''}>
      <th scope="row" className={`px-3 py-1.5 text-left ${strong ? 'font-semibold' : 'font-normal'}`}>{label}</th>
      {cols.map((c) => <td key={c.head} className={`px-3 py-1.5 text-right tabular-nums ${c.strong ? 'font-semibold' : ''}`}>{value(c.t)}</td>)}
    </tr>
  );
  // As on the payslip, lines that are £0.00 for this department are left out. Totals always show.
  const shown = data.columns.filter((c) => total && columnAmount(total, c) !== 0);
  const earnings = shown.filter((c) => c.kind === 'earning');
  const deductions = shown.filter((c) => c.kind === 'deduction');
  return (
    <Card className="mb-6">
      <div id="statement" className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-primary-900">Statement: {departmentName(data.departments, id)}</h2>
        <Link href={`/departments?${selectionQuery(data.selected)}`} className="text-sm text-primary-700 hover:underline">Close</Link>
      </div>
      {!total ? (
        <p className="text-sm text-slate-600">Nobody in this department was paid in the selected runs.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Itemised totals for {departmentName(data.departments, id)}, in pounds</caption>
            <thead>
              <tr className="bg-slate-100 text-xs font-semibold text-slate-700">
                <th scope="col" className="px-3 py-1.5 text-left">£</th>
                {cols.map((c) => <th key={c.head} scope="col" className="px-3 py-1.5 text-right">{c.head}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {row('Staff', (t) => String(t.headcount))}
              {earnings.map((c) => row(c.label, (t) => amount(columnAmount(t, c))))}
              {row('Total earnings', (t) => amount(t.totalEarnings), true)}
              {deductions.map((c) => row(c.label, (t) => amount(columnAmount(t, c))))}
              {row('Total deductions', (t) => amount(t.totalDeductions), true)}
              {row('Net pay', (t) => amount(t.netPay), true)}
              {row('Employer pension', (t) => amount(t.employerPension))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default async function DepartmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const supabase = db();
  const admin = await isAdmin();
  const [depts, cycles, emps, loaded] = await Promise.all([
    supabase.from('departments').select('*').order('number').returns<Department[]>(),
    supabase.from('category_pay_cycles').select('category, cycle, pay_day_of_month').returns<Cycle[]>(),
    supabase.from('employees').select('department_id').eq('active', true),
    loadRunTotals(runParams(sp)).then((d) => ({ d, error: null }), (e: Error) => ({ d: null, error: e })),
  ]);
  const error = depts.error ?? cycles.error ?? emps.error ?? loaded.error;
  if (error || !loaded.d) return <ErrorBox message={error?.message ?? 'Could not load the totals.'} />;
  const data = loaded.d;

  const headcount = new Map<string, number>();
  for (const e of emps.data ?? []) headcount.set(e.department_id, (headcount.get(e.department_id) ?? 0) + 1);
  const chosenDept = typeof sp.dept === 'string' && data.departments.some((d) => d.id === sp.dept) ? sp.dept : null;

  // Every active department gets a row, even with nobody paid (shown as dashes). An inactive department, or staff
  // with no department, only appear when someone in the selected runs was paid there.
  const paid = new Map(data.summary.byDepartment.map((d) => [d.departmentId, d.totals]));
  const ids = [
    ...data.departments.filter((d) => d.active || paid.has(d.id)).map((d) => d.id as string | null),
    ...(paid.has(null) ? [null] : []),
  ].sort((a, b) => departmentNumber(data.departments, a) - departmentNumber(data.departments, b));
  const rows: TotalsRow[] = [
    ...ids.map((id) => ({
      key: id ?? 'none',
      label: id
        ? <Link href={`/departments?${selectionQuery(data.selected, { dept: id })}#statement`} className="text-primary-700 hover:underline">{departmentName(data.departments, id)}</Link>
        : 'No department',
      totals: paid.get(id) ?? null,
    })),
    { key: 'grand', label: 'Grand total, selected runs', totals: data.summary.grand, style: 'grand' },
  ];

  return (
    <StaffOnly>
      <PageTitle
        title="Departments"
        subtitle="Each department pays its own salaries. Staff of any category can work in any department. The pay cycle belongs to the category."
        actions={admin && (
          <Link href="/lists/departments#add" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
            Add department
          </Link>
        )}
      />

      <section aria-labelledby="dept-totals" className="mb-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dept-totals" className="text-lg font-semibold text-primary-900">Totals by department</h2>
          <ReconcileBadge reconciliation={data.reconciliation} payslips={data.payslipCount} />
        </div>
        <RunPicker data={data} keep={chosenDept ? { dept: chosenDept } : {}} />
        <p className="text-xs text-slate-600">
          A department&apos;s figures include every category in the selected runs. To see Government Salaries only, set the
          Expatriate and Contractor runs to None.{' '}
          {/* TODO(client): totals per payroll run, or per calendar month? */}
          <Chip tone="amber">To confirm</Chip> Totals are per payroll run for now (not per calendar month).
          Select a department for its itemised statement.
        </p>
        {chosenDept && <Statement data={data} id={chosenDept} />}
        {data.runs.length === 0 ? (
          <EmptyState>No payroll runs yet. Department totals appear here once a run is set up.</EmptyState>
        ) : (
          <TotalsTable columns={data.columns} rows={rows} caption="Totals by department for the selected payroll runs" />
        )}
      </section>

      <h2 className="mb-3 text-lg font-semibold text-primary-900">Departments and codes</h2>
      <Card className="mb-6">
        <h3 className="mb-2 font-semibold text-primary-900">Pay cycles</h3>
        <ul className="space-y-1 text-sm">
          {(Object.keys(CATEGORY_LABELS) as Category[]).map((cat) => {
            const cycle = cycles.data?.find((c) => c.category === cat);
            return (
              <li key={cat}>
                <strong>{CATEGORY_LABELS[cat]}</strong>: {cycle ? `${CYCLE_LABELS[cycle.cycle]}${cycle.pay_day_of_month ? `, around day ${cycle.pay_day_of_month} of the month` : ''}` : 'not set up'}
              </li>
            );
          })}
        </ul>
      </Card>
      {(() => {
        const list = depts.data ?? [];
        return (
          <section className="mb-8">
            {list.length === 0 ? (
              <EmptyState>No departments yet.</EmptyState>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((d) => (
                  <Card key={d.id}>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{deptLabel(d)}</h3>
                      {!d.active && <Chip>Inactive</Chip>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Salary code {d.salary_code ?? '-'}{d.second_code ? ` (other ${d.second_code})` : ''} · Overtime {d.overtime_code ?? '-'} · Employer pension {d.employer_pension_exempt ? 'exempt' : d.employer_pension_code ?? '-'}
                      {d.normal_hours_per_period != null && ` · ${Number(d.normal_hours_per_period)} normal hours`}
                    </p>
                    <p className="mt-3 text-2xl font-semibold tabular-nums text-primary-800">{headcount.get(d.id) ?? 0}</p>
                    <p className="text-xs text-slate-500">active employees</p>
                    <div className="mt-3 flex gap-4 text-sm">
                      <Link href={`/employees?dept=${d.id}`} className="text-primary-700 hover:underline">View employees</Link>
                      {admin && <Link href={`/lists/departments/${d.id}`} className="text-primary-700 hover:underline">Edit in Lists &amp; Codes</Link>}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        );
      })()}
    </StaffOnly>
  );
}
