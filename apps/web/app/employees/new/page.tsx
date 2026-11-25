import { loadReference } from '@/lib/reference';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, ErrorBox, PageTitle } from '@/components/ui';
import { EmployeeForm } from '../EmployeeForm';
import { createEmployee } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NewEmployeePage() {
  let ref;
  try {
    ref = await loadReference();
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  return (
    <StaffOnly>
      <PageTitle title="Add employee" />
      <Card>
        <EmployeeForm action={createEmployee} lists={ref} cancelHref="/employees" />
      </Card>
    </StaffOnly>
  );
}
