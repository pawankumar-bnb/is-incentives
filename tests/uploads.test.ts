// Uploaded CSVs → one overall sheet. People, customers and amounts here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/lib/csv.ts';
import { parsePolicy } from '../src/lib/policy.ts';
import { buildStore, compute, rosterFor } from '../src/lib/engine.ts';
import { buildExport } from '../src/lib/export.ts';
import { matchPerson, type RosterPerson } from '../src/lib/match.ts';
import { ReadError, dateReader, readUpload, type UploadKind } from '../src/lib/readers.ts';
import { addUpload, applyUploads, monthWeeks, type Uploads } from '../src/lib/uploads.ts';

const policy = parsePolicy(parseCsv(readFileSync(new URL('../public/data/policy.csv', import.meta.url), 'utf8')).raw);
const TODAY = '2026-12-22';
const none = parseCsv('');
const team = parseCsv(`Month,Emp ID,Emp Name,Emp Email,IS City,Manager Name,Manager Email,Manager Emp ID
December,9000,Lead Person,lead.person@example.com,HYD,,,
December,9001,Ravi Shankar Iyer,ravi.iyer@example.com,HYD,Lead Person,lead.person@example.com,9000
December,9002,Meena Kumari P,meena.kumari@example.com,HYD,Lead Person,lead.person@example.com,9000
December,9003,Arjun Das,arjun.das@example.com,NCR,Lead Person,lead.person@example.com,9000
December,9004,Arjun Dev,arjun.dev@example.com,NCR,Lead Person,lead.person@example.com,9000`);
const base = { team, meetings: none, monthly: none, weekly: none, ecVisits: none };
const roster: RosterPerson[] = team.rows.map((r) => ({ empId: r.empid, name: r.empname, email: r.empemail }));

const load = (files: [UploadKind, string, string?][], month = '2026-12'): Uploads =>
  files.reduce<Uploads>((u, [kind, text, name], i) => addUpload(u, readUpload(kind, text, TODAY), name ?? `${kind}${i}.csv`, month, `2026-12-22T00:00:0${i}Z`), { files: [], picks: {} });
const run = (u: Uploads, ym = '2026-12') => {
  const { tables, names } = applyUploads(base, u, TODAY);
  const store = buildStore(policy, tables, TODAY);
  const people = rosterFor(store, ym).people;
  const results = people.map((p) => compute(store, p, ym, TODAY, people));
  return { names, results, of: (id: string) => results.find((r) => r.person.empId === id)! };
};

// Same traps as the real sheet: "Date" is the booking day, "date" the meeting day (month first).
const HEAD = 'CRN,Customer Name,IS,Meeting type,Date,Date 1,date,Month,status';
const row = (is: string, day: string, type = 'Site visit', status = 'Completed') => `CRN1,Secret Customer,${is},${type},2026-11-30 10:00:00,2026-12-${day.padStart(2, '0')} 11:00:00,12/${Number(day)}/2026,December-2026,${status}`;
const PIPE = [HEAD, ...['1', '1', '1', '2', '2'].map((d) => row('ravi iyer', d)), row('MEENA KUMARI', '5', 'Meeting Customer at experience center'), row('Meena Kumari', '5', 'Meeting Customer at office', 'Completed Not Marked'), row('Meena Kumari', '6', 'Site visit', 'Cancelled'), row('Arjun', '3')].join('\n');

test('names: near spellings match, a tie between two people is never guessed', () => {
  const m = (label: string) => matchPerson({ label }, roster);
  assert.equal(m('Ravi Iyer').empId, '9001');
  assert.equal(m('RaviShankar Iyer').empId, '9001');
  assert.equal(m('Meena Kumary').empId, '9002');
  assert.equal(m('arjun  das').how, 'exact');
  assert.equal(m('Arjun').empId, null, 'two Arjuns');
  assert.deepEqual(m('Arjun').guesses.slice(0, 2).sort(), ['9003', '9004']);
  assert.equal(m('Someone Else').empId, null);
  assert.equal(matchPerson({ label: 'Someone Else', email: 'ARJUN.DEV@example.com' }, roster).empId, '9004');
  assert.equal(matchPerson({ label: 'Arjun' }, roster, { arjun: '9004' }).how, 'picked');
  assert.equal(matchPerson({ label: 'Ravi Iyer' }, roster, { raviiyer: 'skip' }).empId, null);
});

