// Rebuilds rows shaped like the Nov '26 Final Amount Sheet from raw data and
// checks the export cell for cell. People are made up (IDs 9xxx), so no real
// pay is stored in this public repo; the amounts mirror the sheet's cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/lib/csv.ts';
import { parsePolicy } from '../src/lib/policy.ts';
import { buildStore, compute, rosterFor, type Result } from '../src/lib/engine.ts';
import { EXPORT_HEADERS, buildExport, buildExportRow, exportFileName, toCsv } from '../src/lib/export.ts';

const read = (f: string) => readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8');
const policy = parsePolicy(parseCsv(read('policy.csv')).raw);
const TODAY = '2026-12-21';
const csv = (s: string) => parseCsv(s.trim());

const team = `Month,Emp ID,Emp Name,Emp Email,IS City,Manager Name,Manager Email,Manager Emp ID
November,9000,Test Head,test.head@example.com,PAN,,,
November,9001,Test Hq One,hq.one@example.com,Bengaluru,Test Head,test.head@example.com,9000
November,9002,Test Lq Two,lq.two@example.com,Chennai,Test Head,test.head@example.com,9000
November,9004,Test Lead Four,lead.four@example.com,HYD,Test Head,test.head@example.com,9000
November,9003,Test Hq Three,hq.three@example.com,HYD,Test Lead Four,lead.four@example.com,9004
November,9005,Test Five,five@example.com,NCR,Test Head,test.head@example.com,9000`;

// Nov 2026 starts on a Sunday: weekdays below are Mon 2nd – Mon 23rd.
const weekdays = ['02', '03', '04', '05', '06', '09', '10', '11', '12', '13', '16', '17', '18', '19', '20', '23'];
const meetings = [
  // 9001 (HQ): 8 days × 3 (₹500) + 8 days × 2 (₹200) = ₹5,600
  ...weekdays.map((d, i) => `2026-11-${d},9001,${i < 8 ? 3 : 2}`),
  // 9002 (LQ): 3 weekdays × 1 meeting (₹200) = ₹600
  '2026-11-02,9002,1', '2026-11-03,9002,1', '2026-11-04,9002,1',
  // 9003: some meetings, but under target
  '2026-11-02,9003,3', '2026-11-03,9003,2',
].join('\n');

const monthly = `Month,Emp ID,Type,Total Target,Total Achieved,EC Target,EC Achieved,Bonus Incentive,Manager Incentive,Arrears
Nov' 26,9001,HQ,36,37,10,9,,,
Nov' 26,9002,LQ,15,20,2,2,800,,
Nov' 26,9003,HQ,27,22,10,8,1500,,
Nov' 26,9004,,,,,,,5000,
Nov' 26,9005,,,,,,,,1600`;

const weekly = `Week Start,Emp ID,Weekly Target,Weekly Achieved
2026-11-02,9001,10,10
2026-11-02,9002,4,5
2026-11-09,9002,4,5
2026-11-16,9002,4,4
2026-11-02,9003,8,9`;

const store = buildStore(policy, {
  team: csv(team), meetings: csv(`Date,Emp ID,Meetings\n${meetings}`),
  monthly: csv(monthly), weekly: csv(weekly), ecVisits: csv('Date,Emp ID,EC Visits\n'),
}, TODAY);
const people = rosterFor(store, '2026-11').people;
const results: Result[] = people.map((p) => compute(store, p, '2026-11', TODAY, people));
const row = (id: string) => buildExportRow(results.find((r) => r.person.empId === id)!).cells;

// Each line is one case from the Nov '26 sheet: unlocked HQ, unlocked LQ with a
// bonus, locked (bonus only), manager-only, arrears-only.
const SHEET: Record<string, string[]> = {
  '9001': ['9001', 'Bengaluru', 'Test Hq One', 'hq.one@example.com', '102.78%', 'IS', 'HQ', '₹5,600', '₹1,500', '₹3,000', '₹3,150', '₹0', '-', '-', '13,250.00'],
  '9002': ['9002', 'Chennai', 'Test Lq Two', 'lq.two@example.com', '133.33%', 'IS', 'LQ', '₹600', '₹7,500', '₹5,000', '₹700', '₹800', '-', '-', '14,600.00'],
  '9003': ['9003', 'HYD', 'Test Hq Three', 'hq.three@example.com', '81.48%', 'IS', 'HQ', '-', '-', '-', '-', '₹1,500', '-', '-', '1,500.00'],
  '9004': ['9004', 'HYD', 'Test Lead Four', 'lead.four@example.com', '-', '-', '-', '-', '-', '-', '-', '-', '₹5,000', '-', '5,000.00'],
  '9005': ['9005', 'NCR', 'Test Five', 'five@example.com', '-', '-', '-', '-', '-', '-', '-', '-', '-', '₹1,600', '1,600.00'],
};

test('export header matches the final amount sheet', () => {
  const header = "EMP Code,City,Team Members,Mail,MTD TVA,Designation,Type,Daily Incentives,Weekly Incentives,Monthly Incentives,EC / Office Incentives,Bonus Incentive,Manager Incentive,Arrears,Total Incentives";
  assert.equal(EXPORT_HEADERS.join(','), header);
});

for (const [id, expected] of Object.entries(SHEET)) {
  test(`export row: ${expected[2]} is laid out like the Nov sheet`, () => {
    assert.deepEqual(row(id), expected);
  });
}

test('grand total row, file name and CSV layout', () => {
  const five = results.filter((r) => r.person.empId in SHEET);
  const sheet = buildExport(five, { onlyPaid: true });
  assert.equal(sheet.rows.length, 5);
  assert.equal(sheet.grand, 13250 + 14600 + 1500 + 5000 + 1600);
  assert.deepEqual(sheet.totalRow, ['Grand Total Amount', '', '', '', '', '', '', '₹6,200', '₹9,000', '₹8,000', '₹3,850', '₹2,300', '₹5,000', '₹1,600', '35,950.00']);
  // roster order, with the manager-only row (9004, listed before 9003) moved to the bottom
  assert.deepEqual(sheet.rows.map((r) => r.cells[0]), ['9001', '9002', '9003', '9005', '9004']);
  const out = toCsv(sheet.rows, sheet.totalRow).split('\n');
  assert.equal(out.length, 1 + 5 + 1 + 1);
  assert.equal(out[6], ',,,,,,,,,,,,,,');
  assert.ok(out[7].startsWith('Grand Total Amount,'));
  assert.equal(buildExport(results).rows.length, 6, 'everyone by default');
  assert.equal(exportFileName('2026-11', { live: false, sample: false }), "IS Rolling Incentives Nov' 26 - Final Amount Sheet.csv");
  assert.equal(exportFileName('2026-12', { live: true, sample: true }), "SAMPLE - IS Rolling Incentives Dec' 26 - Final Amount Sheet (MTD).csv");
});
