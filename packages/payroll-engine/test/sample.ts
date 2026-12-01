// The anonymised Telecommunications sample sheet (pay date 16 Nov 2026) from CLAUDE.md, as engine inputs.
// Amounts typed in pounds for readability and converted to pence. The sheet's "Allow" column (£49.74) is the
// Call-out Allowance (client, 1 Dec 2026: "The rate of 49.74 is normally a call out allowance").
import { parsePounds, type EmployeeInput, type PayLine } from '../src';

export const p = parsePounds;

export interface SheetRow {
  salary: string;
  allow: string;
  exempt?: boolean;
  /** Recurring deductions: [key, label, amount]. Transfers commission is added by the engine. */
  deductions: [string, string, string][];
  /** The sheet's statutory columns and net, for checking. */
  pension: string; dfund: string; cserv: string; tax: string; medtax: string; net: string;
}

export const SHEET: SheetRow[] = [
  { salary: '333.96', allow: '0.00', exempt: true, pension: '25.05', dfund: '0.00', cserv: '0.00', tax: '0.00', medtax: '0.00', net: '278.31',
    deductions: [['posb', 'POSB', '10.00'], ['transfers', 'Transfers', '20.00']] },
  { salary: '271.86', allow: '49.74', pension: '24.12', dfund: '2.00', cserv: '9.65', tax: '41.81', medtax: '12.86', net: '141.16',
    deductions: [['posb', 'POSB', '40.00'], ['freight', 'Freight Charges', '50.00']] },
  { salary: '843.18', allow: '49.74', pension: '66.97', dfund: '2.00', cserv: '26.79', tax: '116.08', medtax: '35.72', net: '554.20',
    deductions: [['electricity', 'Electricity', '68.16'], ['prescription', 'Prescription', '5.00'], ['internet', 'Internet Charges', '18.00']] },
  { salary: '454.02', allow: '49.74', pension: '37.78', dfund: '2.00', cserv: '15.11', tax: '65.49', medtax: '20.15', net: '131.15',
    deductions: [['prescription', 'Prescription', '20.00'], ['posb', 'POSB', '153.78'], ['stores', 'Stores', '40.00'],
      ['transfers', 'Transfers', '10.00'], ['internet', 'Internet Charges', '8.00']] },
  { salary: '547.58', allow: '49.74', pension: '44.80', dfund: '2.00', cserv: '17.92', tax: '77.65', medtax: '23.89', net: '104.56',
    deductions: [['prescription', 'Prescription', '5.00'], ['posb', 'POSB', '110.00'], ['stores', 'Stores', '30.00'],
      ['transfers', 'Transfers', '50.00'], ['agriculture', 'Agriculture', '30.00'], ['freight', 'Freight Charges', '100.00']] },
  { salary: '454.02', allow: '49.74', pension: '37.78', dfund: '2.00', cserv: '15.11', tax: '65.49', medtax: '20.15', net: '285.23',
    deductions: [['prescription', 'Prescription', '5.00'], ['posb', 'POSB', '50.00'], ['island_store', 'Island Store', '15.00'], ['internet', 'Internet Charges', '8.00']] },
  { salary: '249.78', allow: '49.74', pension: '22.46', dfund: '2.00', cserv: '8.99', tax: '38.94', medtax: '11.98', net: '135.91',
    deductions: [['electricity', 'Electricity', '14.24'], ['prescription', 'Prescription', '5.00'], ['posb', 'POSB', '50.00'], ['island_store', 'Island Store', '10.00']] },
];

/** The five earnings. Only Salary and Call-out appear on the sample sheet. */
export const earnings = (salary: number, callOut = 0, overtime = 0, offloading = 0, responsibility = 0): PayLine[] => [
  { key: 'salary', label: 'Salary', amount: salary },
  { key: 'overtime', label: 'Overtime Allowance', amount: overtime },
  { key: 'offloading', label: 'Offloading Allowance', amount: offloading },
  { key: 'responsibility', label: 'Responsibility Allowance', amount: responsibility },
  { key: 'call_out', label: 'Call-out Allowance', amount: callOut },
];

export const toInput = (r: SheetRow): EmployeeInput => ({
  category: 'government',
  earnings: earnings(p(r.salary), p(r.allow)),
  exemptFromTaxCommunityMedical: !!r.exempt,
  recurringDeductions: r.deductions.map(([key, label, amt]) => ({ key, label, amount: p(amt) })),
});
