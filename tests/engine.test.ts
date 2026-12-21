import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/lib/csv.ts';
import { parseMonth, parseDate } from '../src/lib/dates.ts';
import { bestSlab, parsePolicy, DEFAULT_POLICY } from '../src/lib/policy.ts';
import { buildStore, compute, monthOptions, rosterFor } from '../src/lib/engine.ts';

const policyCsv = readFileSync(new URL('../public/data/policy.csv', import.meta.url), 'utf8');
const teamCsv = readFileSync(new URL('../public/data/team.csv', import.meta.url), 'utf8');
const policy = parsePolicy(parseCsv(policyCsv).raw);
const TODAY = '2026-12-21';

test('policy sheet parses to the Nov 26 rules', () => {
  assert.deepEqual(policy.warnings, []);
  assert.equal(policy.ecPerVisit, 350);
  const strip = (p: typeof policy) => ({
    hq: p.segments.HQ.weekday.concat(p.segments.HQ.weekend).map((s) => [s.op, s.threshold, s.amount]),
    lq: p.segments.LQ.weekday.concat(p.segments.LQ.weekend).map((s) => [s.op, s.threshold, s.amount]),
    weekly: p.weekly.map((s) => [s.op, s.threshold, s.amount]),
    monthly: p.monthly.map((s) => [s.op, s.threshold, s.amount]),
    manager: p.manager.map((s) => [s.op, s.threshold, s.amount]),
    hqCombos: p.segments.HQ.targetCombos.map((c) => [c.totalPct, c.ecPct]),
    lqCombos: p.segments.LQ.targetCombos.map((c) => [c.totalPct, c.ecPct]),
    lqGates: [p.segments.LQ.minMonthlyMeetings],
    hqGates: [p.segments.HQ.minMonthlyMeetings],
  });
  assert.deepEqual(strip(policy), strip(DEFAULT_POLICY));
  assert.equal(policy.manager[0].op, '>');
  assert.deepEqual(policy.references.map((r) => r.label), ['Daily incentives Calculations', 'IS Mail', 'Channel Tagging', 'Inside Sales MIS', 'KPI sheet']);
});

test('daily slabs: highest slab only, never added together', () => {
  const { HQ, LQ } = policy.segments;
  const amt = (s: ReturnType<typeof bestSlab>) => s?.amount ?? 0;
  assert.deepEqual([0, 1, 2, 3, 7].map((n) => amt(bestSlab(HQ.weekday, n))), [0, 0, 200, 500, 500]);
  assert.deepEqual([2, 3, 4, 5, 9].map((n) => amt(bestSlab(HQ.weekend, n))), [0, 500, 500, 1000, 1000]);
  assert.deepEqual([0, 1, 2, 5].map((n) => amt(bestSlab(LQ.weekday, n))), [0, 200, 500, 500]);
  assert.deepEqual([1, 2, 3, 4].map((n) => amt(bestSlab(LQ.weekend, n))), [0, 500, 500, 1000]);
  assert.equal(amt(bestSlab(policy.manager, 100)), 0, 'manager needs strictly more than 100%');
  assert.equal(amt(bestSlab(policy.manager, 100.5)), 10000);
  assert.deepEqual([99, 100, 124, 125, 149, 150, 200].map((p) => amt(bestSlab(policy.monthly, p))), [0, 3000, 3000, 5000, 5000, 10000, 10000]);
  assert.deepEqual([99, 100, 125, 150].map((p) => amt(bestSlab(policy.weekly, p))), [0, 1500, 3000, 5000]);
});

test('month and date parsing', () => {
  assert.equal(parseMonth('December', TODAY), '2026-12');
  assert.equal(parseMonth('January', TODAY), '2027-01');
  assert.equal(parseMonth('November', TODAY), '2026-11');
  assert.equal(parseMonth("Nov' 26", TODAY), '2026-11');
  assert.equal(parseMonth('2026-11-01T00:00:00Z', TODAY), '2026-11');
  assert.equal(parseDate('05/11/2026'), '2026-11-05');
  assert.equal(parseDate('2026-11-05T00:00:00+05:30'), '2026-11-05');
});

const csv = (s: string) => parseCsv(s.trim());

function storeWith(meetings: string, monthly: string, weekly = 'Week Start,Emp ID,Weekly Target\n', ec = 'Date,Emp ID,EC Visits\n') {
  return buildStore(policy, { team: csv(teamCsv), meetings: csv(meetings), monthly: csv(monthly), weekly: csv(weekly), ecVisits: csv(ec) }, TODAY);
}

test('team mapping: December roster, used for November too', () => {
  const s = storeWith('Date,Emp ID,Meetings\n', 'Month,Emp ID\n');
  const dec = rosterFor(s, '2026-12');
  assert.equal(dec.people.length, 47);
  assert.equal(rosterFor(s, '2026-11').from, '2026-12');
  assert.deepEqual(monthOptions(s, '2026-12', '2026-11'), ['2026-12', '2026-11']);
  assert.ok(s.warnings.some((w) => w.includes('Prashant Madesh')), 'flags the manager name spelling');
});

