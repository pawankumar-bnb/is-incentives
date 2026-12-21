// Reads the incentive policy straight from the policy sheet (same layout as
// "IS Rolling Incentives - policy"). Change an amount or a threshold in the sheet
// and the site follows; no code change needed.

export type Op = '>=' | '>';
export type SegmentKey = 'HQ' | 'LQ';

export interface Slab {
  op: Op;
  threshold: number; // meetings (daily) or percent (weekly / monthly / manager)
  amount: number;
  label: string; // as written in the sheet
}

export interface TargetCombo {
  totalPct: number;
  ecPct: number;
  label: string;
}

export interface SegmentRules {
  key: SegmentKey;
  title: string;
  weekday: Slab[];
  weekend: Slab[];
  /** Any one of these unlocks the month's incentives (they are alternatives). */
  targetCombos: TargetCombo[];
  /** Gate: at least this many meetings in the month. */
  minMonthlyMeetings: number | null;
  conditionNotes: string[];
}

export interface Policy {
  title: string;
  segments: Record<SegmentKey, SegmentRules>;
  weekly: Slab[];
  monthly: Slab[];
  manager: Slab[];
  ecPerVisit: number;
  references: { label: string; ref: string }[];
  parsedFrom: 'sheet' | 'defaults';
  warnings: string[];
}

const slab = (op: Op, threshold: number, amount: number, label: string): Slab => ({ op, threshold, amount, label });

/** The Nov '26 policy, used only if the sheet cannot be read. */
export const DEFAULT_POLICY: Policy = {
  title: 'Incentive Plan for IS',
  segments: {
    HQ: {
      key: 'HQ',
      title: 'HQ IS',
      weekday: [slab('>=', 2, 200, '2 meetings on a weekday'), slab('>=', 3, 500, '>= 3 meetings on a weekday')],
      weekend: [slab('>=', 3, 500, '>= 3 meetings on a Saturday / Sunday'), slab('>=', 5, 1000, '>= 5 meetings on a Saturday / Sunday')],
      targetCombos: [
        { totalPct: 100, ecPct: 70, label: 'Achieve 100% total target AND 70% EC target' },
        { totalPct: 125, ecPct: 35, label: 'Achieve 125% total target AND 35% EC target' },
        { totalPct: 150, ecPct: 0, label: 'Achieve 150% total target AND 0% EC target' },
      ],
      minMonthlyMeetings: null,
      conditionNotes: [],
    },
    LQ: {
      key: 'LQ',
      title: 'LQ / CP IS',
      weekday: [slab('>=', 1, 200, '1 meeting on a weekday'), slab('>=', 2, 500, '>= 2 meetings on a weekday')],
      weekend: [slab('>=', 2, 500, '>= 2 meetings on a Saturday / Sunday'), slab('>=', 4, 1000, '>= 4 meetings on a Saturday / Sunday')],
      targetCombos: [{ totalPct: 100, ecPct: 70, label: 'Achieve 100% and above total target AND 70% EC target' }],
      minMonthlyMeetings: 5,
      conditionNotes: [],
    },
  },
  weekly: [slab('>=', 100, 1500, '100% weekly target'), slab('>=', 125, 3000, '125% weekly target'), slab('>=', 150, 5000, '150% weekly target')],
  monthly: [slab('>=', 100, 3000, '100% monthly target'), slab('>=', 125, 5000, '125% monthly target'), slab('>=', 150, 10000, '150% monthly target')],
  manager: [slab('>', 100, 10000, '>100% monthly target')],
  ecPerVisit: 350,
  references: [],
  parsedFrom: 'defaults',
  warnings: [],
};

