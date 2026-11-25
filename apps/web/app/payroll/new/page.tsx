import Link from 'next/link';
import { buildRun, CATEGORIES, payDatesAround, salaryVoucherFor, type Category, type PayCycle } from '@tristan/payroll-engine';
import { db } from '@/lib/supabase';
import { currentRole } from '@/lib/role';
import { addDays, CATEGORY_LABELS, CYCLE_LABELS, deptLabel, ukDate } from '@/lib/format';
import { loadRunEmployees, loadSettings } from '@/lib/payroll';
import { StaffOnly } from '@/components/StaffOnly';
import { ActionForm } from '@/components/ActionForm';
import { SelectField, TextField } from '@/components/FormFields';
import { Card, Chip, ErrorBox, PageTitle } from '@/components/ui';
import { createRun } from '../actions';

export const dynamic = 'force-dynamic';

type CycleRow = {
  category: Category; cycle: 'four_weekly' | 'monthly'; pay_day_of_month: number | null;
  anchor_pay_date: string | null; cycle_length_days: number | null;
};

export default async function NewRunPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; dept?: string; pay_date?: string }>;
}) {
  const sp = await searchParams;
  const category: Category = (CATEGORIES as readonly string[]).includes(sp.category ?? '') ? (sp.category as Category) : 'government';
  const supabase = db();
  const [cycles, depts] = await Promise.all([
    supabase.from('category_pay_cycles').select('category, cycle, pay_day_of_month, anchor_pay_date, cycle_length_days').returns<CycleRow[]>(),
    supabase.from('departments').select('id, number, name').eq('active', true).order('number'),
  ]);
  const error = cycles.error ?? depts.error;
  if (error) return <ErrorBox message={error.message} />;

  const row = cycles.data?.find((c) => c.category === category);
  const cycle: PayCycle | null = row
    ? { cycle: row.cycle, anchorPayDate: row.anchor_pay_date, cycleLengthDays: row.cycle_length_days, payDayOfMonth: row.pay_day_of_month }
    : null;
  const today = new Date().toISOString().slice(0, 10);
  const dates = cycle ? payDatesAround(cycle, today, 3, 1) : [];
  // Default to the latest pay date that has already arrived, otherwise the next one.
  const payDate = sp.pay_date && /^\d{4}-\d{2}-\d{2}$/.test(sp.pay_date)
    ? sp.pay_date
    : [...dates].reverse().find((d) => d <= today) ?? dates[0] ?? '';

  // TODO(client): how does the pay period relate to the pay date? Assumed: the period ends on the pay date
  // and starts the day after the previous pay date. Both dates can be edited here.
  const previous = cycle && payDate ? (payDatesAround(cycle, payDate, 1, 0)[0] ?? null) : null;
  const periodEnd = payDate;
  const periodStart = previous && previous !== payDate ? addDays(previous, 1) : payDate ? addDays(payDate, -27) : '';

  // How many people would be in this run, and the default Salary Voucher number for the pay date.
  let count: number | null = null;
  let note: string | null = null;
  let voucher: ReturnType<typeof salaryVoucherFor> | null = null;
  let max = 13;
  if (periodStart && periodEnd) {
    try {
      const settings = await loadSettings(payDate);
      max = settings.salaryVoucher.max;
      voucher = salaryVoucherFor(payDate, settings, category);
      const { employees } = await loadRunEmployees({ category, departmentId: sp.dept || null, period: { start: periodStart, end: periodEnd } });
      count = buildRun(employees, { start: periodStart, end: periodEnd }, settings).length;
    } catch (e) {
      note = (e as Error).message;
    }
  }
  const admin = (await currentRole()) === 'admin';
  const aboveMax = !!voucher?.aboveMax;

  return (
    <StaffOnly>
      <p className="mb-2 text-sm"><Link href="/payroll" className="text-primary-700 hover:underline">&larr; Payroll</Link></p>
      <PageTitle title="New payroll run" subtitle="Step 1: set up. Step 2 is the earnings and hours for this run. Nothing is paid until the run is approved and finalised." />

      <Card className="mb-4">
        <h2 className="mb-3 font-semibold text-primary-900">Who and when</h2>
        <form className="grid gap-4 sm:grid-cols-3" action="/payroll/new">
          <SelectField label="Category" name="category" defaultValue={category}
            options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
            hint={row ? `${CYCLE_LABELS[row.cycle]}` : undefined} />
          <SelectField label="Department" name="dept" defaultValue={sp.dept ?? ''} placeholder="All departments"
            options={(depts.data ?? []).map((d) => ({ value: d.id, label: deptLabel(d) }))} />
          <SelectField label="Pay date" name="pay_date" id="pay_date_pick" defaultValue={payDate}
            options={dates.map((d) => ({ value: d, label: ukDate(d) }))} />
          <div className="sm:col-span-3">
            <button className="rounded border border-primary-600 px-4 py-1.5 text-sm font-medium text-primary-700 hover:bg-primary-50">
              Update period
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold text-primary-900">Confirm and create</h2>
        <p className="mb-4 text-sm text-slate-600">
          {note ? note : count === null ? '' : `${count} employee${count === 1 ? '' : 's'} will be included.`}
          {' '}The calculation is created as a draft you can review and recalculate.
        </p>
        {!payDate ? (
          <p className="text-sm text-amber-800">This category has no pay cycle set up yet.</p>
        ) : (
          <ActionForm action={createRun} submitLabel="Create draft run" cancelHref="/payroll">
            <input type="hidden" name="category" value={category} />
            <input type="hidden" name="department_id" value={sp.dept ?? ''} />
            <div className="grid gap-4 sm:grid-cols-4">
              <TextField label="Pay date" name="pay_date" type="date" required defaultValue={payDate}
                hint="If you change it here, choose Update period above to refresh the voucher number." />
              <TextField label="Period start" name="period_start" type="date" required defaultValue={periodStart} />
              <TextField label="Period end" name="period_end" type="date" required defaultValue={periodEnd}
                hint="Starters and leavers inside the period are paid by days worked." />
              {aboveMax && !admin ? (
                <div className="text-sm">
                  <p className="mb-1 text-slate-700">Salary Voucher number</p>
                  <p className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
                    Works out as {voucher!.number}, above {max}. An administrator must set it by hand. The run can be created; it cannot be submitted until then.
                  </p>
                </div>
              ) : (
                <SelectField label="Salary Voucher number" name="salary_voucher" defaultValue={aboveMax ? '' : String(voucher?.number ?? '')}
                  placeholder={aboveMax ? 'Choose...' : undefined}
                  options={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                  hint={aboveMax
                    ? `Works out as ${voucher!.number}, above ${max}. Set it by hand.`
                    : `Worked out from the pay date${voucher && !voucher.onCycle ? ' (the pay date is off the usual cycle, so check it)' : ''}. Change it if needed.`} />
              )}
            </div>
            {voucher && !voucher.onCycle && <p className="mt-2"><Chip tone="amber">Off cycle</Chip> <span className="text-sm text-slate-600">This pay date is not one of the usual pay dates.</span></p>}
          </ActionForm>
        )}
      </Card>
    </StaffOnly>
  );
}
