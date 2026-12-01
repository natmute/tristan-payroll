// Pure helpers for run entry (step 2 of a payroll run). No database code, so they are unit-tested (runEntry.test.ts).
import { OFFLOADING_KEY, OVERTIME_KEY, type EmployeeInput, type PayLine, type PayrollSettings } from '@tristan/payroll-engine';

/**
 * What a payslip row stores as `inputs`: the engine input plus what was entered for this run.
 * editedEarnings: earnings typed for this run that differ from the employee's standing amount. They survive Recalculate.
 * hoursWorked: hours for the period. Information only while overtimeMode = 'fixed'.
 */
export type StoredInputs = EmployeeInput & { editedEarnings?: string[]; hoursWorked?: number | null };

/**
 * The earnings for a run: the employee's standing amounts, except those edited for this run, which keep the run's value.
 * Used when a draft is recalculated, so a per-run edit is not lost but a changed standing amount still flows through.
 */
export function keepEditedEarnings(standing: PayLine[], previous: StoredInputs | undefined): { earnings: PayLine[]; edited: string[] } {
  const edited = (previous?.editedEarnings ?? []).filter((k) => standing.some((s) => s.key === k));
  const earnings = standing.map((s) => {
    if (!edited.includes(s.key)) return { ...s };
    const prev = previous!.earnings.find((e) => e.key === s.key);
    return { ...s, amount: prev ? prev.amount : s.amount };
  });
  return { earnings, edited };
}

/** Earnings typed on the entry screen, compared with the standing amounts. Keys not typed keep the current amount. */
export function applyEnteredEarnings(current: PayLine[], standing: PayLine[], entered: Record<string, number>): { earnings: PayLine[]; edited: string[] } {
  const earnings = current.map((e) => (e.key in entered ? { ...e, amount: entered[e.key] } : { ...e }));
  const edited = earnings
    .filter((e) => e.amount !== (standing.find((s) => s.key === e.key)?.amount ?? 0))
    .map((e) => e.key);
  return { earnings, edited };
}

/**
 * Earnings the engine works out from hours, so they are not typed as amounts: Overtime when overtimeMode = 'hours',
 * Offloading when offloadingMode = 'hours' (client, 1 Dec 2026).
 */
export function hoursPaidEarnings(settings: Pick<PayrollSettings, 'overtimeMode' | 'offloadingMode'>): string[] {
  return [
    ...(settings.overtimeMode === 'hours' ? [OVERTIME_KEY] : []),
    ...(settings.offloadingMode === 'hours' ? [OFFLOADING_KEY] : []),
  ];
}

/** Hours for this run: a locked employee always uses their set hours; an unlocked one keeps what was entered for the run. */
export function hoursForRun(locked: boolean, setHours: number | null, previous: StoredInputs | undefined): number | null {
  if (locked) return setHours;
  return previous?.hoursWorked ?? null;
}

export const MAX_HOURS_PER_PERIOD = 744; // 31 days x 24 hours: a typing-mistake guard, not a payroll rule

/** Hours such as "160", "37.5" or "37.25". Blank means not entered (null). Returns a message on a bad value. */
/** What an hours box keeps as it is typed: digits and one decimal point, at most 2 decimals. */
export function cleanNumber(raw: string): string {
  const digitsAndDots = raw.replace(/[^\d.]/g, '');
  const [whole, ...rest] = digitsAndDots.split('.');
  return rest.length === 0 ? whole : `${whole}.${rest.join('').slice(0, 2)}`;
}

export function parseHours(raw: string, max = MAX_HOURS_PER_PERIOD): { value: number | null } | { error: string } {
  const t = raw.trim();
  if (t === '') return { value: null };
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return { error: 'must be a number such as 160 or 37.5' };
  const n = Number(t);
  if (n > max) return { error: `${n} hours in one pay period is too many. Check for a typing mistake` };
  return { value: n };
}
