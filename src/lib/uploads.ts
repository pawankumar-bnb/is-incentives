// Uploaded files sit on top of the site's own feeds, in this browser only. Nothing is
// sent anywhere. The engine sees one combined set of tables, so uploads and Metabase
// data go through exactly the same maths.

import { useCallback, useMemo, useState } from 'react';
import { get, normKey, type Row, type Table } from './csv';
import { dayOfWeek, monthDays, parseDate, parseMonth, ymOf, type Ym, type Ymd } from './dates';
import type { Tables } from './engine';
import { matchPerson, pickKey, type Match, type RosterPerson, type Who } from './match';
import { readUpload, type AmountInto, type Parsed, type UploadKind } from './readers';

export interface UploadFile extends Parsed {
  id: string;
  fileName: string;
  at: string;
  /** Month the amounts or targets go into when the file does not say. */
  forMonth: Ym;
}

export interface Uploads {
  files: UploadFile[]; // newest first
  picks: Record<string, string>; // pickKey → Emp ID, or "skip"
}

export interface NameCheck {
  who: Who;
  key: string;
  match: Match;
  meetings: number;
  amount: number;
}

const KEY = 'is-incentives:uploads:v1';
const NONE: Uploads = { files: [], picks: {} };

export const monthOf = (f: UploadFile): Ym => f.month ?? f.forMonth;

export function dateRange(f: UploadFile): [Ymd, Ymd] | null {
  if (!f.days.length) return null;
  const d = f.days.map((x) => x[1]).sort();
  return [d[0], d[d.length - 1]];
}

/** Months a file has something to say about. */
export function fileMonths(f: UploadFile): Ym[] {
  if (f.kind === 'pipeline') return [...new Set(f.days.map((d) => ymOf(d[1])))].sort();
  if (f.kind === 'targets') return [monthOf(f)];
  return [...new Set(f.amounts.map((a) => a.month ?? monthOf(f)))].sort();
}

/**
 * The incentive weeks of a month: Monday to Sunday, with the shortest end piece folded in
 * until there are as many weeks as the targets have. Nov '26 (a Sunday start, 4 targets)
 * gives 1–8, 9–15, 16–22, 23–30, the same weeks as the Nov workbook.
 */
export function monthWeeks(ym: Ym, count: number): [Ymd, Ymd][] {
  const weeks: Ymd[][] = [];
  for (const d of monthDays(ym)) {
    if (!weeks.length || dayOfWeek(d) === 1) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  }
  while (weeks.length > Math.max(1, count)) {
    if (weeks[0].length <= weeks[weeks.length - 1].length) weeks.splice(0, 2, [...weeks[0], ...weeks[1]]);
    else weeks.splice(-2, 2, [...weeks[weeks.length - 2], ...weeks[weeks.length - 1]]);
  }
  return weeks.map((w) => [w[0], w[w.length - 1]]);
}

const table = (headers: string[], rows: Row[]): Table => ({ headers, rows, raw: [headers, ...rows.map((r) => headers.map((h) => r[normKey(h)] ?? ''))] });

export function rosterPeople(team: Table): RosterPerson[] {
  const out = new Map<string, RosterPerson>();
  for (const r of team.rows) {
    const empId = get(r, 'empId').replace(/\.0$/, '');
    if (empId) out.set(empId, { empId, name: get(r, 'name'), email: get(r, 'email') });
  }
  return [...out.values()];
}

const FIELD: Record<AmountInto, string> = { bonus: 'bonusincentive', adhoc: 'adhocincentive', manager: 'managerincentive', arrears: 'arrears' };

