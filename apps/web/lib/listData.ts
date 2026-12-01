import 'server-only';
import { db } from './supabase';
import { fetchAll } from './fetchAll';
import { LISTS, type ListDef, type ListSlug, type RefOptions, type Row } from './lists';

// Reads the Lists & Codes tables. Each row comes with `inUse`: how many records point at it (employees, recurring
// deductions, standing earnings or leave entries), which decides what the screens offer.

export type ListRow = Row & { id: string; active: boolean; inUse: number };

/** Every column a list shows or edits. */
export const listColumns = (def: ListDef) => [...new Set(['id', 'active', ...def.fields.map((f) => f.name), ...(def.readOnly ?? [])])].join(', ');

async function usageCounts(def: ListDef): Promise<Map<string, number>> {
  if (!def.usage) return new Map();
  const { table, column } = def.usage;
  const refs = await fetchAll<Record<string, string | null>>((a, b) => db().from(table).select(column).not(column, 'is', null)
    .order(column).range(a, b).returns<Record<string, string | null>[]>());
  const counts = new Map<string, number>();
  for (const r of refs) {
    const id = r[column];
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export async function loadList(def: ListDef): Promise<ListRow[]> {
  let q = db().from(def.table).select(listColumns(def));
  for (const o of def.order) q = q.order(o);
  const [rows, counts] = await Promise.all([q.returns<(Row & { id: string; active: boolean })[]>(), usageCounts(def)]);
  if (rows.error) throw new Error(rows.error.message);
  return (rows.data ?? []).map((r) => ({ ...r, inUse: counts.get(r.id) ?? 0 }));
}

export async function loadListRow(def: ListDef, id: string): Promise<ListRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row, count] = await Promise.all([
    db().from(def.table).select(listColumns(def)).eq('id', id).maybeSingle<Row & { id: string; active: boolean }>(),
    def.usage
      ? db().from(def.usage.table).select('id', { count: 'exact', head: true }).eq(def.usage.column, id)
      : Promise.resolve({ count: 0, error: null }),
  ]);
  if (row.error) throw new Error(row.error.message);
  if (count.error) throw new Error(count.error.message);
  return row.data ? { ...row.data, inUse: count.count ?? 0 } : null;
}

/** The choices for each 'ref' field of a list (for example the tier a leave tier moves up to), active rows first. */
export async function loadRefOptions(def: ListDef): Promise<RefOptions> {
  const out: RefOptions = {};
  for (const f of def.fields) {
    if (f.kind !== 'ref' || !f.ref) continue;
    const { data, error } = await db().from(f.ref.table).select(`id, active, ${f.ref.label}`).order(f.ref.label)
      .returns<(Row & { id: string; active: boolean })[]>();
    if (error) throw new Error(error.message);
    out[f.name] = (data ?? [])
      .sort((a, b) => Number(b.active) - Number(a.active))
      .map((r) => ({ value: r.id, label: `${String(r[f.ref!.label])}${r.active ? '' : ' (inactive)'}` }));
  }
  return out;
}

/** For the Lists & Codes index: how many rows each list has, and how many are active. */
export async function listSizes(): Promise<Record<ListSlug, { total: number; active: number }>> {
  const entries = await Promise.all((Object.keys(LISTS) as ListSlug[]).map(async (slug) => {
    const { data, error } = await db().from(LISTS[slug].table).select('active').returns<{ active: boolean }[]>();
    if (error) throw new Error(error.message);
    return [slug, { total: data?.length ?? 0, active: (data ?? []).filter((r) => r.active).length }] as const;
  }));
  return Object.fromEntries(entries) as Record<ListSlug, { total: number; active: number }>;
}

/** The next display order: 10 after the highest, so a new row goes last. */
export async function nextDisplayOrder(def: ListDef): Promise<number> {
  const { data, error } = await db().from(def.table).select('display_order').order('display_order', { ascending: false })
    .limit(1).returns<{ display_order: number }[]>();
  if (error) throw new Error(error.message);
  return (data?.[0]?.display_order ?? 0) + 10;
}
