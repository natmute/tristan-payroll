import { CheckField, SelectField, TextField } from '@/components/FormFields';
import type { ListDef, Row } from '@/lib/lists';

/** The editable fields of a list, from its definition. `prefix` keeps ids unique when two forms share a page. */
export function ListFields({ def, row, prefix }: { def: ListDef; row?: Row; prefix: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {def.fields.map((f) => {
        const id = `${prefix}-${f.name}`;
        const value = row?.[f.name];
        if (f.kind === 'bool') {
          return (
            <div key={f.name} className="sm:col-span-2">
              <CheckField id={id} label={f.label} name={f.name} defaultChecked={!!value} hint={f.hint} />
            </div>
          );
        }
        if (f.kind === 'select') {
          return (
            <SelectField key={f.name} id={id} label={f.label} name={f.name} required={f.required} options={f.options ?? []}
              defaultValue={value === undefined || value === null ? '' : String(value)} placeholder={row ? undefined : 'Choose...'} hint={f.hint} />
          );
        }
        return (
          <TextField key={f.name} id={id} label={f.label} name={f.name} required={f.required}
            defaultValue={value === undefined || value === null ? '' : String(value)}
            inputMode={f.kind === 'int' ? 'decimal' : undefined} hint={f.hint} />
        );
      })}
    </div>
  );
}

/** Every change asks why. The reason goes in the audit log. */
export function ReasonField({ prefix }: { prefix: string }) {
  return (
    <div className="mt-4">
      <TextField id={`${prefix}-reason`} label="Reason for the change" name="reason" required
        hint="Required. It goes in the audit log with the before and after values." />
    </div>
  );
}
