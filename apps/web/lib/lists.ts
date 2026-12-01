// Lists & Codes (change request section 11): the reference lists the administrator manages. One definition per list
// drives the screens, the validation and the audit log, so a new field is added in one place.
// Pure (no database), so the validation is unit-tested in lists.test.ts. Nothing here hard-codes list contents:
// the rows themselves are seed data in the database.

export const LIST_SLUGS = [
  'departments', 'deduction-types', 'earning-types', 'pay-grades', 'leave-tiers', 'leave-reasons', 'public-holidays',
] as const;
export type ListSlug = (typeof LIST_SLUGS)[number];

export type Field = {
  name: string;
  label: string;
  /** 'ref': another row of a list (its id), chosen from a dropdown filled from `ref`. 'date': YYYY-MM-DD. */
  kind: 'text' | 'int' | 'bool' | 'select' | 'letter' | 'ref' | 'date';
  required?: boolean;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
  /** For 'ref': the table the id points at and the column shown in the dropdown. */
  ref?: { table: string; label: string };
  hint?: string;
  /** Shown in the list table. */
  column?: boolean;
  /** Left blank when adding: the next free display order is used. */
  autoOrder?: boolean;
};

export type ListDef = {
  slug: ListSlug;
  table: string;
  title: string;
  singular: string;
  intro: string;
  fields: Field[];
  /** Database columns to order by. */
  order: string[];
  /** How a row is named on screen and in the audit log. */
  label: (row: Row) => string;
  /** Extra columns read with each row (shown but not edited here). */
  readOnly?: string[];
  /** Set on every new row (for example, a new deduction type is always a recurring one). */
  createDefaults?: Row;
  /** What "in use" counts for this list, shown in the Used by column. None: nothing points at its rows. */
  usage?: { table: string; column: string; label: string };
  /** Checks across fields, after each field is read. Returns a message, or null when the row is fine. */
  check?: (row: Row) => string | null;
  /** What deactivating means for this list. */
  deactivateHint: string;
};

export type Row = Record<string, unknown>;

const NAME: Field = { name: 'name', label: 'Name', kind: 'text', required: true, column: true };
const CODE: Field = { name: 'code', label: 'Code', kind: 'text', column: true, hint: 'Accounting code. Codes need not be unique.' };
const ORDER: Field = {
  name: 'display_order', label: 'Display order', kind: 'int', min: 1, max: 100000, column: true, autoOrder: true,
  hint: 'Lower numbers come first. Leave blank when adding to put it last.',
};

export const KIND_LABELS: Record<string, string> = {
  auto: 'Calculated by the system',
  recurring: 'Recurring (picked per employee)',
  auto_and_recurring: 'Calculated, or recurring per employee',
};
export const DEPARTMENT_CODES: { value: string; label: string }[] = [
  { value: 'salary_code', label: 'Department salary code' },
  { value: 'overtime_code', label: 'Department overtime code' },
];
export const COUNTS_AGAINST: { value: string; label: string }[] = [
  { value: 'annual', label: 'Annual leave balance' },
  { value: 'sick', label: 'Sick leave balance' },
  { value: 'none', label: 'No balance' },
];

