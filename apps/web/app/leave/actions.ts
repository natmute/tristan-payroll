'use server';
import { revalidatePath } from 'next/cache';
import { yearContaining } from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { actor, logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { loadSettings } from '@/lib/payroll';
import { parseDays } from '@/lib/days';
import { FormError, isoDate, optText, required, run, text, type ActionResult } from '@/lib/form';

// Leave is entered by hand by an administrator. No requests, approvals or calendars (Premium, out of scope).

function refresh(employeeId: string) {
  revalidatePath('/leave');
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath('/');
}

/** Records leave taken: days, the date, and a reason from the leave_reasons list. */
export async function recordLeave(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    const employeeId = required(fd, 'employee_id', 'Employee');
    const takenOn = isoDate(required(fd, 'taken_on', 'Date'), 'Date');
    const days = parseDays(text(fd, 'days'));
    if ('error' in days) throw new FormError(`Days ${days.error}.`);
    const reasonId = required(fd, 'leave_reason_id', 'Reason');
    const note = optText(fd, 'note');

    const supabase = db();
    const [{ data: emp }, { data: reason }] = await Promise.all([
      supabase.from('employees').select('first_name, last_name, start_date, end_date').eq('id', employeeId).maybeSingle(),
      supabase.from('leave_reasons').select('name, active').eq('id', reasonId).maybeSingle(),
    ]);
    if (!emp) throw new FormError('This employee no longer exists.');
    if (!reason || !reason.active) throw new FormError('Choose a reason from the list.');
    if (takenOn < emp.start_date) throw new FormError('The date is before this employee started.');
    if (emp.end_date && takenOn > emp.end_date) throw new FormError('The date is after this employee left.');

    const who = await actor();
    const row = { employee_id: employeeId, leave_reason_id: reasonId, taken_on: takenOn, days: days.value, note, entered_by: who.name };
    const { data, error } = await supabase.from('leave_taken').insert(row).select('id').single();
    if (error) throw new FormError(`Could not save: ${error.message}`);
    await logAction('leave.record', 'employee', employeeId, {
      employee: `${emp.first_name} ${emp.last_name}`, date: takenOn, days: days.value, reason: reason.name, note, leave_id: data.id,
    });
    refresh(employeeId);
  });
}

/** Removes a leave entry recorded by mistake. The audit log keeps what it said. */
export async function removeLeave(leaveId: string): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    const supabase = db();
    const { data: before } = await supabase.from('leave_taken')
      .select('employee_id, taken_on, days, note, leave_reasons(name)').eq('id', leaveId)
      .maybeSingle<{ employee_id: string; taken_on: string; days: number; note: string | null; leave_reasons: { name: string } | null }>();
    if (!before) return;
    const { error } = await supabase.from('leave_taken').delete().eq('id', leaveId);
    if (error) throw new FormError(`Could not remove: ${error.message}`);
    await logAction('leave.remove', 'employee', before.employee_id, {
      date: before.taken_on, days: Number(before.days), reason: before.leave_reasons?.name, note: before.note, leave_id: leaveId,
    });
    refresh(before.employee_id);
  });
}

/**
 * Sets the Leave in Lieu days on the employee's leave balance. No pay effect.
 * TODO(client): the client answered "Hours/days" (1 Dec 2026). Kept in days; if hours, how many make a day?
 */
export async function setLeaveInLieu(employeeId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    const days = parseDays(text(fd, 'leave_in_lieu_days'), { allowZero: true });
    if ('error' in days) throw new FormError(`Leave in Lieu ${days.error}.`);
    const supabase = db();
    const { data: emp } = await supabase.from('employees').select('id').eq('id', employeeId).maybeSingle();
    if (!emp) throw new FormError('This employee no longer exists.');
    const { data: before } = await supabase.from('leave_balances').select('leave_in_lieu_days').eq('employee_id', employeeId).maybeSingle();
    const was = before ? Number(before.leave_in_lieu_days) : 0;
    if (was === days.value) return;

    let error;
    if (before) {
      ({ error } = await supabase.from('leave_balances')
        .update({ leave_in_lieu_days: days.value, updated_at: new Date().toISOString() }).eq('employee_id', employeeId));
    } else {
      // First balance row for this employee: nothing carried forward, counted from the current leave year.
      const settings = await loadSettings();
      const year = yearContaining(new Date().toISOString().slice(0, 10), settings.leave.yearStart);
      ({ error } = await supabase.from('leave_balances')
        .insert({ employee_id: employeeId, carried_forward_days: 0, carried_into_year: year.start, leave_in_lieu_days: days.value }));
    }
    if (error) throw new FormError(`Could not save: ${error.message}`);
    await logAction('leave.lieu', 'employee', employeeId, { before: was, after: days.value });
    refresh(employeeId);
  });
}
