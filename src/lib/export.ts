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

/** Added before the total only when someone has an ad hoc amount, so the sheet otherwise keeps its 15 columns. */
export const ADHOC_COLUMN = 'Ad Hoc Incentives';

export interface ExportRow {
  result: Result;
  cells: string[];
  amounts: (number | null)[]; // one per amount column; null = "-"
  total: number;
}

export interface ExportSheet {
  headers: string[];
  amountColumns: string[];
  rows: ExportRow[];
  sums: number[];
  grand: number;
  totalRow: string[];
}

export interface RowOptions {
  adhoc?: boolean;
  /** Show slab money that is only waiting for targets, as if it were unlocked. */
  beforeTargets?: boolean;
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-US')}`;
const money = (n: number | null) => (n == null ? '-' : rupees(n));
export const totalText = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Paid as a manager only: as in the Nov sheet, their own meetings and target are not shown. */
const managerOnly = (r: Result) => r.leadsTeam || (r.isManager && !r.hasISData);

export function buildExportRow(r: Result, { adhoc = false, beforeTargets = false }: RowOptions = {}): ExportRow {
  const actsAsIS = !managerOnly(r) && r.hasISData;
  // "-" means not paid / not applicable; "₹0" means paid but nothing earned.
  const early = beforeTargets && r.eligibility.state === 'pending';
  const slab = (earned: number, potential: number) => (!actsAsIS ? null : r.eligibility.state === 'met' ? earned : early ? potential : null);
  const amounts: (number | null)[] = [
    slab(r.dailyEarned, r.dailyPotential),
    slab(r.weeklyAmount, r.weeklyPotential),
    slab(r.monthlyAmount, r.monthlyPotential),
    slab(r.ecAmount, r.ecPotential),
    r.bonus ? r.bonus : actsAsIS ? 0 : null,
    r.manager ? r.manager.amount : null,
    r.arrears ? r.arrears : null,
    ...(adhoc ? [r.adhoc ? r.adhoc : null] : []),
  ];
  const total = r.total + (early ? r.atStake : 0);
  const type = managerOnly(r) ? '-' : r.segmentLabel || (r.hasISData ? `${r.segment} (assumed)` : '-');
  const cells = [
    r.person.empId,
    r.person.city || '-',
    r.person.name,
    r.person.email,
    r.totalPct == null || managerOnly(r) ? '-' : `${r.totalPct.toFixed(2)}%`,
    actsAsIS ? 'IS' : '-',
    type,
    ...amounts.map(money),
    totalText(total),
  ];
  return { result: r, cells, amounts, total };
}

export function buildExport(results: Result[], { onlyPaid = false, beforeTargets = false } = {}): ExportSheet {
  const adhoc = results.some((r) => r.adhoc !== 0);
  const amountColumns: string[] = [...AMOUNT_COLUMNS, ...(adhoc ? [ADHOC_COLUMN] : [])];
  const headers = [...EXPORT_HEADERS.slice(0, 7), ...amountColumns, EXPORT_HEADERS[14]];
  // Like the final sheet: IS first (roster order), manager-only rows at the bottom.
  const rows = [...results]
    .sort((a, b) => Number(managerOnly(a)) - Number(managerOnly(b)))
    .map((r) => buildExportRow(r, { adhoc, beforeTargets }))
    .filter((x) => !onlyPaid || x.total > 0);
  const sums = amountColumns.map((_, i) => rows.reduce((s, x) => s + (x.amounts[i] ?? 0), 0));
  const grand = rows.reduce((s, x) => s + x.total, 0);
  const totalRow = ['Grand Total Amount', '', '', '', '', '', '', ...sums.map(rupees), totalText(grand)];
  return { headers, amountColumns, rows, sums, grand, totalRow };
}

export function exportFileName(ym: Ym, { live, sample, beforeTargets = false }: { live: boolean; sample: boolean; beforeTargets?: boolean }) {
  const y = ym.slice(0, 4);
  const short = monthLabel(ym).slice(0, 3);
  return `${sample ? 'SAMPLE - ' : ''}IS Rolling Incentives ${short}' ${y.slice(2)} - Final Amount Sheet${live ? ' (MTD)' : ''}${beforeTargets ? ' (before targets)' : ''}.csv`;
}

export function toCsv({ headers, rows, totalRow }: ExportSheet): string {
  const blank = headers.map(() => '');
  return Papa.unparse([headers, ...rows.map((r) => r.cells), blank, totalRow], { newline: '\n' });
}

export function toTsv({ headers, rows, totalRow }: ExportSheet): string {
  return [headers, ...rows.map((r) => r.cells), [], totalRow].map((r) => r.join('\t')).join('\n');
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
