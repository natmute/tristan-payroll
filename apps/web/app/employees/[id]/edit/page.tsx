import { notFound } from 'next/navigation';
import { db } from '@/lib/supabase';
import { fullName } from '@/lib/format';
import { loadReference } from '@/lib/reference';
import { loadSettings } from '@/lib/payroll';
import { hoursPaidEarnings } from '@/lib/runEntry';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, ErrorBox, PageTitle } from '@/components/ui';
import { EmployeeForm, type EmployeeValues } from '../../EmployeeForm';
import { updateEmployee } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = db();
  let ref, settings;
  try {
    [ref, settings] = await Promise.all([loadReference(), loadSettings()]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const [emp, earnings] = await Promise.all([
    supabase.from('employees').select('*').eq('id', id).maybeSingle<EmployeeValues>(),
    supabase.from('employee_earnings').select('earning_type_id, amount').eq('employee_id', id),
  ]);
  const error = emp.error ?? earnings.error;
  if (error) return <ErrorBox message={error.message} />;
  if (!emp.data) notFound();

  return (
    <StaffOnly>
      <PageTitle title={`Edit ${fullName(emp.data)}`} subtitle="Every change is recorded in the audit log." />
      <Card>
        <EmployeeForm
          action={updateEmployee.bind(null, id)}
          initial={emp.data}
          earnings={Object.fromEntries((earnings.data ?? []).map((r) => [r.earning_type_id, Number(r.amount)]))}
          lists={ref}
          cancelHref={`/employees/${id}`}
          hoursPaid={hoursPaidEarnings(settings)}
        />
      </Card>
    </StaffOnly>
  );
}
