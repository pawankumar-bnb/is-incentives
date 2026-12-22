// The incentive engine: turns the six data tables into a per-person, per-month
// payout with every step shown. Pure functions only, so it is easy to test.

import { get, num, type Table } from './csv';
import {
  addDays, isWeekend, monthDays, monthIndex, parseDate, parseMonth, ymOf,
  type Ym, type Ymd,
} from './dates';
import { bestSlab, meets, nextSlab, type Policy, type SegmentKey, type Slab } from './policy';

// ───────────────────────────── Store (ingested data) ─────────────────────────────

export interface Person {
  empId: string;
  name: string;
  email: string;
  city: string;
  managerId: string;
  managerName: string;
  managerEmail: string;
  segment: SegmentKey | null;
  /** The type exactly as the data writes it (HQ, LQ, Inc …). */
  segmentLabel: string;
}

export interface MonthlyRow {
  segment: SegmentKey | null;
  segmentLabel: string;
  totalTarget: number | null;
  totalAchieved: number | null;
  ecTarget: number | null;
  ecAchieved: number | null;
  /** Paid on top of the policy (contests, spot awards). */
  bonus: number | null;
  /** Owed from earlier months. */
  arrears: number | null;
  /** One-off amounts that are neither a contest bonus nor arrears. */
  adhoc: number | null;
  /** When set, replaces the computed manager bonus. */
  managerIncentive: number | null;
}

export interface WeeklyRow {
  weekStart: Ymd;
  /** Last day of the week; 7 days from the start when the data gives none. */
  weekEnd: Ymd;
  month: Ym;
  target: number | null;
  achieved: number | null;
}

export interface Store {
  policy: Policy;
  rosterByMonth: Map<Ym, Person[]>;
  meetings: Map<string, Map<Ymd, number>>;
  ecVisits: Map<string, Map<Ymd, number>>;
  monthly: Map<string, MonthlyRow>; // key `${ym}|${empId}`
  weekly: Map<string, WeeklyRow[]>;
  has: { meetings: boolean; monthly: boolean; weekly: boolean; ecVisits: boolean };
  /** Months each kind of data covers, so one month's upload never makes another look like zero. */
  months: { meetings: Set<Ym>; targets: Set<Ym>; weekly: Set<Ym>; ecVisits: Set<Ym> };
  dataMonths: Set<Ym>;
  /** Latest day anyone has a meeting. */
  lastMeeting: Ymd | null;
  warnings: string[];
}

export interface Tables {
  team: Table;
  meetings: Table;
  monthly: Table;
  weekly: Table;
  ecVisits: Table;
}

const lc = (s: string) => s.trim().toLowerCase();

export function parseSegment(v: string): SegmentKey | null {
  const s = v.trim().toUpperCase();
  if (!s) return null;
  // INC (incoming calls) shares HQ's targets and slabs: "HQ/INC Targets and Incentives" in the Nov workbook.
  if (s.startsWith('HQ') || s.startsWith('INC') || s.includes('HIGH')) return 'HQ';
  if (s.startsWith('LQ') || s.startsWith('CP') || s.includes('LOW')) return 'LQ';
  return null;
}

