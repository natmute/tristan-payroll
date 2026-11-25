// Which lines a payslip shows, and in what order. Pure (no database), so it is unit-tested (payslipLines.test.ts).
// Change request of 24 Nov 2026: every earning and deduction at £0.00 is hidden, statutory lines included.
// Totals always show. Employer pension appears only when it is not zero.
import type { PayslipResult } from '@tristan/payroll-engine';

export type PayslipLine = {
  key: string;
  label: string;
  amount: number;
};

/** Names and display order come from Lists & Codes; the engine's stored label is the fallback. */
export type LineNames = {
  earningName: (key: string, fallback: string) => string;
  deductionName: (key: string, fallback: string) => string;
  earningOrder: (key: string) => number;
  deductionOrder: (key: string) => number;
};

export type PayslipLines = {
  earnings: PayslipLine[];
  /** Total earnings. Always shown. */
  total: number;
  deductions: PayslipLine[];
  /** Always shown. */
  totalDeductions: number;
  /** Always shown. */
  net: number;
  /** null when zero: the "employer contribution" line is then left off. */
  employerPension: number | null;
  /** Deductions that did not fit in net pay and are taken next run. */
  carriedForward: PayslipLine[];
};

/** Sorts by display order; lines with the same order keep the engine's order (so Commission stays after Transfers). */
function ordered<T extends { key: string }>(items: T[], order: (key: string) => number): T[] {
  return items.map((item, i) => ({ item, i }))
    .sort((a, b) => order(a.item.key) - order(b.item.key) || a.i - b.i)
    .map(({ item }) => item);
}

export function payslipLines(r: PayslipResult, names: LineNames): PayslipLines {
  return {
    earnings: ordered(r.earnings.filter((e) => e.amount !== 0), names.earningOrder)
      .map((e) => ({ key: e.key, label: names.earningName(e.key, e.label), amount: e.amount })),
    total: r.totalPay,
    deductions: ordered(r.deductions.filter((d) => d.amount !== 0), names.deductionOrder)
      .map((d) => ({ key: d.key, label: names.deductionName(d.key, d.label), amount: d.amount })),
    totalDeductions: r.totalDeductions,
    net: r.netPay,
    employerPension: r.employerPension !== 0 ? r.employerPension : null,
    carriedForward: r.carriedForward.filter((c) => c.amount !== 0)
      .map((c) => ({ key: c.key, label: names.deductionName(c.key, c.key), amount: c.amount })),
  };
}
