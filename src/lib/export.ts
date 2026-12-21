// Builds the month's "Final Amount Sheet": one row per person, in the same
// columns and number style as the IS Rolling Incentives final sheet.

import Papa from 'papaparse';
import { monthLabel, type Ym } from './dates';
import type { Result } from './engine';

export const EXPORT_HEADERS = [
  'EMP Code', 'City', 'Team Members', 'Mail', 'MTD TVA', 'Designation', 'Type',
  'Daily Incentives', 'Weekly Incentives', 'Monthly Incentives', 'EC / Office Incentives',
  'Bonus Incentive', 'Manager Incentive', 'Arrears', 'Total Incentives',
] as const;

/** Columns that hold rupee amounts (summed in the grand-total row). */
export const AMOUNT_COLUMNS = EXPORT_HEADERS.slice(7, 14);

export interface ExportRow {
  result: Result;
  cells: string[];
  amounts: (number | null)[]; // one per AMOUNT_COLUMNS entry; null = "-"
  total: number;
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-US')}`;
const money = (n: number | null) => (n == null ? '-' : rupees(n));
export const totalText = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildExportRow(r: Result): ExportRow {
  const actsAsIS = !r.isManager || r.hasISData;
  // "-" means not paid / not applicable; "₹0" means paid but nothing earned.
  const slabsPaid = actsAsIS && r.hasISData && r.eligibility.state === 'met';
  const slab = (earned: number) => (slabsPaid ? earned : null);
  const amounts: (number | null)[] = [
    slab(r.dailyEarned),
    slab(r.weeklyAmount),
    slab(r.monthlyAmount),
    slab(r.ecAmount),
    r.bonus ? r.bonus : actsAsIS && r.hasISData ? 0 : null,
    r.manager ? r.manager.amount : null,
    r.arrears ? r.arrears : null,
  ];
  const managerOnly = r.isManager && !r.hasISData;
  const type = managerOnly ? '-' : r.segmentLabel || (r.hasISData ? `${r.segment} (assumed)` : '-');
  const cells = [
    r.person.empId,
    r.person.city || '-',
    r.person.name,
    r.person.email,
    r.totalPct == null ? '-' : `${r.totalPct.toFixed(2)}%`,
    r.hasISData ? 'IS' : '-',
    type,
    ...amounts.map(money),
    totalText(r.total),
  ];
  return { result: r, cells, amounts, total: r.total };
}

export function buildExport(results: Result[], { onlyPaid = false } = {}) {
  // Like the final sheet: IS first (roster order), manager-only rows at the bottom.
  const managerOnly = (r: Result) => (r.isManager && !r.hasISData ? 1 : 0);
  const rows = [...results]
    .sort((a, b) => managerOnly(a) - managerOnly(b))
    .map(buildExportRow)
    .filter((x) => !onlyPaid || x.total > 0);
  const sums = AMOUNT_COLUMNS.map((_, i) => rows.reduce((s, x) => s + (x.amounts[i] ?? 0), 0));
  const grand = rows.reduce((s, x) => s + x.total, 0);
  const totalRow = ['Grand Total Amount', '', '', '', '', '', '', ...sums.map(rupees), totalText(grand)];
  return { rows, sums, grand, totalRow };
}

export function exportFileName(ym: Ym, { live, sample }: { live: boolean; sample: boolean }) {
  const y = ym.slice(0, 4);
  const short = monthLabel(ym).slice(0, 3);
  return `${sample ? 'SAMPLE - ' : ''}IS Rolling Incentives ${short}' ${y.slice(2)} - Final Amount Sheet${live ? ' (MTD)' : ''}.csv`;
}

export function toCsv(rows: ExportRow[], totalRow: string[]): string {
  const blank = EXPORT_HEADERS.map(() => '');
  return Papa.unparse([[...EXPORT_HEADERS], ...rows.map((r) => r.cells), blank, totalRow], { newline: '\n' });
}

export function toTsv(rows: ExportRow[], totalRow: string[]): string {
  return [[...EXPORT_HEADERS], ...rows.map((r) => r.cells), [], totalRow].map((r) => r.join('\t')).join('\n');
}

export function downloadCsv(csv: string, fileName: string) {
  // The BOM makes Excel read ₹ correctly; Google Sheets ignores it.
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
