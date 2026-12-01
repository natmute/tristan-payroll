import 'server-only';
import { leaveBalance, type LeaveBalance, type LeaveSettings } from '@tristan/payroll-engine';
import { db } from './supabase';
import { fetchAll } from './fetchAll';

type Emp = {
  id: string; start_date: string;
  leave_tiers: { name: string; annual_days: number; promote_after_years: number | null; promote_to_tier_id: string | null } | null;
};
type Tier = { id: string; annual_days: number };
type Bal = { employee_id: string; carried_forward_days: number | string; carried_into_year: string; leave_in_lieu_days: number | string };
type Taken = { employee_id: string; taken_on: string; days: number | string; leave_reasons: { counts_against: 'annual' | 'sick' | 'none' } | null };

export type EmployeeLeave = { tier: string; balance: LeaveBalance };

/**
 * Leave balances as at `asOf` for the given employees (or everyone). Every figure comes from the engine's
 * leaveBalance: screens never add up leave themselves.
 */
export async function loadLeaveBalances(settings: LeaveSettings, asOf: string, employeeIds?: string[]) {
  const supabase = db();
  const ids = employeeIds ?? null;
  const [emps, bals, taken, tiers] = await Promise.all([
    fetchAll<Emp>((a, b) => {
      const q = supabase.from('employees').select('id, start_date, leave_tiers(name, annual_days, promote_after_years, promote_to_tier_id)');
      return (ids ? q.in('id', ids) : q).range(a, b).returns<Emp[]>();
    }),
    fetchAll<Bal>((a, b) => {
      const q = supabase.from('leave_balances').select('employee_id, carried_forward_days, carried_into_year, leave_in_lieu_days');
      return (ids ? q.in('employee_id', ids) : q).range(a, b).returns<Bal[]>();
    }),
    fetchAll<Taken>((a, b) => {
      const q = supabase.from('leave_taken').select('employee_id, taken_on, days, leave_reasons(counts_against)');
      return (ids ? q.in('employee_id', ids) : q).range(a, b).returns<Taken[]>();
    }),
    supabase.from('leave_tiers').select('id, annual_days').returns<Tier[]>().then((r) => {
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    }),
  ]);
  const out = new Map<string, EmployeeLeave>();
  for (const e of emps) {
    const bal = bals.find((b) => b.employee_id === e.id);
    // The tier moves up after some years of service (Lists & Codes): New Recruit to Standard after 5 years.
    const t = e.leave_tiers;
    const to = t?.promote_after_years && t.promote_to_tier_id ? tiers.find((x) => x.id === t.promote_to_tier_id) : undefined;
    const balance = leaveBalance({
      annualDaysPerYear: t?.annual_days ?? 0,
      promotion: to && t?.promote_after_years ? { afterYears: t.promote_after_years, annualDaysPerYear: to.annual_days } : null,
      startDate: e.start_date,
      carriedForwardDays: bal ? Number(bal.carried_forward_days) : 0,
      // No balance row yet: start counting from the current leave year with nothing carried in.
      carriedIntoYear: bal?.carried_into_year ?? asOf,
      leaveInLieuDays: bal ? Number(bal.leave_in_lieu_days) : 0,
      taken: taken.filter((t) => t.employee_id === e.id)
        .map((t) => ({ date: t.taken_on, days: Number(t.days), countsAgainst: t.leave_reasons?.counts_against ?? 'none' })),
      asOf,
    }, settings);
    out.set(e.id, { tier: e.leave_tiers?.name ?? '-', balance });
  }
  return out;
}

export type LeaveEntry = {
  id: string; employee_id: string; taken_on: string; days: number; note: string | null; entered_by: string;
  reason: string; countsAgainst: 'annual' | 'sick' | 'none'; employee: string;
};

/** Leave taken between two dates (inclusive), newest first, for one employee or everyone. */
export async function loadLeaveEntries(from: string, to: string, employeeId?: string): Promise<LeaveEntry[]> {
  type Row = {
    id: string; employee_id: string; taken_on: string; days: number | string; note: string | null; entered_by: string;
    leave_reasons: { name: string; counts_against: 'annual' | 'sick' | 'none' } | null;
    employees: { first_name: string; last_name: string } | null;
  };
  let q = db().from('leave_taken')
    .select('id, employee_id, taken_on, days, note, entered_by, leave_reasons(name, counts_against), employees(first_name, last_name)')
    .gte('taken_on', from).lte('taken_on', to).order('taken_on', { ascending: false }).order('created_at', { ascending: false });
  if (employeeId) q = q.eq('employee_id', employeeId);
  const { data, error } = await q.returns<Row[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id, employee_id: r.employee_id, taken_on: r.taken_on, days: Number(r.days), note: r.note, entered_by: r.entered_by,
    reason: r.leave_reasons?.name ?? '-', countsAgainst: r.leave_reasons?.counts_against ?? 'none',
    employee: r.employees ? `${r.employees.first_name} ${r.employees.last_name}` : 'Unknown employee',
  }));
}

export type LeaveReason = { id: string; name: string; code: string | null; counts_against: 'annual' | 'sick' | 'none' };

/** Active leave reasons, in display order (an admin-editable list). */
export async function loadLeaveReasons(): Promise<LeaveReason[]> {
  const { data, error } = await db().from('leave_reasons').select('id, name, code, counts_against')
    .eq('active', true).order('display_order').returns<LeaveReason[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}