export function buildStore(policy: Policy, t: Tables, today: Ymd): Store {
  const warnings: string[] = [];
  const rosterByMonth = new Map<Ym, Person[]>();

  // ── Team mapping, month by month ──
  for (const r of t.team.rows) {
    const empId = get(r, 'empId').replace(/\.0$/, '');
    if (!empId) continue;
    const ym = parseMonth(get(r, 'month'), today);
    if (!ym) {
      warnings.push(`Team row for ${empId} has a month we could not read ("${get(r, 'month')}").`);
      continue;
    }
    const list = rosterByMonth.get(ym) ?? [];
    if (list.some((p) => p.empId === empId)) {
      warnings.push(`Emp ID ${empId} appears twice in the ${ym} team mapping; the first row is used.`);
      continue;
    }
    list.push({
      empId,
      name: get(r, 'name'),
      email: lc(get(r, 'email')),
      city: get(r, 'city'),
      managerId: get(r, 'managerId').replace(/\.0$/, ''),
      managerName: get(r, 'managerName'),
      managerEmail: lc(get(r, 'managerEmail')),
      segment: parseSegment(get(r, 'segment')),
      segmentLabel: get(r, 'segment'),
    });
    rosterByMonth.set(ym, list);
  }

  // Fill missing manager IDs from the manager email, and note mismatches.
  const spelling = new Map<string, number>();
  for (const [ym, list] of rosterByMonth) {
    const byEmail = new Map(list.map((p) => [p.email, p]));
    const byId = new Map(list.map((p) => [p.empId, p]));
    for (const p of list) {
      if (!p.managerId && p.managerEmail) p.managerId = byEmail.get(p.managerEmail)?.empId ?? '';
      const m = byId.get(p.managerId);
      if (m && p.managerEmail && m.email && m.email !== p.managerEmail) {
        warnings.push(`${ym}: ${p.name}'s manager ID ${p.managerId} is ${m.name}, but the manager email is ${p.managerEmail}.`);
      }
      if (m && p.managerName && lc(m.name) !== lc(p.managerName) && !lc(m.name).startsWith(lc(p.managerName))) {
        const k = `${ym}|${p.managerName}|${m.name}`;
        spelling.set(k, (spelling.get(k) ?? 0) + 1);
      }
      if (p.managerName && lc(p.managerName) === lc(p.name) && p.managerId !== p.empId) {
        warnings.push(`${ym}: ${p.name} is listed as their own manager by name, but the manager email / ID is ${p.managerEmail || '—'} / ${p.managerId || '—'}.`);
      }
      if (p.managerId && !m && p.managerId !== p.empId) {
        warnings.push(`${ym}: ${p.name}'s manager ID ${p.managerId} is not in the IS roster.`);
      }
    }
  }

  for (const [k, n] of spelling) {
    const [ym, written, own] = k.split('|');
    warnings.push(`${ym}: manager name "${written}" (on ${n} row${n > 1 ? 's' : ''}) is spelled "${own}" on their own row. Matched by Emp ID, so totals are right.`);
  }

  // Lookup for data rows that carry an email or name instead of an Emp ID.
  const idByEmail = new Map<string, string>();
  const idByName = new Map<string, string>();
  for (const list of rosterByMonth.values()) {
    for (const p of list) {
      if (p.email) idByEmail.set(p.email, p.empId);
      if (p.name) idByName.set(lc(p.name), p.empId);
    }
  }
  const unknown = new Set<string>();
  const resolveId = (r: Record<string, string>): string => {
    const id = get(r, 'empId').replace(/\.0$/, '');
    if (id) return id;
    const viaEmail = idByEmail.get(lc(get(r, 'email')));
    if (viaEmail) return viaEmail;
    const viaName = idByName.get(lc(get(r, 'name')));
    if (viaName) return viaName;
    const label = get(r, 'email') || get(r, 'name');
    if (label) unknown.add(label);
    return '';
  };

  const dataMonths = new Set<Ym>();

  const months: Store['months'] = { meetings: new Set(), targets: new Set(), weekly: new Set(), ecVisits: new Set() };

  const daily = (tbl: Table, field: 'meetings' | 'ecVisits') => {
    const out = new Map<string, Map<Ymd, number>>();
    const hasCount = tbl.rows.some((r) => get(r, field) !== '');
    for (const r of tbl.rows) {
      const id = resolveId(r);
      const d = parseDate(get(r, 'date'));
      if (!id || !d) continue;
      // A count column if there is one, otherwise one row = one meeting / visit.
      const n = hasCount ? num(get(r, field)) ?? 0 : 1;
      const m = out.get(id) ?? new Map<Ymd, number>();
      m.set(d, (m.get(d) ?? 0) + n);
      out.set(id, m);
      months[field].add(ymOf(d));
      dataMonths.add(ymOf(d));
    }
    return out;
  };

  const meetings = daily(t.meetings, 'meetings');
  const ecVisits = daily(t.ecVisits, 'ecVisits');

  const monthly = new Map<string, MonthlyRow>();
  const oddTypes = new Map<string, number>();
  for (const r of t.monthly.rows) {
    const id = resolveId(r);
    const ym = parseMonth(get(r, 'month'), today);
    if (!id || !ym) continue;
    dataMonths.add(ym);
    const label = get(r, 'segment');
    if (label && !parseSegment(label)) oddTypes.set(label, (oddTypes.get(label) ?? 0) + 1);
    if (num(get(r, 'totalTarget')) != null) months.targets.add(ym);
    monthly.set(`${ym}|${id}`, {
      segment: parseSegment(label),
      segmentLabel: label,
      totalTarget: num(get(r, 'totalTarget')),
      totalAchieved: num(get(r, 'totalAchieved')),
      ecTarget: num(get(r, 'ecTarget')),
      ecAchieved: num(get(r, 'ecAchieved')),
      bonus: num(get(r, 'bonus')),
      arrears: num(get(r, 'arrears')),
      adhoc: num(get(r, 'adhoc')),
      managerIncentive: num(get(r, 'managerIncentive')),
    });
  }
  for (const [label, n] of oddTypes) {
    warnings.push(`Type "${label}" (${n} row${n > 1 ? 's' : ''}) is neither HQ nor LQ, so the HQ slabs are used for it.`);
  }

  const weekly = new Map<string, WeeklyRow[]>();
  for (const r of t.weekly.rows) {
    const id = resolveId(r);
    const ws = parseDate(get(r, 'weekStart'));
    if (!id || !ws) continue;
    const ym = parseMonth(get(r, 'month'), today) ?? ymOf(ws);
    dataMonths.add(ym);
    months.weekly.add(ym);
    const list = weekly.get(id) ?? [];
    list.push({ weekStart: ws, weekEnd: parseDate(get(r, 'weekEnd')) ?? addDays(ws, 6), month: ym, target: num(get(r, 'weeklyTarget')), achieved: num(get(r, 'weeklyAchieved')) });
    weekly.set(id, list);
  }
  for (const list of weekly.values()) list.sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  if (unknown.size) {
    const sample = [...unknown].slice(0, 5).join(', ');
    warnings.push(`${unknown.size} data row owner(s) are not in the team mapping (e.g. ${sample}).`);
  }

  return {
    policy,
    rosterByMonth,
    meetings,
    ecVisits,
    monthly,
    weekly,
    has: {
      meetings: t.meetings.rows.length > 0,
      monthly: t.monthly.rows.length > 0,
      weekly: t.weekly.rows.length > 0,
      ecVisits: t.ecVisits.rows.length > 0,
    },
    months,
    dataMonths,
    lastMeeting: [...meetings.values()].flatMap((m) => [...m.keys()]).reduce<Ymd | null>((a, d) => (!a || d > a ? d : a), null),
    warnings,
  };
}

