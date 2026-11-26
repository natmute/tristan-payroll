import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { defaultSettings, withDefaults } from '@tristan/payroll-engine';

// The first settings version in supabase/seed.sql must be exactly the engine's defaults, in the current shape: no
// retired settings (payslipShowAllLines, deductionsApplyToOvertime, the old automatic leave rule), Heating Gas £40.
const seed = fs.readFileSync(path.resolve(__dirname, '../../../supabase/seed.sql'), 'utf8');
const m = /select date '2020-01-01', 'Initial settings', 'Setup', '([\s\S]*?)'::jsonb/.exec(seed);

describe('seeded settings', () => {
  it('are found in seed.sql', () => {
    expect(m).not.toBeNull();
  });

  const seeded = JSON.parse(m![1]);

  it('equal the engine defaults exactly', () => {
    expect(seeded).toEqual(defaultSettings);
  });

  it('need no conversion when read', () => {
    expect(withDefaults(seeded)).toEqual(seeded);
  });

  it('carry no retired setting', () => {
    const text = m![1];
    for (const retired of ['payslipShowAllLines', 'deductionsApplyToOvertime', 'annualDaysLongService', 'annualDaysSenior', 'expat_contractor']) {
      expect(text).not.toContain(retired);
    }
  });
});