export function applyUploads(base: Tables, uploads: Uploads, today: Ymd): { tables: Tables; names: NameCheck[] } {
  if (!uploads.files.length) return { tables: base, names: [] };
  const roster = rosterPeople(base.team);
  const checks = new Map<string, NameCheck>();
  const idOf = (f: UploadFile, i: number): NameCheck => {
    const who = f.people[i];
    const key = `${pickKey(who)}|${who.email ?? ''}|${who.empId ?? ''}`;
    let c = checks.get(key);
    if (!c) checks.set(key, (c = { who, key: pickKey(who), match: matchPerson(who, roster, uploads.picks), meetings: 0, amount: 0 }));
    return c;
  };
  const files = [...uploads.files].sort((a, b) => b.at.localeCompare(a.at));

  // ── Meetings and visits: the newest file wins for the dates it spans ──
  const spans: [Ymd, Ymd][] = [];
  const covered = (d: Ymd) => spans.some(([a, b]) => d >= a && d <= b);
  const meet: Row[] = [];
  const visit: Row[] = [];
  const offline = new Map<string, number>(); // ym|empId
  const count = new Map<string, number>();
  for (const f of files) {
    const span = dateRange(f);
    if (f.kind !== 'pipeline' || !span) continue;
    for (const [i, date, n, ec, off] of f.days) {
      if (covered(date)) continue;
      const c = idOf(f, i);
      c.meetings += n;
      const empid = c.match.empId;
      if (!empid) continue;
      meet.push({ date, empid, meetings: String(n) });
      if (ec) visit.push({ date, empid, ecvisits: String(ec) });
      const k = `${ymOf(date)}|${empid}`;
      count.set(k, (count.get(k) ?? 0) + n);
      offline.set(k, (offline.get(k) ?? 0) + off);
    }
    spans.push(span);
  }
  const keep = (t: Table) => t.rows.filter((r) => {
    const d = parseDate(get(r, 'date'));
    return !d || !covered(d);
  });
  // A month with meetings but no EC visits is a real zero, not missing data.
  const pipelineMonths = new Set(meet.map((r) => ymOf(r.date)));
  for (const ym of pipelineMonths) if (!visit.some((r) => ymOf(r.date) === ym)) visit.push({ ...meet.find((r) => ymOf(r.date) === ym)!, ecvisits: '0' });

  // ── Monthly rows: the site's feed, then targets, then amounts ──
  const monthly = new Map<string, Row>();
  const rowFor = (ym: Ym, empid: string) => {
    const k = `${ym}|${empid}`;
    let r = monthly.get(k);
    if (!r) monthly.set(k, (r = { month: ym, empid }));
    return r;
  };
  const idByEmail = new Map(roster.map((p) => [p.email.toLowerCase(), p.empId]));
  for (const r of base.monthly.rows) {
    const id = get(r, 'empId').replace(/\.0$/, '') || idByEmail.get(get(r, 'email').toLowerCase()) || '';
    const ym = parseMonth(get(r, 'month'), today);
    if (!id || !ym) continue;
    Object.assign(rowFor(ym, id), {
      type: get(r, 'segment'), totaltarget: get(r, 'totalTarget'), ectarget: get(r, 'ecTarget'),
      totalachieved: pipelineMonths.has(ym) ? '' : get(r, 'totalAchieved'), ecachieved: pipelineMonths.has(ym) ? '' : get(r, 'ecAchieved'),
      bonusincentive: get(r, 'bonus'), managerincentive: get(r, 'managerIncentive'), arrears: get(r, 'arrears'), adhocincentive: get(r, 'adhoc'),
    });
  }

  const weekly: Row[] = [];
  const weekMonths = new Set<Ym>();
  const targetMonths = new Set<Ym>();
  for (const f of files) {
    const ym = monthOf(f);
    if (f.kind !== 'targets' || targetMonths.has(ym)) continue; // newest targets file for the month
    targetMonths.add(ym);
    for (const r of monthly.values()) if (r.month === ym) Object.assign(r, { totaltarget: '', ectarget: '' });
    const weeks = Math.max(0, ...f.targets.map((t) => t.weeks.reduce<number>((m, w, i) => (w ? i + 1 : m), 0)));
    const span = weeks ? monthWeeks(ym, weeks) : [];
    if (weeks) weekMonths.add(ym);
    for (const t of f.targets) {
      const empid = idOf(f, t.who).match.empId;
      if (!empid) continue;
      Object.assign(rowFor(ym, empid), { type: t.type, totaltarget: String(t.total ?? ''), ectarget: String(t.ec ?? '') });
      span.forEach(([from, to], i) => {
        if (t.weeks[i]) weekly.push({ month: ym, empid, weekstart: from, weekend: to, weeklytarget: String(t.weeks[i]) });
      });
    }
  }

  // Amounts add up across files (two contests in one month), replacing the feed's own figure.
  const cleared = new Set<string>();
  for (const f of files) {
    if (f.kind !== 'bonus' && f.kind !== 'adhoc') continue;
    for (const a of f.amounts) {
      const ym = a.month ?? monthOf(f);
      const c = idOf(f, a.who);
      c.amount += a.amount;
      const field = FIELD[a.into];
      if (!cleared.has(`${ym}|${field}`)) {
        cleared.add(`${ym}|${field}`);
        for (const r of monthly.values()) if (r.month === ym) r[field] = '';
      }
      if (!c.match.empId) continue;
      const r = rowFor(ym, c.match.empId);
      r[field] = String(Number(r[field] || 0) + a.amount);
    }
  }
  // Offline meetings stay out of the monthly total only.
  for (const [k, off] of offline) {
    const [ym, empid] = k.split('|');
    if (off) rowFor(ym, empid).totalachieved = String((count.get(k) ?? 0) - off);
  }

  return {
    names: [...checks.values()],
    tables: {
      team: base.team,
      meetings: table(['Date', 'Emp ID', 'Meetings'], [...keep(base.meetings), ...meet]),
      ecVisits: table(['Date', 'Emp ID', 'EC Visits'], [...keep(base.ecVisits), ...visit]),
      monthly: table(['Month', 'Emp ID', 'Type', 'Total Target', 'Total Achieved', 'EC Target', 'EC Achieved', 'Bonus Incentive', 'Manager Incentive', 'Arrears', 'Ad Hoc Incentive'], [...monthly.values()]),
      weekly: table(['Month', 'Emp ID', 'Week Start', 'Week End', 'Weekly Target'], [
        ...base.weekly.rows.filter((r) => {
          const ws = parseDate(get(r, 'weekStart'));
          return !weekMonths.has(parseMonth(get(r, 'month'), today) ?? (ws ? ymOf(ws) : ''));
        }),
        ...weekly,
      ]),
    },
  };
}

