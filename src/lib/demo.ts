// Sample numbers for previewing the design before real data arrives.
// Shown only with the "Preview with sample data" switch, behind a banner.

import { normKey, type Row, type Table } from './csv';
import { dayOfWeek, isWeekend, monthDays, type Ym, type Ymd } from './dates';
import type { Person } from './engine';

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const table = (headers: string[], rows: (string | number)[][]): Table => {
  const keys = headers.map(normKey);
  return {
    headers,
    raw: [headers, ...rows.map((r) => r.map(String))],
    rows: rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '')])) as Row),
  };
};

export function demoTables(people: Person[], months: Ym[], today: Ymd) {
  const meetings: (string | number)[][] = [];
  const monthly: (string | number)[][] = [];
  const weekly: (string | number)[][] = [];
  const ec: (string | number)[][] = [];
  const managers = new Set(people.map((p) => p.managerId));

  for (const p of people) {
    if (managers.has(p.empId)) continue; // managers are measured on their team
    const r0 = rng(p.empId);
    const seg = r0() < 0.35 ? 'LQ' : 'HQ';
    const skill = 0.55 + r0() * 0.9; // how strong this person is

    for (const ym of months) {
      const r = rng(`${p.empId}|${ym}`);
      for (const d of monthDays(ym)) {
        if (d > today) break;
        const weekend = isWeekend(d);
        const base = seg === 'HQ' ? (weekend ? 2.8 : 1.7) : weekend ? 1.8 : 1.0;
        const n = Math.max(0, Math.round(base * skill + (r() - 0.5) * 3));
        if (n) meetings.push([d, p.empId, n]);
        if (r() < 0.18 * skill) ec.push([d, p.empId, 1]);
      }
      const target = seg === 'HQ' ? 42 : 26;
      const ecTarget = seg === 'HQ' ? 8 : 5;
      const bonus = r() < 0.25 ? [800, 1500, 2100, 2700][Math.floor(r() * 4)] : '';
      monthly.push([ym, p.empId, seg, target, '', ecTarget, '', bonus, '', '']);

      // One weekly target per Monday in the month (achieved is counted from meetings).
      for (const d of monthDays(ym)) {
        if (dayOfWeek(d) !== 1 || d > today) continue;
        weekly.push([d, p.empId, Math.round(target / 4.3), '']);
      }
    }
  }

  return {
    meetings: table(['Date', 'Emp ID', 'Meetings'], meetings),
    monthly: table(['Month', 'Emp ID', 'Type', 'Total Target', 'Total Achieved', 'EC Target', 'EC Achieved', 'Bonus Incentive', 'Manager Incentive', 'Arrears'], monthly),
    weekly: table(['Week Start', 'Emp ID', 'Weekly Target', 'Weekly Achieved'], weekly),
    ecVisits: table(['Date', 'Emp ID', 'EC Visits'], ec),
  };
}
