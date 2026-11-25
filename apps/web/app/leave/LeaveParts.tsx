// Leave building blocks shared by the Leave screen and the employee page. Figures come from the engine (leaveBalance).
import type { LeaveBalance, PayrollSettings } from '@tristan/payroll-engine';
import { ActionForm } from '@/components/ActionForm';
import { SelectField, TextField } from '@/components/FormFields';
import { Chip, Td, Th } from '@/components/ui';
import { ukDate } from '@/lib/format';
import type { LeaveEntry, LeaveReason } from '@/lib/leave';
import { recordLeave, removeLeave, setLeaveInLieu } from './actions';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "12-01" -> "1 December" */
export const monthDayLabel = (md: string) => `${Number(md.slice(3))} ${MONTHS[Number(md.slice(0, 2)) - 1]}`;
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** The leave rules in force, with the client questions still open beside the settings they affect. */
export function LeaveRules({ settings }: { settings: PayrollSettings }) {
  const l = settings.leave;
  return (
    <ul className="space-y-1.5 text-sm text-slate-700">
      <li>Annual leave per year comes from each person&apos;s leave tier (New Recruit, Standard, HOD). Unused days carry into the next leave year.</li>
      <li>
        Leave year starts on <strong>{monthDayLabel(l.yearStart)}</strong>{' '}
        {/* TODO(client): confirm the leave year starts on 1 December, with the tax year. */}
        <Chip tone="amber">TODO(client): confirm the leave year start</Chip>
      </li>
      <li>
        Carried-forward annual leave: <strong>{l.carryForwardCapDays === null ? 'no cap' : `at most ${days(l.carryForwardCapDays)}`}</strong>{' '}
        {/* TODO(client): is there a cap on carried-forward annual leave? */}
        <Chip tone="amber">TODO(client): is there a cap?</Chip>
      </li>
      <li>Sick leave: <strong>{days(l.sickDays)}</strong> a year. It resets each leave year and is never carried forward.</li>
      <li>
        Leave in Lieu is a number of days entered by an administrator. It does not change pay.{' '}
        {/* TODO(client): Leave in Lieu as days or a £ payout? */}
        <Chip tone="amber">TODO(client): days or a £ payout?</Chip>
      </li>
    </ul>
  );
}

/** One employee's figures for the current leave year. */
export function BalanceFigures({ balance, tier }: { balance: LeaveBalance; tier: string }) {
  const { annual, sick } = balance;
  const row = (label: string, value: React.ReactNode, strong = false) => (
    <div className="flex justify-between gap-4 py-1">
      <dt className="text-slate-600">{label}</dt>
      <dd className={`tabular-nums ${strong ? 'font-semibold' : ''}`}>{value}</dd>
    </div>
  );
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {row(`Annual entitlement (${tier})`, days(annual.entitlement))}
      {row('Carried forward from earlier years', days(annual.broughtForward))}
      {row('Annual leave taken this year', days(annual.taken))}
      {row('Annual leave balance', <span className={annual.remaining < 0 ? 'text-red-800' : ''}>{days(annual.remaining)}</span>, true)}
      {row('Sick leave taken / allowed', `${sick.taken} of ${sick.entitlement}`)}
      {row('Sick leave left (resets each year)', <span className={sick.remaining < 0 ? 'text-red-800' : ''}>{days(sick.remaining)}</span>)}
      {row('Leave in Lieu', days(balance.leaveInLieuDays))}
    </dl>
  );
}

/** Record leave taken. With `employees`, the person is picked from a list; with `employeeId`, it is fixed. */
export function RecordLeaveForm({
  reasons, employees, employeeId, idPrefix = 'leave',
}: {
  reasons: LeaveReason[];
  employees?: { id: string; label: string }[];
  employeeId?: string;
  idPrefix?: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={recordLeave} submitLabel="Record leave" resetOnSuccess compact successMessage="Leave recorded.">
      {employeeId && <input type="hidden" name="employee_id" value={employeeId} />}
      <div className={`grid gap-3 ${employees ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
        {employees && (
          <SelectField label="Employee" name="employee_id" id={`${idPrefix}-employee`} required placeholder="Choose..."
            options={employees.map((e) => ({ value: e.id, label: e.label }))} />
        )}
        <TextField label="Date" name="taken_on" id={`${idPrefix}-date`} type="date" required defaultValue={today}
          hint="The first day of the leave." />
        <TextField label="Days" name="days" id={`${idPrefix}-days`} required inputMode="decimal" placeholder="1"
          hint="Whole or half days." />
        {/* TODO(client): Paul will send the leave reason codes. */}
        <SelectField label="Reason" name="leave_reason_id" id={`${idPrefix}-reason`} required placeholder="Choose..."
          options={reasons.map((r) => ({ value: r.id, label: r.name }))} />
        <TextField label="Note (optional)" name="note" id={`${idPrefix}-note`} />
      </div>
    </ActionForm>
  );
}

/** Leave in Lieu days, edited in place by an administrator. */
export function LieuForm({ employeeId, value, label }: { employeeId: string; value: number; label: string }) {
  return (
    <ActionForm action={setLeaveInLieu.bind(null, employeeId)} submitLabel="Save" compact>
      <input name="leave_in_lieu_days" aria-label={`Leave in Lieu days, ${label}`} defaultValue={String(value)} inputMode="decimal"
        className="w-16 rounded border border-slate-300 px-2 py-1 text-right tabular-nums" />
    </ActionForm>
  );
}

/** Leave taken, newest first. Administrators can remove an entry recorded by mistake. */
export function LeaveEntries({ entries, admin, showEmployee }: { entries: LeaveEntry[]; admin: boolean; showEmployee: boolean }) {
  if (entries.length === 0) return <p className="text-sm text-slate-600">No leave recorded in this leave year.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <Th>Date</Th>{showEmployee && <Th>Employee</Th>}<Th>Reason</Th><Th right>Days</Th><Th>Note</Th><Th>Recorded by</Th>{admin && <Th />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map((e) => (
            <tr key={e.id}>
              <Td>{ukDate(e.taken_on)}</Td>
              {showEmployee && <Td>{e.employee}</Td>}
              <Td>{e.reason}{e.countsAgainst === 'none' && <span className="ml-1 text-xs text-slate-500">(no balance effect)</span>}</Td>
              <Td right>{e.days}</Td>
              <Td className="text-slate-600">{e.note ?? ''}</Td>
              <Td className="text-xs text-slate-500">{e.entered_by}</Td>
              {admin && (
                <Td right>
                  <ActionForm action={removeLeave.bind(null, e.id)} submitLabel="Remove" compact>{null}</ActionForm>
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
