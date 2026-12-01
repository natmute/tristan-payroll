import Link from 'next/link';
import type { ReactNode } from 'react';
import { CATEGORIES, type Reconciliation, type Totals } from '@tristan/payroll-engine';
import { STATUS_LABELS, STATUS_TONES, type RunStatus } from '@/lib/payroll';
import { CATEGORY_LABELS, amount, deptLabel, ukDate } from '@/lib/format';
import { NONE, columnAmount, selectionQuery, type TotalsColumn } from '@/lib/totals';
import type { RunOption, RunTotalsData } from '@/lib/runTotals';
import { Chip, EmptyState } from './ui';
import { AutoSubmitSelect } from './AutoSubmitSelect';

// Totals by department (change request section 9). Shown on both dashboards and the Departments page.
// Display only: every number comes from loadRunTotals, which takes it from the engine.

type Departments = RunTotalsData['departments'];

const deptOf = (departments: Departments, id: string | null) => departments.find((d) => d.id === id);
export const departmentName = (departments: Departments, id: string | null) => (id ? deptLabel(deptOf(departments, id)) : 'No department');
/** Sort key: department number, unknown departments last. */
export const departmentNumber = (departments: Departments, id: string | null) => deptOf(departments, id)?.number ?? Number.MAX_SAFE_INTEGER;

export function runLabel(r: RunOption, departments: Departments): string {
  return [
    ukDate(r.pay_date),
    r.department_id ? `${departmentName(departments, r.department_id)} only` : null,
    r.salary_voucher ? `S/V ${r.salary_voucher}` : null,
    STATUS_LABELS[r.status as RunStatus] ?? r.status,
  ].filter(Boolean).join(', ');
}

/**
 * One dropdown per category, each defaulting to that category's latest run. A plain form (GET), so it works without
 * JavaScript and the address can be bookmarked or shared. `keep` carries other parameters (such as the department).
 */
export function RunPicker({ data, keep = {} }: { data: RunTotalsData; keep?: Record<string, string> }) {
  return (
    <form method="get" className="rounded-lg border border-primary-200 bg-primary-50 p-3" aria-label="Choose the payroll runs to total">
      {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="flex flex-wrap items-end gap-3">
        {CATEGORIES.map((c) => {
          const own = data.runs.filter((r) => r.category === c);
          const id = `run-${c}`;
          return (
            <div key={c} className="min-w-[14rem] flex-1">
              <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-primary-900">
                {CATEGORY_LABELS[c]} run
              </label>
              {own.length === 0 ? (
                <select id={id} disabled className="mt-1 w-full rounded border border-slate-300 bg-slate-100 px-2 py-1.5 text-sm text-slate-500">
                  <option>No runs yet</option>
                </select>
              ) : (
                <AutoSubmitSelect id={id} name={c} defaultValue={data.selected[c]?.id ?? NONE}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  {own.map((r) => <option key={r.id} value={r.id}>{runLabel(r, data.departments)}</option>)}
                  <option value={NONE}>None (leave out)</option>
                </AutoSubmitSelect>
              )}
            </div>
          );
        })}
        {/* The dropdowns update the totals as soon as a run is chosen; the button is only needed without JavaScript. */}
        <noscript>
          <button type="submit" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
            Show totals
          </button>
        </noscript>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        Each dropdown starts at the latest run for its category; choose another run and the totals update straight away.
        A greyed-out dropdown means that category has no payroll runs yet. Draft and in-review runs can still change; finalised runs cannot.
      </p>
    </form>
  );
}

/** The "totals reconcile" indicator: the engine's cross-check of the figures shown, to the penny. */
export function ReconcileBadge({ reconciliation, payslips }: { reconciliation: Reconciliation; payslips: number }) {
  if (payslips === 0) return null;
  if (reconciliation.ok) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="reconcile">
        <Chip tone="green">&#10003; Totals reconcile</Chip>
        <span className="text-xs text-slate-600">
          Department subtotals add up to the grand total, and it equals the sum of the {payslips} payslips, to the penny
          ({reconciliation.checks} checks).
        </span>
      </p>
    );
  }
  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800" data-testid="reconcile">
      <p><Chip tone="red">Totals do not reconcile</Chip> Do not use these figures. Report this to whoever supports the system.</p>
      <ul className="mt-2 list-disc pl-5">{reconciliation.problems.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  );
}

export type TotalsRow = { key: string; label: ReactNode; totals: Totals | null; style?: 'subtotal' | 'grand' };

