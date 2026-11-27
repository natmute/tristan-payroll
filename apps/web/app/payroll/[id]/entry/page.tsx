import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatPounds, type OvertimeKind } from '@tristan/payroll-engine';
import { CATEGORY_LABELS, gbp, ukDate } from '@/lib/format';
import { loadRun, loadRunEmployees, runSettings } from '@/lib/payroll';
import { StaffOnly } from '@/components/StaffOnly';
import { ActionForm } from '@/components/ActionForm';
import { NumberInput } from '@/components/NumberInput';
import { Card, Chip, ErrorBox, PageTitle, Td, Th } from '@/components/ui';
import { saveEntry } from '../../actions';

export const dynamic = 'force-dynamic';

const KINDS: { kind: OvertimeKind; label: string }[] = [
  { kind: 'weekday', label: 'Weekday' },
  { kind: 'saturday', label: 'Saturday' },
  { kind: 'sunday', label: 'Sunday' },
  { kind: 'public_holiday', label: 'Public holiday' },
];

const box = 'w-24 rounded border border-slate-300 px-2 py-1 text-right tabular-nums disabled:bg-slate-100';

// Step 2 of a payroll run: this run's earnings and hours, one row per employee. Saving recalculates each changed payslip.
// TODO(client): overtime formula and normal hours. Overtime is a fixed amount for now (setting overtimeMode).
export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  let loaded, settings, forRun;
  try {
    loaded = await loadRun(id);
    if (!loaded) notFound();
    [settings, forRun] = await Promise.all([
      runSettings(loaded.run),
      loadRunEmployees({ category: loaded.run.category, departmentId: loaded.run.department_id }),
    ]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const { run, lines, names } = loaded;
  const editable = run.status === 'draft';
  const hoursMode = settings.overtimeMode === 'hours';
  // Columns: the earnings in the first line (every line carries the same earning types, in display order).
  const columns = lines[0]?.inputs.earnings.map((e) => ({ key: e.key, label: e.label })) ?? [];
  const standing = new Map(forRun.employees.map((e) => [e.id, e.earnings]));
  const otHours = (l: (typeof lines)[number], kind: OvertimeKind) =>
    l.inputs.overtimeHours?.filter((o) => o.kind === kind).reduce((n, o) => n + o.hours, 0) ?? 0;

  return (
    <StaffOnly>
      <p className="mb-2 text-sm"><Link href={`/payroll/${run.id}`} className="text-primary-700 hover:underline">&larr; Back to the run</Link></p>
      <PageTitle
        title="Step 2: earnings and hours"
        subtitle={`${CATEGORY_LABELS[run.category]} payroll, ${ukDate(run.pay_date)}${run.salary_voucher ? `, Salary Voucher ${run.salary_voucher}` : ''}. Amounts start from each employee's standing amounts.`}
      />

      <Card className="mb-4 text-sm text-slate-700">
        <p>
          Change an amount for this run only. A changed amount is marked <Chip tone="blue">This run</Chip> and is kept if the run is recalculated.
          Standing amounts are changed on the employee record.
        </p>
        <p className="mt-2">
          Hours: <Chip tone="blue">Locked</Chip> hours come from the employee record and cannot be changed here. Unlocked hours are entered for each run.
          {hoursMode
            ? ' Overtime is paid from the hours by kind below (overtime mode "hours").'
            : ' Hours are recorded for information: overtime is a fixed amount, so hours do not change pay.'}
        </p>
      </Card>

      {!editable && (
        <p className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This run is not a draft, so nothing can be changed here. An Administrator can send it back to draft first.
        </p>
      )}

      <ActionForm action={saveEntry.bind(null, run.id)} submitLabel="Save and recalculate" successMessage="Saved. The changed payslips have been recalculated." hideSubmit={!editable}>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <Th>Name</Th><Th>Department</Th>
                {columns.map((c) => <Th key={c.key} right>{c.label} (£)</Th>)}
                <Th right>Hours</Th>
                {hoursMode && KINDS.map((k) => <Th key={k.kind} right>{k.label} overtime hours</Th>)}
                <Th right>Net pay</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => {
                const name = names.get(l.employee_id)?.name ?? 'Unknown employee';
                const h = forRun.hours.get(l.employee_id) ?? { hours: null, locked: false };
                const std = standing.get(l.employee_id) ?? [];
                return (
                  <tr key={l.id}>
                    <Td>{name}{l.inputs.proRata && <> <Chip>Part period</Chip></>}</Td>
                    <Td className="text-slate-600">{names.get(l.employee_id)?.department}</Td>
                    {columns.map((c) => {
                      const amount = l.inputs.earnings.find((e) => e.key === c.key)?.amount ?? 0;
                      const changed = l.inputs.editedEarnings?.includes(c.key);
                      const fieldId = `earn_${l.id}_${c.key}`;
                      return (
                        <Td key={c.key} right>
                          <input type="text" inputMode="decimal" name={fieldId} id={fieldId} aria-label={`${name}: ${c.label}`}
                            defaultValue={formatPounds(amount)} disabled={!editable} className={box} />
                          {changed && (
                            <span className="mt-0.5 block text-xs text-primary-800">
                              This run · standing {gbp(std.find((s) => s.key === c.key)?.amount ?? 0)}
                            </span>
                          )}
                        </Td>
                      );
                    })}
                    <Td right>
                      {h.locked ? (
                        <span title="Locked on the employee record">{h.hours ?? '-'} <Chip tone="blue">Locked</Chip></span>
                      ) : (
                        <NumberInput name={`hours_${l.id}`} id={`hours_${l.id}`} aria-label={`${name}: hours worked`}
                          defaultValue={l.inputs.hoursWorked ?? ''} placeholder={h.hours !== null ? String(h.hours) : ''} disabled={!editable} className={box.replace('w-24', 'w-20')} />
                      )}
                    </Td>
                    {hoursMode && KINDS.map((k) => {
                      const v = otHours(l, k.kind);
                      return (
                        <Td key={k.kind} right>
                          <NumberInput name={`ot_${l.id}_${k.kind}`} aria-label={`${name}: ${k.label} overtime hours`}
                            defaultValue={v > 0 ? String(v) : ''} disabled={!editable} className={box.replace('w-24', 'w-20')} />
                        </Td>
                      );
                    })}
                    <Td right className="font-semibold">{gbp(l.net_pay)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ActionForm>
    </StaffOnly>
  );
}
