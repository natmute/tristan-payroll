import Link from 'next/link';
import { db } from '@/lib/supabase';
import { isAdmin } from '@/lib/role';
import { StaffOnly } from '@/components/StaffOnly';
import { EmptyState, ErrorBox, PageTitle, Td, Th } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function GradesPage() {
  const supabase = db();
  const admin = await isAdmin();
  const [grades, emps] = await Promise.all([
    supabase.from('pay_grades').select('id, code, band, level, active').order('band').order('level'),
    supabase.from('employees').select('pay_grade_id').eq('active', true),
  ]);
  const error = grades.error ?? emps.error;
  if (error) return <ErrorBox message={error.message} />;

  const count = new Map<string, number>();
  for (const e of emps.data ?? []) count.set(e.pay_grade_id, (count.get(e.pay_grade_id) ?? 0) + 1);

  return (
    <StaffOnly>
      <PageTitle
        title="Pay grades"
        // TODO(client): is there a salary scale per grade?
        subtitle="Levels A1 to E11 in bands A to E. A grade is a label only: it does not set the salary."
        actions={admin && (
          <Link href="/grades/new" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
            Add pay grade
          </Link>
        )}
      />
      {!grades.data?.length ? (
        <EmptyState>No pay grades yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead><tr><Th>Grade</Th><Th>Band</Th><Th>Status</Th><Th right>Active employees</Th>{admin && <Th />}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {grades.data.map((g) => (
                <tr key={g.id}>
                  <Td>{g.code}</Td>
                  <Td>{g.band}</Td>
                  <Td>{g.active ? 'Active' : 'Inactive'}</Td>
                  <Td right>
                    {count.get(g.id) ? (
                      <Link href={`/employees?grade=${g.id}`} className="text-primary-700 hover:underline">{count.get(g.id)}</Link>
                    ) : 0}
                  </Td>
                  {admin && (
                    <Td right><Link href={`/grades/${g.id}/edit`} className="text-primary-700 hover:underline">Edit</Link></Td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </StaffOnly>
  );
}