const money = (pence: number) => (pence === 0 ? <span className="text-slate-400">-</span> : amount(pence));

// Background and weight for the row; the top rule goes on every cell, so it runs the full width of the row.
const ROW_STYLE = {
  plain: { row: 'bg-white', cell: '' },
  subtotal: { row: 'bg-slate-50 font-semibold', cell: 'border-t border-slate-300' },
  grand: { row: 'bg-primary-50 font-bold text-primary-900', cell: 'border-t-2 border-primary-300' },
};

/**
 * The wide table: one row per department (or category), with headcount, each earning, total earnings, each deduction
 * (itemised), total deductions, net pay and employer pension. The first column stays in view when scrolling sideways.
 */
export function TotalsTable({ columns, rows, first = 'Department', caption }: {
  columns: TotalsColumn[]; rows: TotalsRow[]; first?: string; caption: string;
}) {
  const earnings = columns.filter((c) => c.kind === 'earning');
  const deductions = columns.filter((c) => c.kind === 'deduction');
  const head = 'border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700 align-bottom';
  const th = `${head} text-right`;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full text-xs">
        <caption className="sr-only">{caption}. Amounts in pounds.</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className={`${head} sticky left-0 z-10 min-w-[12rem] text-left`}>{first}</th>
            <th scope="col" rowSpan={2} className={th}>Staff</th>
            <th scope="colgroup" colSpan={earnings.length + 1} className={`${th} border-l text-center uppercase tracking-wide`}>Earnings (£)</th>
            <th scope="colgroup" colSpan={deductions.length + 1} className={`${th} border-l text-center uppercase tracking-wide`}>Deductions (£)</th>
            <th scope="col" rowSpan={2} className={`${th} border-l`}>Net pay (£)</th>
            <th scope="col" rowSpan={2} className={th}>Employer pension (£)</th>
          </tr>
          <tr>
            {earnings.map((c, i) => <th key={c.key} scope="col" className={`${th} ${i === 0 ? 'border-l' : ''}`}>{c.label}</th>)}
            <th scope="col" className={`${th} ${earnings.length === 0 ? 'border-l' : ''}`}>Total earnings</th>
            {deductions.map((c, i) => <th key={c.key} scope="col" className={`${th} ${i === 0 ? 'border-l' : ''}`}>{c.label}</th>)}
            <th scope="col" className={`${th} ${deductions.length === 0 ? 'border-l' : ''}`}>Total deductions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {rows.map((r) => {
            const { row, cell } = ROW_STYLE[r.style ?? 'plain'];
            const t = r.totals;
            const td = `px-2 py-1.5 text-right whitespace-nowrap ${cell}`;
            const strong = r.style ? '' : 'font-semibold'; // the total columns, on department rows
            const dash = <span className="text-slate-400">-</span>;
            return (
              <tr key={r.key} className={row}>
                <th scope="row" className={`sticky left-0 z-10 px-2 py-1.5 text-left ${r.style === 'grand' ? 'font-bold' : r.style ? 'font-semibold' : 'font-normal'} ${row} ${cell}`}>{r.label}</th>
                <td className={td}>{t ? t.headcount : dash}</td>
                {earnings.map((c, i) => <td key={c.key} className={`${td} ${i === 0 ? 'border-l border-l-slate-100' : ''}`}>{t ? money(columnAmount(t, c)) : dash}</td>)}
                <td className={`${td} ${strong} ${earnings.length === 0 ? 'border-l border-l-slate-100' : ''}`}>{t ? money(t.totalEarnings) : dash}</td>
                {deductions.map((c, i) => <td key={c.key} className={`${td} ${i === 0 ? 'border-l border-l-slate-100' : ''}`}>{t ? money(columnAmount(t, c)) : dash}</td>)}
                <td className={`${td} ${strong} ${deductions.length === 0 ? 'border-l border-l-slate-100' : ''}`}>{t ? money(t.totalDeductions) : dash}</td>
                <td className={`${td} border-l border-l-slate-100 ${strong}`}>{t ? money(t.netPay) : dash}</td>
                <td className={td}>{t ? money(t.employerPension) : dash}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "Government Salaries (6003)" */
const groupName = (g: { label: string; code: string }) => (g.code ? `${g.label} (${g.code})` : g.label);

/**
 * The dashboards' totals, by the client's grand totals (client, 1 Dec 2026; settings.totalsGroups):
 * Government Salaries (6003): a row per department, then its total. Technical Cooperation Salaries (6000): Expatriate
 * and Contractor, each with its department rows and subtotal, then the group total. Then All staff: one row per grand
 * total and the overall total. Every figure comes from the engine (summariseRun's byCategory and byGroup).
 */
export function RunTotalsSections({ data }: { data: RunTotalsData }) {
  const { summary, selected, departments, columns, groups } = data;
  if (data.runs.length === 0) {
    return <EmptyState>No payroll runs yet. Totals by department appear here once a run is set up.</EmptyState>;
  }
  const link = (id: string | null) => (id
    ? <Link href={`/departments?${selectionQuery(selected, { dept: id })}#statement`} className="text-primary-700 hover:underline">{departmentName(departments, id)}</Link>
    : 'No department');

  // A category in no group (a settings mistake) still gets its own section, after the groups.
  const grouped = new Set(groups.flatMap((g) => g.categories));
  const blocks = [
    ...groups.map((g) => ({ group: g as typeof g | null, categories: CATEGORIES.filter((c) => g.categories.includes(c)) })),
    ...CATEGORIES.filter((c) => !grouped.has(c)).map((c) => ({ group: null, categories: [c] })),
  ];

  const categorySection = (c: (typeof CATEGORIES)[number], single: boolean, groupLabel?: string) => {
        const run = selected[c];
        const cat = summary.byCategory.find((x) => x.category === c);
        const rows: TotalsRow[] = cat
          ? [
              ...[...cat.byDepartment]
                .sort((a, b) => departmentNumber(departments, a.departmentId) - departmentNumber(departments, b.departmentId))
                .map((d) => ({ key: d.departmentId ?? 'none', label: link(d.departmentId), totals: d.totals })),
              single && groupLabel
                ? { key: 'total', label: `${groupLabel} total`, totals: cat.totals, style: 'grand' as const }
                : { key: 'total', label: `${CATEGORY_LABELS[c]} subtotal`, totals: cat.totals, style: 'subtotal' as const },
            ]
          : [];
        return (
          <section key={c} aria-labelledby={`totals-${c}`}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 id={`totals-${c}`} className="font-semibold text-primary-900">{single && groupLabel ? groupLabel : CATEGORY_LABELS[c]}</h3>
              <p className="text-xs text-slate-600">
                {run ? (
                  <>
                    Run of {ukDate(run.pay_date)}{run.department_id ? `, ${departmentName(departments, run.department_id)} only` : ''}
                    {run.salary_voucher ? `, S/V ${run.salary_voucher}` : ''}{' '}
                    <Chip tone={STATUS_TONES[run.status as RunStatus] ?? 'grey'}>{STATUS_LABELS[run.status as RunStatus] ?? run.status}</Chip>{' '}
                    <Link href={`/payroll/${run.id}`} className="text-primary-700 hover:underline">Open run</Link>
                  </>
                ) : 'No run selected.'}
              </p>
            </div>
            {cat ? (
              <TotalsTable columns={columns} rows={rows} caption={`${CATEGORY_LABELS[c]} totals by department`} />
            ) : run ? (
              <p className="rounded border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-600">This run has no payslips.</p>
            ) : null}
          </section>
        );
  };

  return (
    <div className="space-y-6">
      {blocks.map(({ group, categories }) => {
        const label = group ? groupName(group) : undefined;
        // One category in the group: its own table ends with the group total. Several: each has a subtotal, then the group total.
        if (categories.length === 1) return categorySection(categories[0], true, label);
        const total = group ? summary.byGroup.find((x) => x.group.label === group.label)?.totals : undefined;
        return (
          <div key={label} className="space-y-4 rounded-lg border border-slate-200 p-3">
            <h3 className="text-base font-semibold text-primary-900">{label}</h3>
            {categories.map((c) => categorySection(c, false))}
            {total && (
              <TotalsTable first="Grand total" columns={columns} caption={`${label} total`}
                rows={[{ key: 'group', label: `${label} total`, totals: total, style: 'grand' }]} />
            )}
          </div>
        );
      })}

      <section aria-labelledby="totals-all">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="totals-all" className="font-semibold text-primary-900">All staff</h3>
        </div>
        <TotalsTable
          first="Grand total"
          columns={columns}
          caption="All staff totals by grand total"
          rows={[
            ...summary.byGroup.map((x) => ({ key: x.group.label, label: groupName(x.group), totals: x.totals })),
            { key: 'grand', label: 'All staff total', totals: summary.grand, style: 'grand' },
          ]}
        />
      </section>
    </div>
  );
}
