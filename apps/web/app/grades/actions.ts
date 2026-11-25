'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase';
import { logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { FormError, checked, dbError, diff, required, run, text, whole, type ActionResult } from '@/lib/form';

// Pass id = null to create. Administrators only. The code (e.g. A1) is made from band and level by the database.
export async function saveGrade(id: string | null, fd: FormData): Promise<ActionResult> {
  const result = await run(async () => {
    await requireRole(['admin']);
    const supabase = db();
    const band = required(fd, 'band', 'Band').toUpperCase();
    if (!/^[A-Z]$/.test(band)) throw new FormError('Band must be one letter, for example A.');
    const row = { band, level: whole(text(fd, 'level'), 'Level', 1, 99), active: checked(fd, 'active') };

    if (!id) {
      const { data, error } = await supabase.from('pay_grades').insert(row).select('id').single();
      if (error) dbError(error, 'That pay grade already exists.');
      await logAction('grade.create', 'pay_grade', data!.id, { after: row });
      return;
    }

    const { data: before } = await supabase.from('pay_grades').select('band, level, active').eq('id', id).maybeSingle();
    if (!before) throw new FormError('This pay grade no longer exists.');
    const change = diff(before, row);
    if (!change.changed) return;
    const { error } = await supabase.from('pay_grades').update(row).eq('id', id);
    if (error) dbError(error, 'That pay grade already exists.');
    await logAction('grade.update', 'pay_grade', id, { before: change.before, after: change.after });
  });
  if (result) return result;
  revalidatePath('/grades');
  return { redirect: '/grades' };
}