// ───────────────────────────── Browser storage ─────────────────────────────

/** "bonus (1).csv" is a re-download of "bonus.csv", so it replaces it. */
const sameName = (s: string) => s.toLowerCase().replace(/\s*\(\d+\)(?=\.\w+$)/, '');
const content = (f: Parsed) => JSON.stringify([f.people, f.days, f.targets, f.amounts]);

export function addUpload(state: Uploads, parsed: Parsed, fileName: string, forMonth: Ym, at: string): Uploads {
  const file: UploadFile = { ...parsed, id: `${at}-${state.files.length}`, fileName, at, forMonth };
  const span = dateRange(file);
  const rest = state.files.filter((f) => {
    if (f.kind !== file.kind) return true;
    const old = dateRange(f);
    // A newer pipeline export replaces the ones it fully covers; a month has one set of targets.
    if (span && old) return !(old[0] >= span[0] && old[1] <= span[1]);
    if (f.kind === 'targets') return monthOf(f) !== monthOf(file);
    // Amount files add up, so the same file twice must not count twice.
    return !(fileMonths(f).join() === fileMonths(file).join() && (sameName(f.fileName) === sameName(fileName) || content(f) === content(file)));
  });
  return { ...state, files: [file, ...rest] };
}

function load(): Uploads {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Uploads | null;
    return v && Array.isArray(v.files) ? { files: v.files, picks: v.picks ?? {} } : NONE;
  } catch {
    return NONE;
  }
}

export function useUploads() {
  const [state, setState] = useState<Uploads>(load);
  const save = useCallback((next: Uploads) => {
    localStorage.setItem(KEY, JSON.stringify(next)); // throws when full, so the page can say so
    setState(next);
  }, []);
  return useMemo(() => ({
    ...state,
    add: (kind: UploadKind, text: string, fileName: string, forMonth: Ym, today: Ymd) => {
      const parsed = readUpload(kind, text, today);
      const next = addUpload(load(), parsed, fileName, forMonth, new Date().toISOString());
      save(next);
      return next.files[0];
    },
    remove: (id: string) => save({ ...load(), files: load().files.filter((f) => f.id !== id) }),
    setMonth: (id: string, forMonth: Ym) => save({ ...load(), files: load().files.map((f) => (f.id === id ? { ...f, forMonth } : f)) }),
    pick: (key: string, empId: string) => {
      const picks = { ...load().picks };
      if (empId) picks[key] = empId;
      else delete picks[key];
      save({ ...load(), picks });
    },
  }), [state, save]);
}

export type UploadApi = ReturnType<typeof useUploads>;
