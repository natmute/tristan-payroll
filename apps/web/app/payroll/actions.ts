'use server';
import { revalidatePath } from 'next/cache';
import {
  buildRun, calculatePayslip, checkRun, compareRuns, CATEGORIES, salaryVoucherFor,
  type Category, type OvertimeKind, type PayrollSettings, type RunLine,
} from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { actor, logAction } from '@/lib/audit';
import { currentRole, requireRole } from '@/lib/role';
import { FormError, checked, isoDate, optText, pence, required, run, text, type ActionResult } from '@/lib/form';
import { buildSnapshots } from '@/lib/payslip';
import {
  lineToRow, loadPreviousRun, loadPublicHolidays, loadRun, loadRunEmployees, loadSettings, runSettings, toLine, voucherCheck,
  type HoursSetting, type LineRow, type RunStatus,
} from '@/lib/payroll';
import { applyEnteredEarnings, hoursForRun, hoursPaidEarnings, keepEditedEarnings, parseHours, type StoredInputs } from '@/lib/runEntry';

const STAFF = ['admin', 'payroll_officer'] as const;

function refresh(id?: string) {
  revalidatePath('/payroll');
  revalidatePath('/');
  if (id) {
    revalidatePath(`/payroll/${id}`);
    revalidatePath(`/payroll/${id}/entry`);
  }
}

/** Moves a run from one of the allowed statuses to another. Fails if someone else moved it first. */
async function transition(id: string, from: RunStatus[], to: RunStatus, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('pay_runs').update({ status: to, ...extra }).eq('id', id).in('status', from).select('id');
  if (error) throw new FormError(`Could not save: ${error.message}`);
  if (!data?.length) throw new FormError('This run has changed since you opened it. Reload the page.');
}

/** Blocking errors (including a missing or out-of-range Salary Voucher number) stop a run being submitted or approved. */
async function assertNoBlockingErrors(id: string) {
  const loaded = await loadRun(id);
  if (!loaded) throw new FormError('This run no longer exists.');
  const previous = await loadPreviousRun(loaded.run);
  const settings = await runSettings(loaded.run);
  const lines = loaded.lines.map(toLine);
  const changes = previous ? compareRuns(lines, previous.lines.map(toLine), settings.netChangeWarningBps).changes : [];
  const { blocking } = checkRun(lines, changes, voucherCheck(loaded.run, settings));
  if (blocking.length) throw new FormError(`Fix ${blocking.length} blocking error(s) first. They are listed under Pre-run checks.`);
  if (lines.length === 0) throw new FormError('This run has no employees.');
}

/**
 * Reads the Salary Voucher number from a form. When the default works out above the maximum, only an
 * administrator may set it (the change request: "a blocking pre-run check that asks the administrator to set it by hand").
 */
async function readVoucher(fd: FormData, payDate: string, category: Category, settings: PayrollSettings): Promise<number | null> {
  const raw = text(fd, 'salary_voucher');
  if (!raw) return null;
  const n = Number(raw);
  const max = settings.salaryVoucher.max[category];
  if (!/^\d{1,2}$/.test(raw) || n < 1 || n > max) throw new FormError(`The Salary Voucher number must be 1 to ${max}.`);
  const computed = salaryVoucherFor(payDate, settings, category);
  if (computed.aboveMax && (await currentRole()) !== 'admin') {
    throw new FormError(`The Salary Voucher number works out as ${computed.number}, above ${max}. An administrator must set it by hand.`);
  }
  return n;
}

/** Adds the per-run fields (hours) to freshly built lines. `previous` keeps what was entered for this run. */
function withRunFields(lines: RunLine[], hours: Map<string, HoursSetting>, previous?: Map<string, StoredInputs>, edited?: Map<string, string[]>): RunLine[] {
  return lines.map((l) => {
    const h = hours.get(l.employeeId) ?? { hours: null, locked: false };
    const prev = previous?.get(l.employeeId);
    const input: StoredInputs = {
      ...l.input,
      hoursWorked: hoursForRun(h.locked, h.hours, prev),
      editedEarnings: edited?.get(l.employeeId) ?? [],
    };
    return { ...l, input };
  });
}

