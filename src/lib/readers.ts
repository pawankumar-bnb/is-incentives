// Reads the CSVs people actually have: a tab exported from the "IS Rolling Incentives"
// workbook, with title rows, blank columns and repeated headers. Each reader keeps only
// what the maths needs. From the pipeline that is IS, date and counts: customer names,
// CRNs and OS names are dropped here and never stored.

import Papa from 'papaparse';
import { normKey, num } from './csv';
import { daysInMonth, monthIndex, parseDate, parseMonth, ymOf, type Ym, type Ymd } from './dates';
import type { Who } from './match';

export type UploadKind = 'pipeline' | 'adhoc' | 'bonus' | 'targets';
export type AmountInto = 'bonus' | 'adhoc' | 'manager' | 'arrears';

/** [person index, date, meetings, EC / office visits, meetings tagged Offline] */
export type DayEntry = [number, Ymd, number, number, number];
export interface TargetEntry { who: number; type: string; total: number | null; ec: number | null; weeks: (number | null)[] }
export interface AmountEntry { who: number; amount: number; into: AmountInto; month: Ym | null; note: string }

export interface Parsed {
  kind: UploadKind;
  people: Who[];
  days: DayEntry[];
  targets: TargetEntry[];
  amounts: AmountEntry[];
  /** Month named by the file itself; null means "use the month picked on the page". */
  month: Ym | null;
  rows: number;
  notes: string[];
}

export class ReadError extends Error {}

const clean = (v: unknown) => {
  const s = String(v ?? '').trim();
  return /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!)$/i.test(s) ? '' : s;
};

export function toCells(text: string): string[][] {
  if (/^PK\u0003\u0004/.test(text)) throw new ReadError('This is an Excel workbook. Open the tab you need and use File → Download → CSV, then upload that.');
  return (Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: false }).data as string[][]).map((r) => r.map(clean));
}

/** First of the top rows that looks like the header, since tabs often start with a title row. */
function findHeader(raw: string[][], ok: (keys: string[]) => boolean): number {
  for (let i = 0; i < Math.min(raw.length, 20); i++) if (ok(raw[i].map(normKey))) return i;
  return -1;
}

const NAME = ['is', 'isname', 'teammembers', 'teammember', 'empname', 'employeename', 'agentname', 'name'];
const EMAIL = ['mailid', 'mail', 'isemail', 'empemail', 'employeeemail', 'emailid', 'email'];
const EMP = ['empid', 'empcode', 'employeeid', 'employeecode'];

/** Columns for these headers, best header first; columns with no values at all are ignored. */
function columns(keys: string[], body: string[][], names: string[]): number[] {
  const out: number[] = [];
  for (const n of names) keys.forEach((k, i) => k === n && body.some((r) => r[i]) && out.push(i));
  return out;
}

class People {
  list: Who[] = [];
  private at = new Map<string, number>();
  private cols: { name: number[]; email: number[]; emp: number[] };
  constructor(keys: string[], body: string[][]) {
    this.cols = { name: columns(keys, body, NAME), email: columns(keys, body, EMAIL), emp: columns(keys, body, EMP) };
  }
  /** Slab tables often sit left of the people, with an "Amount" of their own: columns right of the names come first. */
  rightFirst(cols: number[]): number[] {
    const at = Math.min(...this.cols.name, ...this.cols.email, ...this.cols.emp);
    return [...cols.filter((i) => i > at), ...cols.filter((i) => i < at)];
  }
  get found() {
    return this.cols.name.length + this.cols.email.length + this.cols.emp.length > 0;
  }
  /** Index of this row's person, or -1 when the row names nobody. */
  of(r: string[]): number {
    const first = (c: number[]) => c.map((i) => r[i]).find(Boolean) ?? '';
    const label = first(this.cols.name);
    const email = first(this.cols.email).toLowerCase();
    const empId = first(this.cols.emp).replace(/\.0$/, '');
    if (!label && !email && !empId) return -1;
    if (/^(grand\s*)?total\b/i.test(label || empId)) return -1;
    const key = `${label.toLowerCase()}|${email}|${empId}`;
    let i = this.at.get(key);
    if (i == null) {
      i = this.list.push({ label: label || email || empId, ...(email && { email }), ...(empId && { empId }) }) - 1;
      this.at.set(key, i);
    }
    return i;
  }
}

