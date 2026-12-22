import confetti from 'canvas-confetti';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight, Building2, CalendarRange, Check, Crown, Flame, Lock, LockOpen, MapPin, Sparkles, Target, UserRound, X, Hourglass,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { dayLabel, dayOfWeek, monthLabel, type Ym } from '../lib/dates';
import type { Person, Result } from '../lib/engine';
import type { Policy, Slab } from '../lib/policy';
import { Avatar } from '../components/PeoplePicker';
import { Awaiting, Card, Chip, Counter, Eyebrow, Ring, ease, inr, pctText } from '../components/ui';

const PARTS = [
  { key: 'daily', label: 'Daily meetings', color: '#c6ff3d' },
  { key: 'weekly', label: 'Weekly target', color: '#2dd4bf' },
  { key: 'monthly', label: 'Monthly target', color: '#8b5cf6' },
  { key: 'ec', label: 'EC visits', color: '#fbbf24' },
  { key: 'bonus', label: 'Bonus', color: '#38bdf8' },
  { key: 'manager', label: 'Manager bonus', color: '#f472d0' },
  { key: 'arrears', label: 'Arrears', color: '#fb7185' },
  { key: 'adhoc', label: 'Ad hoc', color: '#a3e635' },
] as const;

function GatedNote({ r, potential, earned }: { r: Result; potential: number; earned: number }) {
  if (potential <= earned) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] ${r.eligibility.state === 'not_met' ? 'text-rose' : 'text-amber'}`}>
      <Lock size={10} aria-hidden /> {inr(potential)} {r.eligibility.state === 'pending' ? 'pending' : 'locked'}
    </span>
  );
}

function TotalCard({ r, policy }: { r: Result; policy: Policy }) {
  const reduce = useReducedMotion();
  const fired = useRef('');
  const values: Record<string, number> = {
    daily: r.dailyEarned, weekly: r.weeklyAmount, monthly: r.monthlyAmount, ec: r.ecAmount, bonus: r.bonus, manager: r.manager?.amount ?? 0, arrears: r.arrears, adhoc: r.adhoc,
  };
  const potentials: Record<string, number> = { daily: r.dailyPotential, weekly: r.weeklyPotential, monthly: r.monthlyPotential, ec: r.ecPotential };
  const parts = PARTS.filter((p) => (p.key === 'manager' ? !!r.manager : p.key === 'bonus' || p.key === 'arrears' || p.key === 'adhoc' ? values[p.key] !== 0 : true));
  const key = `${r.person.empId}|${r.ym}|${r.total}`;

  useEffect(() => {
    if (reduce || r.total <= 0 || fired.current === key) return;
    fired.current = key;
    const t = setTimeout(() => {
      const colors = ['#c6ff3d', '#2dd4bf', '#8b5cf6', '#fbbf24', '#f472d0'];
      confetti({ particleCount: 90, spread: 75, origin: { x: 0.25, y: 0.35 }, colors, scalar: 0.9, disableForReducedMotion: true });
      confetti({ particleCount: 60, spread: 100, origin: { x: 0.45, y: 0.3 }, colors, scalar: 0.8, disableForReducedMotion: true });
    }, 900);
    return () => clearTimeout(t);
  }, [key, r.total, reduce]);

  return (
    <Card className="overflow-hidden p-6 sm:p-8 lg:col-span-2" aria-label="Total incentive">
      <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-lime/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-start gap-4">
        <motion.div initial={{ scale: 0.6, rotate: -15, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
          <Avatar person={r.person} size={64} />
        </motion.div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{r.person.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="num">#{r.person.empId}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{r.person.city || '—'}</span>
            {r.person.managerName && r.person.managerId !== r.person.empId && (
              <span className="inline-flex items-center gap-1"><UserRound size={13} aria-hidden />Reports to {r.person.managerName}</span>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.isManager ? <Chip tone="amber"><Crown size={12} aria-hidden /> IS Manager</Chip> : null}
            {!r.leadsTeam && (
              <Chip tone="violet">
                <Building2 size={12} aria-hidden /> {policy.segments[r.segment].title}
                {r.segmentAssumed && <span className="font-normal opacity-80">· assumed</span>}
                {r.segmentFrom && <span className="font-normal opacity-80">· as in {monthLabel(r.segmentFrom, 'short')}</span>}
              </Chip>
            )}
            {r.isCurrent ? <Chip tone="lime"><Flame size={12} aria-hidden /> Live month</Chip> : <Chip>Closed month</Chip>}
          </div>
        </div>
      </div>

      <div className="relative mt-8">
        <Eyebrow>{monthLabel(r.ym)} incentive {r.isCurrent ? 'so far' : ''}{r.dataTill ? ` · till ${dayLabel(r.dataTill)}` : ''}</Eyebrow>
        <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
          <Counter value={r.total} className="font-display text-[clamp(3rem,9vw,6.2rem)] font-black leading-none tracking-tight text-money" />
          {r.atStake > 0 && (
            <motion.span initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.2 }} className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-amber/30 bg-amber/10 px-3 py-1.5 text-sm font-semibold text-amber">
              <Lock size={14} aria-hidden /> +{inr(r.atStake)} waiting to unlock
            </motion.span>
          )}
          {r.locked > 0 && (
            <motion.span initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.2 }} className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-rose/30 bg-rose/10 px-3 py-1.5 text-sm font-semibold text-rose">
              <Lock size={14} aria-hidden /> {inr(r.locked)} locked: targets not hit
            </motion.span>
          )}
        </div>
        {r.awaiting.all && <p className="mt-3 max-w-lg text-sm text-muted">Nothing to add up yet: meetings, targets and visits will flow in from Metabase. The breakdown below shows exactly how they'll be counted.</p>}

        <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-white/6" role="img" aria-label="Breakdown of the total">
          {parts.map((p, i) => {
            const v = values[p.key];
            const w = r.total > 0 ? (v / r.total) * 100 : 0;
            return (
              <motion.div
                key={p.key}
                className="h-full"
                style={{ background: p.color, boxShadow: `0 0 16px ${p.color}` }}
                initial={{ width: 0 }}
                animate={{ width: `${w}%` }}
                transition={{ duration: 1.1, delay: 0.5 + i * 0.12, ease }}
              />
            );
          })}
        </div>
        <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
          {parts.map((p, i) => (
            <motion.li key={p.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.08 }}>
              <span className="flex items-center gap-2 text-xs text-muted">
                <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden />
                {p.label}
              </span>
              <Counter value={values[p.key]} className="mt-0.5 block text-lg font-semibold text-ink" />
              {p.key in potentials && <GatedNote r={r} potential={potentials[p.key]} earned={values[p.key]} />}
            </motion.li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function CheckIcon({ met }: { met: boolean | null }) {
  if (met === true) return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lime text-bg"><Check size={15} strokeWidth={3} aria-label="Met" /></span>;
  if (met === false) return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-rose/20 text-rose"><X size={15} strokeWidth={3} aria-label="Not met" /></span>;
  return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/8 text-faint"><Hourglass size={13} aria-label="Waiting for data" /></span>;
}

function GateCard({ r, policy }: { r: Result; policy: Policy }) {
  const { state, checks } = r.eligibility;
  const combos = checks.filter((c) => c.kind === 'combo');
  const gates = checks.filter((c) => c.kind === 'gate');
  const open = state === 'met';
  const tone = open ? 'text-lime' : state === 'not_met' ? 'text-rose' : 'text-amber';
  return (
    <Card className="p-6" delay={0.08} aria-label="Daily incentive eligibility">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>Incentive unlock</Eyebrow>
          <h2 className={`mt-2 font-display text-xl font-bold ${tone}`}>
            {open ? 'Unlocked' : state === 'not_met' ? 'Locked this month' : 'Pending'}
          </h2>
        </div>
        <motion.div
          key={state}
          className={`grid size-14 place-items-center rounded-2xl ${open ? 'bg-lime text-bg shadow-[0_0_40px_-6px_rgba(198,255,61,0.9)]' : state === 'not_met' ? 'bg-rose/15 text-rose' : 'bg-amber/12 text-amber'}`}
          initial={{ rotate: -25, scale: 0.6 }}
          animate={open ? { rotate: 0, scale: 1, y: [0, -6, 0] } : state === 'not_met' ? { rotate: [0, -10, 10, -6, 6, 0], scale: 1 } : { rotate: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.4 }}
        >
          {open ? <LockOpen size={26} aria-hidden /> : <Lock size={26} aria-hidden />}
        </motion.div>
      </div>
      <p className="mt-3 text-sm text-muted">
        Daily, weekly, monthly and EC money ({policy.segments[r.segment].title}) is paid only when the month's targets are hit. Bonus, ad hoc and arrears are paid either way.
      </p>
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-widest text-faint">Hit any one</p>
      <ul className="mt-2 space-y-2">
        {combos.map((c, i) => (
          <motion.li key={c.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.1 }} className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3">
            <CheckIcon met={c.met} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">{c.label}</span>
              <span className="block text-xs text-muted">{c.detail}</span>
            </span>
          </motion.li>
        ))}
      </ul>
      {gates.length > 0 && (
        <>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-widest text-faint">And always</p>
          <ul className="mt-2 space-y-2">
            {gates.map((c, i) => (
              <motion.li key={c.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.1 }} className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3">
                <CheckIcon met={c.met} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{c.label}</span>
                  <span className="block text-xs text-muted">{c.detail}</span>
                </span>
              </motion.li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function slabTone(s: Slab | null, ladder: Slab[]) {
  if (!s) return 0;
  const i = ladder.findIndex((x) => x.amount === s.amount);
  return (i + 1) / ladder.length;
}

function Heatmap({ r, policy }: { r: Result; policy: Policy }) {
  const rules = policy.segments[r.segment];
  const lead = (dayOfWeek(r.days[0].date) + 6) % 7; // Monday-first
  const today = r.isCurrent ? r.days.filter((d) => !d.future).at(-1)?.date : undefined;
  return (
    <Card className="p-6 lg:col-span-2" delay={0.12} aria-label="Daily meetings">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Eyebrow>Daily meetings · {monthLabel(r.ym)}{r.dataTill ? ` · counted till ${dayLabel(r.dataTill)}` : ''}</Eyebrow>
          <h2 className="mt-2 font-display text-xl font-bold">
            {r.meetingsInMonth == null ? 'Day-by-day slabs' : <><Counter value={r.meetingsInMonth} format={(n) => String(Math.round(n))} /> meetings · <span className="text-lime"><Counter value={r.dailyPotential} /></span> in slabs</>}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {rules.weekday.map((s) => <Chip key={`wd${s.threshold}`}>Weekday {s.op === '>' ? '>' : ''}{s.threshold}{s === rules.weekday.at(-1) ? '+' : ''} → {inr(s.amount)}</Chip>)}
          {rules.weekend.map((s) => <Chip key={`we${s.threshold}`} tone="violet">Weekend {s.threshold}+ → {inr(s.amount)}</Chip>)}
        </div>
      </div>

      {r.awaiting.meetings ? (
        <Awaiting what="Daily meeting counts" className="mt-6" />
      ) : null}

      <div className="mt-6 grid grid-cols-7 gap-1.5 sm:gap-2" role="grid" aria-label="Calendar">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className={`pb-1 text-center text-[11px] font-semibold uppercase tracking-wider ${d === 'Sat' || d === 'Sun' ? 'text-[#c4b5fd]' : 'text-faint'}`} role="columnheader">{d}</div>
        ))}
        {Array.from({ length: lead }).map((_, i) => <div key={`pad${i}`} aria-hidden />)}
        {r.days.map((d, i) => {
          const ladder = d.weekend ? rules.weekend : rules.weekday;
          const t = slabTone(d.slab, ladder);
          const isToday = d.date === today;
          const bg = d.future
            ? 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.025) 0 6px, transparent 6px 12px)'
            : t > 0
              ? d.weekend
                ? `linear-gradient(140deg, rgb(196 181 253 / ${0.25 + t * 0.55}), rgb(139 92 246 / ${0.2 + t * 0.5}))`
                : `linear-gradient(140deg, rgb(198 255 61 / ${0.2 + t * 0.65}), rgb(45 212 191 / ${0.15 + t * 0.45}))`
              : 'rgb(255 255 255 / 0.035)';
          return (
            <motion.div
              key={d.date}
              role="gridcell"
              aria-label={`${dayLabel(d.date)}: ${d.count == null ? (d.future ? 'upcoming' : 'awaiting data') : `${d.count} meetings, ${inr(d.amount)}`}`}
              title={`${dayLabel(d.date)}${d.count != null ? ` · ${d.count} meetings · ${inr(d.amount)}` : ''}`}
              initial={{ opacity: 0, scale: 0.4, rotateX: 70 }}
              whileInView={{ opacity: 1, scale: 1, rotateX: 0 }}
              viewport={{ once: true }}
              transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.15 + i * 0.018 }}
              whileHover={{ scale: 1.08, zIndex: 2 }}
              className={`relative flex aspect-square flex-col justify-between overflow-hidden rounded-xl border p-1.5 sm:rounded-2xl sm:p-2 ${t > 0 ? 'border-white/20' : 'border-white/6'} ${isToday ? 'ring-2 ring-lime ring-offset-2 ring-offset-bg' : ''}`}
              style={{ background: bg }}
            >
              <span className={`text-[10px] font-semibold sm:text-xs ${t > 0 ? 'text-bg/80' : 'text-faint'}`}>{Number(d.date.slice(8))}</span>
              <span className="text-right">
                {d.count != null && (
                  <span className={`num block text-sm font-bold leading-none sm:text-xl ${t > 0 ? 'text-bg' : d.count > 0 ? 'text-ink' : 'text-faint'}`}>{d.count}</span>
                )}
                {d.amount > 0 && <span className="num hidden text-[10px] font-bold text-bg/80 sm:block">{inr(d.amount)}</span>}
              </span>
              {isToday && <span className="absolute right-1 top-1 size-1.5 animate-pulse-dot rounded-full bg-lime" aria-hidden />}
            </motion.div>
          );
        })}
      </div>
    </Card>
  );
}

function MonthlyCard({ r, policy }: { r: Result; policy: Policy }) {
  const markers = policy.monthly.map((s) => ({ at: s.threshold, label: `${s.threshold}%`, hit: (r.totalPct ?? 0) >= s.threshold }));
  return (
    <Card className="flex flex-col p-6" delay={0.16} aria-label="Monthly target">
      <Eyebrow>Monthly target</Eyebrow>
      <div className="mt-4 flex justify-center">
        <Ring value={r.totalPct} max={policy.monthly.at(-1)!.threshold} markers={markers} label="Monthly target">
          {r.totalPct == null ? (
            <span className="text-sm text-faint">awaiting</span>
          ) : (
            <span>
              <Counter value={r.totalPct} format={(n) => pctText(n)} className="block font-display text-3xl font-bold" />
              <span className="num text-xs text-muted">{r.totalAchieved} / {r.totalTarget}</span>
            </span>
          )}
        </Ring>
      </div>
      <ul className="mt-5 space-y-1.5">
        {policy.monthly.map((s) => {
          const hit = r.monthlySlab?.amount === s.amount;
          return (
            <li key={s.threshold} className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${hit ? 'bg-[#8b5cf6]/20 text-ink ring-1 ring-[#8b5cf6]/50' : 'text-muted'}`}>
              <span>{s.op === '>' ? 'Above' : ''} {s.threshold}%</span>
              <span className="num font-semibold">{inr(s.amount)}</span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3"><GatedNote r={r} potential={r.monthlyPotential} earned={r.monthlyAmount} /></div>
      {r.totalTarget == null && <Awaiting what="Monthly targets" compact className="mt-4" />}
    </Card>
  );
}