export async function createRun(fd: FormData): Promise<ActionResult> {
  let newId = '';
  const result = await run(async () => {
    await requireRole([...STAFF]);
    const category = text(fd, 'category') as Category;
    if (!CATEGORIES.includes(category)) throw new FormError('Choose a category.');
    const departmentId = optText(fd, 'department_id');
    const start = isoDate(required(fd, 'period_start', 'Period start'), 'Period start');
    const end = isoDate(required(fd, 'period_end', 'Period end'), 'Period end');
    const payDate = isoDate(required(fd, 'pay_date', 'Pay date'), 'Pay date');
    if (end < start) throw new FormError('The period end cannot be before the period start.');

    const supabase = db();
    if (departmentId) {
      const { data: d } = await supabase.from('departments').select('id').eq('id', departmentId).maybeSingle();
      if (!d) throw new FormError('That department no longer exists.');
    }
    let dup = supabase.from('pay_runs').select('id').eq('category', category).eq('pay_date', payDate);
    dup = departmentId ? dup.eq('department_id', departmentId) : dup.is('department_id', null);
    const { data: existing } = await dup;
    if (existing?.length) throw new FormError('A run for this category and pay date already exists. Open it from the Payroll list.');

    const settings = await loadSettings(payDate); // the version in force on the pay date
    const voucher = await readVoucher(fd, payDate, category, settings);
    const [{ employees, hours }, holidays] = await Promise.all([
      loadRunEmployees({ category, departmentId, period: { start, end } }),
      loadPublicHolidays(),
    ]);
    let lines;
    try {
      lines = withRunFields(buildRun(employees, { start, end }, settings, holidays), hours);
    } catch (e) {
      throw new FormError((e as Error).message);
    }
    if (lines.length === 0) throw new FormError('No employees are due pay in this period.');

    const { data: created, error } = await supabase.from('pay_runs')
      .insert({ category, department_id: departmentId, period_start: start, period_end: end, pay_date: payDate, status: 'draft', salary_voucher: voucher, settings_snapshot: settings })
      .select('id').single();
    if (error) throw new FormError(`Could not create the run: ${error.message}`);
    newId = created.id;

    const { error: lineError } = await supabase.from('payslips').insert(lines.map((l) => lineToRow(newId, l)));
    if (lineError) {
      await supabase.from('pay_runs').delete().eq('id', newId); // draft only, so this is allowed
      throw new FormError(`Could not save the payslip lines: ${lineError.message}`);
    }
    await logAction('run.create', 'pay_run', newId, { category, pay_date: payDate, period: [start, end], salary_voucher: voucher, employees: lines.length });
  });
  if (result) return result;
  refresh();
  return { redirect: `/payroll/${newId}/entry` };
}

/**
 * Sets the Salary Voucher number on a run that is not finalised. Payroll officers can change it on a draft;
 * an administrator can change it until the run is finalised (and must, when the default is above the maximum).
 */
export async function setVoucher(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const loaded = await loadRun(id);
    if (!loaded) throw new FormError('This run no longer exists.');
    const { run: r } = loaded;
    const admin = (await currentRole()) === 'admin';
    if (r.status === 'finalised') throw new FormError('A finalised run cannot be changed.');
    if (r.status !== 'draft' && !admin) throw new FormError('Only an administrator can change the Salary Voucher number after the run is submitted.');
    const voucher = await readVoucher(fd, r.pay_date, r.category, await runSettings(r));
    if (voucher === null) throw new FormError('Choose a Salary Voucher number.');
    if (voucher === r.salary_voucher) return;
    const { data, error } = await db().from('pay_runs').update({ salary_voucher: voucher }).eq('id', id).neq('status', 'finalised').select('id');
    if (error) throw new FormError(`Could not save: ${error.message}`);
    if (!data?.length) throw new FormError('This run has changed since you opened it. Reload the page.');
    await logAction('run.voucher', 'pay_run', id, { before: r.salary_voucher, after: voucher });
    refresh(id);
  });
}

/** Re-reads employees, deductions and settings and rebuilds a draft's lines. Earnings and hours entered for this run are kept. */
export async function recalculateRun(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const loaded = await loadRun(id);
    if (!loaded) throw new FormError('This run no longer exists.');
    const { run: r } = loaded;
    if (r.status !== 'draft') throw new FormError('Only a draft can be recalculated. Send it back to draft first.');

    const settings = await loadSettings(r.pay_date);
    const period = { start: r.period_start, end: r.period_end };
    const previous = new Map(loaded.lines.map((l) => [l.employee_id, l.inputs]));
    const [{ employees: fresh, hours }, holidays] = await Promise.all([
      loadRunEmployees({ category: r.category, departmentId: r.department_id, period }),
      loadPublicHolidays(),
    ]);
    const edited = new Map<string, string[]>();
    const employees = fresh.map((e) => {
      const prev = previous.get(e.id);
      const kept = keepEditedEarnings(e.earnings, prev);
      edited.set(e.id, kept.edited);
      return { ...e, earnings: kept.earnings, overtimeHours: prev?.overtimeHours, offloadingHours: prev?.offloadingHours };
    });
    const lines = withRunFields(buildRun(employees, period, settings, holidays), hours, previous, edited);
    if (lines.length === 0) throw new FormError('No employees are due pay in this period.');

    const supabase = db();
    const { error: delError } = await supabase.from('payslips').delete().eq('pay_run_id', id);
    if (delError) throw new FormError(`Could not recalculate: ${delError.message}`);
    const { error } = await supabase.from('payslips').insert(lines.map((l) => lineToRow(id, l)));
    if (error) throw new FormError(`Could not save the new lines: ${error.message}. Recalculate again.`);
    await supabase.from('pay_runs').update({ settings_snapshot: settings }).eq('id', id).eq('status', 'draft');
    await logAction('run.recalculate', 'pay_run', id, { employees: lines.length });
    refresh(id);
  });
}

