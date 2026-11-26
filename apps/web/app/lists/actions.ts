'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase';
import { logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { FormError, diff, run, text, type ActionResult } from '@/lib/form';
import {
  LISTS, ListError, cannotDeactivate, isListSlug, readReason, readRow, type ListDef, type Row,
} from '@/lib/lists';
import { listColumns, loadListRow, nextDisplayOrder } from '@/lib/listData';

// Lists & Codes changes (change request section 11). Administrators only; the payroll officer can only view.
// Every change needs a reason and goes to the audit log with before and after. Nothing used is ever hard-deleted:
// Delete works only for rows nothing points at (the database refuses the rest), otherwise deactivate.

/** Audit action names: list.<list>.<create|update|deactivate|reactivate|delete>. The Audit Log filters on "list". */
const actionName = (def: ListDef, verb: string) => `list.${def.slug.replace(/-/g, '_')}.${verb}`;

function listOf(slug: string): ListDef {
  if (!isListSlug(slug)) throw new FormError('Unknown list.');
  return LISTS[slug];
}

/** Turns validation messages into messages on the form. */
function checked<T>(read: () => T): T {
  try {
    return read();
  } catch (e) {
    if (e instanceof ListError) throw new FormError(e.message);
    throw e;
  }
}

function saveError(def: ListDef, error: { code?: string; message: string }): never {
  if (error.code === '23505') {
    const what = def.slug === 'departments' ? 'number or name' : def.slug === 'pay-grades' ? 'band and level' : 'name';
    throw new FormError(`A ${def.singular} with that ${what} already exists.`);
  }
  throw new FormError(`Could not save: ${error.message}`);
}

/** After a change: back to the list. After adding: stay, so the cleared form is ready for the next one. */
function done(def: ListDef, stay = false): ActionResult {
  // These lists feed almost every screen (employees, runs, payslips, leave, totals), so refresh them all.
  revalidatePath('/', 'layout');
  return stay ? undefined : { redirect: `/lists/${def.slug}` };
}

/** Adds a row (id = null) or saves changes to one. */
export async function saveListRow(slug: string, id: string | null, fd: FormData): Promise<ActionResult> {
  let def: ListDef | null = null;
  const result = await run(async () => {
    await requireRole(['admin']);
    def = listOf(slug);
    const d = def;
    const row = checked(() => readRow(d, (n) => text(fd, n), (n) => fd.get(n) === 'on', !id));
    const reason = checked(() => readReason(text(fd, 'reason')));
    const supabase = db();

    if (!id) {
      if (d.fields.some((f) => f.autoOrder) && row.display_order === undefined) row.display_order = await nextDisplayOrder(d);
      const { data, error } = await supabase.from(d.table).insert(row).select(listColumns(d)).single<Row & { id: string }>();
      if (error) saveError(d, error);
      await logAction(actionName(d, 'create'), d.table, data!.id, { item: d.label(data!), after: row, reason });
      return;
    }

    const { data: before } = await supabase.from(d.table).select(listColumns(d)).eq('id', id).maybeSingle<Row>();
    if (!before) throw new FormError(`This ${d.singular} no longer exists.`);
    const change = diff(before, row);
    if (!change.changed) throw new FormError('Nothing has changed. Edit a field first, or Cancel.');
    const { error } = await supabase.from(d.table).update(row).eq('id', id);
    if (error) saveError(d, error);
    await logAction(actionName(d, 'update'), d.table, id, { item: d.label({ ...before, ...row }), before: change.before, after: change.after, reason });
  });
  return result ?? done(def!, !id);
}

/** Deactivates (active = false) or reactivates a row. Deactivated rows stay in the database and in past records. */
export async function setListRowActive(slug: string, id: string, active: boolean, fd: FormData): Promise<ActionResult> {
  let def: ListDef | null = null;
  const result = await run(async () => {
    await requireRole(['admin']);
    def = listOf(slug);
    const d = def;
    const reason = checked(() => readReason(text(fd, 'reason')));
    const row = await loadListRow(d, id);
    if (!row) throw new FormError(`This ${d.singular} no longer exists.`);
    if (row.active === active) throw new FormError(`This ${d.singular} is already ${active ? 'active' : 'inactive'}.`);
    if (!active) {
      const why = cannotDeactivate(d, row, row.inUse);
      if (why) throw new FormError(why);
    }
    const { error } = await db().from(d.table).update({ active }).eq('id', id);
    if (error) throw new FormError(`Could not save: ${error.message}`);
    await logAction(actionName(d, active ? 'reactivate' : 'deactivate'), d.table, id, {
      item: d.label(row), before: { active: !active }, after: { active }, reason,
    });
  });
  return result ?? done(def!);
}

/** Deletes a row that has never been used. Anything used can only be deactivated; the database enforces it too. */
export async function deleteListRow(slug: string, id: string, fd: FormData): Promise<ActionResult> {
  let def: ListDef | null = null;
  const result = await run(async () => {
    await requireRole(['admin']);
    def = listOf(slug);
    const d = def;
    const reason = checked(() => readReason(text(fd, 'reason')));
    const row = await loadListRow(d, id);
    if (!row) throw new FormError(`This ${d.singular} no longer exists.`);
    const used = `This ${d.singular} has been used, so it cannot be deleted. Deactivate it instead.`;
    if (row.engine_key || row.inUse > 0) throw new FormError(used);
    const { error } = await db().from(d.table).delete().eq('id', id);
    if (error) {
      if (error.code === '23503') throw new FormError(used);
      throw new FormError(`Could not delete: ${error.message}`);
    }
    const { id: _id, active: _a, inUse: _u, ...was } = row;
    await logAction(actionName(d, 'delete'), d.table, id, { item: d.label(row), before: was, reason });
  });
  return result ?? done(def!);
}
