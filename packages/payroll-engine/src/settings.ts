export type Category = 'government' | 'expatriate' | 'contractor';
export const CATEGORIES: readonly Category[] = ['government', 'expatriate', 'contractor'];

/** A percentage-of-pay line (rate in basis points). `code` is the deduction type's engine key. */
export interface PercentRule {
  code: string;
  label: string;
  bps: number;
  enabled: boolean;
  /** Skipped for employees flagged exemptFromTaxCommunityMedical. */
  exemptable: boolean;
  /** Employer matching rate in bps (pension only). Not deducted from the employee. */
  employerBps?: number;
}

/** A flat amount per pay period (pence). */
export interface FlatRule {
  code: string;
  label: string;
  amount: number;
  enabled: boolean;
  exemptable: boolean;
}

/**
 * How the default Salary Voucher number is worked out for a category.
 * cycle: pay dates repeat every `cycleLengthDays` from `anchorPayDate`; the number is the pay date's position in its voucher year.
 * month: the month's position in the voucher year (Dec = 1 to Nov = 12 with a 1 December start).
 */
export type VoucherRule =
  | { basis: 'cycle'; anchorPayDate: string; cycleLengthDays: number }
  | { basis: 'month' };

export interface CategoryRules {
  percent: PercentRule[];
  flat: FlatRule[];
  /**
   * Normal hours in one pay period, for the overtime hourly rate when overtimeMode = 'hours'. Used only when neither
   * the employee (working hours per period) nor their department (normal hours) has a figure of its own.
   */
  standardHoursPerPeriod: number;
  voucher: VoucherRule;
}

/**
 * A grand total on the dashboards: the categories it adds up, its name and its salary code.
 * Client, 1 Dec 2026: Government Salaries (6003) and Technical Cooperation Salaries (6000: Expatriate and Contractor).
 */
export interface TotalsGroup {
  label: string;
  code: string;
  categories: Category[];
}

export interface PayrollSettings {
  /** One rule set per category, so Expatriate and Contractor can differ later. */
  categories: Record<Category, CategoryRules>;
  /**
   * 'hours' (client, 1 Dec 2026): overtime pay = hours x hourly rate x multiplier, replacing the typed amount.
   * Hourly rate = the full-period salary / the normal hours (employee, else department, else standardHoursPerPeriod).
   * 'fixed': the Overtime Allowance is a typed amount; hours are for information only.
   * TODO(client): is the hourly rate the period salary / normal hours? Do monthly staff get overtime, on what hours?
   */
  overtimeMode: 'fixed' | 'hours';
  overtime: {
    weekdayAndSaturdayBps: number; // 15000 = 1.5x
    sundayAndHolidayBps: number; // 20000 = 2x
  };
  /**
   * 'hours' (client, 1 Dec 2026): Offloading pay = the run's offloading hours x offloadingHourlyRate, replacing the
   * typed amount. 'fixed': the Offloading Allowance is a typed amount.
   * TODO(client): are offloading hours typed in for each run? Is the rate the same for everyone?
   */
  offloadingMode: 'fixed' | 'hours';
  /** Pence per offloading hour. Client, 1 Dec 2026: £3.41. */
  offloadingHourlyRate: number;
  /**
   * Starters and leavers. Client, 1 Dec 2026: working days, leaving out weekends and public holidays
   * (the public holidays are a list in Lists & Codes).
   */
  proRataBasis: 'calendar_days' | 'working_days';
  /**
   * Earnings (by engine key) scaled by days worked for starters and leavers. The others are typed per run.
   * TODO(client): which earnings are pro-rated? The fixed ones (Salary, Responsibility, Call-out) are.
   */
  proRataEarningKeys: string[];
  /**
   * On: tax, pension, community service and medical tax are calculated on all earnings (client, 1 Dec 2026).
   * Off: only on the earnings in percentBaseEarningKeys.
   * Staff past retirement age pay pension only: that is the employee's exemptFromTaxCommunityMedical tick.
   */
  deductionsApplyToAllEarnings: boolean;
  /** Used when deductionsApplyToAllEarnings is off. Default: Salary and the fixed allowances. */
  percentBaseEarningKeys: string[];
  /**
   * TODO(client): is the 3% transfer commission a fixed rule? Seen in the sample sheet.
   * Added as its own Commission line after a Transfers deduction. 0 = no commission.
   */
  transferCommissionBps: number;
  /**
   * A payroll run flags employees whose net pay moved by more than this, compared with the previous run.
   * 1000 = 10%. TODO(client): confirm the threshold the CFO wants.
   */
  netChangeWarningBps: number;
  leave: LeaveSettings;
  /**
   * The month the tax year starts, 1 to 12. The client's tax year runs December to November, so 12.
   * Year-to-date totals on payslips restart from this month. The pay date decides which tax year a payslip is in.
   * Client, 1 Dec 2026: year-to-date totals are wanted on payslips.
   * TODO(client): confirm the pay date (not the work period) decides the tax year.
   */
  taxYearStartMonth: number;
  /** The dashboards' grand totals, in order. Each category belongs to exactly one group. */
  totalsGroups: TotalsGroup[];
  salaryVoucher: {
    /**
     * The voucher year starts on this day each year ("MM-DD"). Default 1 December, the tax year.
     * TODO(client): the sample sheet shows S/V 9 on 16 Nov 2026, which fits a 6 April start ("04-06"), not December.
     */
    yearStart: string;
    /**
     * Highest voucher number, per category. A computed number above it must be set by hand by an administrator.
     * Government is paid every 4 weeks (13 a year); Expatriate and Contractor monthly (12 a year), decided 27 Nov 2026.
     */
    max: Record<Category, number>;
  };
}