test('dates: the whole column decides between day-first and month-first', () => {
  assert.equal(dateReader(['12/1/2026', '12/13/2026'], TODAY)('12/1/2026'), '2026-12-01');
  assert.equal(dateReader(['1/12/2026', '13/12/2026'], TODAY)('1/12/2026'), '2026-12-01');
  // Only days 1–12 so far: one month beats many.
  assert.equal(dateReader(['12/1/2026', '12/2/2026', '12/3/2026'], TODAY)('12/2/2026'), '2026-12-02');
  assert.equal(dateReader(['1/12/2026', '2/12/2026'], TODAY)('2/12/2026'), '2026-12-02');
});

test('pipeline: counts by meeting day, finds EC and office visits, stores no customer data', () => {
  const p = readUpload('pipeline', PIPE, TODAY);
  assert.equal(p.rows, 8, 'the cancelled row is out');
  assert.ok(!JSON.stringify(p).includes('Secret') && !JSON.stringify(p).includes('CRN1'));
  const { of, names } = run(load([['pipeline', PIPE]]));
  const ravi = of('9001');
  assert.deepEqual([ravi.days[0].count, ravi.days[1].count], [3, 2]);
  assert.equal(ravi.dailyPotential, 500 + 200);
  assert.equal(ravi.eligibility.state, 'pending', 'no targets yet');
  assert.deepEqual([of('9002').ecVisits, of('9002').ecPotential], [2, 700]);
  assert.deepEqual(names.filter((n) => !n.match.empId).map((n) => n.who.label), ['Arjun']);
});

test('pipeline: title rows, #N/A cells and email columns; a newer export replaces the older days', () => {
  const p = `My tab,,\n,,\nIS,Mail ID,date\n#N/A,ravi.iyer@example.com,12/20/2026\nRavi,#N/A,12/20/2026`;
  assert.equal(run(load([['pipeline', p]])).of('9001').meetingsInMonth, 2);
  const newer = `${PIPE}\n${row('Ravi Iyer', '7')}`;
  assert.equal(run(load([['pipeline', PIPE], ['pipeline', newer]])).of('9001').meetingsInMonth, 6);
});

const TARGETS = `KPI,,,,,,,,,
Team Members,Type,Month Target (F2F),Month Target (EC / Office Visit),Month Total Target,W1 Total Target,W2 Total Target,W3 Total Target,W4 Total Target,W5 Total Target
Ravi Shankar Iyer,HQ,5,0,5,5,,,,
Meena Kumari P,LQ,10,2,12,2,2,2,2,4
Lead Person,HQ,1,,1,,,,,`;
const BONUS = `Bonus 2nd-5th,,,,,,
Meetings,Amount,,Team Members,Mail,Type,Amount
3,junk slab,,Ravi Shankar Iyer,ravi.iyer@example.com,HQ,"₹1,500"
,,,Arjun Das,,HQ,800
,,,Total,,,2300`;
const ADHOC = `Team Members,Amount,Category
Ravi Iyer,250,Referral
Lead Person,5000,Manager Incentive
Arjun Dev,1600,Arrears`;

