import { describe, it, expect } from 'vitest';
import { LISTS, LIST_SLUGS, ListError, cannotDeactivate, isListSlug, mayOfferDelete, readReason, readRow, showValue } from './lists';

/** A form as the server action sees it. */
const form = (values: Record<string, string>) => ({
  get: (n: string) => values[n] ?? '',
  has: (n: string) => n in values,
});
const read = (slug: keyof typeof LISTS, values: Record<string, string>, creating = true) => {
  const f = form(values);
  return readRow(LISTS[slug], f.get, f.has, creating);
};

describe('list definitions', () => {
  it('cover the six lists of change request section 11, and public holidays (client, 1 Dec 2026)', () => {
    expect(LIST_SLUGS).toEqual(['departments', 'deduction-types', 'earning-types', 'pay-grades', 'leave-tiers', 'leave-reasons', 'public-holidays']);
    expect(isListSlug('pay-grades')).toBe(true);
    expect(isListSlug('credit-purchases')).toBe(false);
  });

  it('every list can be added to and renamed; every list except public holidays has a usage count', () => {
    for (const slug of LIST_SLUGS) {
      expect(LISTS[slug].fields.length).toBeGreaterThan(0);
      if (slug === 'public-holidays') expect(LISTS[slug].usage).toBeUndefined();
      else expect(LISTS[slug].usage?.column).toMatch(/_id$/);
    }
  });
});

describe('readRow', () => {
  it('reads a department, with the number checked and the exemption a tick box', () => {
    expect(read('departments', { number: '32', name: 'Harbour', salary_code: '6003-32', employer_pension_exempt: 'on' })).toEqual({
      number: 32, name: 'Harbour', salary_code: '6003-32', overtime_code: null, second_code: null, employer_pension_code: null,
      employer_pension_exempt: true, normal_hours_per_period: null,
    });
    expect(read('departments', { number: '32', name: 'Harbour', normal_hours_per_period: '138' }).normal_hours_per_period).toBe(138);
    expect(() => read('departments', { number: '32', name: 'Harbour', normal_hours_per_period: '0' })).toThrow('between 1 and 744');
    expect(() => read('departments', { number: '0', name: 'X' })).toThrow('Number must be between 1 and 9999.');
    expect(() => read('departments', { number: '12a', name: 'X' })).toThrow('Number must be a whole number.');
    expect(() => read('departments', { number: '32' })).toThrow('Name is required.');
  });

  it('a new deduction type is always recurring, and a blank display order is left for the next free one', () => {
    expect(read('deduction-types', { name: 'Harbour Dues', code: '4999-1' })).toEqual({ name: 'Harbour Dues', code: '4999-1', kind: 'recurring' });
  });

  it('an edit cannot change the kind, and needs a display order', () => {
    expect(read('deduction-types', { name: 'POSB', code: '2503-19', display_order: '100', kind: 'auto' }, false))
      .toEqual({ name: 'POSB', code: '2503-19', display_order: 100 });
    expect(() => read('deduction-types', { name: 'POSB', code: '' }, false)).toThrow('Display order must be a whole number.');
  });

  it('a blank code is stored as empty (codes are optional and need not be unique)', () => {
    expect(read('leave-reasons', { name: 'Compassionate', code: '', counts_against: 'none' }))
      .toEqual({ name: 'Compassionate', code: null, counts_against: 'none' });
  });

  it('pay grade band is one letter, upper-cased', () => {
    expect(read('pay-grades', { band: 'f', level: '1' })).toEqual({ band: 'F', level: 1 });
    expect(() => read('pay-grades', { band: 'AB', level: '1' })).toThrow('Band must be one letter');
  });

  it('leave tier days are 0 to 366; a leave reason must come off a known balance', () => {
    expect(() => read('leave-tiers', { name: 'Long', annual_days: '400' })).toThrow('Annual leave days must be between 0 and 366.');
    expect(() => read('leave-reasons', { name: 'X', counts_against: 'bank' })).toThrow('Choose an option for "Comes off" from the list.');
  });

  it('a leave tier moves up only with both the years and the tier it moves to', () => {
    const standard = '00000000-0000-4000-8000-000000000abc';
    expect(read('leave-tiers', { name: 'New Recruit', annual_days: '15', promote_after_years: '5', promote_to_tier_id: standard }))
      .toEqual({ name: 'New Recruit', annual_days: 15, promote_after_years: 5, promote_to_tier_id: standard });
    expect(read('leave-tiers', { name: 'HOD', annual_days: '25' })).toMatchObject({ promote_after_years: null, promote_to_tier_id: null });
    expect(() => read('leave-tiers', { name: 'X', annual_days: '15', promote_after_years: '5' })).toThrow('both the years');
    expect(() => read('leave-tiers', { name: 'X', annual_days: '15', promote_to_tier_id: 'Standard' })).toThrow('Choose an option');
  });

  it('an earning type can post to a department code', () => {
    expect(read('earning-types', { name: 'Overtime Allowance', department_code: 'overtime_code' }))
      .toEqual({ name: 'Overtime Allowance', code: null, department_code: 'overtime_code' });
    expect(read('earning-types', { name: 'Call-out Allowance' }).department_code).toBeNull();
    expect(() => read('earning-types', { name: 'X', department_code: 'pension' })).toThrow('Choose an option');
  });

  it('a public holiday needs a real date', () => {
    expect(read('public-holidays', { holiday_date: '2026-12-25', name: 'Christmas Day' })).toEqual({ holiday_date: '2026-12-25', name: 'Christmas Day' });
    expect(() => read('public-holidays', { holiday_date: '2026-02-30', name: 'X' })).toThrow('YYYY-MM-DD');
    expect(() => read('public-holidays', { holiday_date: '25/12/2026', name: 'X' })).toThrow('YYYY-MM-DD');
  });

  it('throws ListError, so the action can show the message', () => {
    expect(() => read('leave-tiers', { annual_days: '5' })).toThrow(ListError);
  });
});

