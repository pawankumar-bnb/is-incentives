// Date helpers. Every date in the app is a plain "YYYY-MM-DD" string and every
// month a "YYYY-MM" string, so nothing shifts with the viewer's time zone.

export type Ymd = string; // 2026-12-21
export type Ym = string; // 2026-12

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** Today in India (the team's time zone), as YYYY-MM-DD. */
export function todayIST(now: Date = new Date()): Ymd {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

export const ymOf = (d: Ymd): Ym => d.slice(0, 7);

export function monthIndex(ym: Ym): number {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + (m - 1);
}

export function ymFromIndex(i: number): Ym {
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
}

export function addMonths(ym: Ym, n: number): Ym {
  return ymFromIndex(monthIndex(ym) + n);
}

export function daysInMonth(ym: Ym): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(d: Ymd): number {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export const isWeekend = (d: Ymd) => {
  const w = dayOfWeek(d);
  return w === 0 || w === 6;
};

export function addDays(d: Ymd, n: number): Ymd {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function monthDays(ym: Ym): Ymd[] {
  return Array.from({ length: daysInMonth(ym) }, (_, i) => `${ym}-${pad(i + 1)}`);
}

export function monthLabel(ym: Ym, style: 'long' | 'short' = 'long'): string {
  const [y, m] = ym.split('-').map(Number);
  const name = MONTH_NAMES[m - 1];
  const cap = name[0].toUpperCase() + name.slice(1);
  return style === 'long' ? `${cap} ${y}` : `${cap.slice(0, 3)} '${String(y).slice(2)}`;
}

export function dayLabel(d: Ymd): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}

function findMonthName(s: string): number {
  const lower = s.toLowerCase();
  for (let i = 0; i < 12; i++) {
    const name = MONTH_NAMES[i];
    if (lower.includes(name) || new RegExp(`\\b${name.slice(0, 3)}\\b`).test(lower)) return i;
  }
  for (let i = 0; i < 12; i++) if (lower.startsWith(MONTH_NAMES[i].slice(0, 3))) return i;
  return -1;
}

/**
 * Reads a month from anything a sheet or Metabase might send:
 * "2026-12", "2026-12-01", "Dec 2026", "Dec'26", "December".
 * A bare month name gets the year that puts it closest to today, looking at most
 * one month ahead (so in December, "January" means next January).
 */
export function parseMonth(value: unknown, today: Ymd = todayIST()): Ym | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${pad(Number(iso[2]))}`;
  const slash = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slash) return `${slash[2]}-${pad(Number(slash[1]))}`;
  const mi = findMonthName(s);
  if (mi < 0) {
    const d = parseDate(s);
    return d ? ymOf(d) : null;
  }
  const y4 = s.match(/(\d{4})/);
  if (y4) return `${y4[1]}-${pad(mi + 1)}`;
  const y2 = s.match(/['’\s-](\d{2})\b/);
  if (y2) return `20${y2[1]}-${pad(mi + 1)}`;
  const todayIdx = monthIndex(ymOf(today));
  const ty = Number(today.slice(0, 4));
  let best: Ym | null = null;
  for (const y of [ty - 1, ty, ty + 1]) {
    const diff = y * 12 + mi - todayIdx;
    if (diff <= 1 && diff > -11) best = `${y}-${pad(mi + 1)}`;
  }
  return best;
}

/**
 * Reads a day: "2026-12-21", "2026-12-21T10:00:00Z", "21/12/2026" (Indian order),
 * "December 21, 2026".
 */
export function parseDate(value: unknown): Ymd | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${y}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return null;
}