const firstNumber = (s: string): number | null => {
  const m = String(s ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};

const opOf = (s: string): Op => (/>=|≥|at least|and above|or more|\+/i.test(s) ? '>=' : />/.test(s) ? '>' : '>=');

type Section = 'HQ' | 'LQ' | 'MANAGER' | 'WEEKLY' | 'MONTHLY' | null;

function sectionOf(text: string): Section | 'skip' {
  const t = text.toLowerCase();
  if (/^for\s+hq/.test(t)) return 'HQ';
  if (/^for\s+(lq|cp)/.test(t)) return 'LQ';
  if (/manager/.test(t)) return 'MANAGER';
  if (/weekly/.test(t)) return 'WEEKLY';
  if (/monthly/.test(t)) return 'MONTHLY';
  if (/incentive plan/.test(t)) return 'skip';
  return null;
}

function emptySegment(key: SegmentKey, title: string): SegmentRules {
  return { key, title, weekday: [], weekend: [], targetCombos: [], minMonthlyMeetings: null, conditionNotes: [] };
}

function readCondition(seg: SegmentRules, text: string) {
  const t = text.trim();
  if (!t || !/\d/.test(t)) return;
  const total = t.match(/(\d+(?:\.\d+)?)\s*%[^%]*?total/i);
  const ec = t.match(/(\d+(?:\.\d+)?)\s*%\s*EC/i);
  // A route that needs no EC can be written "0% EC target", "no EC", "without EC" or with no EC at all.
  const noEc = !ec && (/\b(no|without|any)\s+EC\b/i.test(t) || !/\bEC\b/i.test(t));
  if (total && (ec || noEc)) {
    seg.targetCombos.push({ totalPct: Number(total[1]), ecPct: ec ? Number(ec[1]) : 0, label: t });
    return;
  }
  // The audit-unqualification line is not applied (confirmed not required, Dec 2026).
  if (/audit/i.test(t)) return;
  const minMeet = t.match(/at\s*least\s*(\d+)\s*meetings?/i);
  if (minMeet) {
    seg.minMonthlyMeetings = Number(minMeet[1]);
    return;
  }
  seg.conditionNotes.push(t);
}

const byThreshold = (a: Slab, b: Slab) => a.threshold - b.threshold;

/** Parses the policy sheet given as rows of cells. */
export function parsePolicy(raw: string[][]): Policy {
  const warnings: string[] = [];
  const HQ = emptySegment('HQ', 'HQ IS');
  const LQ = emptySegment('LQ', 'LQ / CP IS');
  const weekly: Slab[] = [];
  const monthly: Slab[] = [];
  const manager: Slab[] = [];
  const references: { label: string; ref: string }[] = [];
  let ecPerVisit: number | null = null;
  let title = 'Incentive Plan for IS';
  let section: Section = null;

  for (const cells of raw) {
    const c = (i: number) => String(cells[i] ?? '').trim();
    const label = c(0);
    const amountCell = c(1);

    // Reference sheets listed on the right ("meta" / "Links").
    const metaLabel = c(6);
    if (metaLabel && !/^meta$/i.test(metaLabel)) references.push({ label: metaLabel, ref: c(7) });

    if (!label) continue;

    if (/visit/i.test(label) && firstNumber(amountCell) != null) {
      ecPerVisit = firstNumber(amountCell);
      continue;
    }

    const sec = sectionOf(label);
    const isSlabRow = firstNumber(label) != null && firstNumber(amountCell) != null;
    if (!isSlabRow) {
      if (sec === 'skip') title = label;
      else if (sec) section = sec;
      // Header rows can also carry a condition (column D) in some layouts.
      if (section === 'HQ' || section === 'LQ') readCondition(section === 'HQ' ? HQ : LQ, c(3));
      continue;
    }

    const amount = firstNumber(amountCell)!;
    const threshold = firstNumber(label)!;
    const op = opOf(label);

    if (section === 'HQ' || section === 'LQ') {
      const seg = section === 'HQ' ? HQ : LQ;
      const weekend = /sat|sun|weekend|holiday/i.test(label);
      (weekend ? seg.weekend : seg.weekday).push(slab(op, threshold, amount, label));
      readCondition(seg, c(3));
    } else if (section === 'WEEKLY') weekly.push(slab(op, threshold, amount, label));
    else if (section === 'MONTHLY') monthly.push(slab(op, threshold, amount, label));
    else if (section === 'MANAGER') manager.push(slab(op, threshold, amount, label));
    else warnings.push(`Row "${label}" is outside any known section and was skipped.`);
  }

  const D = DEFAULT_POLICY;
  const fill = <T,>(got: T[], fallback: T[], what: string): T[] => {
    if (got.length) return got;
    warnings.push(`No ${what} found in the policy sheet; using the Nov '26 values.`);
    return fallback;
  };

  const finishSeg = (seg: SegmentRules, def: SegmentRules): SegmentRules => ({
    ...seg,
    weekday: fill(seg.weekday, def.weekday, `${def.title} weekday slabs`).sort(byThreshold),
    weekend: fill(seg.weekend, def.weekend, `${def.title} weekend slabs`).sort(byThreshold),
    targetCombos: fill(seg.targetCombos, def.targetCombos, `${def.title} eligibility conditions`),
  });

  if (ecPerVisit == null) warnings.push("No EC / office visit rate found; using ₹350 per visit.");

  return {
    title,
    segments: { HQ: finishSeg(HQ, D.segments.HQ), LQ: finishSeg(LQ, D.segments.LQ) },
    weekly: fill(weekly, D.weekly, 'weekly slabs').sort(byThreshold),
    monthly: fill(monthly, D.monthly, 'monthly slabs').sort(byThreshold),
    manager: fill(manager, D.manager, 'manager slabs').sort(byThreshold),
    ecPerVisit: ecPerVisit ?? D.ecPerVisit,
    references,
    parsedFrom: 'sheet',
    warnings,
  };
}

export const meets = (s: Slab, value: number) => (s.op === '>' ? value > s.threshold : value >= s.threshold);

/** Highest slab reached (slabs are not added together). */
export function bestSlab(slabs: Slab[], value: number | null): Slab | null {
  if (value == null) return null;
  let best: Slab | null = null;
  for (const s of slabs) if (meets(s, value) && (!best || s.amount > best.amount)) best = s;
  return best;
}

/** The next slab above the current value, if any. */
export function nextSlab(slabs: Slab[], value: number | null): Slab | null {
  const current = bestSlab(slabs, value);
  return slabs.find((s) => s.amount > (current?.amount ?? 0) && (value == null || !meets(s, value))) ?? null;
}
