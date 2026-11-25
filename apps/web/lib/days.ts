// Leave days typed on a form: whole or half days only. Pure, so it is unit-tested (days.test.ts).
// TODO(client): are half days allowed? Accepted for now (the database stores one decimal place).

export const MAX_DAYS_PER_ENTRY = 366;

/** "3", "2.5" or "0.5". Returns the number, or a message to show. `allowZero` is for balances such as Leave in Lieu. */
export function parseDays(raw: string, opts: { allowZero?: boolean; max?: number } = {}): { value: number } | { error: string } {
  const t = raw.trim();
  if (!/^\d{1,3}(\.[05])?$/.test(t)) return { error: 'must be whole or half days, for example 3 or 2.5' };
  const n = Number(t);
  if (n === 0 && !opts.allowZero) return { error: 'must be more than zero' };
  const max = opts.max ?? MAX_DAYS_PER_ENTRY;
  if (n > max) return { error: `cannot be more than ${max} days` };
  return { value: n };
}
