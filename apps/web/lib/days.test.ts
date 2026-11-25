import { describe, it, expect } from 'vitest';
import { parseDays } from './days';

describe('parseDays', () => {
  it('accepts whole and half days', () => {
    expect(parseDays('3')).toEqual({ value: 3 });
    expect(parseDays(' 2.5 ')).toEqual({ value: 2.5 });
    expect(parseDays('0.5')).toEqual({ value: 0.5 });
    expect(parseDays('10.0')).toEqual({ value: 10 });
  });
  it('refuses other fractions, text, negatives and blanks', () => {
    for (const bad of ['2.3', '1.25', 'abc', '-1', '', '1,5']) expect(parseDays(bad)).toHaveProperty('error');
  });
  it('zero only where allowed (Leave in Lieu can be cleared to 0)', () => {
    expect(parseDays('0')).toHaveProperty('error');
    expect(parseDays('0', { allowZero: true })).toEqual({ value: 0 });
  });
  it('has a typing-mistake ceiling', () => {
    expect(parseDays('400')).toHaveProperty('error');
    expect(parseDays('40', { max: 30 })).toHaveProperty('error');
  });
});
