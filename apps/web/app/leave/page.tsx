import Link from 'next/link';
import { db } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';
import { deptLabel, fullName, ukDate } from '@/lib/format';
import { loadSettings } from '@/lib/payroll';
import { loadLeaveBalances } from '@/lib/leave';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, Chip, ErrorBox, PageTitle, Td, Th } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Emp = { id: string; first_name: string; last_name: string; departments: { number: number; name: string } | null };

// Read-only for now: leave taken (days, date, reason) is entered on this page in the leave step of the full build.
export default async function LeavePage() {
  const supabase = db();
  const today = new Date().toISOString().slice(0, 10);
  let emps: Emp[], balances, settings;
  try {
    settings = await loadSettings();
    [emps, balances] = await Promise.all([
      fetchAll<Emp>((a, b) => supabase.from('employees').select('id, first_name, last_name, departments(number, name)')
        .eq('active', true).order('last_name').order('first_name').range(a, b).returns<Emp[]>()),
      loadLeaveBalances(settings.leave, today),
    ]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const year = [...balances.values()][0]?.balance.leaveYear;

  return (
    <StaffOnly>
      <PageTitle
        title="Leave"
        subtitle={`Leave year ${year ? `${ukDate(year.start)} to ${ukDate(year.end)}` : '-'}. Annual leave comes from each person's leave tier and unused days carry forward. Sick leave (${settings.leave.sickDays} days) resets each year.`}
      />
      <Card className="mb-4 text-sm text-slate-700">
        {/* TODO(client): leave year start, cap on carried-forward leave, and half days. */}
        Entering leave taken (days, date and reason) comes in the next step of the build. There are no requests or approvals.{' '}
        <Chip tone="amber">Leave year start and carry-forward cap need client confirmation</Chip>
      </Card>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead>
            <tr><Th>Name</Th><Th>Department</Th><Th>Tier</Th><Th right>Brought forward</Th><Th right>Annual this year</Th><Th right>Annual taken</Th><Th right>Annual left</Th><Th right>Sick taken</Th><Th right>Sick left</Th><Th right>Leave in Lieu</Th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {emps.map((e) => {
              const b = balances.get(e.id);
              if (!b) return null;
              const { annual, sick, leaveInLieuDays } = b.balance;
              return (
                <tr key={e.id}>
                  <Td><Link href={`/employees/${e.id}`} className="text-primary-700 hover:underline">{fullName(e)}</Link></Td>
                  <Td className="text-slate-600">{deptLabel(e.departments)}</Td>
                  <Td className="text-xs text-slate-600">{b.tier}</Td>
                  <Td right>{annual.broughtForward}</Td>
                  <Td right>{annual.entitlement}</Td>
                  <Td right>{annual.taken}</Td>
                  <Td right className={annual.remaining < 0 ? 'font-semibold text-red-800' : 'font-semibold'}>{annual.remaining}</Td>
                  <Td right>{sick.taken}</Td>
                  <Td right className={sick.remaining < 0 ? 'font-semibold text-red-800' : ''}>{sick.remaining}</Td>
                  <Td right>{leaveInLieuDays}</Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </StaffOnly>
  );
}
