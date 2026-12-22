// Matches the names people type in sheets ("ravi iyer", "Meenakumari P") to the
// team mapping ("Ravi Shankar Iyer", "Meena Kumari P"). It only decides when one
// person is clearly the best fit; anything close between two people is left to pick by hand.

export interface RosterPerson {
  empId: string;
  name: string;
  email: string;
}

export interface Who {
  label: string;
  email?: string;
  empId?: string;
}

export type MatchHow = 'id' | 'email' | 'exact' | 'close' | 'picked' | 'skipped' | 'none';

export interface Match {
  empId: string | null;
  how: MatchHow;
  score: number;
  /** Best guesses, strongest first, for the pick-by-hand list. */
  guesses: string[];
}

const ACCEPT = 0.84;
const MARGIN = 0.08;

export const normName = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
const squash = (s: string) => normName(s).replace(/ /g, '');

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const similarity = (a: string, b: string) => (a || b ? 1 - editDistance(a, b) / Math.max(a.length, b.length) : 0);

function wordFit(a: string, b: string): number {
  if (a === b) return 1;
  // An initial fits a word that starts with it, but is weak evidence.
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 0.8 : 0;
  const s = similarity(a, b);
  return s >= 0.75 ? s : 0;
}

/** 0–1: how well every word of `label` is accounted for by `name`. */
export function nameScore(label: string, name: string): number {
  const a = normName(label).split(' ').filter(Boolean);
  const b = normName(name).split(' ').filter(Boolean);
  if (!a.length || !b.length) return 0;
  const free = [...b];
  let got = 0;
  let weight = 0;
  for (const w of [...a].sort((x, y) => y.length - x.length)) {
    weight += w.length;
    let best = -1;
    let bestFit = 0;
    free.forEach((x, i) => {
      const f = wordFit(w, x);
      if (f > bestFit) [best, bestFit] = [i, f];
    });
    if (best >= 0) {
      got += bestFit * w.length;
      free.splice(best, 1);
    }
  }
  const words = got / weight - 0.02 * free.filter((w) => w.length > 1).length;
  const whole = similarity(squash(label), squash(name));
  return Math.max(0, words, whole >= 0.85 ? whole : 0);
}

export function matchPerson(who: Who, roster: RosterPerson[], picks: Record<string, string> = {}): Match {
  const byId = (id: string) => roster.find((p) => p.empId === id);
  const pick = picks[pickKey(who)];
  if (pick === 'skip') return { empId: null, how: 'skipped', score: 0, guesses: [] };
  if (pick && byId(pick)) return { empId: pick, how: 'picked', score: 1, guesses: [] };
  if (who.empId && byId(who.empId)) return { empId: who.empId, how: 'id', score: 1, guesses: [] };
  const email = who.email?.trim().toLowerCase();
  const mail = email ? roster.find((p) => p.email.toLowerCase() === email) : undefined;
  if (mail) return { empId: mail.empId, how: 'email', score: 1, guesses: [] };

  const exact = roster.filter((p) => squash(p.name) === squash(who.label));
  if (who.label && exact.length === 1) return { empId: exact[0].empId, how: 'exact', score: 1, guesses: [] };

  const ranked = roster
    .map((p) => {
      // Work emails are first.last, which is often exactly how the name is typed.
      const local = p.email.split('@')[0].replace(/[._-]+/g, ' ');
      return { p, score: Math.max(nameScore(who.label, p.name), nameScore(who.label, local)) };
    })
    .sort((x, y) => y.score - x.score);
  const [first, second] = ranked;
  const guesses = ranked.filter((r) => r.score >= 0.4).slice(0, 4).map((r) => r.p.empId);
  if (first && first.score >= ACCEPT && first.score - (second?.score ?? 0) >= MARGIN) {
    return { empId: first.p.empId, how: 'close', score: first.score, guesses };
  }
  return { empId: null, how: 'none', score: first?.score ?? 0, guesses };
}

/** One key per spelling, so a hand pick sticks for every later upload. */
export const pickKey = (w: Who) => squash(w.label) || (w.email ?? '').toLowerCase() || w.empId || '';
