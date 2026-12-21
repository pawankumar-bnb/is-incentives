# IS Incentives · Live tracker

A live, animated incentive tracker for the Inside Sales (IS) team. Each person picks their name and a month (the current month is live, past months are closed) and sees exactly what they earned and why: daily meeting slabs, the unlock conditions, weekly and monthly target bonuses, EC visits and the manager bonus.

Live site: https://pawankumar-bnb.github.io/is-incentives/

## How the incentive is worked out

The rules are read from `public/data/policy.csv` (the "IS Rolling Incentives" policy sheet, same layout). Change a number in the sheet and the site follows; no code change.

**Month total = (daily meetings + weekly target + monthly target + EC visits, if unlocked) + bonus + manager incentive + arrears**

| Part | Rule (Nov '26 policy) |
|---|---|
| Daily meetings, HQ IS | Weekday: 2 → ₹200, 3+ → ₹500. Sat/Sun: 3+ → ₹500, 5+ → ₹1,000 |
| Daily meetings, LQ / CP IS | Weekday: 1 → ₹200, 2+ → ₹500. Sat/Sun: 2+ → ₹500, 4+ → ₹1,000 |
| Unlock, HQ | any one of: 100% total target + 70% EC target, **or** 125% total + 35% EC, **or** 150% total with no EC needed (0% EC) |
| Unlock, LQ / CP | 100% total + 70% EC, **and** at least 5 meetings in the month (the audit line is not applied) |
| Weekly target | 100% → ₹1,500, 125% → ₹3,000, 150% → ₹5,000 (per week) |
| Monthly target | 100% → ₹3,000, 125% → ₹5,000, 150% → ₹10,000 |
| EC / office visit | ₹350 per visit |
| IS managers | Team above 100% of monthly target → ₹10,000 (a Manager Incentive figure in the data replaces this) |
| Bonus, arrears | Taken as given from the monthly data |

The unlock gates daily, weekly, monthly and EC money together, as the Nov '26 final sheet does (under the unlock, those four show "-").

## Export

**Export** in the header builds the month's *Final Amount Sheet*, one row per person, with the same 15 columns and number style as the Nov '26 sheet (EMP Code … Total Incentives, then a Grand Total Amount row). Download it as CSV, or copy it and paste into Google Sheets. Pick any month from the month dropdown; the current month exports month-to-date. `tests/export.test.ts` rebuilds five Nov '26 rows from raw data and checks them cell for cell.

Every ladder pays the highest step reached, never the steps added together. The full list of how ambiguous points are read is on the site under **Policy & maths → How the sheet is read**, and the engine is covered by tests in `tests/engine.test.ts`.

## Data (hands-free)

Six datasets, all listed in `public/data/sources.json`:

| Key | File | Columns |
|---|---|---|
| `policy` | `policy.csv` | Policy sheet layout |
| `team` | `team.csv` | Month, Emp ID, Emp Name, Emp Email, IS City, Manager Name, Manager Email, Manager Emp ID, Segment *(optional, HQ / LQ)* |
| `meetings` | `meetings.csv` | Date, Emp ID, Meetings *(or one row per meeting)* |
| `monthly` | `monthly_targets.csv` | Month, Emp ID, Type, Total Target, Total Achieved*, EC Target, EC Achieved*, Bonus Incentive*, Manager Incentive*, Arrears* |
| `weekly` | `weekly_targets.csv` | Week Start, Emp ID, Weekly Target, Weekly Achieved* |
| `ecVisits` | `ec_visits.csv` | Date, Emp ID, EC Visits *(or one row per visit)* |

\* Optional: when blank, achieved figures are counted from the daily data. Column names are matched loosely (case, spaces and common alternatives such as `employee_id` or `email` all work), and rows can carry an email instead of an Emp ID.

Until a dataset has rows, the site shows **Awaiting data** for it. The **Sample data** switch in the header fills everything with made-up numbers to preview the design; it is clearly bannered.

### Connecting Metabase

**Option A: scheduled sync (recommended).**

1. Save each dataset as a Metabase question that returns the columns above.
2. Put the question numbers in `public/data/sources.json` as `"metabaseCard": 123`.
3. In the repo, add secrets under *Settings → Secrets and variables → Actions*: `METABASE_URL` and `METABASE_API_KEY` (or `METABASE_USERNAME` and `METABASE_PASSWORD`).

The `Sync data and deploy` workflow then pulls every question every 30 minutes, checks the maths and redeploys. If one question fails, the site keeps showing its previous data. Run it by hand from the *Actions* tab at any time. The Metabase server must be reachable from GitHub's runners.

**Option B: public link.** Set a dataset's `url` to any public CSV link (a Metabase public question link ending in `.csv`, or a published Google Sheet). The page reads it directly every `refreshMinutes`, no deploy needed. The host must allow cross-origin requests.

## Running locally

```bash
npm install
npm run dev     # http://localhost:5173/is-incentives/
npm test        # incentive maths
npm run build
```

Built with React, Vite, Tailwind CSS and Framer Motion.

## Note on access

GitHub Pages sites are public: anyone with the link can open this site and read every file in `public/data/`. Keep that in mind before real incentive amounts flow in.
