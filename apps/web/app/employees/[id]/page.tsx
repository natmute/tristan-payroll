import Link from 'next/link';
import { notFound } from 'next/navigation';
import { calculatePayslip, deductionsDue, formatPounds, yearContaining, type Category } from '@tristan/payroll-engine';
import { loadLeaveBalances, loadLeaveEntries, loadLeaveReasons } from '@/lib/leave';
import { BalanceFigures, LeaveEntries, LeaveRules, LieuForm, RecordLeaveForm } from '../../leave/LeaveParts';
import { db } from '@/lib/supabase';
import { isAdmin } from '@/lib/role';
import { STATUS_LABELS, STATUS_TONES, loadRunEmployees, loadSettings, type RunStatus } from '@/lib/payroll';
import { hoursPaidEarnings } from '@/lib/runEntry';
import { loadReference, gradeLabel, isPickable, tierLabel } from '@/lib/reference';
import { CATEGORY_LABELS, deptLabel, fullName, gbp, ukDate } from '@/lib/format';
import { StaffOnly } from '@/components/StaffOnly';
import { ActionForm } from '@/components/ActionForm';
import { TextField } from '@/components/FormFields';
import { Card, Chip, ErrorBox, PageTitle, Td, Th } from '@/components/ui';
import { DeductionPicker } from '../DeductionPicker';
import { addDeduction, changeDeductionAmount, setHoursLock, stopDeduction } from '../actions';

export const dynamic = 'force-dynamic';

