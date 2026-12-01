import { loadReference } from '@/lib/reference';
import { loadSettings } from '@/lib/payroll';
import { hoursPaidEarnings } from '@/lib/runEntry';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, ErrorBox, PageTitle } from '@/components/ui';
import { EmployeeForm } from '../EmployeeForm';
import { createEmployee } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NewEmployeePage() {
  let ref, settings;
  try {
    [ref, settings] = await Promise.all([loadReference(), loadSettings()]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  return (
    <StaffOnly>
      <PageTitle title="Add employee" />
      <Card>
        <EmployeeForm action={createEmployee} lists={ref} cancelHref="/employees" hoursPaid={hoursPaidEarnings(settings)} />
      </Card>
    </StaffOnly>
  );
}