/** The person's type in the nearest earlier month that has one (targets often arrive after the meetings). */
function earlierType(store: Store, empId: string, ym: Ym): { segment: SegmentKey; label: string; from: Ym } | null {
  const months = [...store.months.targets].filter((m) => m < ym).sort().reverse();
  for (const m of months) {
    const r = store.monthly.get(`${m}|${empId}`);
    if (r?.segment) return { segment: r.segment, label: r.segmentLabel, from: m };
  }
  return null;
}

/** The team mapping for a month; falls back to the nearest month that has one. */
export function rosterFor(store: Store, ym: Ym): { people: Person[]; from: Ym | null } {
  const exact = store.rosterByMonth.get(ym);
  if (exact?.length) return { people: exact, from: ym };
  const months = [...store.rosterByMonth.keys()].filter((m) => store.rosterByMonth.get(m)!.length);
  if (!months.length) return { people: [], from: null };
  const target = monthIndex(ym);
  const earlier = months.filter((m) => monthIndex(m) <= target).sort((a, b) => monthIndex(b) - monthIndex(a));
  const pick = earlier[0] ?? months.sort((a, b) => monthIndex(a) - monthIndex(b))[0];
  return { people: store.rosterByMonth.get(pick)!, from: pick };
}

/** Everyone who reports to `empId`, directly or through another manager. */
export function reportsOf(people: Person[], empId: string): { direct: Person[]; all: Person[] } {
  const children = new Map<string, Person[]>();
  for (const p of people) {
    if (!p.managerId || p.managerId === p.empId) continue;
    const list = children.get(p.managerId) ?? [];
    list.push(p);
    children.set(p.managerId, list);
  }
  const direct = children.get(empId) ?? [];
  const all: Person[] = [];
  const seen = new Set<string>([empId]);
  const walk = (id: string) => {
    for (const c of children.get(id) ?? []) {
      if (seen.has(c.empId)) continue;
      seen.add(c.empId);
      all.push(c);
      walk(c.empId);
    }
  };
  walk(empId);
  return { direct, all };
}