type Employee = {
  id: string; first_name: string; last_name: string; personal_email: string | null;
  category: Category; job_title: string | null; start_date: string; end_date: string | null;
  department_id: string | null; pay_grade_id: string | null; leave_tier_id: string;
  working_hours_per_period: number | string | null; hours_locked: boolean;
  exempt_from_tax_community_medical: boolean; active: boolean;
};
/** One of the employee's payslips, with its run. Newest first on screen. */
type Slip = {
  id: string; total_pay: number; total_deductions: number; net_pay: number;
  pay_runs: { id: string; pay_date: string; period_start: string; period_end: string; status: string; salary_voucher: number | null };
};
type Deduction = {
  id: string; deduction_type_id: string; amount: number; start_date: string | null; end_date: string | null;
  carried_forward: number; active: boolean;
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-slate-900">{children}</dd>
    </div>
  );
}

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = db();

  let ref, settings, forRun;
  try {
    [ref, settings, forRun] = await Promise.all([loadReference(), loadSettings(), loadRunEmployees({})]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const [emp, deds, slipRows] = await Promise.all([
    supabase.from('employees').select('*').eq('id', id).maybeSingle<Employee>(),
    supabase.from('recurring_deductions').select('id, deduction_type_id, amount, start_date, end_date, carried_forward, active')
      .eq('employee_id', id).eq('active', true).returns<Deduction[]>(),
    // Every payslip of this employee, from every run (drafts included, marked as such).
    supabase.from('payslips').select('id, total_pay, total_deductions, net_pay, pay_runs!inner(id, pay_date, period_start, period_end, status, salary_voucher)')
      .eq('employee_id', id).returns<Slip[]>(),
  ]);
  if (emp.error ?? deds.error ?? slipRows.error) return <ErrorBox message={(emp.error ?? deds.error ?? slipRows.error)!.message} />;
  const slips = (slipRows.data ?? []).sort((a, b) => b.pay_runs.pay_date.localeCompare(a.pay_runs.pay_date));
  if (!emp.data) notFound();
  const e = emp.data;
  const admin = await isAdmin();

  const dept = ref.departments.find((d) => d.id === e.department_id);
  const grade = ref.grades.find((g) => g.id === e.pay_grade_id);
  const tier = ref.tiers.find((t) => t.id === e.leave_tier_id);
  const typeOf = new Map(ref.deductionTypes.map((t) => [t.id, t]));
  const deductions = (deds.data ?? []).sort((a, b) => (typeOf.get(a.deduction_type_id)?.display_order ?? 0) - (typeOf.get(b.deduction_type_id)?.display_order ?? 0));
  const runEmp = forRun.employees.find((x) => x.id === id);
  const hours = e.working_hours_per_period === null ? null : Number(e.working_hours_per_period);
  const fromHours = hoursPaidEarnings(settings);
  // The normal hours behind the overtime hourly rate: the employee's own, else the department's, else the category setting.
  const deptHours = dept?.normal_hours_per_period == null ? null : Number(dept.normal_hours_per_period);
  const rateHours = hours ?? deptHours ?? settings.categories[e.category].standardHoursPerPeriod;
  const rateSource = hours !== null ? 'their own working hours' : deptHours !== null ? 'the department\'s normal hours' : 'the setting for the category';

  // Leave for the current leave year. Every figure comes from the engine's leaveBalance.
  const leaveYear = yearContaining(new Date().toISOString().slice(0, 10), settings.leave.yearStart);
  let leave, leaveEntries, reasons;
  try {
    [leave, leaveEntries, reasons] = await Promise.all([
      loadLeaveBalances(settings.leave, new Date().toISOString().slice(0, 10), [id]).then((m) => m.get(id)),
      loadLeaveEntries(leaveYear.start, leaveYear.end, id),
      loadLeaveReasons(),
    ]);
  } catch (err) {
    return <ErrorBox message={(err as Error).message} />;
  }

  // Preview: a full period with the current settings and the deductions due today. Real runs add part periods and per-run edits.
  const today = new Date().toISOString().slice(0, 10);
  const preview = runEmp
    ? calculatePayslip({
        category: runEmp.category, earnings: runEmp.earnings, exemptFromTaxCommunityMedical: runEmp.exemptFromTaxCommunityMedical,
        employerPensionExempt: runEmp.employerPensionExempt, recurringDeductions: deductionsDue(runEmp.recurringDeductions, { start: today, end: today }),
      }, settings)
    : null;

  return (
    <StaffOnly>
      <p className="mb-2 text-sm"><Link href="/employees" className="text-primary-700 hover:underline">&larr; Employees</Link></p>
      <PageTitle
        title={fullName(e)}
        subtitle={`${e.job_title ?? 'No job title'} · ${deptLabel(dept)}`}
        actions={
          <div className="flex items-center gap-3">
            {e.active ? <Chip tone="green">Active</Chip> : <Chip>Inactive</Chip>}
            <Link href={`/employees/${e.id}/edit`} className="rounded bg-primary-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-700">
              Edit
            </Link>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold text-primary-900">Details</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Field label="Category">{CATEGORY_LABELS[e.category]}</Field>
            <Field label="Department">{deptLabel(dept)}</Field>
            <Field label="Pay grade">{grade ? gradeLabel(grade) : '-'}</Field>
            <Field label="Leave tier">{tier ? tierLabel(tier) : '-'}</Field>
            <Field label="Start date">{ukDate(e.start_date)}</Field>
            <Field label="End date">{ukDate(e.end_date)}</Field>
            <Field label="Personal email">{e.personal_email ?? <span className="text-amber-800">None: download and hand out payslips</span>}</Field>
            <Field label="Reached retirement age">
              {e.exempt_from_tax_community_medical ? <Chip tone="amber">Yes: pays pension only</Chip> : 'No'}
            </Field>
          </dl>
          {e.exempt_from_tax_community_medical && (
            // Client, 1 Dec 2026: staff past retirement age pay pension only. TODO(client): the retirement age.
            <p className="mt-3 text-xs text-slate-500">No income tax, community service, medical tax or Disaster Fund. Ticked by hand.</p>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold text-primary-900">Standing earnings per pay period</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {(runEmp?.earnings ?? []).map((l) => (
                <tr key={l.key}>
                  <Td>{l.label}</Td>
                  <Td right>{fromHours.includes(l.key) ? <span className="text-slate-500">From hours on each run</span> : gbp(l.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Each payroll run starts from these. Change them with Edit, or for one run on the run&apos;s entry screen.</p>

          <h2 className="mb-2 mt-5 font-semibold text-primary-900">Working hours</h2>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span><strong className="tabular-nums">{hours ?? 'Not set'}</strong>{hours !== null && ' hours per pay period'}</span>
            {e.hours_locked ? <Chip tone="blue">Locked</Chip> : <Chip>Unlocked</Chip>}
            <ActionForm action={setHoursLock.bind(null, e.id, !e.hours_locked)} submitLabel={e.hours_locked ? 'Unlock' : 'Lock'} compact>{null}</ActionForm>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {e.hours_locked
              ? 'Locked: these hours fill every payroll run and cannot be changed during the run.'
              : 'Unlocked: the payroll officer enters the hours in each run.'}
            {settings.overtimeMode === 'hours'
              ? ` The overtime hourly rate is the salary divided by ${rateHours} hours (${rateSource}).`
              : ' Hours do not change pay while overtime is a fixed amount.'}
          </p>
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="mb-3 font-semibold text-primary-900">Recurring deductions</h2>
        <p className="mb-3 text-xs text-slate-500">Taken in every payroll run between the dates (if any). Purchases such as Island Store and Stores are added here.</p>
        {deductions.length === 0 ? (
          <p className="text-sm text-slate-600">No recurring deductions.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr><Th>Deduction</Th><Th>Code</Th><Th right>Amount per period</Th><Th>From</Th><Th>Until</Th><Th right>Carried forward</Th><Th /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {deductions.map((d) => {
                  const t = typeOf.get(d.deduction_type_id);
                  return (
                    <tr key={d.id}>
                      <Td>{t?.name ?? 'Unknown'}</Td>
                      <Td className="text-slate-600">{t?.code ?? '-'}</Td>
                      <Td right>
                        {admin ? (
                          <ActionForm action={changeDeductionAmount.bind(null, e.id, d.id)} submitLabel="Change" compact>
                            <input name="amount" aria-label={`${t?.name} amount`} defaultValue={formatPounds(Number(d.amount))} inputMode="decimal"
                              className="w-24 rounded border border-slate-300 px-2 py-1 text-right tabular-nums" />
                          </ActionForm>
                        ) : gbp(Number(d.amount))}
                      </Td>
                      <Td>{ukDate(d.start_date)}</Td>
                      <Td>{ukDate(d.end_date)}</Td>
                      <Td right>{Number(d.carried_forward) > 0 ? <Chip tone="amber">{gbp(Number(d.carried_forward))}</Chip> : '-'}</Td>
                      <Td right>
                        <form action={stopDeduction.bind(null, e.id, d.id)}>
                          <button className="text-xs text-red-700 hover:underline" aria-label={`Stop ${t?.name}`}>Stop</button>
                        </form>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!admin && deductions.length > 0 && <p className="mt-2 text-xs text-slate-500">Only an administrator can change an amount. Stop it and add it again, or ask an administrator.</p>}
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-sm font-medium text-slate-700">Add a recurring deduction</h3>
          <ActionForm action={addDeduction.bind(null, e.id)} submitLabel="Add" resetOnSuccess compact>
            <div className="grid gap-3 sm:grid-cols-5">
              <DeductionPicker types={ref.deductionTypes.filter(isPickable).map((t) => ({ id: t.id, name: t.name, code: t.code }))} />
              <TextField label="Amount (£)" name="amount" id="deduction-amount" required inputMode="decimal" placeholder="10.00" />
              <TextField label="From (optional)" name="start_date" id="deduction-start" type="date" />
              <TextField label="Until (optional)" name="end_date" id="deduction-end" type="date" />
            </div>
          </ActionForm>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 id="payslips" className="mb-1 font-semibold text-primary-900">Payslips</h2>
        <p className="mb-3 text-xs text-slate-500">
          Every payslip for {fullName(e)}, newest first. Download the PDF to print it or hand it out, for example when there is no email on file.
        </p>
        {slips.length === 0 ? (
          <p className="text-sm text-slate-600">No payslips yet. They appear here once the employee is in a payroll run.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr><Th>Pay date</Th><Th>Period</Th><Th>S/V</Th><Th>Status</Th><Th right>Total pay</Th><Th right>Net pay</Th><Th /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {slips.map((s) => {
                  const r = s.pay_runs;
                  const status = r.status as RunStatus;
                  return (
                    <tr key={s.id}>
                      <Td><Link href={`/payroll/${r.id}/${s.id}`} className="font-medium text-primary-700 hover:underline">{ukDate(r.pay_date)}</Link></Td>
                      <Td>{ukDate(r.period_start)} to {ukDate(r.period_end)}</Td>
                      <Td>{r.salary_voucher ?? '-'}</Td>
                      <Td><Chip tone={STATUS_TONES[status] ?? 'grey'}>{STATUS_LABELS[status] ?? r.status}</Chip></Td>
                      <Td right>{gbp(Number(s.total_pay))}</Td>
                      <Td right className="font-semibold">{gbp(Number(s.net_pay))}</Td>
                      <Td right>
                        <a href={`/api/payslips/${s.id}/pdf`} download className="text-primary-700 hover:underline"
                          aria-label={`Download PDF, payslip of ${ukDate(r.pay_date)}`}>
                          Download PDF{status === 'finalised' ? '' : ' (draft)'}
                        </a>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-4">
        <h2 id="leave" className="mb-1 font-semibold text-primary-900">Leave</h2>
        <p className="mb-3 text-xs text-slate-500">Leave year {ukDate(leaveYear.start)} to {ukDate(leaveYear.end)}. {admin ? 'Leave is recorded by an administrator.' : 'Only an administrator records leave.'} No requests or approvals.</p>
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            {leave ? <BalanceFigures balance={leave.balance} tier={leave.tier} /> : <p className="text-sm text-slate-600">No leave tier set.</p>}
            {admin && leave && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-slate-600">Change Leave in Lieu days</span>
                <LieuForm employeeId={e.id} value={leave.balance.leaveInLieuDays} label={fullName(e)} />
              </div>
            )}
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-primary-700">Leave rules and open questions</summary>
            <div className="mt-2"><LeaveRules settings={settings} /></div>
          </details>
        </div>
        {admin && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-sm font-medium text-slate-700">Record leave taken</h3>
            <RecordLeaveForm reasons={reasons} employeeId={e.id} idPrefix="emp-leave" />
          </div>
        )}
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-sm font-medium text-slate-700">Leave taken this leave year</h3>
          <LeaveEntries entries={leaveEntries} admin={admin} showEmployee={false} />
        </div>
      </Card>

      {preview && (
        <Card className="mt-4">
          <h2 className="font-semibold text-primary-900">Calculation preview</h2>
          <p className="mb-3 text-xs text-slate-500">
            A full period with the current settings and the deductions due today. Part periods and per-run changes are added in a payroll run.
          </p>
          <table className="w-full max-w-lg text-sm">
            <tbody className="divide-y divide-slate-100">
              {preview.earnings.filter((l) => l.amount !== 0).map((l) => <tr key={l.key}><Td>{l.label}</Td><Td right>{gbp(l.amount)}</Td></tr>)}
              <tr className="font-semibold"><Td>Total pay</Td><Td right>{gbp(preview.totalPay)}</Td></tr>
              {preview.deductions.filter((d) => d.amount !== 0).map((d, i) => (
                <tr key={`${d.key}-${i}`}><Td className="text-slate-700">{d.label}</Td><Td right>-{gbp(d.amount)}</Td></tr>
              ))}
              <tr className="bg-primary-900 font-semibold text-white"><Td>Net pay</Td><Td right>{gbp(preview.netPay)}</Td></tr>
              {preview.employerPension > 0 && <tr className="text-slate-600"><Td>Employer pension (not deducted)</Td><Td right>{gbp(preview.employerPension)}</Td></tr>}
              {preview.carriedForward.map((c, i) => (
                <tr key={`cf-${i}`} className="text-amber-900"><Td>Carried forward to the next run: {ref.deductionTypes.find((t) => (t.engine_key ?? t.id) === c.key)?.name}</Td><Td right>{gbp(c.amount)}</Td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </StaffOnly>
  );
}