function WeeklyCard({ r, policy }: { r: Result; policy: Policy }) {
  const max = policy.weekly.at(-1)!.threshold;
  return (
    <Card className="p-6 lg:col-span-2" delay={0.1} aria-label="Weekly targets">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Eyebrow>Weekly target bonus</Eyebrow>
          <h2 className="mt-2 font-display text-xl font-bold">
            {r.weeks.length ? <><Counter value={r.weeklyPotential} className="text-teal" /> from {r.weeks.length} week{r.weeks.length > 1 ? 's' : ''}</> : 'Week by week'}
          </h2>
          <GatedNote r={r} potential={r.weeklyPotential} earned={r.weeklyAmount} />
        </div>
        <div className="flex flex-wrap gap-2">
          {policy.weekly.map((s) => <Chip key={s.threshold} tone="sky">{s.threshold}% → {inr(s.amount)}</Chip>)}
        </div>
      </div>
      {r.weeks.length === 0 ? (
        <Awaiting what="Weekly targets" className="mt-6" />
      ) : (
        <ul className="mt-6 space-y-4">
          {r.weeks.map((w, i) => (
            <li key={w.weekStart}>
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted">
                  <CalendarRange size={14} aria-hidden /> {dayLabel(w.weekStart)} – {dayLabel(w.weekEnd)}
                </span>
                <span className="flex items-center gap-3">
                  <span className="num text-xs text-faint">{w.achieved ?? '—'} / {w.target ?? '—'} · {pctText(w.pct)}</span>
                  <span className={`num rounded-lg px-2 py-0.5 text-sm font-bold ${w.amount ? 'bg-teal/15 text-teal' : 'text-faint'}`}>{inr(w.amount)}</span>
                </span>
              </div>
              <div className="relative h-3 rounded-full bg-white/6">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: 'linear-gradient(90deg, #2dd4bf, #c6ff3d)', boxShadow: '0 0 18px rgb(45 212 191 / 0.6)' }}
                  initial={{ width: 0 }}
                  whileInView={{ width: `${Math.min(100, ((w.pct ?? 0) / max) * 100)}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, delay: 0.1 + i * 0.1, ease }}
                />
                {policy.weekly.map((s) => (
                  <span key={s.threshold} className="absolute top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-white/40" style={{ left: `${(s.threshold / max) * 100}%` }} aria-hidden />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function EcCard({ r, policy }: { r: Result; policy: Policy }) {
  const visits = r.ecVisits;
  return (
    <Card className="flex flex-col p-6" delay={0.14} aria-label="EC and office visits">
      <Eyebrow>EC / office visits</Eyebrow>
      {visits == null ? (
        <>
          <p className="mt-3 font-display text-4xl font-bold text-amber">{inr(policy.ecPerVisit)}<span className="text-lg text-muted"> / visit</span></p>
          <Awaiting what="EC visit counts" compact className="mt-4" />
        </>
      ) : (
        <>
          <div className="mt-3 flex items-baseline gap-2">
            <Counter value={visits} format={(n) => String(Math.round(n))} className="font-display text-5xl font-bold text-ink" />
            <span className="text-muted">visits × {inr(policy.ecPerVisit)}</span>
          </div>
          <Counter value={r.ecPotential} className="mt-1 block font-display text-3xl font-bold text-amber" />
          <GatedNote r={r} potential={r.ecPotential} earned={r.ecAmount} />
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-xs text-muted">
              <span>EC target</span>
              <span className="num">{r.ecAchieved ?? '—'} / {r.ecTarget ?? '—'} · {pctText(r.ecPct)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/6">
              <motion.div className="h-full rounded-full bg-amber" style={{ boxShadow: '0 0 14px rgb(251 191 36 / 0.6)' }} initial={{ width: 0 }} whileInView={{ width: `${Math.min(100, r.ecPct ?? 0)}%` }} viewport={{ once: true }} transition={{ duration: 1.1, ease }} />
            </div>
          </div>
        </>
      )}
      <motion.div className="mt-auto flex gap-1 pt-6" aria-hidden initial="h" whileInView="s" viewport={{ once: true }} variants={{ s: { transition: { staggerChildren: 0.05 } } }}>
        {Array.from({ length: Math.min(14, Math.max(6, visits ?? 6)) }).map((_, i) => (
          <motion.span key={i} variants={{ h: { y: 20, opacity: 0 }, s: { y: 0, opacity: 1 } }} className={`h-6 flex-1 rounded-md ${visits != null && i < visits ? 'bg-amber/80' : 'bg-white/6'}`} />
        ))}
      </motion.div>
    </Card>
  );
}

function ManagerCard({ r, policy, onPick }: { r: Result; policy: Policy; onPick: (p: Person) => void }) {
  const m = r.manager!;
  const slab = policy.manager[0];
  return (
    <Card className="p-6 lg:col-span-3" delay={0.05} aria-label="Manager bonus">
      <div className="grid gap-8 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center gap-4">
          <Eyebrow>Manager bonus</Eyebrow>
          <Ring value={m.pct} max={Math.max(150, slab?.threshold ?? 100)} color="#f472d0" markers={policy.manager.map((s) => ({ at: s.threshold, label: '', hit: (m.pct ?? 0) > s.threshold }))} label="Team target">
            {m.pct == null ? <span className="text-sm text-faint">awaiting</span> : (
              <span>
                <Counter value={m.pct} format={(n) => pctText(n)} className="block font-display text-3xl font-bold" />
                <span className="num text-xs text-muted">{m.achieved} / {m.target}</span>
              </span>
            )}
          </Ring>
          <p className="text-center text-sm text-muted">
            {slab ? <>Team {slab.op === '>' ? 'above' : 'at'} {slab.threshold}% → <span className="font-semibold text-pink">{inr(slab.amount)}</span></> : null}
          </p>
          <Counter value={m.amount} className="font-display text-4xl font-black text-pink" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold">Your team · {m.teamSize}</h2>
            <span className="text-xs text-muted">{m.overridden ? 'Amount set in the data' : m.source === 'own-row' ? 'Team target from your own row' : 'Rolled up from your IS (direct and indirect)'}</span>
          </div>
          {m.pct == null && <Awaiting what="Team targets" compact className="mt-4" />}
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {m.members.map((x, i) => (
              <motion.li key={x.person.empId} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: Math.min(i, 16) * 0.03 }}>
                <button type="button" onClick={() => onPick(x.person)} className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 text-left transition-colors hover:border-pink/40">
                  <Avatar person={x.person} size={34} ring={false} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                      <span className="truncate">{x.person.name}</span>
                      <span className="num text-xs text-muted">{pctText(x.pct)}</span>
                    </span>
                    <span className="mt-1 block h-1.5 rounded-full bg-white/6">
                      <motion.span className="block h-full rounded-full bg-pink" initial={{ width: 0 }} animate={{ width: `${Math.min(100, ((x.pct ?? 0) / 150) * 100)}%` }} transition={{ duration: 0.9, delay: 0.3 + Math.min(i, 16) * 0.03, ease }} />
                    </span>
                  </span>
                  <ArrowUpRight size={15} className="text-faint transition-colors group-hover:text-pink" aria-hidden />
                </button>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

function Nudges({ r }: { r: Result }) {
  if (!r.isCurrent || r.nudges.length === 0) return null;
  return (
    <Card className="p-6 lg:col-span-3" delay={0.05} aria-label="Next unlocks">
      <div className="flex items-center gap-2">
        <Sparkles size={18} className="text-lime" aria-hidden />
        <h2 className="font-display text-lg font-bold">Next unlocks</h2>
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        <AnimatePresence>
          {r.nudges.slice(0, 4).map((n, i) => (
            <motion.li key={n.text} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="flex items-center gap-3 rounded-2xl border border-lime/15 bg-lime/[0.05] p-3.5">
              <Target size={18} className="shrink-0 text-lime" aria-hidden />
              <span className="flex-1 text-sm text-ink">{n.text}</span>
              {n.gain > 0 && <span className="num shrink-0 rounded-lg bg-lime px-2 py-1 text-xs font-bold text-bg">+{inr(n.gain)}</span>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Card>
  );
}

export function Me({ r, policy, onPick }: { r: Result; policy: Policy; onPick: (p: Person) => void; month: Ym }) {
  const showIS = !r.leadsTeam;
  const key = useMemo(() => `${r.person.empId}|${r.ym}`, [r.person.empId, r.ym]);
  return (
    <motion.div key={key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="mx-auto grid max-w-7xl gap-4 px-4 py-8 sm:px-6 lg:grid-cols-3">
      <TotalCard r={r} policy={policy} />
      {showIS ? <GateCard r={r} policy={policy} /> : <ManagerSummary r={r} />}
      <Nudges r={r} />
      {r.manager && <ManagerCard r={r} policy={policy} onPick={onPick} />}
      {showIS && (
        <>
          <Heatmap r={r} policy={policy} />
          <MonthlyCard r={r} policy={policy} />
          <WeeklyCard r={r} policy={policy} />
          <EcCard r={r} policy={policy} />
        </>
      )}
    </motion.div>
  );
}

function ManagerSummary({ r }: { r: Result }) {
  const m = r.manager!;
  return (
    <Card className="p-6" delay={0.08} aria-label="Team at a glance">
      <Eyebrow>Team at a glance</Eyebrow>
      <p className="mt-3 font-display text-5xl font-black">{m.teamSize}</p>
      <p className="text-sm text-muted">people roll up to you ({m.directSize} direct)</p>
      <div className="mt-6 space-y-2 text-sm">
        <div className="flex justify-between"><span className="text-muted">Team target</span><span className="num">{m.target ?? '—'}</span></div>
        <div className="flex justify-between"><span className="text-muted">Achieved</span><span className="num">{m.achieved ?? '—'}</span></div>
        <div className="flex justify-between"><span className="text-muted">Achievement</span><span className="num">{pctText(m.pct, 1)}</span></div>
      </div>
    </Card>
  );
}