export async function submitRun(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    await assertNoBlockingErrors(id);
    const who = await actor();
    await transition(id, ['draft'], 'in_review', { submitted_by: who.name, submitted_at: new Date().toISOString() });
    await logAction('run.submit', 'pay_run', id);
    refresh(id);
  });
}

// Only an administrator can approve. A payroll officer can prepare and submit.
export async function approveRun(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    await assertNoBlockingErrors(id);
    const note = optText(fd, 'note');
    const who = await actor();
    await transition(id, ['in_review'], 'approved', { approved_by: who.name, approved_at: new Date().toISOString(), approval_note: note });
    await logAction('run.approve', 'pay_run', id, { note });
    refresh(id);
  });
}

// A run can go backwards only with a reason, and the move is logged.
export async function sendBack(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    const reason = required(fd, 'reason', 'Reason');
    await transition(id, ['in_review', 'approved'], 'draft', {
      submitted_by: null, submitted_at: null, approved_by: null, approved_at: null, approval_note: null,
    });
    await logAction('run.send_back', 'pay_run', id, { reason });
    refresh(id);
  });
}

/**
 * After finalising: each recurring deduction's carried-forward amount becomes what this run could not collect (0 if all
 * of it was taken). TODO(full build): move this into finalise_pay_run so it happens in the same database transaction.
 */
async function writeCarriedForward(lines: LineRow[]) {
  const supabase = db();
  for (const l of lines) {
    for (const d of l.inputs.recurringDeductions) {
      if (!d.id) continue;
      const left = l.result.carriedForward.find((c) => c.sourceId === d.id)?.amount ?? 0;
      if (left === 0 && !d.carriedForward) continue; // nothing owed before or after
      const { error } = await supabase.from('recurring_deductions').update({ carried_forward: left }).eq('id', d.id);
      if (error) throw new FormError(`The run is finalised, but a carried-forward amount could not be saved: ${error.message}. Tell the administrator.`);
    }
  }
}

export async function finaliseRun(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole(['admin']);
    if (!checked(fd, 'confirm')) throw new FormError('Tick the box to confirm you have reviewed this run.');
    await assertNoBlockingErrors(id);
    const loaded = await loadRun(id);
    if (!loaded) throw new FormError('This run no longer exists.');
    if (loaded.run.status !== 'approved') throw new FormError('Only an approved run can be finalised.');
    // Store each payslip exactly as it will be shown and printed. Done before the lock, which then keeps it unchanged.
    // If this fails, nothing is finalised. A snapshot left on a run that is not finalised is never used.
    const snapshots = await buildSnapshots(loaded.lines);
    for (const s of snapshots) {
      const { error } = await db().from('payslips').update({ snapshot: s.snapshot }).eq('id', s.id);
      if (error) throw new FormError(`Could not store the payslips: ${error.message}. Nothing was finalised; try again.`);
    }
    const who = await actor();
    // One database transaction: stores totals, locks the run, writes the audit entry.
    const { error } = await db().rpc('finalise_pay_run', { p_run: id, p_actor_role: who.role, p_actor_name: who.name });
    if (error) throw new FormError(error.message);
    await writeCarriedForward(loaded.lines);
    refresh(id);
  });
}

export async function deleteDraft(id: string): Promise<ActionResult> {
  const result = await run(async () => {
    await requireRole([...STAFF]);
    const { data, error } = await db().from('pay_runs').delete().eq('id', id).eq('status', 'draft').select('id');
    if (error) throw new FormError(`Could not delete: ${error.message}`);
    if (!data?.length) throw new FormError('Only a draft can be deleted.');
    await logAction('run.delete', 'pay_run', id);
  });
  if (result) return result;
  refresh();
  return { redirect: '/payroll' };
}

const OVERTIME_KINDS: OvertimeKind[] = ['weekday', 'saturday', 'sunday', 'public_holiday'];
const MAX_OVERTIME_HOURS = 300; // a typo guard for one pay period, not a payroll rule

/**
 * Saves the run entry screen for a whole draft: earnings for this run, hours for unlocked employees, overtime hours by
 * kind (overtimeMode = 'hours') and offloading hours (offloadingMode = 'hours'). Earnings paid from hours are not read
 * as amounts. Each changed payslip is recalculated with the run's own settings.
 * Everything is checked first, so a typing mistake on one row saves nothing.
 */
