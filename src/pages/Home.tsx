import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { ArrowRight, BookOpenText, Crown, Search } from 'lucide-react';
import { useMemo, useRef, type ReactNode } from 'react';
import { monthLabel, type Ym } from '../lib/dates';
import type { Person } from '../lib/engine';
import type { Policy } from '../lib/policy';
import { Avatar } from '../components/PeoplePicker';
import { Counter, Eyebrow, Kinetic, ease, inr } from '../components/ui';

function Magnetic({ children, className = '', onClick, label }: { children: ReactNode; className?: string; onClick: () => void; label?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 14 });
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 14 });
  return (
    <motion.button
      ref={ref}
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{ x, y }}
      whileTap={{ scale: 0.95 }}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * 0.25);
        y.set((e.clientY - r.top - r.height / 2) * 0.35);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

/** Coins showing every slab amount, orbiting a glowing rupee. */
function Orbit({ amounts }: { amounts: number[] }) {
  const reduce = useReducedMotion();
  const outer = amounts.slice(0, Math.ceil(amounts.length / 2));
  const inner = amounts.slice(Math.ceil(amounts.length / 2));
  const ring = (list: number[], radius: number, dur: number, dir: 1 | -1, hue: string) => (
    <motion.div
      className="absolute inset-0"
      animate={reduce ? undefined : { rotate: 360 * dir }}
      transition={{ duration: dur, repeat: Infinity, ease: 'linear' }}
    >
      <div className="absolute rounded-full border border-dashed border-white/10" style={{ inset: `calc(50% - ${radius}px)` }} />
      {list.map((a, i) => {
        const ang = (i / list.length) * Math.PI * 2;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{ left: `calc(50% + ${Math.cos(ang) * radius}px)`, top: `calc(50% + ${Math.sin(ang) * radius}px)` }}
          >
            <motion.div
              className="-translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-1.5 font-mono text-xs font-bold shadow-lg"
              style={{ borderColor: `${hue}55`, background: `linear-gradient(135deg, ${hue}26, #0b0d16)`, color: hue, boxShadow: `0 0 24px -6px ${hue}` }}
              animate={reduce ? undefined : { rotate: -360 * dir }}
              transition={{ duration: dur, repeat: Infinity, ease: 'linear' }}
            >
              {inr(a)}
            </motion.div>
          </motion.div>
        );
      })}
    </motion.div>
  );
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]" aria-hidden>
      {ring(outer, 205, 60, 1, '#c6ff3d')}
      {ring(inner, 128, 42, -1, '#c4b5fd')}
      <motion.div
        className="absolute left-1/2 top-1/2 grid size-36 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
        style={{ background: 'radial-gradient(circle at 30% 30%, #f4ffd6, #c6ff3d 35%, #2dd4bf 80%)', boxShadow: '0 0 90px 10px rgba(198,255,61,0.35), inset 0 -10px 30px rgba(0,0,0,0.25)' }}
        animate={reduce ? undefined : { rotateY: [0, 360], scale: [1, 1.05, 1] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="font-display text-6xl font-black text-bg">₹</span>
      </motion.div>
    </div>
  );
}