test('HQ IS in a closed month: eligible, all components', () => {
  // Arun Achari, 2332. Nov 2026: Sat 7th, Mon 9th, Tue 10th, Wed 11th.
  const s = storeWith(
    `Date,Emp ID,Meetings
2026-11-07,2332,5
2026-11-09,2332,2
2026-11-10,2332,3
2026-11-11,2332,1
2026-11-12,2332,30`,
    `Month,Emp ID,Segment,Total Target,EC Target,EC Achieved
November,2332,HQ,40,10,7`,
    `Week Start,Emp ID,Weekly Target
2026-11-09,2332,30`,
  );
  const p = rosterFor(s, '2026-11').people.find((x) => x.empId === '2332')!;
  const r = compute(s, p, '2026-11', TODAY, rosterFor(s, '2026-11').people);
  assert.equal(r.totalAchieved, 41); // counted from daily meetings
  assert.ok(Math.abs(r.totalPct! - 102.5) < 1e-9);
  assert.equal(r.ecPct, 70);
  assert.equal(r.eligibility.state, 'met');
  // 5 on Sat → 1000, 2 → 200, 3 → 500, 1 → 0, 30 → 500
  assert.equal(r.dailyEarned, 2200);
  assert.equal(r.monthlyAmount, 3000);
  assert.equal(r.weeks[0].achieved, 36); // 9th–15th
  assert.equal(r.weeklyAmount, 1500); // 36 / 30 = 120% → 100% slab
  assert.equal(r.ecAmount, 7 * 350);
  assert.equal(r.total, 2200 + 3000 + 1500 + 2450);
});

test('HQ: second route (125% total + 35% EC) also unlocks; neither route → locked', () => {
  const run = (ach: number, ec: number) => {
    const s = storeWith('Date,Emp ID,Meetings\n2026-11-09,2332,3', `Month,Emp ID,Segment,Total Target,Total Achieved,EC Target,EC Achieved\n2026-11,2332,HQ,40,${ach},10,${ec}`);
    const people = rosterFor(s, '2026-11').people;
    return compute(s, people.find((x) => x.empId === '2332')!, '2026-11', TODAY, people);
  };
  assert.equal(run(50, 4).eligibility.state, 'met'); // 125% + 40%
  assert.equal(run(48, 4).eligibility.state, 'not_met'); // 120% + 40%
  assert.equal(run(48, 4).dailyEarned, 0);
  assert.equal(run(48, 4).monthlyPotential, 3000);
  assert.equal(run(48, 4).monthlyAmount, 0, 'locked month pays no slab money (Nov final sheet)');
  assert.equal(run(48, 4).locked, 500 + 3000 + 4 * 350); // daily + monthly + EC visits
  assert.equal(run(48, 4).total, 0);
});

test('HQ: third route (150% total + 0% EC) unlocks with no EC at all', () => {
  const run = (monthly: string, ym = '2026-11') => {
    const s = storeWith('Date,Emp ID,Meetings\n2026-11-09,2332,3', monthly);
    const people = rosterFor(s, ym).people;
    return compute(s, people.find((x) => x.empId === '2332')!, ym, TODAY, people);
  };
  const withEc = (ach: number, ec: number) => run(`Month,Emp ID,Segment,Total Target,Total Achieved,EC Target,EC Achieved\n2026-11,2332,HQ,40,${ach},10,${ec}`);
  const ok = withEc(60, 0); // 150% + 0% EC
  assert.equal(ok.eligibility.state, 'met');
  assert.deepEqual(ok.eligibility.checks.map((c) => c.met), [false, false, true]);
  assert.equal(ok.eligibility.checks[2].label, '150% total target (no EC needed)');
  assert.equal(ok.monthlyAmount, 10000);
  assert.equal(ok.dailyEarned, 500);
  assert.equal(withEc(59, 0).eligibility.state, 'not_met', '147.5% with no EC misses every route');
  assert.equal(withEc(59, 0).total, 0);
  assert.equal(withEc(59, 4).eligibility.state, 'met', '147.5% + 40% EC still unlocks through the 125% route');

  // No EC target in the data at all: the 150% route decides on its own.
  const noEc = (ach: number) => run(`Month,Emp ID,Segment,Total Target,Total Achieved\n2026-11,2332,HQ,40,${ach}`);
  assert.equal(noEc(60).eligibility.state, 'met');
  assert.equal(noEc(60).eligibility.checks[2].detail, 'You: 150% total');
  assert.equal(noEc(50).eligibility.state, 'pending', 'below 150%, the EC routes wait for EC data');

  // LQ has no 150% route in the sheet: 200% with no EC stays locked.
  const s = storeWith('Date,Emp ID,Meetings\n2026-11-09,1184,6', 'Month,Emp ID,Segment,Total Target,Total Achieved,EC Target,EC Achieved\n2026-11,1184,LQ,4,8,10,0');
  const people = rosterFor(s, '2026-11').people;
  assert.equal(compute(s, people.find((x) => x.empId === '1184')!, '2026-11', TODAY, people).eligibility.state, 'not_met');
});