export const LISTS: Record<ListSlug, ListDef> = {
  departments: {
    slug: 'departments', table: 'departments', title: 'Departments', singular: 'department',
    intro: 'Numbered as the client numbers them. Gaps are kept (19 to 27 are unused); a new department takes any free number.',
    fields: [
      { name: 'number', label: 'Number', kind: 'int', required: true, min: 1, max: 9999, column: true, hint: 'Any free number. Gaps are fine.' },
      NAME,
      // Client, 1 Dec 2026: 6003-N Government salaries, 6004-N overtime; 6800-1 Cleaners, 6000-13 Technical Cooperation
      // (Expatriate and Contractor) and 6000-15 Expat Child Safeguarding are kept as the "other salary code".
      { name: 'salary_code', label: 'Salary code', kind: 'text', column: true, hint: 'Government salaries, for example 6003-12. Responsibility Allowance uses it too.' },
      { name: 'overtime_code', label: 'Overtime code', kind: 'text', column: true, hint: 'For example 6004-12.' },
      { name: 'second_code', label: 'Other salary code', kind: 'text',
        hint: 'Optional. For example 6800-1 Cleaners, 6000-13 Technical Cooperation (Expatriate and Contractor), 6000-15 Expat Child Safeguarding.' },
      { name: 'employer_pension_code', label: 'Employer pension code', kind: 'text', column: true },
      { name: 'normal_hours_per_period', label: 'Normal hours per 4 weeks', kind: 'int', min: 1, max: 744, column: true,
        hint: 'For the overtime hourly rate (salary / normal hours). An employee\'s own working hours, such as a cleaner\'s, come first. Blank: the setting in Tax & Deduction Settings.' },
      // TODO(client): does the pension exemption cover the employee share too? Employee pension is still deducted.
      { name: 'employer_pension_exempt', label: 'Exempt from employer pension', kind: 'bool', column: true,
        hint: 'Only the employer\'s share is not paid. Employee pension is still deducted.' },
    ],
    order: ['number'],
    label: (r) => `${r.number} - ${r.name}`,
    usage: { table: 'employees', column: 'department_id', label: 'Employees' },
    deactivateHint: 'An inactive department is no longer offered for new employees or runs. Its employees stay in it, and its totals stay in past runs.',
  },
  'deduction-types': {
    slug: 'deduction-types', table: 'deduction_types', title: 'Deduction types and codes', singular: 'deduction type',
    intro: 'Choosing a deduction for an employee fills in its code. Only an administrator changes a code here, and every change is in the audit log.',
    fields: [NAME, CODE, ORDER],
    readOnly: ['kind', 'engine_key'],
    order: ['display_order', 'name'],
    label: (r) => String(r.name),
    createDefaults: { kind: 'recurring' },
    usage: { table: 'recurring_deductions', column: 'deduction_type_id', label: 'Employee deductions' },
    deactivateHint: 'An inactive deduction type is no longer offered when adding a deduction to an employee. Deductions already set up carry on until they are stopped on the employee.',
  },
  'earning-types': {
    slug: 'earning-types', table: 'earning_types', title: 'Earning types and codes', singular: 'earning type',
    intro: 'The earnings paid to employees. Salary and Responsibility post to the department\'s salary code, Overtime to its overtime code.',
    fields: [
      NAME,
      // TODO(client): the Call-out Allowance code.
      CODE,
      { name: 'department_code', label: 'Code from the department', kind: 'select', column: true, options: DEPARTMENT_CODES,
        hint: 'When set, the line posts to that code of each employee\'s department and the Code above is not used.' },
      ORDER,
    ],
    readOnly: ['engine_key'],
    order: ['display_order', 'name'],
    label: (r) => String(r.name),
    usage: { table: 'employee_earnings', column: 'earning_type_id', label: 'Employees with an amount' },
    deactivateHint: 'An inactive earning type is left out of every new payroll run. So it can only be deactivated once no employee has a standing amount for it.',
  },
  'pay-grades': {
    slug: 'pay-grades', table: 'pay_grades', title: 'Pay grades', singular: 'pay grade',
    // TODO(client): is there a salary scale per pay grade? Grades are labels only for now.
    intro: 'Levels A1 to E11 in bands A to E. The code is the band letter and the level. A grade is a label only and does not set the salary.',
    fields: [
      { name: 'band', label: 'Band', kind: 'letter', required: true, column: true, hint: 'One letter, for example A.' },
      { name: 'level', label: 'Level', kind: 'int', required: true, min: 1, max: 99, column: true },
    ],
    readOnly: ['code'],
    order: ['band', 'level'],
    label: (r) => String(r.code ?? `${r.band}${r.level}`),
    usage: { table: 'employees', column: 'pay_grade_id', label: 'Employees' },
    deactivateHint: 'An inactive grade is no longer offered for employees. Employees on it keep it.',
  },
  'leave-tiers': {
    slug: 'leave-tiers', table: 'leave_tiers', title: 'Leave tiers', singular: 'leave tier',
    // Client, 1 Dec 2026: New Recruit moves to Standard after 5 years; deputies and assistants get 25 days like HODs.
    intro: 'Annual leave days per year, chosen for each employee. A tier can move up automatically after some years of service.',
    fields: [
      NAME,
      { name: 'annual_days', label: 'Annual leave days', kind: 'int', required: true, min: 0, max: 366, column: true },
      { name: 'promote_after_years', label: 'Moves up after (years of service)', kind: 'int', min: 1, max: 60, column: true,
        hint: 'Optional. For example 5: New Recruit becomes Standard after 5 years.' },
      { name: 'promote_to_tier_id', label: 'Moves up to', kind: 'ref', ref: { table: 'leave_tiers', label: 'name' }, column: true,
        hint: 'The tier whose days apply from the leave year in which the years are completed.' },
      ORDER,
    ],
    order: ['display_order', 'name'],
    label: (r) => `${r.name} (${r.annual_days} days)`,
    check: (r) => {
      if ((r.promote_after_years == null) !== (r.promote_to_tier_id == null)) {
        return 'To move a tier up, give both the years of service and the tier it moves up to (or neither).';
      }
      return null;
    },
    usage: { table: 'employees', column: 'leave_tier_id', label: 'Employees' },
    deactivateHint: 'An inactive tier is no longer offered for employees. Employees on it keep it and its days.',
  },
  'leave-reasons': {
    slug: 'leave-reasons', table: 'leave_reasons', title: 'Leave reasons', singular: 'leave reason',
    intro: 'The reasons offered when recording leave taken, and the balance each one comes off.',
    fields: [
      NAME,
      { name: 'code', label: 'Code', kind: 'text', column: true,
        hint: 'Optional. Annual and sick leave have no code: they fall under the department\'s salary code.' },
      { name: 'counts_against', label: 'Comes off', kind: 'select', required: true, options: COUNTS_AGAINST, column: true },
      ORDER,
    ],
    order: ['display_order', 'name'],
    label: (r) => String(r.name),
    usage: { table: 'leave_taken', column: 'leave_reason_id', label: 'Leave entries' },
    deactivateHint: 'An inactive reason is no longer offered when recording leave. Leave already recorded keeps it.',
  },
  'public-holidays': {
    slug: 'public-holidays', table: 'public_holidays', title: 'Public holidays', singular: 'public holiday',
    // TODO(client): the island's own list of public holidays. Three placeholders are seeded.
    intro: 'Left out of working days when a starter or leaver is paid for part of a period. Overtime on these days is entered as public holiday hours.',
    fields: [
      { name: 'holiday_date', label: 'Date', kind: 'date', required: true, column: true, hint: 'Written YYYY-MM-DD, for example 2026-12-25.' },
      NAME,
    ],
    order: ['holiday_date'],
    label: (r) => `${r.name}, ${r.holiday_date}`,
    deactivateHint: 'An inactive holiday counts as a working day again in runs set up or recalculated from now on. Finalised runs do not change.',
  },
};