/**
 * Reads a date column whose order (12/1 = 1 Dec or 12 Jan) is not known. The whole column
 * decides: an order that gives an impossible date is out, and otherwise the one that keeps
 * the file in the fewest months, nearest today, wins.
 */
export function dateReader(values: string[], today: Ymd): (v: string) => Ymd | null {
  const slash = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/;
  const read = (v: string, monthFirst: boolean): Ymd | null => {
    const m = v.match(slash);
    if (!m) return parseDate(v);
    const [mo, d] = monthFirst ? [Number(m[1]), Number(m[2])] : [Number(m[2]), Number(m[1])];
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const ym = `${y}-${String(mo).padStart(2, '0')}`;
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(ym)) return null;
    return `${ym}-${String(d).padStart(2, '0')}`;
  };
  const given = [...new Set(values.filter((v) => slash.test(v)))];
  const rate = (monthFirst: boolean) => {
    const got = given.map((v) => read(v, monthFirst));
    const months = new Set(got.filter(Boolean).map((d) => ymOf(d!)));
    const away = [...months].reduce((s, m) => s + Math.abs(monthIndex(m) - monthIndex(ymOf(today))), 0);
    return [got.filter((d) => !d).length, months.size, away];
  };
  const [dm, md] = [rate(false), rate(true)];
  const diff = dm.map((v, i) => md[i] - v).find((x) => x !== 0) ?? 0;
  return (v) => read(v, diff < 0);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const empty = (kind: UploadKind): Parsed => ({ kind, people: [], days: [], targets: [], amounts: [], month: null, rows: 0, notes: [] });

// ── 1. Pipeline sheet: one row per meeting ──

const EC = /exp(erience)?\s*cent|at\s+office|^ec$|bnb\s*office/i;

