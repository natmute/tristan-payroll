'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase';
import { logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { checked, dbError, diff, optText, required, run, text, whole, FormError, type ActionResult } from '@/lib/form';

// Pass id = null to create. Administrators only. Departments are never deleted, only deactivated.
export async function saveDepartment(id: string | null, fd: FormData): Promise<ActionResult> {
  const result = await run(async () => {
    await requireRole(['admin']);
    const supabase = db();
    const row = {
      number: whole(text(fd, 'number'), 'Number', 1, 9999),
      name: required(fd, 'name', 'Name'),
      salary_code: optText(fd, 'salary_code'),
      second_code: optText(fd, 'second_code'),
      employer_pension_code: optText(fd, 'employer_pension_code'),
      employer_pension_exempt: checked(fd, 'employer_pension_exempt'),
      active: checked(fd, 'active'),
    };

    if (!id) {
      const { data, error } = await supabase.from('departments').insert(row).select('id').single();
      if (error) dbError(error, 'A department with that number or name already exists.');
      await logAction('department.create', 'department', data!.id, { after: row });
      return;
    }

    const { data: before } = await supabase.from('departments')
      .select('number, name, salary_code, second_code, employer_pension_code, employer_pension_exempt, active').eq('id', id).maybeSingle();
    if (!before) throw new FormError('This department no longer exists.');
    const change = diff(before, row);
    if (!change.changed) return;
    const { error } = await supabase.from('departments').update(row).eq('id', id);
    if (error) dbError(error, 'A department with that number or name already exists.');
    await logAction('department.update', 'department', id, { before: change.before, after: change.after });
  });
  if (result) return result;
  revalidatePath('/departments');
  return { redirect: '/departments' };
}
