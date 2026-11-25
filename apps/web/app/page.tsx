import Link from 'next/link';
import {
  calculatePayslip, deductionsDue, nextPayDate, sumPayslips, type Category, type RunEmployee,
} from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { STATUS_LABELS, STATUS_TONES, loadRunEmployees, loadSettings, type RunStatus } from '@/lib/payroll';
import { fetchAll } from '@/lib/fetchAll';
import { currentRole } from '@/lib/role';
import { loadRunTotals, type RunTotalsData } from '@/lib/runTotals';
import { runParams } from '@/lib/totals';
import { Portal } from './Portal';
import { CATEGORY_LABELS, CYCLE_LABELS, daysBetween, dateTimeGmt, gbp, ukDate } from '@/lib/format';
import { Card, Chip, EmptyState, ErrorBox, PageTitle, Td, Th } from '@/components/ui';
import { ReconcileBadge, RunPicker, RunTotalsSections } from '@/components/RunTotals';

export const dynamic = 'force-dynamic';

type Emp = { id: string; category: Category; department_id: string; pay_grade_id: string | null; personal_email: string | null };
type Cycle = {
  category: Category; cycle: 'four_weekly' | 'monthly'; pay_day_of_month: number | null;
  anchor_pay_date: string | null; cycle_length_days: number | null;
};
type Run = {
  id: string; category: Category; period_start: string; period_end: string; pay_date: string; status: RunStatus;
  total_gross: number | null; total_net: number | null; payslips: { total_pay: number; net_pay: number }[];
};
type OpenRun = {
  id: string; category: Category; pay_date: string; status: RunStatus; submitted_by: string | null; approved_by: string | null;
  departments: { name: string } | null; payslips: { net_pay: number }[];
};
type Version = { id: string; effective_from: string; reason: string; created_by: string };
type Activity = { id: string; at: string; actor_name: string; action: string };

function Kpi({ label, value, note, projected, actual }: { label: string; value: string; note?: string; projected?: boolean; actual?: boolean }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-slate-600">{label}</p>
        {projected && <Chip tone="blue">Projected</Chip>}
        {actual && <Chip tone="green">Actual</Chip>}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-primary-900">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </Card>
  );
}

