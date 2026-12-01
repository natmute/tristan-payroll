import 'server-only';
import { db } from './supabase';

// Reference lists (departments, earning and deduction types, grades, leave tiers). They are data the administrator
// manages, so screens always read them from here and never hard-code names, codes or order.

export type Department = {
  id: string; number: number; name: string; salary_code: string | null; second_code: string | null;
  overtime_code: string | null; employer_pension_code: string | null; employer_pension_exempt: boolean;
  /** Normal hours per pay period, for the overtime hourly rate. Null: the category setting. */
  normal_hours_per_period: number | string | null; active: boolean;
};
export type EarningType = {
  id: string; engine_key: string | null; name: string; code: string | null;
  /** The line posts to this code of the employee's department instead of `code`. */
  department_code: 'salary_code' | 'overtime_code' | null; display_order: number; active: boolean;
};
export type DeductionKind = 'auto' | 'recurring' | 'auto_and_recurring';
export type DeductionType = {
  id: string; engine_key: string | null; name: string; code: string | null; kind: DeductionKind; display_order: number; active: boolean;
};
export type PayGrade = { id: string; band: string; level: number; code: string; active: boolean };
export type LeaveTier = {
  id: string; name: string; annual_days: number; display_order: number; active: boolean;
  /** Moves up to promote_to_tier_id after this many years of service (New Recruit to Standard after 5). */
  promote_after_years: number | null; promote_to_tier_id: string | null;
};

/** The key a payslip line carries: the engine key when the type has one, otherwise the type's id. */
export const typeKey = (t: { id: string; engine_key: string | null }) => t.engine_key ?? t.id;

/** Deduction types an employee can be given: recurring kinds only (auto ones are calculated by the engine). */
export const isPickable = (t: DeductionType) => t.active && (t.kind === 'recurring' || t.kind === 'auto_and_recurring');

export const gradeLabel = (g: { code: string; band: string }) => `${g.code} (band ${g.band})`;
export const tierLabel = (t: { name: string; annual_days: number }) => `${t.name} (${t.annual_days} days)`;

export async function loadReference() {
  const supabase = db();
  const [departments, earningTypes, deductionTypes, grades, tiers] = await Promise.all([
    supabase.from('departments').select('*').order('number').returns<Department[]>(),
    supabase.from('earning_types').select('*').order('display_order').returns<EarningType[]>(),
    supabase.from('deduction_types').select('*').order('display_order').returns<DeductionType[]>(),
    supabase.from('pay_grades').select('id, band, level, code, active').order('band').order('level').returns<PayGrade[]>(),
    supabase.from('leave_tiers').select('*').order('display_order').returns<LeaveTier[]>(),
  ]);
  const failed = departments.error ?? earningTypes.error ?? deductionTypes.error ?? grades.error ?? tiers.error;
  if (failed) throw new Error(failed.message);
  const deductions = deductionTypes.data ?? [];
  const earnings = earningTypes.data ?? [];
  return {
    departments: departments.data ?? [],
    earningTypes: earnings,
    deductionTypes: deductions,
    grades: grades.data ?? [],
    tiers: tiers.data ?? [],
    /** Display order of a payslip line by its key; unknown keys go last. */
    deductionOrder: (key: string) => deductions.find((t) => typeKey(t) === key)?.display_order ?? 100_000,
    earningOrder: (key: string) => earnings.find((t) => typeKey(t) === key)?.display_order ?? 100_000,
    /** The accounting code for a line key, if any. */
    deductionCode: (key: string) => deductions.find((t) => typeKey(t) === key)?.code ?? null,
  };
}
export type Reference = Awaited<ReturnType<typeof loadReference>>;