test('policy sheet: a route with no EC can be written several ways', () => {
  const combos = (text: string) =>
    parsePolicy([['FOR HQ IS', '', '', 'Condition'], ['2 meetings on a weekday', '200', '', text]]).segments.HQ.targetCombos.map((c) => [c.totalPct, c.ecPct]);
  assert.deepEqual(combos('Achieve 150% total target AND 0% EC target'), [[150, 0]]);
  assert.deepEqual(combos('Achieve 150% total target (no EC needed)'), [[150, 0]]);
  assert.deepEqual(combos('Achieve 150% total target'), [[150, 0]]);
  assert.deepEqual(combos('Achieve 125% total target AND 35% EC target'), [[125, 35]]);
});

test('unlock nudge points at the closest route', () => {
  // Dec (current month): 58 / 40 = 145%, EC 0 / 10. Routes need 7 EC, 4 EC, or 2 meetings.
  const s = storeWith('Date,Emp ID,Meetings\n2026-12-21,2332,2', 'Month,Emp ID,Segment,Total Target,Total Achieved,EC Target,EC Achieved\n2026-12,2332,HQ,40,58,10,0');
  const people = rosterFor(s, '2026-12').people;
  const r = compute(s, people.find((x) => x.empId === '2332')!, '2026-12', TODAY, people);
  const unlock = r.nudges.find((n) => n.text.includes('unlocks ₹'));
  assert.ok(unlock, 'has an unlock nudge');
  assert.match(unlock!.text, /^2 meetings more unlocks/);
});

test('LQ: 5-meeting minimum; the audit line is not applied', () => {
  const run = (audit: string, meetings: string) => {
    const s = storeWith(`Date,Emp ID,Meetings\n${meetings}`, `Month,Emp ID,Segment,Total Target,EC Target,EC Achieved,Audit Unqualified %\n2026-11,1184,LQ,4,10,8,${audit}`);
    const people = rosterFor(s, '2026-11').people;
    return compute(s, people.find((x) => x.empId === '1184')!, '2026-11', TODAY, people);
  };
  const five = '2026-11-09,1184,1\n2026-11-10,1184,2\n2026-11-14,1184,2';
  const ok = run('8', five);
  assert.equal(ok.segment, 'LQ');
  assert.equal(ok.eligibility.state, 'met');
  assert.equal(ok.dailyEarned, 200 + 500 + 500); // weekday 1, weekday 2, Saturday 2
  assert.equal(run('40', five).eligibility.state, 'met', 'audit % is ignored');
  assert.equal(run('', five).eligibility.state, 'met', 'no audit data needed');
  assert.ok(!ok.eligibility.checks.some((c) => /audit/i.test(c.label)));
  assert.equal(run('8', '2026-11-09,1184,4').eligibility.state, 'not_met', 'fewer than 5 meetings');
});

test('manager bonus: team rolled up from their IS, strictly above 100%', () => {
  // Shilpa B (557) manages 5 Chennai IS.
  const ids = ['1823', '1648', '2570', '2592', '2637'];
  const run = (achieved: number) => {
    const rows = ids.map((id, i) => `2026-11,${id},20,${i === 0 ? achieved : 20}`).join('\n');
    const s = storeWith('Date,Emp ID,Meetings\n', `Month,Emp ID,Total Target,Total Achieved\n${rows}`);
    const people = rosterFor(s, '2026-11').people;
    return compute(s, people.find((x) => x.empId === '557')!, '2026-11', TODAY, people);
  };
  assert.equal(run(20).manager!.teamSize, 5);
  assert.equal(run(20).manager!.amount, 0); // exactly 100%
  assert.equal(run(21).manager!.amount, 10000);
});

test('current month: future days are not counted and nudges appear', () => {
  const s = storeWith('Date,Emp ID,Meetings\n2026-12-21,2332,2', 'Month,Emp ID,Segment,Total Target,EC Target,EC Achieved\n2026-12,2332,HQ,40,10,2');
  const people = rosterFor(s, '2026-12').people;
  const r = compute(s, people.find((x) => x.empId === '2332')!, '2026-12', TODAY, people);
  assert.equal(r.days.find((d) => d.date === '2026-12-22')!.count, null);
  assert.equal(r.eligibility.state, 'not_met');
  assert.ok(r.nudges.some((n) => n.text.includes('today')));
});