function Section({ id, title, children, action }: { id: string; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold text-primary-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const runLabel = (r: OpenRun) => `${CATEGORY_LABELS[r.category]}${r.departments ? `, ${r.departments.name}` : ''}, pay date ${ukDate(r.pay_date)}`;
const runNet = (r: OpenRun) => gbp(sumPayslips(r.payslips.map((p) => ({ netPay: p.net_pay }))).netPay);
/** A run's payslips added up by the engine (used while a run has no stored totals, before it is finalised). */
const runSums = (r: Run) => sumPayslips(r.payslips.map((p) => ({ totalPay: p.total_pay, netPay: p.net_pay })));

// Each role gets the dashboard for its job. TODO(client): confirm what the CFO, the payroll staff and employees
// each want to see first. This split is our assumption.
//   Administrator (the approver): what is waiting for approval, the money, settings changes and activity.
//   Payroll officer: the next pay dates, their own runs and what to fix before the next run.
//   Employee: their own portal.
export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const role = await currentRole();
  if (role === 'employee') return <Portal />;
  const isAdmin = role === 'admin';

  const supabase = db();
  let emps: Emp[], runEmps: RunEmployee[], totals: RunTotalsData;
  try {
    [emps, { employees: runEmps }, totals] = await Promise.all([
      fetchAll<Emp>((a, b) => supabase.from('employees')
        .select('id, category, department_id, pay_grade_id, personal_email')
        .eq('active', true).range(a, b).returns<Emp[]>()),
      loadRunEmployees({ activeOnly: true }),
      // Totals by department for the selected runs (default: the latest of each category). From the engine only.
      searchParams.then((sp) => loadRunTotals(runParams(sp))),
    ]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }

  const [settingsRow, cycles, runs, open] = await Promise.all([
    loadSettings().then((settings) => ({ data: { settings }, error: null })),
    supabase.from('category_pay_cycles').select('category, cycle, pay_day_of_month, anchor_pay_date, cycle_length_days').returns<Cycle[]>(),
    supabase.from('pay_runs').select('id, category, period_start, period_end, pay_date, status, total_gross, total_net, payslips(total_pay, net_pay)')
      .order('pay_date', { ascending: false }).limit(5).returns<Run[]>(),
    supabase.from('pay_runs').select('id, category, pay_date, status, submitted_by, approved_by, departments(name), payslips(net_pay)')
      .neq('status', 'finalised').order('pay_date').returns<OpenRun[]>(),
  ]);
  const failed = settingsRow.error ?? cycles.error ?? runs.error ?? open.error;
  if (failed) return <ErrorBox message={failed.message} />;

  // Administrator only: settings changes and recent activity.
  let versions: Version[] = [];
  let activity: Activity[] = [];
  if (isAdmin) {
    const [v, a] = await Promise.all([
      supabase.from('settings_versions').select('id, effective_from, reason, created_by')
        .order('effective_from', { ascending: false }).order('created_at', { ascending: false }).limit(4).returns<Version[]>(),
      supabase.from('audit_log').select('id, at, actor_name, action').order('at', { ascending: false }).limit(6).returns<Activity[]>(),
    ]);
    if (v.error || a.error) return <ErrorBox message={(v.error ?? a.error)!.message} />;
    versions = v.data ?? [];
    activity = a.data ?? [];
  }

  const settings = settingsRow.data.settings;
  const today = new Date().toISOString().slice(0, 10);

  // Deductions larger than net pay: checked employee by employee on today's standing figures (nothing is added up here).
  let carriedForward = 0;
  for (const e of runEmps) {
    const r = calculatePayslip({
      category: e.category, earnings: e.earnings, exemptFromTaxCommunityMedical: e.exemptFromTaxCommunityMedical,
      employerPensionExempt: e.employerPensionExempt, recurringDeductions: deductionsDue(e.recurringDeductions, { start: today, end: today }),
    }, settings);
    if (r.carriedForward.length > 0) carriedForward += 1;
  }
  const staffIn = (c: Category) => emps.filter((e) => e.category === c).length;
  const noSalary = runEmps.filter((e) => !e.earnings.some((x) => x.key === 'salary' && x.amount > 0)).length;
  const owing = runEmps.filter((e) => e.recurringDeductions.some((d) => d.carriedForward > 0)).length;

  // Key figures: the All staff grand total of the selected runs, from summariseRun.
  const grand = totals.summary.grand;
  const figuresNote = totals.payslipCount === 0
    ? 'No payroll run is selected, so there are no figures yet.'
    : totals.allFinalised
      ? 'All staff grand total of the selected runs, all finalised.'
      : 'All staff grand total of the selected runs. Not every run is finalised yet, so these figures can still change.';

  // Data to fix before the next run. TODO(client): what counts as "needs attention"? These are sensible defaults.
  const noEmail = emps.filter((e) => !e.personal_email).length;
  const noGrade = emps.filter((e) => !e.pay_grade_id).length;
  const issues: { text: string; href: string }[] = [];
  if (noSalary) issues.push({ text: `${noSalary} employee(s) with no salary set`, href: '/employees' });
  if (noGrade) issues.push({ text: `${noGrade} employee(s) with no pay grade`, href: '/employees?grade=none' });
  if (noEmail) issues.push({ text: `${noEmail} employee(s) with no email: payslips must be downloaded and handed out`, href: '/employees?email=none' });
  if (owing) issues.push({ text: `${owing} employee(s) with deductions carried forward from an earlier run`, href: '/employees' });
  if (carriedForward) issues.push({ text: `${carriedForward} employee(s) whose deductions are more than net pay (the rest would carry forward)`, href: '/employees' });

  const openRuns = open.data ?? [];
  const waiting = openRuns.filter((r) => r.status === 'in_review' || r.status === 'approved'); // for the administrator

  const cycleOf = (c: Category) => cycles.data?.find((x) => x.category === c);
  const nextPay = (c: Category) => {
    const cy = cycleOf(c);
    return cy ? nextPayDate({ cycle: cy.cycle, anchorPayDate: cy.anchor_pay_date, cycleLengthDays: cy.cycle_length_days, payDayOfMonth: cy.pay_day_of_month }, today) : null;
  };

  const IssueList = (
    issues.length === 0 ? (
      <EmptyState>Nothing needs attention right now.</EmptyState>
    ) : (
      <Card>
        <ul className="divide-y divide-slate-100">
          {issues.map((p) => (
            <li key={p.text} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>{p.text}</span>
              <Link href={p.href} className="shrink-0 text-primary-700 hover:underline">Review</Link>
            </li>
          ))}
        </ul>
      </Card>
    )
  );

  const RecentRuns = (
    <Section id="runs" title="Recent payroll runs" action={
      <Link href="/payroll/new" className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">New payroll run</Link>
    }>
      {!runs.data?.length ? (
        <EmptyState>No payroll runs yet. Start one with the button above.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead><tr><Th>Pay date</Th><Th>Category</Th><Th>Period</Th><Th right>Employees</Th><Th right>Gross</Th><Th right>Net</Th><Th>Status</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {runs.data.map((r) => (
                <tr key={r.id}>
                  <Td><Link href={`/payroll/${r.id}`} className="font-medium text-primary-700 hover:underline">{ukDate(r.pay_date)}</Link></Td>
                  <Td>{CATEGORY_LABELS[r.category]}</Td>
                  <Td>{ukDate(r.period_start)} to {ukDate(r.period_end)}</Td>
                  <Td right>{r.payslips.length}</Td>
                  <Td right>{gbp(r.total_gross ?? runSums(r).totalPay)}</Td>
                  <Td right>{gbp(r.total_net ?? runSums(r).netPay)}</Td>
                  <Td><Chip tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Chip></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );

  // Change request section 9: the same totals on both dashboards. Decided 25 Nov 2026 (Datagrove): the Payroll officer
  // sees the full department totals too, not only headcount and pay.
  const RunTotals = (keyFigures: React.ReactNode) => (
    <Section id="totals" title="Totals by department" action={<ReconcileBadge reconciliation={totals.reconciliation} payslips={totals.payslipCount} />}>
      <div className="space-y-4">
        <RunPicker data={totals} />
        {keyFigures}
        <RunTotalsSections data={totals} />
      </div>
    </Section>
  );
  const figuresChip = { actual: totals.allFinalised };

  // ---------------------------------------------------------------- Payroll officer
  if (!isAdmin) {
    return (
      <div className="space-y-8">
        <PageTitle title="Dashboard" subtitle={`Today is ${ukDate(today)}. Your payroll work.`} />

        <Section id="nextpay" title="Next pay">
          <div className="grid gap-4 sm:grid-cols-3">
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => {
              const next = nextPay(c);
              const days = next ? daysBetween(today, next) : null;
              return (
                <Card key={c}>
                  <p className="text-sm text-slate-600">{CATEGORY_LABELS[c]} · {cycleOf(c) ? CYCLE_LABELS[cycleOf(c)!.cycle] : '-'}</p>
                  <p className="mt-1 text-2xl font-semibold text-primary-900">{ukDate(next)}</p>
                  <p className="text-sm text-slate-600">
                    {days === null ? '' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`} · {staffIn(c)} employees
                  </p>
                  <Link href={`/payroll/new?category=${c}`} className="mt-3 inline-block rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
                    Start a run
                  </Link>
                </Card>
              );
            })}
          </div>
        </Section>

        <Section id="mine" title="Your runs in progress">
          {openRuns.length === 0 ? (
            <EmptyState>No runs in progress. Start one above.</EmptyState>
          ) : (
            <Card>
              <ul className="divide-y divide-slate-100">
                {openRuns.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      <Chip tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Chip>{' '}
                      {runLabel(r)}, net {runNet(r)}
                    </span>
                    {r.status === 'draft' ? (
                      <Link href={`/payroll/${r.id}`} className="text-primary-700 hover:underline">Continue: review and submit</Link>
                    ) : (
                      <span className="text-slate-600">
                        {r.status === 'in_review' ? 'With an Administrator for approval' : 'Approved. Waiting for an Administrator to finalise'}
                        {' '}<Link href={`/payroll/${r.id}`} className="text-primary-700 hover:underline">View</Link>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Section>

        <Section id="fix" title="To fix before the next run">{IssueList}</Section>

        {RunTotals(
          <section aria-labelledby="kpis">
            <h3 id="kpis" className="sr-only">Key figures</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Employees paid" value={String(grand.headcount)} note={`${emps.length} active employees`} />
              <Kpi label="Gross payroll" value={gbp(grand.totalEarnings)} {...figuresChip} />
              <Kpi label="Net payroll" value={gbp(grand.netPay)} {...figuresChip} />
              <Kpi label="To fix" value={String(issues.length)} note={issues.length ? 'See the list above' : 'Nothing needs attention'} />
            </div>
            <p className="mt-2 text-xs text-slate-500">{figuresNote}</p>
          </section>,
        )}

        {RecentRuns}
      </div>
    );
  }

  // ---------------------------------------------------------------- Administrator
  const upcoming = versions.filter((v) => v.effective_from > today);
  const inForce = versions.find((v) => v.effective_from <= today);
  const attention = waiting.length + issues.length;
  return (
    <div className="space-y-8">
      <PageTitle title="Dashboard" subtitle={`Today is ${ukDate(today)}. Approvals, figures and activity.`} />

      <Section id="waiting" title="Waiting for you">
        {waiting.length === 0 ? (
          <EmptyState>Nothing is waiting for your approval.</EmptyState>
        ) : (
          <Card>
            <ul className="divide-y divide-slate-100">
              {waiting.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <Chip tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Chip>{' '}
                    {runLabel(r)}, net {runNet(r)}
                    {r.status === 'in_review' && r.submitted_by ? `, submitted by ${r.submitted_by}` : ''}
                  </span>
                  <Link href={`/payroll/${r.id}`} className="shrink-0 font-medium text-primary-700 hover:underline">
                    {r.status === 'in_review' ? 'Review and approve' : 'Finalise'}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      {RunTotals(
        <section aria-labelledby="kpis">
          <h3 id="kpis" className="sr-only">Key figures</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Kpi label="Employees paid" value={String(grand.headcount)} note={`${emps.length} active employees`} />
            <Kpi label="Gross payroll" value={gbp(grand.totalEarnings)} {...figuresChip} />
            <Kpi label="Total deductions" value={gbp(grand.totalDeductions)} {...figuresChip} />
            <Kpi label="Net payroll" value={gbp(grand.netPay)} {...figuresChip} />
            <Kpi label="Tax collected" value={gbp(grand.deductions.tax ?? 0)} {...figuresChip} />
            <Kpi label="Pending actions" value={String(attention)} note={attention ? `${waiting.length} awaiting you, ${issues.length} data to fix` : 'Nothing needs attention'} />
          </div>
          <p className="mt-2 text-xs text-slate-500">{figuresNote}</p>
        </section>,
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="settings" title="Settings" action={<Link href="/settings" className="text-sm text-primary-700 hover:underline">Open settings</Link>}>
          <Card>
            <p className="text-sm">In force: <strong>{inForce ? (inForce.effective_from === '2020-01-01' ? 'Initial settings' : `from ${ukDate(inForce.effective_from)}`) : '-'}</strong></p>
            {inForce && <p className="text-xs text-slate-500">{inForce.reason}, by {inForce.created_by}</p>}
            {upcoming.length > 0 ? (
              <ul className="mt-3 space-y-1 text-sm">
                {upcoming.map((v) => (
                  <li key={v.id}><Chip tone="blue">Upcoming</Chip> from {ukDate(v.effective_from)}: {v.reason} <span className="text-xs text-slate-500">({v.created_by})</span></li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-600">No changes are scheduled.</p>
            )}
          </Card>
        </Section>

        <Section id="activity" title="Recent activity" action={<Link href="/audit" className="text-sm text-primary-700 hover:underline">Audit log</Link>}>
          {activity.length === 0 ? (
            <EmptyState>No activity yet.</EmptyState>
          ) : (
            <Card>
              <ul className="divide-y divide-slate-100 text-sm">
                {activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span><Chip tone="blue">{a.action}</Chip> <span className="text-slate-700">{a.actor_name}</span></span>
                    <span className="text-xs text-slate-500">{dateTimeGmt(a.at)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Section>
      </div>

      <Section id="pending" title="Data to fix">{IssueList}</Section>

      {RecentRuns}
    </div>
  );
}
