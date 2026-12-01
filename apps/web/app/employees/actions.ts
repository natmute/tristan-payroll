'use server';
import { revalidatePath } from 'next/cache';
import { CATEGORIES } from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { loadReference, isPickable, type Reference } from '@/lib/reference';
import { parseHours } from '@/lib/runEntry';
import {
  FormError, checked, dbError, diff, isoDate, optText, pence, required, run, text, type ActionResult,
} from '@/lib/form';

const STAFF = ['admin', 'payroll_officer'] as const;

function optionalDate(fd: FormData, key: string, label: string): string | null {
  const raw = text(fd, key);
  return raw ? isoDate(raw, label) : null;
}

/** Reads the employee fields and the standing earnings. Every list value is checked against the reference data. */
function readEmployee(fd: FormData, ref: Reference) {
  const category = text(fd, 'category');
  if (!(CATEGORIES as readonly string[]).includes(category)) throw new FormError('Choose a category.');

  const departmentId = required(fd, 'department_id', 'Department');
  if (!ref.departments.some((d) => d.id === departmentId)) throw new FormError('That department no longer exists.');
  const gradeId = optText(fd, 'pay_grade_id');
  if (gradeId && !ref.grades.some((g) => g.id === gradeId)) throw new FormError('That pay grade no longer exists.');
  const tierId = required(fd, 'leave_tier_id', 'Leave tier');
  if (!ref.tiers.some((t) => t.id === tierId)) throw new FormError('That leave tier no longer exists.');

  const startDate = isoDate(required(fd, 'start_date', 'Start date'), 'Start date');
  const endDate = optionalDate(fd, 'end_date', 'End date');
  if (endDate && endDate < startDate) throw new FormError('End date cannot be before the start date.');

  const hours = parseHours(text(fd, 'working_hours_per_period'));
  if ('error' in hours) throw new FormError(`Working hours per period ${hours.error}.`);
  const locked = checked(fd, 'hours_locked');
  if (locked && hours.value === null) throw new FormError('Enter the working hours before locking them.');

  // Standing earnings: one amount per active earning type on the form. Salary is typed by hand and required.
  // Earnings paid from hours (Overtime, Offloading) have no box on the form, so any stored amount is left alone.
  const earnings = ref.earningTypes.filter((t) => t.active && (t.engine_key === 'salary' || fd.has(`earning_${t.id}`))).map((t) => {
    const raw = text(fd, `earning_${t.id}`);
    if (t.engine_key === 'salary' && !raw) throw new FormError('Salary is required.');
    return { earning_type_id: t.id, name: t.name, amount: pence(raw || '0', t.name, { allowZero: true }) };
  });

  return {
    row: {
      first_name: required(fd, 'first_name', 'First name'),
      last_name: required(fd, 'last_name', 'Last name'),
      personal_email: optText(fd, 'personal_email'),
      job_title: optText(fd, 'job_title'),
      category,
      department_id: departmentId,
      pay_grade_id: gradeId,
      leave_tier_id: tierId,
      start_date: startDate,
      end_date: endDate,
      working_hours_per_period: hours.value,
      hours_locked: locked,
      exempt_from_tax_community_medical: checked(fd, 'exempt'),
      active: checked(fd, 'active'),
    },
    earnings,
  };
}

/** Writes the standing earnings: changed amounts are updated, £0.00 rows removed. Returns what changed, for the audit log. */
async function saveEarnings(employeeId: string, earnings: { earning_type_id: string; name: string; amount: number }[]) {
  const supabase = db();
  const { data: existing, error } = await supabase.from('employee_earnings').select('earning_type_id, amount').eq('employee_id', employeeId);
  if (error) throw new FormError(`Could not read the earnings: ${error.message}`);
  const was = new Map((existing ?? []).map((r) => [r.earning_type_id as string, Number(r.amount)]));
  const changes: { earning: string; before: number; after: number }[] = [];
  for (const e of earnings) {
    const before = was.get(e.earning_type_id) ?? 0;
    if (before === e.amount) continue;
    changes.push({ earning: e.name, before, after: e.amount });
    const result = e.amount === 0
      ? await supabase.from('employee_earnings').delete().eq('employee_id', employeeId).eq('earning_type_id', e.earning_type_id)
      : await supabase.from('employee_earnings').upsert(
          { employee_id: employeeId, earning_type_id: e.earning_type_id, amount: e.amount }, { onConflict: 'employee_id,earning_type_id' });
    if (result.error) throw new FormError(`Could not save ${e.name}: ${result.error.message}`);
  }
  return changes;
}

export async function createEmployee(fd: FormData): Promise<ActionResult> {
  let newId = '';
  const result = await run(async () => {
    await requireRole([...STAFF]);
    const { row, earnings } = readEmployee(fd, await loadReference());
    const { data, error } = await db().from('employees').insert(row).select('id').single();
    if (error) dbError(error, 'Could not add the employee: a value clashes with another record.');
    newId = data!.id;
    const earningChanges = await saveEarnings(newId, earnings);
    await logAction('employee.create', 'employee', newId, { after: row, earnings: earningChanges });
  });
  if (result) return result;
  revalidatePath('/employees');
  return { redirect: `/employees/${newId}` };
}

