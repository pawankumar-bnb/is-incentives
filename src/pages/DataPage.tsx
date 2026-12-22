import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, CircleDashed, Clock, Database, Link2, XCircle } from 'lucide-react';
import type { DatasetKey, DatasetStatus, SyncMeta } from '../lib/data';
import { Card, Chip, Eyebrow, Kinetic } from '../components/ui';

const CONTRACT: Record<DatasetKey, { cols: string[]; note: string }> = {
  policy: { cols: ['(same layout as the policy sheet)'], note: 'Section rows (FOR HQ IS, FOR LQ/CP IS, FOR IS Managers, WEEKLY…, MONTHLY…) with slab text in column A, amount in column B and conditions in column D.' },
  team: { cols: ['Month', 'Emp ID', 'Emp Name', 'Emp Email', 'IS City', 'Manager Name', 'Manager Email', 'Manager Emp ID', 'Segment (optional: HQ / LQ)'], note: 'One row per person per month. A month with no rows reuses the nearest month.' },
  meetings: { cols: ['Date', 'Emp ID (or Emp Email)', 'Meetings'], note: 'One row per IS per day with a count, or one row per meeting with no count column (rows are counted).' },
  monthly: { cols: ['Month', 'Emp ID', 'Type (HQ / LQ)', 'Total Target', 'Total Achieved (optional)', 'EC Target', 'EC Achieved (optional)', 'Bonus Incentive (optional)', 'Manager Incentive (optional override)', 'Arrears (optional)', 'Ad Hoc Incentive (optional)'], note: 'Achieved figures are counted from the daily data when left blank. Bonus, Ad Hoc and Arrears are added as given; Manager Incentive replaces the computed manager bonus.' },
  weekly: { cols: ['Week Start', 'Emp ID', 'Weekly Target', 'Weekly Achieved (optional)', 'Week End (optional)', 'Month (optional)'], note: 'Achieved is counted from Week Start to Week End when left blank. Week End is 7 days on when not given.' },
  ecVisits: { cols: ['Date', 'Emp ID', 'EC Visits'], note: 'One row per visit also works. Paid at the per-visit rate in the policy.' },
};

function StatusIcon({ s }: { s: DatasetStatus['status'] }) {
  if (s === 'ok') return <CheckCircle2 size={20} className="text-lime" aria-label="Live" />;
  if (s === 'error') return <XCircle size={20} className="text-rose" aria-label="Error" />;
  return <CircleDashed size={20} className="text-amber" aria-label="Awaiting data" />;
}

export function DataPage({ statuses, meta, loadedAt, warnings, demo }: { statuses: DatasetStatus[]; meta: SyncMeta | null; loadedAt: Date | null; warnings: string[]; demo: boolean }) {
  const live = statuses.filter((s) => s.status === 'ok').length;
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <Eyebrow>Hands-free data</Eyebrow>
        <h1 className="mt-3 font-display text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight">
          <Kinetic text={`${live} of ${statuses.length} feeds`} /> <Kinetic text="are live." className="text-money" delay={0.25} />
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><Clock size={14} aria-hidden /> Page refreshed {loadedAt ? loadedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '…'}</span>
          {meta && <span className="inline-flex items-center gap-1.5"><Database size={14} aria-hidden /> Last Metabase sync {new Date(meta.syncedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
          {demo && <Chip tone="rose">Sample data is on: numbers on other pages are not real</Chip>}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {statuses.map((s, i) => (
          <Card key={s.key} className="flex flex-col p-6" delay={i * 0.06} aria-label={s.label}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold">{s.label}</h2>
                <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted">
                  <Link2 size={12} aria-hidden />
                  {s.metabaseCard ? `Metabase question #${s.metabaseCard}${meta?.datasets?.[s.key] ? '' : ' · not synced yet, using the saved copy'}` : /^https?:/.test(s.url) ? 'External CSV link' : s.url}
                </p>
              </div>
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.3 + i * 0.06 }}>
                <StatusIcon s={s.status} />
              </motion.span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              {s.status === 'ok' && <Chip tone="lime">{s.rows.toLocaleString('en-IN')} rows</Chip>}
              {s.status === 'empty' && <Chip tone="amber">Awaiting data</Chip>}
              {s.status === 'error' && <Chip tone="rose">Could not load: {s.error}</Chip>}
              {meta?.datasets?.[s.key] && !meta.datasets[s.key].ok && <Chip tone="rose">Last Metabase pull failed: showing earlier data</Chip>}
            </div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-widest text-faint">Expected columns</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONTRACT[s.key].cols.map((c) => {
                const base = c.replace(/\s*\(.*\)$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
                const have = s.columns.some((x) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === base);
                return (
                  <span key={c} className={`rounded-lg border px-2 py-1 font-mono text-[11px] ${have ? 'border-lime/30 bg-lime/10 text-lime' : 'border-white/10 text-muted'}`}>{c}</span>
                );
              })}
            </div>
            <p className="mt-auto pt-4 text-xs text-faint">{CONTRACT[s.key].note}</p>
          </Card>
        ))}
      </div>

      <Card className="p-6 sm:p-8" aria-label="Data checks">
        <div className="flex items-center gap-2">
          <AlertTriangle size={18} className="text-amber" aria-hidden />
          <h2 className="font-display text-xl font-bold">Data checks</h2>
          <Chip tone={warnings.length ? 'amber' : 'lime'}>{warnings.length ? `${warnings.length} to look at` : 'All clear'}</Chip>
        </div>
        {warnings.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {warnings.map((w) => (
              <li key={w} className="rounded-2xl border border-amber/15 bg-amber/[0.05] p-3 text-sm text-ink">{w}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Nothing odd in the current data.</p>
        )}
      </Card>

      <Card className="p-6 sm:p-8" aria-label="Connecting Metabase">
        <h2 className="font-display text-xl font-bold">Connecting Metabase</h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-2">
          <li className="rounded-2xl border border-white/8 bg-white/[0.02] p-4 text-sm">
            <p className="font-semibold text-ink">Option A · Scheduled sync (recommended)</p>
            <p className="mt-1 text-muted">Put each Metabase question number in <code className="font-mono text-lime">public/data/sources.json</code> and add the <code className="font-mono text-lime">METABASE_URL</code> and <code className="font-mono text-lime">METABASE_API_KEY</code> repository secrets. A GitHub Action pulls every question every 30 minutes and redeploys the site.</p>
          </li>
          <li className="rounded-2xl border border-white/8 bg-white/[0.02] p-4 text-sm">
            <p className="font-semibold text-ink">Option B · Public link</p>
            <p className="mt-1 text-muted">Set a dataset's <code className="font-mono text-lime">url</code> to a public CSV link (a Metabase public question link or a published Google Sheet). The page reads it directly every few minutes, no deploy needed.</p>
          </li>
        </ol>
      </Card>
    </div>
  );
}