export const isListSlug = (s: string): s is ListSlug => (LIST_SLUGS as readonly string[]).includes(s);

export class ListError extends Error {}

/**
 * Reads and checks the editable fields of a list from a form. Returns the row to save. A blank display order when
 * adding is left out (the caller fills in the next free one). Throws a ListError with a message for the user.
 */
export function readRow(def: ListDef, get: (name: string) => string, has: (name: string) => boolean, creating: boolean): Row {
  const row: Row = {};
  for (const f of def.fields) {
    const raw = get(f.name).trim();
    if (f.kind === 'bool') { row[f.name] = has(f.name); continue; }
    if (!raw) {
      if (f.required) throw new ListError(`${f.label} is required.`);
      if (f.autoOrder && creating) continue;
      if (f.kind === 'int' && f.autoOrder) throw new ListError(`${f.label} must be a whole number.`);
      row[f.name] = null;
      continue;
    }
    if (raw.length > 200) throw new ListError(`${f.label} is too long.`);
    if (f.kind === 'int') {
      if (!/^\d{1,6}$/.test(raw)) throw new ListError(`${f.label} must be a whole number.`);
      const n = Number(raw);
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
        throw new ListError(`${f.label} must be between ${f.min} and ${f.max}.`);
      }
      row[f.name] = n;
    } else if (f.kind === 'letter') {
      if (!/^[A-Za-z]$/.test(raw)) throw new ListError(`${f.label} must be one letter, for example A.`);
      row[f.name] = raw.toUpperCase();
    } else if (f.kind === 'select') {
      if (!f.options?.some((o) => o.value === raw)) throw new ListError(`Choose an option for "${f.label}" from the list.`);
      row[f.name] = raw;
    } else if (f.kind === 'ref') {
      // The database checks the row exists (foreign key).
      if (!/^[0-9a-f-]{36}$/i.test(raw)) throw new ListError(`Choose an option for "${f.label}" from the list.`);
      row[f.name] = raw;
    } else if (f.kind === 'date') {
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
      const valid = d && new Date(Date.UTC(+d[1], +d[2] - 1, +d[3])).toISOString().slice(0, 10) === raw;
      if (!valid) throw new ListError(`${f.label} must be a date written YYYY-MM-DD, for example 2026-12-25.`);
      row[f.name] = raw;
    } else {
      row[f.name] = raw;
    }
  }
  const problem = def.check?.(row);
  if (problem) throw new ListError(problem);
  return creating ? { ...row, ...(def.createDefaults ?? {}) } : row;
}

