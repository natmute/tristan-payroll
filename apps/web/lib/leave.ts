import 'server-only';
import { leaveBalance, type LeaveBalance, type LeaveSettings } from '@tristan/payroll-engine';
import { db } from './supabase';
import { fetchAll } from './fetchAll';

type Emp = { id: string; start_date: string; leave_tiers: { name: string; annual_days: number } | null };
type Bal = { employee_id: string; carried_forward_days: number | string; carried_into_year: string; leave_in_lieu_days: number | string };
type Taken = { employee_id: string; taken_on: string; days: number | string; leave_reasons: { counts_against: 'annual' | 'sick' | 'none' } | null };

/** Leave balances as at `asOf` for the given employees (or everyone), worked out by the engine's leaveBalance. */
export async function loadLeaveBalances(settings: LeaveSettings, asOf: string, employeeIds?: string[]) {
  const supabase = db();
  const ids = employeeIds ?? null;
  const [emps, bals, taken] = await Promise.all([
    fetchAll<Emp>((a, b) => {
      const q = supabase.from('employees').select('id, start_date, leave_tiers(name, annual_days)');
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
  ]);
  const out = new Map<string, { tier: string; balance: LeaveBalance }>();
  for (const e of emps) {
    const bal = bals.find((b) => b.employee_id === e.id);
    const balance = leaveBalance({
      annualDaysPerYear: e.leave_tiers?.annual_days ?? 0,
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
