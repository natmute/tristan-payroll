import Link from 'next/link';
import { db } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';
import { CATEGORY_LABELS, deptLabel, fullName, gbp, ukDate } from '@/lib/format';
import type { Category } from '@tristan/payroll-engine';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, Chip, EmptyState, ErrorBox, PageTitle, Td, Th } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Row = {
  id: string; first_name: string; last_name: string; category: Category; active: boolean; end_date: string | null;
  hours_locked: boolean; working_hours_per_period: number | string | null;
  departments: { number: number; name: string } | null; pay_grades: { code: string } | null;
};
type Slip = { id: string; employee_id: string; pay_runs: { pay_date: string } };

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; dept?: string; grade?: string; status?: string; email?: string }>;
}) {
  const { q = '', category = '', dept = '', grade = '', status = '', email = '' } = await searchParams;
  const supabase = db();

  let query = supabase
    .from('employees')
    .select('id, first_name, last_name, category, active, end_date, hours_locked, working_hours_per_period, departments(number, name), pay_grades(code)')
    .order('last_name').order('first_name');
  // Strip characters that have a meaning inside a PostgREST filter string.
  const term = q.replace(/[,()%*]/g, ' ').trim();
  if (term) query = query.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%`);
  if (category) query = query.eq('category', category);
  if (dept) query = query.eq('department_id', dept);
  if (grade === 'none') query = query.is('pay_grade_id', null);
  else if (grade) query = query.eq('pay_grade_id', grade);
  if (email === 'none') query = query.is('personal_email', null); // linked from the dashboard
  if (status === 'active') query = query.eq('active', true);
  if (status === 'inactive') query = query.eq('active', false);

  const [{ data, error }, { data: depts }, { data: grades }, { data: salaries }, slips] = await Promise.all([
    query.returns<Row[]>(),
    supabase.from('departments').select('id, number, name').order('number'),
    supabase.from('pay_grades').select('id, code').order('band').order('level'),
    supabase.from('employee_earnings').select('employee_id, amount, earning_types!inner(engine_key)').eq('earning_types.engine_key', 'salary'),
    // Finalised payslips only (what is handed out), for each employee's latest one.
    fetchAll<Slip>((a, b) => supabase.from('payslips').select('id, employee_id, pay_runs!inner(pay_date, status)')
      .eq('pay_runs.status', 'finalised').order('id').range(a, b).returns<Slip[]>()),
  ]);
  const salaryOf = new Map((salaries ?? []).map((s) => [s.employee_id as string, Number(s.amount)]));
  const latestSlip = new Map<string, Slip>();
  for (const sl of slips) {
    const was = latestSlip.get(sl.employee_id);
    if (!was || sl.pay_runs.pay_date > was.pay_runs.pay_date) latestSlip.set(sl.employee_id, sl);
  }

  const field = 'rounded border border-slate-300 bg-white px-2 py-1.5 text-sm';
  return (
    <StaffOnly>
      <PageTitle
        title="Employees"
        subtitle={data ? `${data.length} shown` : undefined}
        actions={
          <Link href="/employees/new" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
            Add employee
          </Link>
        }
      />
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-3" role="search">
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Search</span>
            <input name="q" defaultValue={q} placeholder="First or last name" className={field} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Category</span>
            <select name="category" defaultValue={category} className={field}>
              <option value="">All</option>
              {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Department</span>
            <select name="dept" defaultValue={dept} className={field}>
              <option value="">All</option>
              {depts?.map((d) => <option key={d.id} value={d.id}>{deptLabel(d)}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Grade</span>
            <select name="grade" defaultValue={grade} className={field}>
              <option value="">All</option>
              {grades?.map((g) => <option key={g.id} value={g.id}>{g.code}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Status</span>
            <select name="status" defaultValue={status} className={field}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <button className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">Filter</button>
          <Link href="/employees" className="px-2 py-1.5 text-sm text-primary-700 hover:underline">Clear</Link>
        </form>
      </Card>

      {error ? (
        <ErrorBox message={error.message} />
      ) : !data?.length ? (
        <EmptyState>No employees match these filters. <Link href="/employees" className="text-primary-700 underline">Clear filters</Link></EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead>
              <tr><Th>Name</Th><Th>Department</Th><Th>Category</Th><Th>Grade</Th><Th right>Salary</Th><Th right>Hours</Th><Th>Status</Th><Th>Latest payslip</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((e) => (
                <tr key={e.id} className="hover:bg-primary-50">
                  <Td><Link href={`/employees/${e.id}`} className="font-medium text-primary-700 hover:underline">{fullName(e)}</Link></Td>
                  <Td>{deptLabel(e.departments)}</Td>
                  <Td>{CATEGORY_LABELS[e.category]}</Td>
                  <Td>{e.pay_grades?.code ?? '-'}</Td>
                  <Td right>{gbp(salaryOf.get(e.id) ?? 0)}</Td>
                  <Td right>{e.working_hours_per_period === null ? '-' : Number(e.working_hours_per_period)}{e.hours_locked && <span className="ml-1 text-xs text-slate-500">(locked)</span>}</Td>
                  <Td>{e.active ? <Chip tone="green">Active</Chip> : <Chip>Inactive</Chip>}</Td>
                  <Td className="whitespace-nowrap">
                    {(() => {
                      const sl = latestSlip.get(e.id);
                      if (!sl) return <span className="text-slate-400">None yet</span>;
                      return (
                        <>
                          <a href={`/api/payslips/${sl.id}/pdf`} download className="text-primary-700 hover:underline"
                            aria-label={`Download PDF, ${fullName(e)}'s payslip of ${ukDate(sl.pay_runs.pay_date)}`}>
                            Download PDF
                          </a>
                          <span className="ml-1 text-xs text-slate-500">{ukDate(sl.pay_runs.pay_date)}</span>
                          <Link href={`/employees/${e.id}#payslips`} className="ml-2 text-xs text-primary-700 hover:underline">All</Link>
                        </>
                      );
                    })()}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </StaffOnly>
  );
}