/** The reason every change needs, for the audit log. */
export function readReason(raw: string): string {
  const reason = raw.trim();
  if (reason.length < 3) throw new ListError('Give a reason for the change. It goes in the audit log.');
  if (reason.length > 500) throw new ListError('Keep the reason under 500 characters.');
  return reason;
}

/**
 * Why a row cannot be deactivated, or null when it can. Deduction types the engine calculates (tax, pension and so on)
 * are switched on and off in Tax & Deduction Settings, so deactivating them here would do nothing and mislead.
 * An earning type with standing amounts would silently stop being paid, so those amounts must go first.
 */
export function cannotDeactivate(def: ListDef, row: Row, inUse: number): string | null {
  if (def.slug === 'deduction-types' && row.engine_key && (row.kind === 'auto' || row.kind === 'auto_and_recurring')) {
    return 'The payroll engine calculates this deduction. Switch it on or off, or change its rate, in Tax & Deduction Settings.';
  }
  if (def.slug === 'earning-types' && inUse > 0) {
    return `${inUse} employee(s) have a standing amount for this earning. Set those amounts to £0.00 first, or it would stop being paid without anyone noticing.`;
  }
  return null;
}

/** Whether to offer Delete: never for rows the engine relies on or rows in use. The database refuses the rest. */
export const mayOfferDelete = (row: Row, inUse: number) => !row.engine_key && inUse === 0;

/** A value as shown in the table and the audit log. `refOptions` names the rows a 'ref' field points at. */
export function showValue(f: Field, v: unknown, refOptions: RefOptions = {}): string {
  if (f.kind === 'bool') return v ? 'Yes' : 'No';
  if (v === null || v === undefined || v === '') return '-';
  if (f.kind === 'select') return f.options?.find((o) => o.value === v)?.label ?? String(v);
  if (f.kind === 'ref') return refOptions[f.name]?.find((o) => o.value === v)?.label ?? String(v);
  return String(v);
}

/** The dropdown choices of each 'ref' field, by field name. */
export type RefOptions = Record<string, { value: string; label: string }[]>;
