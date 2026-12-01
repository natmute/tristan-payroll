// Totals by department, checked on the seeded database: npm run db:check-totals (after npm run db:reset).
// Change request section 9 (VERY CRITICAL): department subtotals must add up to the grand total, and the grand total
// must equal the sum of all payslips, to the penny.
//
// Read-only: it writes nothing. It uses the app's own code (the same loaders, the same engine functions), so it checks
// what the screens show:
//   1. Builds a run for every category from the seeded employees, as the New payroll run screen would, for two
//      rounds: the sample-sheet pay dates (Government 16 Nov 2026, Expatriate and Contractor 20 Nov 2026) and the
//      next pay date of each category (which brings in the seeded starter and leaver, paid for days worked).
//      Each round is summarised with summariseRun and checked with reconcileSummary.
//   2. Checks that 12 - Telecommunications on 16 Nov 2026 reproduces the client's sample sheet, to the penny.
//   3. Checks every payroll run stored in the database the way the dashboard does (loadRunTotals), which compares the
//      summary with the payslips' stored columns and a finalised run's stored totals.
// Exits with code 1 if anything fails.
import fs from 'node:fs';
import path from 'node:path';
import { buildRun, CATEGORIES, formatPounds, reconcileSummary, summariseRun, type Category, type PayCycle, type RunLine } from '@tristan/payroll-engine';
import { db } from '../apps/web/lib/supabase';
import { loadPublicHolidays, loadRunEmployees, loadSettings } from '../apps/web/lib/payroll';
import { loadRunTotals } from '../apps/web/lib/runTotals';
import { suggestedRunDates } from '../apps/web/lib/runDates';
import { NONE } from '../apps/web/lib/totals';

// The app's settings come from apps/web/.env.local (the Supabase URL and service key).
const envFile = path.join(process.cwd(), 'apps/web/.env.local');
if (!fs.existsSync(envFile)) throw new Error('apps/web/.env.local not found. Run this from the repo root.');
for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

