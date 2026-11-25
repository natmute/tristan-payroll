import Link from 'next/link';
import { yearContaining } from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';
import { isAdmin } from '@/lib/role';
import { deptLabel, fullName, ukDate } from '@/lib/format';
import { loadSettings } from '@/lib/payroll';
import { loadLeaveBalances, loadLeaveEntries, loadLeaveReasons } from '@/lib/leave';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, ErrorBox, PageTitle, Td, Th } from '@/components/ui';
import { LeaveEntries, LeaveRules, LieuForm, RecordLeaveForm } from './LeaveParts';

export const dynamic = 'force-dynamic';

type Emp = { id: string; first_name: string; last_name: string; departments: { number: number; name: string } | null };

// Leave taken is entered by an administrator. There are no requests, approvals or calendars (Premium, out of scope).
// Every figure comes from the engine's leaveBalance.
export default async function LeavePage() {
  const supabase = db();
  const today = new Date().toISOString().slice(0, 10);
  const admin = await isAdmin();
  let emps: Emp[], balances, settings, entries, reasons;
  try {
    settings = await loadSettings();
    const year = yearContaining(today, settings.leave.yearStart);
    [emps, balances, entries, reasons] = await Promise.all([
      fetchAll<Emp>((a, b) => supabase.from('employees').select('id, first_name, last_name, departments(number, name)')
        .eq('active', true).order('last_name').order('first_name').range(a, b).returns<Emp[]>()),
      loadLeaveBalances(settings.leave, today),
      loadLeaveEntries(year.start, year.end),
      loadLeaveReasons(),
    ]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const year = yearContaining(today, settings.leave.yearStart);

  return (
    <StaffOnly>
      <PageTitle
        title="Leave"
        subtitle={`Leave year ${ukDate(year.start)} to ${ukDate(year.end)}. ${admin ? 'Record leave taken below.' : 'Only an administrator records leave.'} There are no requests or approvals.`}
      />

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold text-primary-900">Rules</h2>
          <LeaveRules settings={settings} />
          {admin && <p className="mt-3 text-sm"><Link href="/settings" className="text-primary-700 hover:underline">Change the leave settings</Link></p>}
        </Card>
        {admin && (
          <Card>
            <h2 className="mb-3 font-semibold text-primary-900">Record leave taken</h2>
            <RecordLeaveForm reasons={reasons}
              employees={emps.map((e) => ({ id: e.id, label: `${fullName(e)} (${deptLabel(e.departments)})` }))} />
          </Card>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <Th>Name</Th><Th>Department</Th><Th>Tier</Th><Th right>Entitlement</Th><Th right>Carried forward</Th>
              <Th right>Taken</Th><Th right>Balance</Th><Th right>Sick taken</Th><Th right>Sick left</Th><Th right>Leave in Lieu</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {emps.map((e) => {
              const b = balances.get(e.id);
              if (!b) return null;
              const { annual, sick, leaveInLieuDays } = b.balance;
              return (
                <tr key={e.id}>
                  <Td><Link href={`/employees/${e.id}#leave`} className="text-primary-700 hover:underline">{fullName(e)}</Link></Td>
                  <Td className="text-slate-600">{deptLabel(e.departments)}</Td>
                  <Td className="text-xs text-slate-600">{b.tier}</Td>
                  <Td right>{annual.entitlement}</Td>
                  <Td right>{annual.broughtForward}</Td>
                  <Td right>{annual.taken}</Td>
                  <Td right className={annual.remaining < 0 ? 'font-semibold text-red-800' : 'font-semibold'}>{annual.remaining}</Td>
                  <Td right>{sick.taken}</Td>
                  <Td right className={sick.remaining < 0 ? 'font-semibold text-red-800' : ''}>{sick.remaining}</Td>
                  <Td right>{admin ? <LieuForm employeeId={e.id} value={leaveInLieuDays} label={fullName(e)} /> : leaveInLieuDays}</Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Balance = carried forward + entitlement - taken. Sick leave resets each leave year. Days are as at {ukDate(today)}.
      </p>

      <Card className="mt-6">
        <h2 className="mb-3 font-semibold text-primary-900">Leave taken this leave year</h2>
        <LeaveEntries entries={entries} admin={admin} showEmployee />
      </Card>
    </StaffOnly>
  );
}