// ───────────────────────────── Computation ─────────────────────────────

export type Tri = boolean | null; // null = waiting for data

export interface DayResult {
  date: Ymd;
  count: number | null;
  weekend: boolean;
  future: boolean;
  slab: Slab | null;
  amount: number;
}

export interface WeekResult {
  weekStart: Ymd;
  weekEnd: Ymd;
  target: number | null;
  achieved: number | null;
  pct: number | null;
  slab: Slab | null;
  amount: number;
  next: Slab | null;
}

export interface Check {
  id: string;
  label: string;
  met: Tri;
  detail: string;
  kind: 'combo' | 'gate';
}

export interface ManagerResult {
  teamSize: number;
  directSize: number;
  target: number | null;
  achieved: number | null;
  pct: number | null;
  slab: Slab | null;
  amount: number;
  source: 'own-row' | 'team-rollup';
  overridden: boolean;
  members: { person: Person; target: number | null; achieved: number | null; pct: number | null }[];
}

export interface Nudge {
  text: string;
  gain: number;
}

export interface Result {
  person: Person;
  ym: Ym;
  isCurrent: boolean;
  /** Live month only: last day with meetings, when that is before today. Later days are "no data yet", not zero. */
  dataTill: Ymd | null;
  isManager: boolean;
  /** Has people reporting to them: paid the manager incentive, not the IS slabs. */
  leadsTeam: boolean;
  segment: SegmentKey;
  segmentAssumed: boolean;
  /** Set when the type is carried over from an earlier month. */
  segmentFrom: Ym | null;
  /** Type as written in the data, or '' when none was given. */
  segmentLabel: string;
  /** Has any meetings, targets, weekly rows or visits this month. */
  hasISData: boolean;
  days: DayResult[];
  meetingsInMonth: number | null;
  dailyPotential: number;
  dailyEarned: number;
  eligibility: { state: 'met' | 'not_met' | 'pending'; checks: Check[] };
  totalTarget: number | null;
  totalAchieved: number | null;
  totalPct: number | null;
  ecTarget: number | null;
  ecAchieved: number | null;
  ecPct: number | null;
  monthlySlab: Slab | null;
  monthlyNext: Slab | null;
  /** Earned amounts are paid only when the unlock is met; potentials are what the slabs give. */
  monthlyPotential: number;
  monthlyAmount: number;
  weeks: WeekResult[];
  weeklyPotential: number;
  weeklyAmount: number;
  ecVisits: number | null;
  ecPotential: number;
  ecAmount: number;
  bonus: number;
  arrears: number;
  adhoc: number;
  manager: ManagerResult | null;
  total: number;
  /** Slab money waiting on the unlock (pending) … */
  atStake: number;
  /** … or lost to it (not met). */
  locked: number;
  nudges: Nudge[];
  awaiting: { meetings: boolean; targets: boolean; weekly: boolean; ecVisits: boolean; any: boolean; all: boolean };
}

const sumMap = (m: Map<Ymd, number> | undefined, from: Ymd, to: Ymd): number => {
  let s = 0;
  if (!m) return 0;
  for (const [d, n] of m) if (d >= from && d <= to) s += n;
  return s;
};

const ratio = (a: number | null, b: number | null) => (a != null && b != null && b > 0 ? (a / b) * 100 : null);

/** Smallest whole count that meets a slab, given a target. */
const countFor = (s: Slab, target: number) => {
  const raw = (s.threshold / 100) * target;
  const n = Math.ceil(raw - 1e-9);
  return s.op === '>' && n <= raw + 1e-9 ? n + 1 : n;
};