export async function updateEmployee(id: string, fd: FormData): Promise<ActionResult> {
  const result = await run(async () => {
    await requireRole([...STAFF]);
    const { data: before } = await db().from('employees').select('*').eq('id', id).maybeSingle();
    if (!before) throw new FormError('This employee no longer exists.');
    const { row, earnings } = readEmployee(fd, await loadReference());
    // numeric columns come back as text; compare like with like
    const change = diff({ ...before, working_hours_per_period: before.working_hours_per_period === null ? null : Number(before.working_hours_per_period) }, row);
    if (change.changed) {
      const { error } = await db().from('employees').update(row).eq('id', id);
      if (error) dbError(error, 'Could not save: a value clashes with another employee.');
    }
    const earningChanges = await saveEarnings(id, earnings);
    if (change.changed || earningChanges.length) {
      await logAction('employee.update', 'employee', id, { before: change.before, after: change.after, earnings: earningChanges });
    }
  });
  if (result) return result;
  revalidatePath('/employees');
  revalidatePath(`/employees/${id}`);
  return { redirect: `/employees/${id}` };
}

/** Lock or unlock the working hours. Administrators and payroll officers. */
export async function setHoursLock(employeeId: string, lock: boolean): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const { data: before } = await db().from('employees').select('working_hours_per_period, hours_locked').eq('id', employeeId).maybeSingle();
    if (!before) throw new FormError('This employee no longer exists.');
    if (before.hours_locked === lock) return;
    if (lock && before.working_hours_per_period === null) throw new FormError('Enter the working hours (Edit) before locking them.');
    const { error } = await db().from('employees').update({ hours_locked: lock }).eq('id', employeeId);
    if (error) throw new FormError(`Could not save: ${error.message}`);
    await logAction(lock ? 'employee.hours_lock' : 'employee.hours_unlock', 'employee', employeeId, { hours: before.working_hours_per_period });
    revalidatePath(`/employees/${employeeId}`);
  });
}

export async function addDeduction(employeeId: string, fd: FormData): Promise<ActionResult> {
  const result = await run(async () => {
    await requireRole([...STAFF]);
    const typeId = required(fd, 'deduction_type_id', 'Deduction');
    const amount = pence(required(fd, 'amount', 'Amount'), 'Amount');
    const startDate = optionalDate(fd, 'start_date', 'Start date');
    const endDate = optionalDate(fd, 'end_date', 'End date');
    if (startDate && endDate && endDate < startDate) throw new FormError('End date cannot be before the start date.');
    const supabase = db();
    const { data: type } = await supabase.from('deduction_types').select('*').eq('id', typeId).maybeSingle();
    if (!type || !isPickable(type)) throw new FormError('That deduction cannot be added to an employee. It is calculated automatically or no longer in use.');
    const { data: existing } = await supabase.from('recurring_deductions').select('id')
      .eq('employee_id', employeeId).eq('deduction_type_id', typeId).eq('active', true);
    if (existing?.length) throw new FormError(`${type.name} is already a recurring deduction. Change its amount or stop it first.`);
    const row = { employee_id: employeeId, deduction_type_id: typeId, amount, start_date: startDate, end_date: endDate };
    const { data, error } = await supabase.from('recurring_deductions').insert(row).select('id').single();
    if (error) dbError(error, 'That deduction already exists.');
    await logAction('deduction.add', 'employee', employeeId, { deduction: type.name, code: type.code, amount, start_date: startDate, end_date: endDate, deduction_id: data!.id });
  });
  if (result) return result;
  revalidatePath(`/employees/${employeeId}`);
}

/** The change request lets an administrator change a recurring deduction's amount at any time. */
export async function changeDeductionAmount(employeeId: string, deductionId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    const amount = pence(required(fd, 'amount', 'Amount'), 'Amount');
    const supabase = db();
    const { data: before } = await supabase.from('recurring_deductions').select('amount, deduction_types(name)')
      .eq('id', deductionId).eq('employee_id', employeeId).eq('active', true).maybeSingle<{ amount: number; deduction_types: { name: string } | null }>();
    if (!before) throw new FormError('This deduction no longer exists.');
    if (Number(before.amount) === amount) return;
    const { error } = await supabase.from('recurring_deductions').update({ amount }).eq('id', deductionId);
    if (error) throw new FormError(`Could not save: ${error.message}`);
    await logAction('deduction.change', 'employee', employeeId, { deduction: before.deduction_types?.name, before: Number(before.amount), after: amount, deduction_id: deductionId });
    revalidatePath(`/employees/${employeeId}`);
  });
}

/** Stops a recurring deduction. The row is kept (never hard-deleted), because past payslips refer to it. */
export async function stopDeduction(employeeId: string, deductionId: string): Promise<void> {
  await requireRole([...STAFF]).catch(() => { throw new Error('Your role is not allowed to do this.'); });
  const supabase = db();
  const { data: before } = await supabase.from('recurring_deductions').select('amount, carried_forward, deduction_types(name)')
    .eq('id', deductionId).eq('employee_id', employeeId).eq('active', true)
    .maybeSingle<{ amount: number; carried_forward: number; deduction_types: { name: string } | null }>();
  if (!before) return;
  const { error } = await supabase.from('recurring_deductions').update({ active: false }).eq('id', deductionId);
  if (error) throw new Error(error.message);
  await logAction('deduction.stop', 'employee', employeeId, {
    deduction: before.deduction_types?.name, amount: Number(before.amount), carried_forward: Number(before.carried_forward), deduction_id: deductionId,
  });
  revalidatePath(`/employees/${employeeId}`);
}
