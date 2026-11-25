import { ActionForm } from '@/components/ActionForm';
import { CheckField, TextField } from '@/components/FormFields';
import type { ActionResult } from '@/lib/form';

export function GradeForm({
  action, initial,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  initial?: { band: string; level: number; active: boolean };
}) {
  return (
    <ActionForm action={action} submitLabel={initial ? 'Save changes' : 'Add pay grade'} cancelHref="/grades">
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <TextField label="Band" name="band" required defaultValue={initial?.band} placeholder="A" hint="One letter, for example A." />
        <TextField label="Level" name="level" required defaultValue={initial ? String(initial.level) : ''} placeholder="1" />
      </div>
      <div className="mt-4">
        <CheckField label="Active" name="active" defaultChecked={initial?.active ?? true} hint="A grade is never deleted, only deactivated." />
      </div>
    </ActionForm>
  );
}
