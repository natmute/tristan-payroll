import { formatPounds } from '@tristan/payroll-engine';
import { ActionForm } from '@/components/ActionForm';
import { CheckField, SelectField, TextField } from '@/components/FormFields';
import { CATEGORY_LABELS, deptLabel } from '@/lib/format';
import { gradeLabel, tierLabel, type Reference } from '@/lib/reference';
import type { ActionResult } from '@/lib/form';

export type EmployeeValues = {
  first_name: string; last_name: string; personal_email: string | null; job_title: string | null;
  category: string; department_id: string | null; pay_grade_id: string | null; leave_tier_id: string;
  start_date: string; end_date: string | null;
  working_hours_per_period: number | string | null; hours_locked: boolean;
  exempt_from_tax_community_medical: boolean; active: boolean;
};

/**
 * Lists show active entries, plus the one already chosen even if it has since been deactivated,
 * so editing an employee never silently changes their department, grade or tier.
 */
const usable = <T extends { id: string; active: boolean }>(list: T[], chosen: string | null | undefined) =>
  list.filter((x) => x.active || x.id === chosen);

export function EmployeeForm({
  action, initial, earnings, lists, cancelHref, hoursPaid = [],
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  initial?: EmployeeValues;
  /** Standing amounts in pence, by earning type id. */
  earnings?: Record<string, number>;
  lists: Pick<Reference, 'departments' | 'grades' | 'tiers' | 'earningTypes'>;
  cancelHref: string;
  /** Engine keys of earnings paid from hours entered on each run (hoursPaidEarnings): no standing amount is typed for them. */
  hoursPaid?: string[];
}) {
  const isNew = !initial;
  const standard = lists.tiers.find((t) => t.name === 'Standard') ?? lists.tiers[0];
  return (
    <ActionForm action={action} submitLabel={isNew ? 'Add employee' : 'Save changes'} cancelHref={cancelHref}>
      <h2 className="mb-3 font-semibold text-primary-900">Details</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="First name" name="first_name" defaultValue={initial?.first_name} required />
        <TextField label="Last name" name="last_name" defaultValue={initial?.last_name} required />
        <TextField label="Personal email" name="personal_email" type="email" defaultValue={initial?.personal_email}
          hint="Optional. Without one, the payslip PDF is downloaded and handed out." />
        <TextField label="Job title" name="job_title" defaultValue={initial?.job_title} />
        <SelectField label="Category" name="category" required defaultValue={initial?.category ?? 'government'}
          options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))} />
        <SelectField label="Department" name="department_id" required defaultValue={initial?.department_id} placeholder="Choose..."
          options={usable(lists.departments, initial?.department_id).map((d) => ({ value: d.id, label: deptLabel(d) }))} />
        {/* Client, 1 Dec 2026: grades are labels only; they do not set the salary. */}
        <SelectField label="Pay grade" name="pay_grade_id" defaultValue={initial?.pay_grade_id} placeholder="None"
          hint="A label only: it does not set the salary."
          options={usable(lists.grades, initial?.pay_grade_id).map((g) => ({ value: g.id, label: gradeLabel(g) }))} />
        {/* Client, 1 Dec 2026: New Recruit moves to Standard after 5 years (set on the tier in Lists & Codes); deputies and assistants take the HOD tier. */}
        <SelectField label="Leave tier" name="leave_tier_id" required defaultValue={initial?.leave_tier_id ?? standard?.id}
          hint="New Recruit moves up to Standard by itself after 5 years of service. Deputies and assistants take the HOD tier."
          options={usable(lists.tiers, initial?.leave_tier_id).map((t) => ({ value: t.id, label: tierLabel(t) }))} />
        <TextField label="Start date" name="start_date" type="date" defaultValue={initial?.start_date} required />
        <TextField label="End date" name="end_date" type="date" defaultValue={initial?.end_date}
          hint="Leavers only. Pay is by days worked." />
      </div>

      <h2 className="mb-1 mt-6 font-semibold text-primary-900">Standing earnings per pay period</h2>
      <p className="mb-3 text-xs text-slate-500">Each payroll run starts from these amounts. They can be changed for one run on the run&apos;s entry screen.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {lists.earningTypes.filter((t) => t.active && t.engine_key && hoursPaid.includes(t.engine_key)).map((t) => (
          <p key={t.id} className="text-sm text-slate-600 sm:col-span-2">
            <strong className="font-medium text-slate-800">{t.name}:</strong> paid from the hours entered on each payroll run, so there is no standing amount.
          </p>
        ))}
        {lists.earningTypes.filter((t) => t.active && !(t.engine_key && hoursPaid.includes(t.engine_key))).map((t) => {
          const amount = earnings?.[t.id] ?? 0;
          const isSalary = t.engine_key === 'salary';
          return (
            <TextField key={t.id} label={`${t.name} (£)`} name={`earning_${t.id}`} id={`earning_${t.id}`} inputMode="decimal"
              required={isSalary} placeholder={isSalary ? '271.86' : '0.00'}
              defaultValue={initial || amount ? formatPounds(amount) : isSalary ? '' : '0.00'}
              hint={isSalary ? 'Typed by hand.' : undefined} />
          );
        })}
      </div>

      <h2 className="mb-1 mt-6 font-semibold text-primary-900">Working hours</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Working hours per pay period" name="working_hours_per_period" numeric
          defaultValue={initial?.working_hours_per_period === null || initial?.working_hours_per_period === undefined ? '' : String(Number(initial.working_hours_per_period))}
          placeholder="138" hint="The normal hours for the overtime hourly rate (salary / these hours). Blank: the department's normal hours. Cleaners have their own." />
        <div className="pt-6">
          <CheckField label="Locked" name="hours_locked" defaultChecked={initial?.hours_locked}
            hint="Locked: these hours fill every payroll run and cannot be changed during the run. Unlocked: hours are entered each run." />
        </div>
      </div>

      <div className="mt-6 space-y-3">
        {/* Client, 1 Dec 2026: staff past retirement age pay pension only. TODO(client): the retirement age; ticked by hand for now. */}
        <CheckField label="Reached retirement age: pays pension only" name="exempt"
          defaultChecked={initial?.exempt_from_tax_community_medical}
          hint="No income tax, community service, medical tax or Disaster Fund. Ticked by hand: the retirement age is still to be confirmed." />
        <CheckField label="Active" name="active" defaultChecked={initial?.active ?? true} />
      </div>
    </ActionForm>
  );
}