export function compute(store: Store, person: Person, ym: Ym, today: Ymd, people: Person[]): Result {
  const { policy } = store;
  const isCurrent = ym === ymOf(today);
  const dataTill = isCurrent && store.lastMeeting && ymOf(store.lastMeeting) === ym && store.lastMeeting < today ? store.lastMeeting : null;
  const mRow = store.monthly.get(`${ym}|${person.empId}`);
  const carried = mRow?.segment || person.segment ? null : earlierType(store, person.empId, ym);
  const segRaw = mRow?.segment ?? person.segment ?? carried?.segment ?? null;
  // As in the Nov final sheet, a manager's own meetings earn no slab money.
  const { direct, all } = reportsOf(people, person.empId);
  const leadsTeam = direct.length > 0;
  const hasMeetings = store.months.meetings.has(ym);
  const segment: SegmentKey = segRaw ?? 'HQ';
  const rules = policy.segments[segment];
  const meetMap = store.meetings.get(person.empId);
  const ecMap = store.ecVisits.get(person.empId);
  const first = `${ym}-01`;
  const last = monthDays(ym).at(-1)!;

  // ── Daily meeting slabs ──
  const days: DayResult[] = monthDays(ym).map((date) => {
    const weekend = isWeekend(date);
    const future = date > today;
    const count = hasMeetings && !future && !(dataTill && date > dataTill) ? meetMap?.get(date) ?? 0 : null;
    const slab = count == null || leadsTeam ? null : bestSlab(weekend ? rules.weekend : rules.weekday, count);
    return { date, count, weekend, future, slab, amount: slab?.amount ?? 0 };
  });
  const dailyPotential = days.reduce((s, d) => s + d.amount, 0);
  const meetingsInMonth = hasMeetings ? sumMap(meetMap, first, last) : null;

  // ── Monthly target & EC ──
  const totalTarget = mRow?.totalTarget ?? null;
  const totalAchieved = mRow?.totalAchieved ?? meetingsInMonth;
  const ecVisitsSum = store.months.ecVisits.has(ym) ? sumMap(ecMap, first, last) : null;
  const ecTarget = mRow?.ecTarget ?? null;
  const ecAchieved = mRow?.ecAchieved ?? ecVisitsSum;
  const totalPct = ratio(totalAchieved, totalTarget);
  const ecPct = ratio(ecAchieved, ecTarget);

  // ── Unlock: the month's targets gate daily, weekly, monthly and EC money ──
  const checks: Check[] = rules.targetCombos.map((c, i) => {
    // A route with a 0% EC requirement is decided by the total target alone, even with no EC data.
    // Same when the person's EC target is 0 (Chennai in Nov): there is no EC to hit.
    const needsEc = c.ecPct > 0 && ecTarget !== 0;
    const met: Tri = totalPct == null || (needsEc && ecPct == null) ? null : totalPct >= c.totalPct && (!needsEc || ecPct! >= c.ecPct);
    const you = totalPct == null ? '' : `You: ${Math.floor(totalPct)}% total${ecPct == null ? '' : ` · ${Math.floor(ecPct)}% EC`}`;
    return {
      id: `combo${i}`,
      kind: 'combo',
      label: needsEc ? `${c.totalPct}% total target + ${c.ecPct}% EC target` : `${c.totalPct}% total target (${c.ecPct > 0 ? 'no EC target set' : 'no EC needed'})`,
      met,
      detail: met == null ? 'Waiting for targets' : you,
    };
  });
  if (rules.minMonthlyMeetings != null) {
    const n = totalAchieved;
    checks.push({
      id: 'min',
      kind: 'gate',
      label: `At least ${rules.minMonthlyMeetings} meetings in the month`,
      met: n == null ? null : n >= rules.minMonthlyMeetings,
      detail: n == null ? 'Waiting for meetings' : `You: ${n}`,
    });
  }
  const combos = checks.filter((c) => c.kind === 'combo');
  const gates = checks.filter((c) => c.kind === 'gate');
  const comboState: Tri = combos.some((c) => c.met === true) ? true : combos.every((c) => c.met === false) ? false : null;
  const gateState: Tri = gates.some((g) => g.met === false) ? false : gates.every((g) => g.met === true) ? true : null;
  const state = comboState === false || gateState === false ? 'not_met' : comboState === true && gateState !== null ? 'met' : 'pending';
  const paid = state === 'met';
  const dailyEarned = paid ? dailyPotential : 0;

  // ── Monthly target slab ──
  const monthlySlab = bestSlab(policy.monthly, totalPct);
  const monthlyNext = nextSlab(policy.monthly, totalPct);
  const monthlyPotential = leadsTeam ? 0 : monthlySlab?.amount ?? 0;
  const monthlyAmount = paid ? monthlyPotential : 0;

  // ── Weekly target slabs ──
  const weeks: WeekResult[] = (store.weekly.get(person.empId) ?? [])
    .filter((w) => w.month === ym)
    .map((w) => {
      const { weekEnd } = w;
      const achieved = w.achieved ?? (hasMeetings ? sumMap(meetMap, w.weekStart, weekEnd) : null);
      const p = ratio(achieved, w.target);
      const slab = bestSlab(policy.weekly, p);
      return { weekStart: w.weekStart, weekEnd, target: w.target, achieved, pct: p, slab, amount: slab?.amount ?? 0, next: nextSlab(policy.weekly, p) };
    });
  const weeklyPotential = leadsTeam ? 0 : weeks.reduce((s, w) => s + w.amount, 0);
  const weeklyAmount = paid ? weeklyPotential : 0;

  // ── EC / office visits ──
  const ecVisits = ecVisitsSum != null && ecVisitsSum > 0 ? ecVisitsSum : mRow?.ecAchieved ?? ecVisitsSum;
  const ecPotential = leadsTeam ? 0 : (ecVisits ?? 0) * policy.ecPerVisit;
  const ecAmount = paid ? ecPotential : 0;

  // ── Outside the slabs: bonus and arrears come straight from the data ──
  const bonus = mRow?.bonus ?? 0;
  const arrears = mRow?.arrears ?? 0;
  const adhoc = mRow?.adhoc ?? 0;

  // ── Manager bonus ──
  let manager: ManagerResult | null = null;
  if (direct.length || mRow?.managerIncentive != null) {
    const members = all.map((m) => {
      const r = store.monthly.get(`${ym}|${m.empId}`);
      const tgt = r?.totalTarget ?? null;
      const ach = r?.totalAchieved ?? (hasMeetings ? sumMap(store.meetings.get(m.empId), first, last) : null);
      return { person: m, target: tgt, achieved: ach, pct: ratio(ach, tgt) };
    });
    // Managers are measured on their IS (people with no reports of their own).
    const ics = members.filter((m) => !people.some((x) => x.managerId === m.person.empId && x.empId !== m.person.empId));
    const withTarget = ics.filter((m) => m.target != null);
    // A manager's own target row can be their personal one (the KPI sheet), so the team's targets come first.
    const ownRow = !withTarget.length && mRow?.totalTarget != null;
    const target = ownRow ? totalTarget : withTarget.length ? withTarget.reduce((s, m) => s + (m.target ?? 0), 0) : null;
    const achieved = ownRow ? totalAchieved : withTarget.length ? withTarget.reduce((s, m) => s + (m.achieved ?? 0), 0) : null;
    const p = ratio(achieved, target);
    const slab = bestSlab(policy.manager, p);
    const override = mRow?.managerIncentive ?? null;
    manager = {
      teamSize: all.length,
      directSize: direct.length,
      target,
      achieved,
      pct: p,
      slab,
      amount: override ?? slab?.amount ?? 0,
      source: ownRow ? 'own-row' : 'team-rollup',
      overridden: override != null,
      members: members.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1)),
    };
  }

  const total = dailyEarned + weeklyAmount + monthlyAmount + ecAmount + bonus + arrears + adhoc + (manager?.amount ?? 0);
  const slabMoney = dailyPotential + weeklyPotential + monthlyPotential + ecPotential;
  const atStake = state === 'pending' ? slabMoney : 0;
  const locked = state === 'not_met' ? slabMoney : 0;
  const hasISData = (meetingsInMonth ?? 0) > 0 || totalTarget != null || weeks.length > 0 || (ecVisits ?? 0) > 0;

  // ── What to do next (current month only) ──
  const nudges: Nudge[] = [];
  const actsAsIS = !leadsTeam;
  if (isCurrent && manager && manager.target && manager.achieved != null) {
    const nx = policy.manager.find((s) => !meets(s, manager!.pct ?? 0));
    if (nx) {
      const need = countFor(nx, manager.target) - manager.achieved;
      if (need > 0) nudges.push({ text: `Your team needs ${need} more meeting${need > 1 ? 's' : ''} to go ${nx.op === '>' ? 'above' : 'to'} ${nx.threshold}% of target`, gain: nx.amount });
    }
  }
  if (isCurrent && actsAsIS) {
    const todayRow = days.find((d) => d.date === today);
    if (todayRow && todayRow.count != null) {
      const ladder = todayRow.weekend ? rules.weekend : rules.weekday;
      const nx = ladder.find((s) => !meets(s, todayRow.count!));
      if (nx) {
        const need = (nx.op === '>' ? nx.threshold + 1 : nx.threshold) - todayRow.count;
        nudges.push({ text: `${need} more meeting${need > 1 ? 's' : ''} today unlocks the ₹${nx.amount.toLocaleString('en-IN')} ${todayRow.weekend ? 'weekend' : 'weekday'} slab`, gain: nx.amount - todayRow.amount });
      }
    }
    if (monthlyNext && totalTarget && totalAchieved != null) {
      const need = countFor(monthlyNext, totalTarget) - totalAchieved;
      if (need > 0) nudges.push({ text: `${need} more meeting${need > 1 ? 's' : ''} this month reaches ${monthlyNext.threshold}% of target: ₹${monthlyNext.amount.toLocaleString('en-IN')} monthly slab`, gain: monthlyNext.amount - monthlyAmount });
    }
    if (state !== 'met' && slabMoney > 0 && totalTarget && totalAchieved != null) {
      // Point at the route that is closest: fewest meetings plus EC visits still to do.
      const routes = rules.targetCombos.flatMap((c) => {
        const needT = Math.max(0, Math.ceil((c.totalPct * totalTarget) / 100 - totalAchieved));
        if (c.ecPct <= 0 || ecTarget === 0) return [{ needT, needE: 0 }];
        if (!ecTarget || ecAchieved == null) return [];
        return [{ needT, needE: Math.max(0, Math.ceil((c.ecPct * ecTarget) / 100 - ecAchieved)) }];
      });
      const best = routes.sort((a, b) => a.needT + a.needE - (b.needT + b.needE))[0];
      if (best) {
        const parts = [best.needT && `${best.needT} meetings`, best.needE && `${best.needE} EC visits`].filter(Boolean).join(' and ');
        if (parts) nudges.push({ text: `${parts} more unlocks ₹${slabMoney.toLocaleString('en-IN')} of slab money`, gain: slabMoney });
      }
    }
    const thisWeek = weeks.find((w) => w.weekStart <= today && today <= w.weekEnd);
    if (thisWeek?.next && thisWeek.target && thisWeek.achieved != null) {
      const need = countFor(thisWeek.next, thisWeek.target) - thisWeek.achieved;
      if (need > 0) nudges.push({ text: `${need} more this week hits ${thisWeek.next.threshold}% weekly: ₹${thisWeek.next.amount.toLocaleString('en-IN')}`, gain: thisWeek.next.amount - thisWeek.amount });
    }
  }
  nudges.sort((a, b) => b.gain - a.gain);

  const awaiting = {
    meetings: !hasMeetings,
    targets: !store.months.targets.has(ym),
    weekly: !store.months.weekly.has(ym),
    ecVisits: !store.months.ecVisits.has(ym) && !store.months.targets.has(ym),
    any: false,
    all: false,
  };
  awaiting.any = awaiting.meetings || awaiting.targets || awaiting.weekly || awaiting.ecVisits;
  awaiting.all = awaiting.meetings && awaiting.targets && awaiting.weekly && awaiting.ecVisits;

  return {
    person, ym, isCurrent, dataTill, isManager: !!manager, leadsTeam, segment, segmentAssumed: segRaw == null, segmentFrom: carried?.from ?? null,
    segmentLabel: mRow?.segmentLabel || person.segmentLabel || carried?.label || '', hasISData,
    days, meetingsInMonth, dailyPotential, dailyEarned,
    eligibility: { state, checks },
    totalTarget, totalAchieved, totalPct, ecTarget, ecAchieved, ecPct,
    monthlySlab, monthlyNext, monthlyPotential, monthlyAmount,
    weeks, weeklyPotential, weeklyAmount,
    ecVisits, ecPotential, ecAmount,
    bonus, arrears, adhoc,
    manager,
    total, atStake, locked, nudges, awaiting,
  };
}

/** Months for the dropdown: programme start (or first data) through the current month. */
export function monthOptions(store: Store, today: Ym, programStart: Ym | null): Ym[] {
  const cur = monthIndex(today);
  let start = programStart ? monthIndex(programStart) : cur;
  for (const m of [...store.dataMonths, ...store.rosterByMonth.keys()]) {
    const i = monthIndex(m);
    if (i < start && cur - i <= 24) start = i;
  }
  const out: Ym[] = [];
  for (let i = cur; i >= start; i--) out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  return out;
}