export interface LeaveSettings {
  /** Sick leave per leave year. Resets each year, never carried forward. */
  sickDays: number;
  /** The leave year starts on this day each year ("MM-DD"). Client, 1 Dec 2026: 1 April to 31 March. */
  yearStart: string;
  /** Most annual leave days carried into a new leave year. null = no cap. Client, 1 Dec 2026: 120. */
  carryForwardCapDays: number | null;
  /**
   * On: someone who starts during a leave year gets that year's annual leave in proportion to the days left,
   * rounded to the nearest half day. Off: the full tier entitlement. TODO(client): which?
   */
  proRataFirstYear: boolean;
}

// Expatriate and Contractor start with the same rules. They are separate so they can differ later.
// TODO(client): do Expatriate and Contractor differ in any other way?
const monthlyRules = (): CategoryRules => ({
  // TODO(client): monthly hours assumed 4.33 weeks x 40. Only used for overtime when the employee and department have none.
  standardHoursPerPeriod: 173,
  percent: [
    // Client, 1 Dec 2026: Expatriate and Contractor staff do not pay pension. Kept, switched off.
    { code: 'pension', label: 'Employee pension', bps: 750, enabled: false, exemptable: false, employerBps: 750 },
  ],
  flat: [
    // TODO(client): is the Community Development Fee the same as Community Service (4101-1)?
    { code: 'cdf', label: 'Community Development Fee', amount: 1250, enabled: true, exemptable: false },
    // Client, 1 Dec 2026: Heating Gas applies only to Expatriate and Contractor staff.
    { code: 'heating_gas', label: 'Heating Gas', amount: 4000, enabled: true, exemptable: false },
  ],
  // The month's position in the voucher year, 1 to 12 (salaryVoucher.max).
  voucher: { basis: 'month' },
});

