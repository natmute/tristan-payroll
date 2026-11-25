// Date helpers. Dates are plain "YYYY-MM-DD" strings, calculated in UTC (Tristan da Cunha is on GMT).

export const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function toIso(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export const addDays = (iso: string, days: number): string => toIso(toUtc(iso) + days * DAY_MS);

/** Whole days from `fromIso` to `toIso` (negative when `toIso` is earlier). */
export const daysBetween = (fromIso: string, toIsoDate: string): number => Math.round((toUtc(toIsoDate) - toUtc(fromIso)) / DAY_MS);

/** Checks a yearly start date written as "MM-DD" (e.g. "12-01" for 1 December). 29 February is not allowed. */
export function parseMonthDay(monthDay: string): { month: number; day: number } {
  const m = /^(\d{2})-(\d{2})$/.exec(monthDay);
  const month = m ? Number(m[1]) : 0;
  const day = m ? Number(m[2]) : 0;
  const daysInMonth = month >= 1 && month <= 12 ? new Date(Date.UTC(2001, month, 0)).getUTCDate() : 0;
  if (!m || day < 1 || day > daysInMonth) throw new Error(`"${monthDay}" is not a valid yearly start date (MM-DD).`);
  return { month, day };
}

/** A yearly cycle (leave year, voucher year) that starts each year on `startMonthDay` ("MM-DD"). */
export interface YearRange {
  start: string;
  end: string;
}

/** The yearly cycle that contains `date`. */
export function yearContaining(date: string, startMonthDay: string): YearRange {
  parseMonthDay(startMonthDay);
  const y = Number(date.slice(0, 4));
  const start = date >= `${y}-${startMonthDay}` ? `${y}-${startMonthDay}` : `${y - 1}-${startMonthDay}`;
  return { start, end: addDays(`${Number(start.slice(0, 4)) + 1}-${startMonthDay}`, -1) };
}

/** The yearly cycle after `year`. */
export const nextYear = (year: YearRange): YearRange => yearContaining(addDays(year.end, 1), year.start.slice(5));
