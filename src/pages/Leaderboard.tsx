import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Crown, Medal, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { monthLabel, type Ym } from '../lib/dates';
import type { Person, Result } from '../lib/engine';
import { Avatar } from '../components/PeoplePicker';
import { Awaiting, Counter, Eyebrow, ease, inr, pctText } from '../components/ui';

type Sort = 'total' | 'meetings' | 'pct';

const PODIUM = [
  { place: 2, h: 150, color: '#c4b5fd', delay: 0.25 },
  { place: 1, h: 210, color: '#c6ff3d', delay: 0.1 },
  { place: 3, h: 110, color: '#fbbf24', delay: 0.4 },
];

export function Leaderboard({ results, month, onPick, awaiting }: { results: Result[]; month: Ym; onPick: (p: Person) => void; awaiting: boolean }) {
  const [city, setCity] = useState('All');
  const [role, setRole] = useState<'IS' | 'Managers'>('IS');
  // Before anyone is unlocked every incentive is ₹0, so rank by meetings until one is not.
  const [picked, setSort] = useState<Sort | null>(null);
  const earning = results.some((r) => r.total > 0);
  const sort: Sort = picked ?? (earning || awaiting ? 'total' : 'meetings');
  const val = (r: Result) => (sort === 'total' ? r.total : sort === 'meetings' ? r.meetingsInMonth ?? -1 : (r.isManager ? r.manager?.pct : r.totalPct) ?? -1);
  const valText = (r: Result) => (sort === 'total' ? inr(r.total) : sort === 'meetings' ? `${r.meetingsInMonth ?? 0} meetings` : pctText(r.isManager ? r.manager?.pct ?? null : r.totalPct));

  const cities = useMemo(() => ['All', ...new Set(results.filter((r) => (role === 'Managers' ? r.isManager : !r.isManager)).map((r) => r.person.city || 'Other'))], [results, role]);
  const rows = useMemo(() => {
    return results
      .filter((r) => (role === 'Managers' ? r.isManager : !r.isManager))
      .filter((r) => city === 'All' || (r.person.city || 'Other') === city)
      .sort((a, b) => val(b) - val(a) || a.person.name.localeCompare(b.person.name));
  }, [results, city, sort, role]);
  const max = Math.max(1, ...rows.map((r) => r.total));
  const top = awaiting || !rows.slice(0, 3).every((r) => val(r) > 0) ? [] : rows.slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Eyebrow>{monthLabel(month)}</Eyebrow>
          <h1 className="mt-2 font-display text-[clamp(2.2rem,5vw,3.6rem)] font-black tracking-tight">
            Leader<span className="text-holo">board</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Seg value={role} options={['IS', 'Managers']} onChange={(v) => setRole(v as 'IS' | 'Managers')} id="role" />
          <Seg value={sort} options={['total', 'meetings', 'pct']} labels={{ total: 'Incentive', meetings: 'Meetings', pct: 'Target %' }} onChange={(v) => setSort(v as Sort)} id="sort" />
        </div>
      </div>

      <div className="scrollbar-none mt-6 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by city">
        {cities.map((c) => (
          <button key={c} type="button" onClick={() => setCity(c)} aria-pressed={city === c} className={`relative h-9 shrink-0 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors ${city === c ? 'text-bg' : 'border border-white/10 text-muted hover:text-ink'}`}>
            {city === c && <motion.span layoutId="city-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 450, damping: 35 }} />}
            <span className="relative">{c}</span>
          </button>
        ))}
      </div>

      {awaiting && <Awaiting what="Meetings, targets and visits" className="mt-8" />}

      {top.length === 3 && (
        <div className="mt-10 grid grid-cols-3 items-end gap-3 sm:gap-6" aria-label="Top three">
          {PODIUM.map((p) => {
            const r = top[p.place - 1];
            return (
              <div key={p.place} className="flex flex-col items-center">
                <motion.button type="button" onClick={() => onPick(r.person)} initial={{ opacity: 0, y: 30, scale: 0.6 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 15, delay: p.delay + 0.5 }} className="mb-3 flex cursor-pointer flex-col items-center gap-2 text-center">
                  <span className="relative">
                    {p.place === 1 && (
                      <motion.span className="absolute -top-7 left-1/2 -translate-x-1/2 text-lime" animate={{ y: [0, -5, 0], rotate: [-8, 8, -8] }} transition={{ duration: 2.4, repeat: Infinity }}>
                        <Crown size={26} fill="currentColor" aria-hidden />
                      </motion.span>
                    )}
                    <Avatar person={r.person} size={p.place === 1 ? 72 : 56} />
                  </span>
                  <span className="max-w-[10rem] truncate text-sm font-semibold">{r.person.name}</span>
                  <span className="num text-base font-bold sm:text-lg" style={{ color: p.color }}>{valText(r)}</span>
                </motion.button>
                <motion.div
                  className="relative w-full overflow-hidden rounded-t-3xl border border-b-0 border-white/10"
                  style={{ background: `linear-gradient(180deg, ${p.color}40, ${p.color}08)` }}
                  initial={{ height: 0 }}
                  animate={{ height: p.h }}
                  transition={{ duration: 1, delay: p.delay, ease }}
                >
                  <span className="absolute inset-x-0 top-3 text-center font-display text-5xl font-black" style={{ color: p.color }}>{p.place}</span>
                  <motion.span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent" initial={{ x: '-100%' }} animate={{ x: '400%' }} transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 2.5, delay: p.delay + 1 }} aria-hidden />
                </motion.div>
              </div>
            );
          })}
        </div>
      )}

      <LayoutGroup>
        <motion.ol layout className="mt-8 space-y-2" aria-label="Rankings">
          <AnimatePresence initial={false}>
            {rows.map((r, i) => (
              <motion.li
                key={r.person.empId}
                layout
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
                transition={{ layout: { type: 'spring', stiffness: 380, damping: 34 }, delay: Math.min(i, 20) * 0.025 }}
              >
                <button type="button" onClick={() => onPick(r.person)} className="group relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-left transition-colors hover:border-lime/30 sm:gap-4 sm:px-4">
                  {!awaiting && (
                    <motion.span className="absolute inset-y-0 left-0 bg-gradient-to-r from-lime/12 to-transparent" initial={{ width: 0 }} animate={{ width: `${(r.total / max) * 100}%` }} transition={{ duration: 1, ease }} aria-hidden />
                  )}
                  <span className={`relative grid size-9 shrink-0 place-items-center rounded-xl font-display text-sm font-bold ${i < 3 && !awaiting ? 'bg-lime text-bg' : 'bg-white/6 text-muted'}`}>
                    {i < 3 && !awaiting ? <Medal size={16} aria-label={`Rank ${i + 1}`} /> : i + 1}
                  </span>
                  <span className="relative"><Avatar person={r.person} size={40} ring={false} /></span>
                  <span className="relative min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.person.name}</span>
                    <span className="block text-xs text-muted">{r.person.city} · {r.isManager ? `${r.manager?.teamSize} in team` : r.segmentAssumed ? 'segment pending' : r.segment}</span>
                  </span>
                  <span className="relative hidden w-24 text-right sm:block">
                    <span className="num block text-sm">{r.isManager ? pctText(r.manager?.pct ?? null) : r.meetingsInMonth ?? '—'}</span>
                    <span className="text-[11px] text-faint">{r.isManager ? 'team target' : 'meetings'}</span>
                  </span>
                  <span className="relative hidden w-20 text-right md:block">
                    <span className="num block text-sm">{pctText(r.totalPct)}</span>
                    <span className="text-[11px] text-faint">target</span>
                  </span>
                  <span className="relative w-28 text-right">
                    {awaiting ? <span className="shimmer-block ml-auto block h-6 w-20 rounded-lg" aria-label="Awaiting data" /> : <Counter value={r.total} className="font-display text-lg font-bold text-lime" />}
                  </span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ol>
      </LayoutGroup>
      {rows.length === 0 && (
        <p className="mt-10 flex items-center justify-center gap-2 text-muted"><Trophy size={18} aria-hidden /> Nobody here for this filter.</p>
      )}
    </div>
  );
}

function Seg({ value, options, labels, onChange, id }: { value: string; options: string[]; labels?: Record<string, string>; onChange: (v: string) => void; id: string }) {
  return (
    <div className="flex rounded-2xl border border-white/10 bg-white/[0.03] p-1" role="radiogroup">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`relative h-9 cursor-pointer rounded-xl px-3.5 text-sm font-semibold ${value === o ? 'text-bg' : 'text-muted hover:text-ink'}`}>
          {value === o && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-xl bg-lime" transition={{ type: 'spring', stiffness: 450, damping: 35 }} />}
          <span className="relative">{labels?.[o] ?? o}</span>
        </button>
      ))}
    </div>
  );
}