export function readPipeline(raw: string[][], today: Ymd): Parsed {
  const isDate = (k: string) => ['date', 'date1', 'metdate', 'meetingdate'].includes(k);
  const h = findHeader(raw, (k) => k.some(isDate) && [...NAME, ...EMAIL, ...EMP].some((n) => k.includes(n)));
  if (h < 0) throw new ReadError('No IS column and meeting date column found. Upload the pipeline tab, with its header row, as CSV.');
  const head = raw[h];
  const keys = head.map(normKey);
  const body = raw.slice(h + 1);
  const people = new People(keys, body);
  // The sheet has "Date" (when it was booked), "Date 1" (meeting time) and "date" (meeting day).
  // Only the meeting day counts.
  const dateCol = [
    ...head.flatMap((x, i) => (x === 'date' ? [i] : [])),
    ...columns(keys, body, ['metdate', 'meetingdate', 'date1', 'date']),
  ].find((i) => body.some((r) => r[i]));
  if (!people.found || dateCol == null) throw new ReadError('The IS or date column is empty in this file.');

  const readDate = dateReader(body.map((r) => r[dateCol] ?? ''), today);
  const typeCols = columns(keys, body, ['meetingtype', 'bnbofficevc']);
  const [status] = columns(keys, body, ['status', 'meetingstatus']);
  const [tag] = columns(keys, body, ['tagging', 'channeltag']);
  const [count] = columns(keys, body, ['meetingcount', 'meetings']);
  const [visits] = columns(keys, body, ['ecvisits']);
  const [quality] = columns(keys, body, ['qualifiedornot']).filter((i) => body.some((r) => /^unqualified$/i.test(r[i])));

  const out = empty('pipeline');
  const byDay = new Map<string, DayEntry>();
  let noName = 0, noDate = 0, notDone = 0, unqualified = 0;
  for (const r of body) {
    if (!r.some(Boolean)) continue;
    const who = people.of(r);
    if (who < 0) {
      if (r[dateCol]) noName++;
      continue;
    }
    const date = readDate(r[dateCol] ?? '');
    if (!date) {
      noDate++;
      continue;
    }
    // "Completed Not Marked" counts, as it does in the Nov workbook.
    if (status != null && r[status] && !/^completed/i.test(r[status])) {
      notDone++;
      continue;
    }
    const n = count == null ? 1 : num(r[count]) ?? 0;
    const ec = visits != null ? num(r[visits]) ?? 0 : typeCols.some((c) => EC.test(r[c] ?? '')) ? n : 0;
    if (quality != null && /^unqualified$/i.test(r[quality])) unqualified++;
    const e = byDay.get(`${who}|${date}`) ?? [who, date, 0, 0, 0];
    e[2] += n;
    e[3] += ec;
    if (tag != null && /^offline$/i.test(r[tag])) e[4] += n;
    byDay.set(`${who}|${date}`, e);
    out.rows++;
  }
  if (!out.rows) throw new ReadError('No completed meetings with an IS name and a date were found in this file.');
  out.people = people.list;
  out.days = [...byDay.values()];
  const offline = out.days.reduce((s, d) => s + d[4], 0);
  if (unqualified) out.notes.push(`${plural(unqualified, 'meeting is', 'meetings are')} marked Unqualified and still counted, as the Nov workbook has no such filter.`);
  if (offline) out.notes.push(`${plural(offline, 'meeting is', 'meetings are')} tagged Offline: left out of the monthly total, kept in daily and weekly counts, as in the Nov workbook.`);
  if (notDone) out.notes.push(`${plural(notDone, 'row')} skipped: status is not completed.`);
  if (noDate) out.notes.push(`${plural(noDate, 'row')} skipped: no readable meeting date.`);
  if (noName) out.notes.push(`${plural(noName, 'row')} skipped: no IS name.`);
  return out;
}

// ── 2 & 3. Ad hoc and bonus: one row per person with an amount ──

const AMOUNT: Record<'bonus' | 'adhoc', string[]> = {
  bonus: ['finalamount', 'bonusincentive', 'bonusamount', 'bonus', 'amount', 'incentiveamount', 'incentive', 'totalincentive'],
  adhoc: ['adhocincentive', 'adhocincentives', 'adhocamount', 'adhoc', 'finalamount', 'amount', 'incentiveamount', 'incentive', 'totalincentive'],
};