let fails = 0;
const ok = (name: string, pass: boolean, extra = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${extra ? `  ${extra}` : ''}`);
  if (!pass) fails += 1;
};
const pounds = (p: number) => `£${formatPounds(p)}`;

type CycleRow = { category: Category; cycle: PayCycle['cycle']; pay_day_of_month: number | null; anchor_pay_date: string | null; cycle_length_days: number | null };

async function buildRound(name: string, cycles: CycleRow[], payDateFor: (c: Category, cycle: PayCycle) => string | undefined) {
  const today = new Date().toISOString().slice(0, 10);
  const lines: RunLine[] = [];
  const described: string[] = [];
  const holidays = await loadPublicHolidays();
  for (const category of CATEGORIES) {
    const row = cycles.find((c) => c.category === category);
    if (!row) { ok(`${name}: ${category} has a pay cycle`, false); continue; }
    const cycle: PayCycle = { cycle: row.cycle, anchorPayDate: row.anchor_pay_date, cycleLengthDays: row.cycle_length_days, payDayOfMonth: row.pay_day_of_month };
    const { payDate, periodStart, periodEnd } = suggestedRunDates(cycle, today, payDateFor(category, cycle));
    const settings = await loadSettings(payDate);
    const { employees } = await loadRunEmployees({ category, period: { start: periodStart, end: periodEnd } });
    const built = buildRun(employees, { start: periodStart, end: periodEnd }, settings, holidays);
    lines.push(...built);
    described.push(`${category} ${payDate} (${periodStart} to ${periodEnd}): ${built.length} payslips`);
  }
  console.log(`\n${name}\n  ${described.join('\n  ')}`);
  // The grand-total groups in force today (Government Salaries, Technical Cooperation Salaries), as the dashboards use.
  const summary = summariseRun(lines, (await loadSettings(today)).totalsGroups);
  const r = reconcileSummary(summary, lines.map((l) => l.result));
  ok(`${name}: department subtotals add up to the grand total, which equals the sum of ${lines.length} payslips (${r.checks} checks)`, r.ok, r.problems.join(' '));
  ok(`${name}: the grand-total groups add up to the grand total`, summary.byGroup.length > 0 && r.ok, summary.byGroup.map((g) => g.group.label).join(', '));
  ok(`${name}: every category is present`, summary.byCategory.length === CATEGORIES.length, summary.byCategory.map((c) => c.category).join(', '));
  console.log(`  All staff: ${summary.grand.headcount} people, earnings ${pounds(summary.grand.totalEarnings)}, deductions ${pounds(summary.grand.totalDeductions)}, net ${pounds(summary.grand.netPay)}, employer pension ${pounds(summary.grand.employerPension)}`);
  return summary;
}

(async () => {
  const supabase = db();
  const { data: cycles, error } = await supabase.from('category_pay_cycles')
    .select('category, cycle, pay_day_of_month, anchor_pay_date, cycle_length_days').returns<CycleRow[]>();
  if (error) throw new Error(error.message);
  const { data: telecoms } = await supabase.from('departments').select('id').eq('number', 12).maybeSingle<{ id: string }>();

  // 1 and 2. The sample-sheet round.
  const SHEET_DATES: Record<Category, string> = { government: '2026-11-16', expatriate: '2026-11-20', contractor: '2026-11-20' };
  const sheet = await buildRound('Seed round on the sample-sheet pay dates', cycles ?? [], (c) => SHEET_DATES[c]);
  const t = sheet.byCategory.find((c) => c.category === 'government')?.byDepartment.find((d) => d.departmentId === telecoms?.id)?.totals;
  // The client's salary sheet for Telecommunications, pay date 16 Nov 2026 (CLAUDE.md, Sample data), in pence.
  const expected = {
    headcount: 7, totalEarnings: 345284, netPay: 163052, employerPension: 25896,
    deductions: { pension: 25896, disaster: 1200, community: 9357, tax: 40546, medical: 12475 },
  };
  ok('12 - Telecommunications reproduces the sample sheet (7 staff, total £3,452.84, net £1,630.52, employer pension £258.96)',
    !!t && t.headcount === expected.headcount && t.totalEarnings === expected.totalEarnings && t.netPay === expected.netPay && t.employerPension === expected.employerPension,
    t ? `got ${t.headcount} staff, ${pounds(t.totalEarnings)}, net ${pounds(t.netPay)}, employer ${pounds(t.employerPension)}` : 'department 12 not found');
  for (const [k, v] of Object.entries(expected.deductions)) {
    ok(`12 - Telecommunications ${k} is ${pounds(v)}`, t?.deductions[k] === v, t ? `got ${pounds(t.deductions[k] ?? 0)}` : '');
  }

  // 1. The next pay date of each category.
  await buildRound('Seed round on the next pay dates', cycles ?? [], (_c, cycle) => {
    const today = new Date().toISOString().slice(0, 10);
    return suggestedRunDates(cycle, today).dates.find((d) => d > today);
  });

  // 3. Every stored run, one at a time, then the dashboard's default selection.
  const { data: runs, error: runsError } = await supabase.from('pay_runs').select('id, category, pay_date, status').order('pay_date');
  if (runsError) throw new Error(runsError.message);
  console.log(`\nStored payroll runs: ${runs?.length ?? 0}`);
  for (const run of runs ?? []) {
    const params = Object.fromEntries(CATEGORIES.map((c) => [c, c === run.category ? run.id : NONE]));
    const d = await loadRunTotals(params);
    ok(`Stored ${run.category} run ${run.pay_date} (${run.status}): totals reconcile over ${d.payslipCount} payslips`, d.reconciliation.ok, d.reconciliation.problems.join(' '));
  }
  const dashboard = await loadRunTotals({});
  ok(`Dashboard default selection reconciles (${dashboard.payslipCount} payslips)`, dashboard.reconciliation.ok, dashboard.reconciliation.problems.join(' '));

  console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll totals checks passed.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
