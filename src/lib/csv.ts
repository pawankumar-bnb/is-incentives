import Papa from 'papaparse';

export type Row = Record<string, string>;

/** "Emp Email " → "empemail", "Audit Unqualified %" → "auditunqualified" */
export const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Column names a Metabase question may use for each field. Headers are compared
 * after normKey, so case, spaces and punctuation never matter.
 */
export const ALIASES = {
  month: ['month', 'incentivemonth', 'period', 'monthyear', 'yearmonth'],
  empId: ['empid', 'employeeid', 'empcode', 'employeecode', 'isempid', 'agentid', 'userid', 'id'],
  name: ['empname', 'employeename', 'name', 'isname', 'agentname', 'teammembers', 'teammember'],
  email: ['empemail', 'email', 'employeeemail', 'isemail', 'agentemail', 'emailid', 'mail'],
  city: ['iscity', 'city', 'region', 'location'],
  managerName: ['managername', 'manager', 'reportingmanager', 'tlname'],
  managerEmail: ['manageremail', 'reportingmanageremail', 'tlemail'],
  managerId: ['manageremployeeid', 'manageremplid', 'managerempid', 'managerid', 'reportingmanagerid'],
  segment: ['segment', 'isteam', 'type', 'istype', 'leadquality', 'bucket', 'hqlq', 'team'],
  date: ['date', 'meetingdate', 'day', 'visitdate', 'activitydate', 'createdat', 'meetingday'],
  meetings: ['meetings', 'meetingcount', 'meetingsdone', 'totalmeetings', 'noofmeetings', 'count'],
  totalTarget: ['totaltarget', 'monthlytarget', 'target', 'meetingtarget', 'mtdtarget'],
  totalAchieved: ['totalachieved', 'monthlyachieved', 'achieved', 'meetingsachieved', 'mtdachieved', 'actual'],
  ecTarget: ['ectarget', 'ecvisittarget', 'officevisittarget'],
  ecAchieved: ['ecachieved', 'ecvisitsachieved', 'ecactual', 'officevisitsachieved'],
  bonus: ['bonusincentive', 'bonus', 'contestbonus', 'spotbonus', 'bonusamount'],
  arrears: ['arrears', 'arrear', 'arrearsamount', 'previousarrears'],
  adhoc: ['adhocincentive', 'adhocincentives', 'adhocamount', 'adhoc'],
  managerIncentive: ['managerincentive', 'managerbonus', 'managerincentiveamount'],
  weekStart: ['weekstart', 'weekstartdate', 'week', 'weekof', 'weekbeginning'],
  weekEnd: ['weekend', 'weekenddate', 'weekending'],
  weeklyTarget: ['weeklytarget', 'weektarget', 'target'],
  weeklyAchieved: ['weeklyachieved', 'weekachieved', 'achieved', 'actual'],
  ecVisits: ['ecvisits', 'visits', 'officevisits', 'ecvisit', 'visitcount', 'count'],
} as const;

export type Field = keyof typeof ALIASES;

export interface Table {
  rows: Row[]; // keys are normKey'd headers
  headers: string[]; // original headers
  raw: string[][]; // every row as cells, header row included
}

export function parseCsv(text: string): Table {
  const res = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: false });
  const raw = (res.data as string[][]).filter((r) => Array.isArray(r));
  const headers = raw[0] ?? [];
  const keys = headers.map(normKey);
  const rows: Row[] = [];
  for (const cells of raw.slice(1)) {
    if (!cells.some((c) => String(c ?? '').trim() !== '')) continue;
    const row: Row = {};
    keys.forEach((k, i) => {
      if (k && !(k in row)) row[k] = String(cells[i] ?? '').trim();
    });
    rows.push(row);
  }
  return { rows, headers, raw };
}

/** First alias of `field` that exists as a column in `row`. */
export function get(row: Row, field: Field): string {
  for (const a of ALIASES[field]) {
    if (a in row && row[a] !== '') return row[a];
  }
  return '';
}

export function hasColumn(t: Table, field: Field): boolean {
  const keys = new Set(t.headers.map(normKey));
  return ALIASES[field].some((a) => keys.has(a));
}

/** "1,234", "₹500", "45%", "0.45" stays 0.45. Empty → null. */
export function num(v: string | undefined | null): number | null {
  if (v == null) return null;
  const s = String(v).replace(/[₹,%\s]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Percent that might arrive as 0.08 or 8 or "8%": always returns 0–100 scale. */
export function pct(v: string | undefined | null): number | null {
  const n = num(v);
  if (n == null) return null;
  if (String(v).includes('%')) return n;
  return n > 0 && n < 1 ? n * 100 : n;
}

export const emptyTable = (): Table => ({ rows: [], headers: [], raw: [] });
