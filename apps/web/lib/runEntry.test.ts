import { describe, it, expect } from 'vitest';
import { applyEnteredEarnings, cleanNumber, hoursForRun, hoursPaidEarnings, keepEditedEarnings, parseHours, type StoredInputs } from './runEntry';

const standing = [
  { key: 'salary', label: 'Salary', amount: 27186 },
  { key: 'overtime', label: 'Overtime Allowance', amount: 0 },
  { key: 'offloading', label: 'Offloading Allowance', amount: 0 },
  { key: 'responsibility', label: 'Responsibility Allowance', amount: 4974 },
];
const inputs = (earnings: typeof standing, edited: string[] = [], hoursWorked: number | null = null): StoredInputs => ({
  category: 'government', earnings, exemptFromTaxCommunityMedical: false, recurringDeductions: [], editedEarnings: edited, hoursWorked,
});

describe('applyEnteredEarnings (run entry screen)', () => {
  it('marks only amounts that differ from the standing amount as edited for this run', () => {
    const { earnings, edited } = applyEnteredEarnings(standing, standing, { salary: 27186, overtime: 2500, offloading: 0, responsibility: 4974 });
    expect(edited).toEqual(['overtime']);
    expect(earnings.find((e) => e.key === 'overtime')!.amount).toBe(2500);
  });
  it('typing the standing amount back clears the mark', () => {
    const current = standing.map((e) => (e.key === 'overtime' ? { ...e, amount: 2500 } : e));
    expect(applyEnteredEarnings(current, standing, { overtime: 0 }).edited).toEqual([]);
  });
  it('keys not on the form keep their current amount', () => {
    const current = standing.map((e) => (e.key === 'offloading' ? { ...e, amount: 3000 } : e));
    const { earnings, edited } = applyEnteredEarnings(current, standing, { overtime: 0 });
    expect(earnings.find((e) => e.key === 'offloading')!.amount).toBe(3000);
    expect(edited).toEqual(['offloading']);
  });
});

describe('keepEditedEarnings (Recalculate)', () => {
  it('a per-run edit survives, and a changed standing amount still flows through', () => {
    const previous = inputs(standing.map((e) => (e.key === 'overtime' ? { ...e, amount: 2500 } : e)), ['overtime']);
    const newStanding = standing.map((e) => (e.key === 'salary' ? { ...e, amount: 30000 } : e)); // pay rise since the run was made
    const { earnings, edited } = keepEditedEarnings(newStanding, previous);
    expect(earnings.map((e) => e.amount)).toEqual([30000, 2500, 0, 4974]);
    expect(edited).toEqual(['overtime']);
  });
  it('a new employee in the run gets the standing amounts', () => {
    expect(keepEditedEarnings(standing, undefined)).toEqual({ earnings: standing, edited: [] });
  });
  it('an edit for an earning type that is no longer active is dropped', () => {
    const previous = inputs([...standing, { key: 'old', label: 'Old', amount: 100 }], ['old']);
    expect(keepEditedEarnings(standing, previous).edited).toEqual([]);
  });
});

describe('hours', () => {
  it('locked: always the hours on the employee record, whatever was entered', () => {
    expect(hoursForRun(true, 160, inputs(standing, [], 120))).toBe(160);
  });
  it('unlocked: what was entered for this run; blank on a new run', () => {
    expect(hoursForRun(false, 160, inputs(standing, [], 120))).toBe(120);
    expect(hoursForRun(false, 160, undefined)).toBeNull();
  });
  it('parses hours and rejects typing mistakes', () => {
    expect(parseHours('37.5')).toEqual({ value: 37.5 });
    expect(parseHours(' ')).toEqual({ value: null });
    expect(parseHours('abc')).toHaveProperty('error');
    expect(parseHours('1600')).toHaveProperty('error');
    expect(parseHours('12', 10)).toHaveProperty('error');
  });
});

describe('cleanNumber (hours boxes, as typed)', () => {
  it('keeps digits and one decimal point with up to 2 decimals', () => {
    expect(cleanNumber('37.5')).toBe('37.5');
    expect(cleanNumber('16a0')).toBe('160');
    expect(cleanNumber('abc')).toBe('');
    expect(cleanNumber('-12')).toBe('12');
    expect(cleanNumber('1.2.3')).toBe('1.23');
    expect(cleanNumber('7.555')).toBe('7.55');
  });
});

describe('hoursPaidEarnings (earnings worked out from hours)', () => {
  it('Overtime and Offloading from hours (client, 1 Dec 2026); typed amounts in fixed mode', () => {
    expect(hoursPaidEarnings({ overtimeMode: 'hours', offloadingMode: 'hours' })).toEqual(['overtime', 'offloading']);
    expect(hoursPaidEarnings({ overtimeMode: 'fixed', offloadingMode: 'hours' })).toEqual(['offloading']);
    expect(hoursPaidEarnings({ overtimeMode: 'fixed', offloadingMode: 'fixed' })).toEqual([]);
  });
});