export function readAmounts(raw: string[][], kind: 'bonus' | 'adhoc', today: Ymd): Parsed {
  // An ad hoc file may also use the final sheet's own columns.
  const own: [string, AmountInto][] = kind === 'adhoc' ? [['managerincentive', 'manager'], ['arrears', 'arrears']] : [];
  const amountKeys = [...AMOUNT[kind], ...own.map(([k]) => k)];
  const h = findHeader(raw, (k) => amountKeys.some((n) => k.includes(n)) && [...NAME, ...EMAIL, ...EMP].some((n) => k.includes(n)));
  if (h < 0) throw new ReadError('No name (or email / Emp ID) column with an Amount column next to it was found.');
  const keys = raw[h].map(normKey);
  const body = raw.slice(h + 1);
  const people = new People(keys, body);
  const [main] = people.rightFirst(columns(keys, body, AMOUNT[kind]));
  const extra = own.flatMap(([k, into]) => people.rightFirst(columns(keys, body, [k])).slice(0, 1).map((i) => [i, into] as const));
  if (!people.found || (main == null && !extra.length)) throw new ReadError('The name or amount column is empty in this file.');
  const [monthCol] = columns(keys, body, ['month', 'incentivemonth', 'period']);
  const [category] = kind === 'adhoc' ? columns(keys, body, ['category', 'incentivetype', 'adhoctype', 'head', 'type']) : [];
  const [note] = columns(keys, body, ['reason', 'remarks', 'remark', 'description', 'contest']);

  const out = empty(kind);
  let unread = 0;
  for (const r of body) {
    const cells = [...(main != null ? [[main, kind as AmountInto] as const] : []), ...extra].filter(([i]) => r[i] && r[i] !== '-');
    if (!cells.length) continue;
    const who = people.of(r);
    if (who < 0) continue;
    out.rows++;
    const cat = category != null ? r[category] ?? '' : '';
    for (const [i, base] of cells) {
      const amount = num(r[i]);
      if (amount == null) {
        unread++;
        continue;
      }
      if (!amount) continue;
      const into = base !== 'adhoc' ? base : /^manager/i.test(cat) ? 'manager' : /^arrear/i.test(cat) ? 'arrears' : 'adhoc';
      out.amounts.push({ who, amount, into, month: monthCol != null ? parseMonth(r[monthCol], today) : null, note: (note != null && r[note]) || cat });
    }
  }
  if (!out.rows) throw new ReadError('No rows with a name and an amount were found in this file.');
  out.people = people.list;
  if (unread) out.notes.push(`${plural(unread, 'amount')} could not be read as a number and ${unread === 1 ? 'was' : 'were'} skipped.`);
  return out;
}

// ── 4. Targets: the KPI tab (or "Tar vs Ach") ──

export function readTargets(raw: string[][], today: Ymd): Parsed {
  const TOTAL = ['monthtotaltarget', 'totaltarget', 'monthlytarget'];
  const h = findHeader(raw, (k) => TOTAL.some((n) => k.includes(n)) && [...NAME, ...EMAIL, ...EMP].some((n) => k.includes(n)));
  if (h < 0) throw new ReadError('No "Month Total Target" column was found. Upload the KPI tab (or Tar vs Ach) as CSV.');
  const keys = raw[h].map(normKey);
  const body = raw.slice(h + 1);
  const people = new People(keys, body);
  const [total] = columns(keys, body, TOTAL);
  if (!people.found || total == null) throw new ReadError('The name or total target column is empty in this file.');
  const [f2f] = columns(keys, body, ['monthtargetf2f']);
  const [ec] = columns(keys, body, ['monthtargetecofficevisit', 'monthtargetec', 'ectarget']);
  const [type] = columns(keys, body, ['type', 'segment']);
  const [monthCol] = columns(keys, body, ['month']);
  const weekCols = [1, 2, 3, 4, 5, 6].map((w) => keys.indexOf(`w${w}totaltarget`));

  const out = empty('targets');
  const seen = new Set<number>();
  for (const r of body) {
    const who = people.of(r);
    if (who < 0 || seen.has(who)) continue;
    const t = num(r[total]);
    const direct = f2f != null ? num(r[f2f]) : null;
    if (t == null && !r[type ?? -1]) continue;
    seen.add(who);
    // A blank EC target with total = F2F means there is no EC to hit (Chennai).
    const e = (ec != null ? num(r[ec]) : null) ?? (t != null && direct != null ? Math.max(0, t - direct) : null);
    out.targets.push({ who, type: type != null ? r[type] ?? '' : '', total: t || null, ec: t ? e : null, weeks: weekCols.map((i) => (i < 0 ? null : num(r[i]) || null)) });
    if (monthCol != null && !out.month) out.month = parseMonth(r[monthCol], today);
    out.rows++;
  }
  if (!out.targets.some((t) => t.total)) throw new ReadError('No targets above zero were found in this file.');
  out.people = people.list;
  return out;
}

export function readUpload(kind: UploadKind, text: string, today: Ymd): Parsed {
  const raw = toCells(text);
  if (kind === 'pipeline') return readPipeline(raw, today);
  if (kind === 'targets') return readTargets(raw, today);
  return readAmounts(raw, kind, today);
}
