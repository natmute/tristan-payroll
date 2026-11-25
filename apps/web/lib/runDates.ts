import { payDatesAround, type PayCycle } from '@tristan/payroll-engine';
import { addDays } from './format';

/**
 * The pay dates offered when setting up a run, and the default pay date and period. Shared by the New payroll run
 * screen and the totals check (scripts/check-totals.ts), so both build runs the same way.
 * The default pay date is the latest one that has already arrived, otherwise the next one.
 * TODO(client): how does the pay period relate to the pay date? Assumed: the period ends on the pay date and starts
 * the day after the previous pay date. Both dates can be edited when setting up a run.
 */
export function suggestedRunDates(cycle: PayCycle, today: string, payDate?: string) {
  const dates = payDatesAround(cycle, today, 3, 1);
  const chosen = payDate ?? [...dates].reverse().find((d) => d <= today) ?? dates[0] ?? '';
  const previous = chosen ? (payDatesAround(cycle, chosen, 1, 0)[0] ?? null) : null;
  const periodStart = previous && previous !== chosen ? addDays(previous, 1) : chosen ? addDays(chosen, -27) : '';
  return { dates, payDate: chosen, periodStart, periodEnd: chosen };
}