export async function saveEntry(runId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const loaded = await loadRun(runId);
    if (!loaded) throw new FormError('This run no longer exists.');
    const { run: r, lines, names } = loaded;
    if (r.status !== 'draft') throw new FormError('Entries can only be changed on a draft. Send the run back to draft first.');
    const settings = await runSettings(r);
    const { employees, hours } = await loadRunEmployees({ category: r.category, departmentId: r.department_id });
    const standingOf = new Map(employees.map((e) => [e.id, e.earnings]));
    // Earnings worked out from hours: their amount boxes are not shown, so they are never read as typed amounts.
    const fromHours = hoursPaidEarnings(settings);
    // The current normal hours (employee, else department), so a changed figure reaches the overtime rate.
    const normalOf = new Map(employees.map((e) => [e.id, e.normalHoursPerPeriod ?? null]));

    const updates = lines.map((l) => {
      const who = names.get(l.employee_id)?.name ?? 'An employee';
      const current = l.inputs.earnings;
      const entered: Record<string, number> = {};
      for (const e of current) {
        if (fromHours.includes(e.key)) continue;
        const raw = text(fd, `earn_${l.id}_${e.key}`);
        if (raw === '' && !fd.has(`earn_${l.id}_${e.key}`)) continue;
        entered[e.key] = pence(raw || '0', `${who}: ${e.label}`, { allowZero: true });
      }
      const { earnings, edited } = applyEnteredEarnings(current, standingOf.get(l.employee_id) ?? current, entered);

      // Locked hours come from the employee record and cannot be changed here.
      const h = hours.get(l.employee_id) ?? { hours: null, locked: false };
      let hoursWorked = l.inputs.hoursWorked ?? null;
      if (h.locked) hoursWorked = h.hours;
      else if (fd.has(`hours_${l.id}`)) {
        const parsed = parseHours(text(fd, `hours_${l.id}`));
        if ('error' in parsed) throw new FormError(`${who}: hours ${parsed.error}.`);
        hoursWorked = parsed.value;
      }

      let overtimeHours = l.inputs.overtimeHours;
      if (settings.overtimeMode === 'hours') {
        overtimeHours = OVERTIME_KINDS.map((kind) => {
          const parsed = parseHours(text(fd, `ot_${l.id}_${kind}`), MAX_OVERTIME_HOURS);
          if ('error' in parsed) throw new FormError(`${who}: overtime hours ${parsed.error}.`);
          return { kind, hours: parsed.value ?? 0 };
        }).filter((o) => o.hours > 0);
      }

      let offloadingHours = l.inputs.offloadingHours;
      if (settings.offloadingMode === 'hours' && fd.has(`off_${l.id}`)) {
        const parsed = parseHours(text(fd, `off_${l.id}`), MAX_OVERTIME_HOURS);
        if ('error' in parsed) throw new FormError(`${who}: offloading hours ${parsed.error}.`);
        offloadingHours = parsed.value ?? 0;
      }
      const normalHoursPerPeriod = normalOf.has(l.employee_id) ? normalOf.get(l.employee_id) : l.inputs.normalHoursPerPeriod;

      const input: StoredInputs = { ...l.inputs, earnings, editedEarnings: edited, hoursWorked, overtimeHours, offloadingHours, normalHoursPerPeriod };
      const changed = JSON.stringify([l.inputs.earnings, l.inputs.hoursWorked ?? null, l.inputs.overtimeHours ?? [], l.inputs.offloadingHours ?? 0])
        !== JSON.stringify([earnings, hoursWorked, overtimeHours ?? [], offloadingHours ?? 0]);
      return { l, who, input, changed };
    }).filter((u) => u.changed);
    if (updates.length === 0) throw new FormError('Nothing was changed.');

    const supabase = db();
    for (const u of updates) {
      const result = calculatePayslip(u.input, settings);
      const { error } = await supabase.from('payslips').update({
        inputs: u.input, result,
        total_pay: result.totalPay, total_deductions: result.totalDeductions, net_pay: result.netPay, employer_pension: result.employerPension,
      }).eq('id', u.l.id);
      if (error) throw new FormError(`Could not save: ${error.message}. Some rows may be saved; open the run and check.`);
    }
    await logAction('run.entry', 'pay_run', runId, {
      employees: updates.map((u) => ({
        employee: u.who,
        earnings: u.input.earnings.filter((e) => u.input.editedEarnings?.includes(e.key)).map((e) => ({ [e.label]: e.amount })),
        hours: u.input.hoursWorked,
        overtime_hours: settings.overtimeMode === 'hours' ? u.input.overtimeHours : undefined,
        offloading_hours: settings.offloadingMode === 'hours' ? u.input.offloadingHours : undefined,
      })),
    });
    refresh(runId);
  });
}
