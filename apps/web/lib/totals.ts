// Totals by department (change request section 9). Pure helpers for the screens, unit-tested in totals.test.ts.
// The numbers themselves always come from the engine (summariseRun, reconcileSummary): nothing here adds up money.
import { CATEGORIES, type Category, type Totals } from '@tristan/payroll-engine';

/** The parts of a pay run the run selector needs. */
export type RunChoice = {
  id: string; category: Category; department_id: string | null; pay_date: string; created_at: string;
  status: string; salary_voucher: number | null;
};

/** One value per category from the address: a run id, "none", or nothing (use the default). */
export type RunParams = Partial<Record<Category, string>>;

export const NONE = 'none';

/** Reads ?government=<id|none>&expatriate=...&contractor=... from the page's search parameters. */
export function runParams(sp: Record<string, string | string[] | undefined>): RunParams {
  const out: RunParams = {};
  for (const c of CATEGORIES) {
    const v = sp[c];
    if (typeof v === 'string' && v) out[c] = v;
  }
  return out;
}

const newestFirst = (a: RunChoice, b: RunChoice) =>
  b.pay_date.localeCompare(a.pay_date) || b.created_at.localeCompare(a.created_at);

/**
 * The run shown for each category. A run named in the address wins, and "none" leaves the category out.
 * Otherwise the default is the latest run of that category (by pay date, then the newest created), whatever its
 * status. A run for the whole category is preferred over a run for one department, so the Government total is not
 * quietly one department's figures; a department run is the default only when the category has no whole run.
 */
export function chooseRuns(runs: RunChoice[], params: RunParams): Record<Category, RunChoice | null> {
  const out = {} as Record<Category, RunChoice | null>;
  for (const c of CATEGORIES) {
    const own = runs.filter((r) => r.category === c).sort(newestFirst);
    const asked = params[c];
    if (asked === NONE) { out[c] = null; continue; }
    const named = asked ? own.find((r) => r.id === asked) : undefined;
    out[c] = named ?? own.find((r) => r.department_id === null) ?? own[0] ?? null;
  }
  return out;
}

/** The address for a selection: every category is named, so links keep exactly what is shown. */
export function selectionQuery(selected: Record<Category, RunChoice | null>, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  for (const c of CATEGORIES) q.set(c, selected[c]?.id ?? NONE);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

export type TotalsColumn = { key: string; label: string; kind: 'earning' | 'deduction' };
type TypeRow = { id: string; engine_key: string | null; name: string; display_order: number };

/**
 * The itemised columns of a totals table: each earning and each deduction whose total is not £0.00 (as on the
 * payslip), in the display order set in Lists & Codes, named as there. A line whose type is no longer in the list
 * keeps the name it was paid under (`fallbackLabels`), and goes last.
 */
export function totalsColumns(
  grand: Totals, earningTypes: TypeRow[], deductionTypes: TypeRow[], fallbackLabels: Record<string, string> = {},
): TotalsColumn[] {
  const columns = (values: Record<string, number>, types: TypeRow[], kind: TotalsColumn['kind']) =>
    Object.entries(values)
      .filter(([, amount]) => amount !== 0)
      .map(([key]) => {
        const t = types.find((x) => (x.engine_key ?? x.id) === key);
        return { key, label: t?.name ?? fallbackLabels[key] ?? key, kind, order: t?.display_order ?? Number.MAX_SAFE_INTEGER };
      })
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map(({ key, label, kind: k }) => ({ key, label, kind: k }));
  return [...columns(grand.earnings, earningTypes, 'earning'), ...columns(grand.deductions, deductionTypes, 'deduction')];
}

/** The amount for a column in a row of totals (£0.00 when the row has none of it). */
export const columnAmount = (t: Totals, c: TotalsColumn) => (c.kind === 'earning' ? t.earnings[c.key] : t.deductions[c.key]) ?? 0;