test('all four files land in the overall sheet', () => {
  const u = load([['pipeline', PIPE], ['targets', TARGETS], ['bonus', BONUS], ['adhoc', ADHOC]]);
  const { results, of } = run(u);
  const ravi = of('9001');
  assert.equal(ravi.eligibility.state, 'met', '100% of target with an EC target of 0');
  assert.deepEqual([ravi.weeks[0].weekStart, ravi.weeks[0].weekEnd], ['2026-12-01', '2026-12-06']);
  const sheet = buildExport(results);
  assert.deepEqual(sheet.headers.slice(-3), ['Arrears', 'Ad Hoc Incentives', 'Total Incentives']);
  const cells = (id: string) => sheet.rows.find((r) => r.cells[0] === id)!.cells.slice(4);
  assert.deepEqual(cells('9001'), ['100.00%', 'IS', 'HQ', '₹700', '₹1,500', '₹3,000', '₹0', '₹1,500', '-', '-', '₹250', '6,950.00']);
  assert.deepEqual(cells('9000'), ['-', '-', '-', '-', '-', '-', '-', '-', '₹5,000', '-', '-', '5,000.00'], 'a manager is paid as a manager only');
  assert.equal(of('9003').bonus, 800);
  assert.equal(of('9004').arrears, 1600);
  assert.equal(sheet.grand, 6950 + 5000 + 800 + 1600);
});

test('before targets: amounts show only when asked for', () => {
  const { results } = run(load([['pipeline', PIPE]]));
  assert.equal(buildExport(results).grand, 0);
  const early = buildExport(results, { beforeTargets: true });
  assert.equal(early.grand, 700 + 700);
  assert.equal(early.rows.find((r) => r.cells[0] === '9001')!.cells[7], '₹700');
});

test('the same bonus file twice counts once; two contests add up', () => {
  assert.equal(run(load([['bonus', BONUS, 'bonus.csv'], ['bonus', BONUS, 'bonus (1).csv']])).of('9001').bonus, 1500);
  const second = 'Team Members,Final Amount\nRavi Iyer,700';
  assert.equal(run(load([['bonus', BONUS, 'one.csv'], ['bonus', second, 'two.csv']])).of('9001').bonus, 2200);
});

test('targets for one month never leak into another', () => {
  const u = load([['targets', TARGETS]], '2026-11');
  const { of } = run({ ...u, files: [...load([['pipeline', PIPE]]).files, ...u.files] });
  assert.equal(of('9001').totalTarget, null);
  assert.equal(of('9001').eligibility.state, 'pending');
  assert.equal(of('9002').segment, 'LQ', 'the type does carry over');
  assert.equal(of('9002').segmentFrom, '2026-11');
});

test('weeks fold short ends into the number of weekly targets', () => {
  const days = (ym: string, n: number) => monthWeeks(ym, n).map(([a, b]) => `${Number(a.slice(8))}-${Number(b.slice(8))}`);
  assert.deepEqual(days('2026-11', 4), ['1-8', '9-15', '16-22', '23-30']);
  assert.deepEqual(days('2026-12', 5), ['1-6', '7-13', '14-20', '21-27', '28-31']);
  assert.deepEqual(days('2026-12', 4), ['1-6', '7-13', '14-20', '21-31']);
});

test('wrong files say what is wrong', () => {
  assert.throws(() => readUpload('pipeline', BONUS, TODAY), ReadError);
  assert.throws(() => readUpload('bonus', 'a,b\n1,2', TODAY), ReadError);
  assert.throws(() => readUpload('targets', PIPE, TODAY), ReadError);
  assert.throws(() => readUpload('bonus', 'PK\u0003\u0004zip', TODAY), /Excel workbook/);
});

test('days after the last data are "no data yet", not zero', () => {
  const ravi = run(load([['pipeline', PIPE]])).of('9001'); // data ends on the 5th, today is the 22nd
  assert.equal(ravi.dataTill, '2026-12-05');
  assert.deepEqual([ravi.days[3].count, ravi.days[4].count, ravi.days[5].count], [0, 0, null]);
  assert.ok(!ravi.nudges.some((n) => n.text.includes('today')));
});