describe('readReason', () => {
  it('requires a short reason for the audit log', () => {
    expect(readReason('  Paul asked for it ')).toBe('Paul asked for it');
    expect(() => readReason(' ')).toThrow('Give a reason');
    expect(() => readReason('x'.repeat(501))).toThrow('under 500');
  });
});

describe('deactivate and delete rules', () => {
  const ded = LISTS['deduction-types'];
  const earn = LISTS['earning-types'];

  it('deductions the engine calculates are switched off in Settings, not here', () => {
    expect(cannotDeactivate(ded, { engine_key: 'tax', kind: 'auto' }, 0)).toMatch(/Tax & Deduction Settings/);
    expect(cannotDeactivate(ded, { engine_key: 'heating_gas', kind: 'auto' }, 3)).toMatch(/Settings/);
    expect(cannotDeactivate(ded, { engine_key: 'transfers', kind: 'recurring' }, 4)).toBeNull();
    expect(cannotDeactivate(ded, { engine_key: null, kind: 'recurring' }, 9)).toBeNull();
  });

  it('an earning type with standing amounts cannot be deactivated', () => {
    expect(cannotDeactivate(earn, { engine_key: 'salary' }, 20)).toMatch(/20 employee\(s\)/);
    expect(cannotDeactivate(earn, { engine_key: 'offloading' }, 0)).toBeNull();
  });

  it('delete is only offered for rows nothing uses and the engine does not rely on', () => {
    expect(mayOfferDelete({ engine_key: null }, 0)).toBe(true);
    expect(mayOfferDelete({ engine_key: null }, 1)).toBe(false);
    expect(mayOfferDelete({ engine_key: 'salary' }, 0)).toBe(false);
  });
});

describe('showValue', () => {
  it('shows tick boxes, choices and blanks in words', () => {
    const exempt = LISTS.departments.fields.find((f) => f.name === 'employer_pension_exempt')!;
    const against = LISTS['leave-reasons'].fields.find((f) => f.name === 'counts_against')!;
    expect(showValue(exempt, true)).toBe('Yes');
    expect(showValue(against, 'sick')).toBe('Sick leave balance');
    expect(showValue(LISTS.departments.fields[2], null)).toBe('-');
  });
  it('shows the name of the row a ref field points at', () => {
    const to = LISTS['leave-tiers'].fields.find((f) => f.name === 'promote_to_tier_id')!;
    expect(showValue(to, 'id-1', { promote_to_tier_id: [{ value: 'id-1', label: 'Standard' }] })).toBe('Standard');
  });
});
