import Link from 'next/link';
import { db } from '@/lib/supabase';
import { isAdmin } from '@/lib/role';
import { CATEGORY_LABELS, CYCLE_LABELS, deptLabel } from '@/lib/format';
import type { Category } from '@tristan/payroll-engine';
import type { Department } from '@/lib/reference';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, Chip, EmptyState, ErrorBox, PageTitle } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Cycle = { category: Category; cycle: string; pay_day_of_month: number | null };

export default async function DepartmentsPage() {
  const supabase = db();
  const admin = await isAdmin();
  const [depts, cycles, emps] = await Promise.all([
    supabase.from('departments').select('*').order('number').returns<Department[]>(),
    supabase.from('category_pay_cycles').select('category, cycle, pay_day_of_month').returns<Cycle[]>(),
    supabase.from('employees').select('department_id').eq('active', true),
  ]);
  const error = depts.error ?? cycles.error ?? emps.error;
  if (error) return <ErrorBox message={error.message} />;

  const headcount = new Map<string, number>();
  for (const e of emps.data ?? []) headcount.set(e.department_id, (headcount.get(e.department_id) ?? 0) + 1);

  return (
    <StaffOnly>
      <PageTitle
        title="Departments"
        subtitle="Each department pays its own salaries. Staff of any category can work in any department. The pay cycle belongs to the category."
        actions={admin && (
          <Link href="/departments/new" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
            Add department
          </Link>
        )}
      />
      <Card className="mb-6">
        <h2 className="mb-2 font-semibold text-primary-900">Pay cycles</h2>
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
                      Salary code {d.salary_code ?? '-'}{d.second_code ? ` (also ${d.second_code})` : ''} · Employer pension {d.employer_pension_exempt ? 'exempt' : d.employer_pension_code ?? '-'}
                    </p>
                    <p className="mt-3 text-2xl font-semibold tabular-nums text-primary-800">{headcount.get(d.id) ?? 0}</p>
                    <p className="text-xs text-slate-500">active employees</p>
                    <div className="mt-3 flex gap-4 text-sm">
                      <Link href={`/employees?dept=${d.id}`} className="text-primary-700 hover:underline">View employees</Link>
                      {admin && <Link href={`/departments/${d.id}/edit`} className="text-primary-700 hover:underline">Edit</Link>}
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