// All of these are editable on the Settings page; none are hard-coded elsewhere.
export const defaultSettings: PayrollSettings = {
  categories: {
    government: {
      // 4 weeks x 40 hours. Only used for overtime when the employee and department have no normal hours.
      standardHoursPerPeriod: 160,
      percent: [
        { code: 'tax', label: 'Income tax', bps: 1300, enabled: true, exemptable: true },
        { code: 'pension', label: 'Employee pension', bps: 750, enabled: true, exemptable: false, employerBps: 750 },
        { code: 'community', label: 'Community service', bps: 300, enabled: true, exemptable: true },
        { code: 'medical', label: 'Medical tax', bps: 400, enabled: true, exemptable: true },
      ],
      flat: [
        // TODO(client): does the disaster fund apply to employees exempt from tax/community/medical?
        { code: 'disaster', label: 'Disaster fund', amount: 200, enabled: true, exemptable: true },
      ],
      // Pay dates every 28 days from the sample sheet's pay date (16 Nov 2026), as the change request gives.
      voucher: { basis: 'cycle', anchorPayDate: '2026-11-16', cycleLengthDays: 28 },
    },
    expatriate: monthlyRules(),
    contractor: monthlyRules(),
  },
  overtimeMode: 'hours',
  overtime: { weekdayAndSaturdayBps: 15000, sundayAndHolidayBps: 20000 },
  offloadingMode: 'hours',
  offloadingHourlyRate: 341,
  proRataBasis: 'working_days',
  proRataEarningKeys: ['salary', 'responsibility', 'call_out'],
  deductionsApplyToAllEarnings: true,
  percentBaseEarningKeys: ['salary', 'responsibility', 'call_out'],
  transferCommissionBps: 300,
  netChangeWarningBps: 1000,
  leave: { sickDays: 25, yearStart: '04-01', carryForwardCapDays: 120, proRataFirstYear: false },
  taxYearStartMonth: 12,
  totalsGroups: [
    { label: 'Government Salaries', code: '6003', categories: ['government'] },
    { label: 'Technical Cooperation Salaries', code: '6000', categories: ['expatriate', 'contractor'] },
  ],
  salaryVoucher: { yearStart: '12-01', max: { government: 13, expatriate: 12, contractor: 12 } },
};

/** Before 27 Nov 2026 the voucher maximum was one number for every category: it stays for Government, monthly staff get 12. */
function voucherWithDefaults(saved: { yearStart?: string; max?: number | Partial<Record<Category, number>> } | undefined): PayrollSettings['salaryVoucher'] {
  const max = { ...defaultSettings.salaryVoucher.max };
  if (typeof saved?.max === 'number') max.government = saved.max;
  else if (saved?.max) Object.assign(max, saved.max);
  return { yearStart: saved?.yearStart ?? defaultSettings.salaryVoucher.yearStart, max };
}

/**
 * Older saved settings may lack newer fields or use older names. Fill the gaps from the defaults,
 * map renamed settings, and drop retired ones (the old 'expat_contractor' category, payslipShowAllLines).
 */
export function withDefaults(saved: Partial<PayrollSettings>): PayrollSettings {
  const {
    payslipShowAllLines: _retired, deductionsApplyToOvertime: oldApplyToOvertime,
    categories: savedCategories, leave: savedLeave, salaryVoucher: savedVoucher, ...rest
  } = saved as Record<string, unknown> & Partial<PayrollSettings>;

  const categories = {} as Record<Category, CategoryRules>;
  for (const c of CATEGORIES) categories[c] = { ...defaultSettings.categories[c], ...(savedCategories?.[c] ?? {}) };

  const leave: LeaveSettings = { ...defaultSettings.leave };
  for (const k of Object.keys(leave) as (keyof LeaveSettings)[]) {
    if (savedLeave && savedLeave[k] !== undefined) (leave as unknown as Record<string, unknown>)[k] = savedLeave[k];
  }

  const merged: PayrollSettings = {
    ...defaultSettings,
    ...(rest as Partial<PayrollSettings>),
    categories,
    leave,
    salaryVoucher: voucherWithDefaults(savedVoucher),
  };
  // Added 1 Dec 2026. Settings saved before then paid Offloading as a typed amount, so they keep doing so.
  if (saved.offloadingMode === undefined) merged.offloadingMode = 'fixed';
  // Renamed on 24 Nov 2026: deductionsApplyToOvertime became deductionsApplyToAllEarnings.
  if (saved.deductionsApplyToAllEarnings === undefined && typeof oldApplyToOvertime === 'boolean') {
    merged.deductionsApplyToAllEarnings = oldApplyToOvertime;
  }
  return merged;
}