function Marquee({ items }: { items: string[] }) {
  const row = [...items, ...items];
  return (
    <div className="relative -mx-4 overflow-hidden border-y border-white/8 bg-white/[0.02] py-4 sm:-mx-6" aria-hidden>
      <div className="flex w-max animate-marquee gap-10 pr-10">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap font-display text-lg font-bold text-muted">
            {t}
            <span className="text-lime">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Home({
  people, managers, policy, month, current, remembered, onSearch, onPick, onPolicy,
}: {
  people: Person[];
  managers: Set<string>;
  policy: Policy;
  month: Ym;
  current: Ym;
  remembered: Person | null;
  onSearch: () => void;
  onPick: (p: Person) => void;
  onPolicy: () => void;
}) {
  const amounts = useMemo(() => {
    const s = new Set<number>();
    for (const seg of Object.values(policy.segments)) for (const x of [...seg.weekday, ...seg.weekend]) s.add(x.amount);
    for (const x of [...policy.weekly, ...policy.monthly, ...policy.manager]) s.add(x.amount);
    s.add(policy.ecPerVisit);
    return [...s].sort((a, b) => a - b);
  }, [policy]);

  const marquee = useMemo(() => {
    const out: string[] = [];
    const { HQ, LQ } = policy.segments;
    const top = (arr: typeof HQ.weekend) => arr.at(-1);
    if (top(HQ.weekend)) out.push(`${inr(top(HQ.weekend)!.amount)} for ${top(HQ.weekend)!.threshold}+ weekend meetings · HQ`);
    if (top(LQ.weekend)) out.push(`${inr(top(LQ.weekend)!.amount)} for ${top(LQ.weekend)!.threshold}+ weekend meetings · LQ`);
    if (policy.monthly.at(-1)) out.push(`${inr(policy.monthly.at(-1)!.amount)} at ${policy.monthly.at(-1)!.threshold}% monthly target`);
    if (policy.weekly.at(-1)) out.push(`${inr(policy.weekly.at(-1)!.amount)} at ${policy.weekly.at(-1)!.threshold}% weekly target`);
    out.push(`${inr(policy.ecPerVisit)} per EC / office visit`);
    if (policy.manager[0]) out.push(`${inr(policy.manager[0].amount)} for managers above ${policy.manager[0].threshold}%`);
    return out;
  }, [policy]);

  const cities = useMemo(() => {
    const map = new Map<string, Person[]>();
    for (const p of people) {
      const c = p.city || 'Other';
      map.set(c, [...(map.get(c) ?? []), p]);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [people]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <section className="grid items-center gap-10 pb-12 pt-10 lg:grid-cols-[1.15fr_1fr] lg:pt-16">
        <div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="mb-6 inline-flex items-center gap-2 rounded-full border border-lime/25 bg-lime/10 px-3 py-1.5 text-xs font-semibold text-lime">
            <span className="size-1.5 animate-pulse-dot rounded-full bg-lime" aria-hidden />
            {month === current ? `${monthLabel(month)} is live` : `Viewing ${monthLabel(month)}`}
          </motion.div>
          <h1 className="font-display text-[clamp(2.6rem,7vw,5.6rem)] font-black leading-[0.95] tracking-tight">
            <Kinetic text="Every meeting" className="block" />
            <Kinetic text="gets paid." className="text-money block pb-2" delay={0.35} />
          </h1>
          <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8, duration: 0.7, ease }} className="mt-6 max-w-xl text-lg text-muted">
            Your Inside Sales incentive, live: daily meeting slabs, weekly and monthly target bonuses, EC visits and the manager bonus, worked out the moment the data lands. Pick your name, pick a month.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.7, ease }} className="mt-8 flex flex-wrap items-center gap-3">
            {remembered ? (
              <Magnetic onClick={() => onPick(remembered)} className="group flex h-14 cursor-pointer items-center gap-3 rounded-2xl bg-lime pl-2 pr-5 font-display text-sm font-bold text-bg shadow-[0_0_50px_-8px_rgba(198,255,61,0.8)]">
                <Avatar person={remembered} size={40} ring={false} />
                Open {remembered.name.split(' ')[0]}'s incentive
                <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden />
              </Magnetic>
            ) : null}
            <Magnetic onClick={onSearch} className={`group flex h-14 cursor-pointer items-center gap-3 rounded-2xl px-6 font-display text-sm font-bold ${remembered ? 'border border-white/12 bg-white/5 text-ink' : 'bg-lime text-bg shadow-[0_0_50px_-8px_rgba(198,255,61,0.8)]'}`}>
              <Search size={18} aria-hidden /> {remembered ? 'Someone else' : 'Find yourself'}
              <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden />
            </Magnetic>
            <button type="button" onClick={onPolicy} className="flex h-14 cursor-pointer items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-muted transition-colors hover:text-ink">
              <BookOpenText size={18} aria-hidden /> How it's calculated
            </button>
          </motion.div>

          <motion.dl initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.08, delayChildren: 1.1 } } }} className="mt-12 grid max-w-lg grid-cols-3 gap-4">
            {[
              { v: people.length, l: 'people' },
              { v: cities.length, l: 'cities' },
              { v: managers.size, l: 'managers' },
            ].map((s) => (
              <motion.div key={s.l} variants={{ h: { opacity: 0, y: 12 }, s: { opacity: 1, y: 0 } }} className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3">
                <dd className="font-display text-3xl font-bold"><Counter value={s.v} format={(n) => String(Math.round(n))} /></dd>
                <dt className="text-xs uppercase tracking-widest text-faint">{s.l}</dt>
              </motion.div>
            ))}
          </motion.dl>
        </div>
        <motion.div initial={{ opacity: 0, scale: 0.8, rotate: -20 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1.4, ease, delay: 0.2 }} className="hidden md:block">
          <Orbit amounts={amounts} />
        </motion.div>
      </section>

      <Marquee items={marquee} />

      <section className="py-14" aria-labelledby="team-h">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Tap your name</Eyebrow>
            <h2 id="team-h" className="mt-2 font-display text-3xl font-bold tracking-tight">The team</h2>
          </div>
          <p className="text-sm text-muted">Mapping for {monthLabel(month)}</p>
        </div>
        <div className="space-y-8">
          {cities.map(([city, list], ci) => (
            <div key={city}>
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
                <span className="font-display text-ink">{city}</span>
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs">{list.length}</span>
              </p>
              <motion.ul
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                initial="h"
                whileInView="s"
                viewport={{ once: true, margin: '-60px' }}
                variants={{ s: { transition: { staggerChildren: 0.035, delayChildren: ci * 0.03 } } }}
              >
                {list.map((p) => (
                  <motion.li key={p.empId} variants={{ h: { opacity: 0, y: 16, scale: 0.94 }, s: { opacity: 1, y: 0, scale: 1 } }}>
                    <motion.button
                      type="button"
                      onClick={() => onPick(p)}
                      whileHover={{ y: -4 }}
                      whileTap={{ scale: 0.97 }}
                      className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 text-left transition-colors hover:border-lime/40 hover:bg-white/[0.06]"
                    >
                      <Avatar person={p} size={40} ring={false} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          <span className="truncate">{p.name}</span>
                          {managers.has(p.empId) && <Crown size={12} className="shrink-0 text-amber" aria-label="Manager" />}
                        </span>
                        <span className="num block text-xs text-faint">#{p.empId}</span>
                      </span>
                    </motion.button>
                  </motion.li>
                ))}
              </motion.ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
