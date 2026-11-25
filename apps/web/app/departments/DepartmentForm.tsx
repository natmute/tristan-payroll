import { ActionForm } from '@/components/ActionForm';
import { CheckField, TextField } from '@/components/FormFields';
import type { ActionResult } from '@/lib/form';

export type DepartmentValues = {
  number: number; name: string; salary_code: string | null; second_code: string | null;
  employer_pension_code: string | null; employer_pension_exempt: boolean; active: boolean;
};

export function DepartmentForm({
  action, initial,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  initial?: DepartmentValues;
}) {
  return (
    <ActionForm action={action} submitLabel={initial ? 'Save changes' : 'Add department'} cancelHref="/departments">
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <TextField label="Number" name="number" required defaultValue={initial ? String(initial.number) : ''} inputMode="decimal"
          hint="Any free number. Gaps are fine (19 to 27 are unused)." />
        <TextField label="Name" name="name" required defaultValue={initial?.name} />
        <TextField label="Salary code" name="salary_code" defaultValue={initial?.salary_code} placeholder="6003-12" />
        {/* TODO(client): Administration & Finance has two codes (6003-1 and 6800-1). Which applies? */}
        <TextField label="Second code (optional)" name="second_code" defaultValue={initial?.second_code} />
        <TextField label="Employer pension code" name="employer_pension_code" defaultValue={initial?.employer_pension_code} />
      </div>
      <div className="mt-4 space-y-3">
        {/* TODO(client): does the exemption cover the employee share too? Employee pension is still deducted. */}
        <CheckField label="Exempt from employer pension" name="employer_pension_exempt" defaultChecked={initial?.employer_pension_exempt}
          hint="Employee pension is still deducted. Needs client confirmation." />
        <CheckField label="Active" name="active" defaultChecked={initial?.active ?? true}
          hint="An inactive department is not offered for new employees or runs. It is never deleted." />
      </div>
    </ActionForm>
  );
}
