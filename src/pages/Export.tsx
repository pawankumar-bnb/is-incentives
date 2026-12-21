import { AnimatePresence, motion } from 'framer-motion';
import { Check, ClipboardCopy, Download, FileSpreadsheet, FlaskConical, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { monthLabel, type Ym } from '../lib/dates';
import type { Person, Result } from '../lib/engine';
import { AMOUNT_COLUMNS, EXPORT_HEADERS, buildExport, downloadCsv, exportFileName, toCsv, toTsv } from '../lib/export';
import { Awaiting, Card, Chip, Counter, Eyebrow, Kinetic, ease, inr } from '../components/ui';

const COLORS = ['#c6ff3d', '#2dd4bf', '#8b5cf6', '#fbbf24', '#38bdf8', '#f472d0', '#fb7185'];

export function ExportPage({ results, month, current, demo, awaiting, onPick }: {
  results: Result[];
  month: Ym;
  current: Ym;
  demo: boolean;
  awaiting: boolean;
  onPick: (p: Person) => void;
}) {
  const [onlyPaid, setOnlyPaid] = useState(false);
  const [done, setDone] = useState<'csv' | 'copy' | null>(null);
  const live = month === current;
  const sheet = useMemo(() => buildExport(results, { onlyPaid }), [results, onlyPaid]);
  const paidCount = useMemo(() => results.filter((r) => r.total > 0).length, [results]);
  const maxSum = Math.max(1, ...sheet.sums);
  const fileName = exportFileName(month, { live, sample: demo });

  const flash = (k: 'csv' | 'copy') => {
    setDone(k);
    setTimeout(() => setDone(null), 2200);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Eyebrow>Final amount sheet · {monthLabel(month)}</Eyebrow>
          <h1 className="mt-3 font-display text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight">
            <Kinetic text="Export the" /> <Kinetic text="month." className="text-holo" delay={0.25} />
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {live ? <Chip tone="lime">Month to date · updates live</Chip> : <Chip>Closed month</Chip>}
            {demo && <Chip tone="rose"><FlaskConical size={12} aria-hidden /> Sample numbers, not real</Chip>}
            <Chip tone="sky"><FileSpreadsheet size={12} aria-hidden /> Same columns as the final amount sheet</Chip>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              downloadCsv(toCsv(sheet.rows, sheet.totalRow), fileName);
              flash('csv');
            }}
            className="relative flex h-12 cursor-pointer items-center gap-2.5 overflow-hidden rounded-2xl bg-lime px-5 font-display text-sm font-bold text-bg shadow-[0_0_40px_-8px_rgba(198,255,61,0.8)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              {done === 'csv' ? (
                <motion.span key="ok" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }}><Check size={18} aria-hidden /></motion.span>
              ) : (
                <motion.span key="dl" initial={{ y: -14, opacity: 0 }} animate={{ y: [0, 3, 0], opacity: 1 }} exit={{ y: 14, opacity: 0 }} transition={{ y: { duration: 1.6, repeat: Infinity } }}><Download size={18} aria-hidden /></motion.span>
              )}
            </AnimatePresence>
            {done === 'csv' ? 'Downloaded' : 'Download CSV'}
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={async () => {
              await navigator.clipboard.writeText(toTsv(sheet.rows, sheet.totalRow));
              flash('copy');
            }}
            className="flex h-12 cursor-pointer items-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-4 text-sm font-semibold text-ink hover:border-lime/40"
          >
            {done === 'copy' ? <Check size={17} className="text-lime" aria-hidden /> : <ClipboardCopy size={17} aria-hidden />}
            {done === 'copy' ? 'Copied: paste into Sheets' : 'Copy for Google Sheets'}
          </motion.button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card className="p-6" aria-label="Grand total">
          <Eyebrow>Grand total amount</Eyebrow>
          <Counter value={sheet.grand} className="text-money mt-3 block font-display text-5xl font-black tracking-tight" />
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <Users size={15} aria-hidden /> {paidCount} of {results.length} people earn an incentive
          </p>
          <label className="mt-6 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-sm">
            <span>Only people with an incentive</span>
            <input type="checkbox" className="sr-only" checked={onlyPaid} onChange={(e) => setOnlyPaid(e.target.checked)} />
            <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${onlyPaid ? 'bg-lime' : 'bg-white/15'}`} aria-hidden>
              <motion.span className="absolute top-0.5 size-4 rounded-full bg-white" animate={{ left: onlyPaid ? 18 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
            </span>
          </label>
          <p className="mt-3 truncate text-xs text-faint" title={fileName}>{fileName}</p>
        </Card>
        <Card className="p-6" delay={0.08} aria-label="Totals by component">
          <Eyebrow>By component</Eyebrow>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {AMOUNT_COLUMNS.map((c, i) => (
              <li key={c}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted">{c}</span>
                  <Counter value={sheet.sums[i]} className="font-semibold text-ink" />
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-white/6">
                  <motion.div className="h-full rounded-full" style={{ background: COLORS[i], boxShadow: `0 0 12px ${COLORS[i]}88` }} initial={{ width: 0 }} animate={{ width: `${(sheet.sums[i] / maxSum) * 100}%` }} transition={{ duration: 1, delay: 0.2 + i * 0.07, ease }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {awaiting && <Awaiting what="Meetings, targets and visits" />}

      <Card className="overflow-hidden" delay={0.12} aria-label="Final amount sheet preview">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1400px] border-separate border-spacing-0 text-left text-sm">
            <thead className="sticky top-0 z-10">
              <tr>
                {EXPORT_HEADERS.map((h, i) => (
                  <th key={h} scope="col" className={`whitespace-nowrap border-b border-white/10 bg-[#0d0f18]/95 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-faint backdrop-blur ${i >= 7 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, ri) => (
                <motion.tr
                  key={row.result.person.empId}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(ri, 30) * 0.02, duration: 0.35 }}
                  className="group cursor-pointer hover:bg-white/[0.04]"
                  onClick={() => onPick(row.result.person)}
                >
                  {row.cells.map((c, ci) => (
                    <td
                      key={ci}
                      className={`whitespace-nowrap border-b border-white/5 px-3 py-2.5 ${ci >= 7 ? 'num text-right' : ''} ${ci === 0 || ci === 4 ? 'num' : ''} ${c === '-' ? 'text-faint' : ci === 14 ? 'font-bold text-lime' : ci === 2 ? 'font-semibold text-ink group-hover:text-lime' : 'text-muted'}`}
                    >
                      {c}
                    </td>
                  ))}
                </motion.tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr>
                {sheet.totalRow.map((c, i) => (
                  <td key={i} className={`whitespace-nowrap border-t border-lime/30 bg-[#11160a]/95 px-3 py-3 font-semibold backdrop-blur ${i >= 7 ? 'num text-right text-ink' : 'text-lime'} ${i === 14 ? 'text-lime' : ''}`}>
                    {c}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <p className="text-xs text-faint">
        "-" means not paid or not applicable (targets not unlocked, no activity, or not a manager); "₹0" means unlocked but nothing earned.
        Bonus, Manager overrides and Arrears come straight from the monthly Metabase data. Click a row to open that person. Grand total {inr(sheet.grand)}.
      </p>
    </div>
  );
}
