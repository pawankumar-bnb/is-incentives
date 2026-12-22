import { motion } from 'framer-motion';
import { Check, Equal, FileSpreadsheet, Info, Lock, LockOpen, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { bestSlab, type Policy, type SegmentKey, type Slab } from '../lib/policy';
import { Card, Chip, Counter, Eyebrow, Kinetic, ease, inr } from '../components/ui';

function Stairs({ slabs, unit, color, title }: { slabs: Slab[]; unit: (s: Slab) => string; color: string; title: string }) {
  const maxAmt = Math.max(...slabs.map((s) => s.amount));
  return (
    <div>
      <p className="mb-3 text-sm font-semibold text-muted">{title}</p>
      <div className="flex h-44 items-end gap-2">
        {slabs.map((s, i) => (
          <div key={i} className="flex flex-1 flex-col items-center justify-end gap-2">
            <motion.span initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.5 + i * 0.12 }} className="num text-sm font-bold" style={{ color }}>
              {inr(s.amount)}
            </motion.span>
            <motion.div
              className="relative w-full overflow-hidden rounded-t-2xl border border-b-0 border-white/10"
              style={{ background: `linear-gradient(180deg, ${color}55, ${color}10)` }}
              initial={{ height: 0 }}
              whileInView={{ height: `${Math.max(18, (s.amount / maxAmt) * 120)}px` }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, delay: i * 0.12, ease }}
            />
            <span className="text-center text-xs text-muted">{unit(s)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const routeCount = (n: number) => (n > 2 ? `any one of the ${n} target routes` : n === 2 ? 'either target route' : 'the target route');

function Rule({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-sm">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="text-ink">{children}</span>
    </li>
  );
}

function Slider({ label, value, min, max, step = 1, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; suffix?: string }) {
  const id = label.replace(/\W/g, '');
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <label htmlFor={id} className="text-muted">{label}</label>
        <span className="num font-semibold text-ink">{value}{suffix}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#c6ff3d]" />
    </div>
  );
}

function Calculator({ policy }: { policy: Policy }) {
  const [seg, setSeg] = useState<SegmentKey>('HQ');
  const [wdMeet, setWdMeet] = useState(3);
  const [wdDays, setWdDays] = useState(18);
  const [weMeet, setWeMeet] = useState(5);
  const [weDays, setWeDays] = useState(4);
  const [totalPct, setTotalPct] = useState(110);
  const [ecPct, setEcPct] = useState(75);
  const [weekPct, setWeekPct] = useState(110);
  const [visits, setVisits] = useState(6);

  const out = useMemo(() => {
    const rules = policy.segments[seg];
    const wd = bestSlab(rules.weekday, wdMeet)?.amount ?? 0;
    const we = bestSlab(rules.weekend, weMeet)?.amount ?? 0;
    const pot = wd * wdDays + we * weDays;
    const monthMeetings = wdMeet * wdDays + weMeet * weDays;
    const combo = rules.targetCombos.some((c) => totalPct >= c.totalPct && ecPct >= c.ecPct);
    const gateMin = rules.minMonthlyMeetings == null || monthMeetings >= rules.minMonthlyMeetings;
    const unlocked = combo && gateMin;
    const g = (n: number) => (unlocked ? n : 0);
    const weeklyPot = (bestSlab(policy.weekly, weekPct)?.amount ?? 0) * 4;
    const monthlyPot = bestSlab(policy.monthly, totalPct)?.amount ?? 0;
    const ecPot = visits * policy.ecPerVisit;
    const slabs = pot + weeklyPot + monthlyPot + ecPot;
    const daily = g(pot), weekly = g(weeklyPot), monthly = g(monthlyPot), ec = g(ecPot);
    return { wd, we, pot, slabs, daily, unlocked, weekly, monthly, ec, total: daily + weekly + monthly + ec };
  }, [policy, seg, wdMeet, wdDays, weMeet, weDays, totalPct, ecPct, weekPct, visits]);

  const lines = [
    { l: 'Daily meetings', v: out.daily, c: '#c6ff3d', sub: `${inr(out.wd)} × ${wdDays} weekdays + ${inr(out.we)} × ${weDays} weekend days` },
    { l: 'Weekly target × 4 weeks', v: out.weekly, c: '#2dd4bf' },
    { l: 'Monthly target', v: out.monthly, c: '#8b5cf6' },
    { l: `EC visits × ${inr(policy.ecPerVisit)}`, v: out.ec, c: '#fbbf24' },
  ];

  return (
    <Card className="p-6 sm:p-8" aria-label="What-if calculator">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Eyebrow>Try it</Eyebrow>
          <h2 className="mt-2 font-display text-2xl font-bold">What-if calculator</h2>
        </div>
        <div className="flex rounded-2xl border border-white/10 bg-white/[0.03] p-1" role="radiogroup" aria-label="Segment">
          {(['HQ', 'LQ'] as SegmentKey[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={seg === k} onClick={() => setSeg(k)} className={`relative h-9 cursor-pointer rounded-xl px-4 text-sm font-semibold ${seg === k ? 'text-bg' : 'text-muted'}`}>
              {seg === k && <motion.span layoutId="calc-seg" className="absolute inset-0 rounded-xl bg-lime" />}
              <span className="relative">{policy.segments[k].title}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Slider label="Meetings on a weekday" value={wdMeet} min={0} max={8} onChange={setWdMeet} />
            <Slider label="Weekdays like that" value={wdDays} min={0} max={23} onChange={setWdDays} />
            <Slider label="Meetings on a weekend day" value={weMeet} min={0} max={10} onChange={setWeMeet} />
            <Slider label="Weekend days like that" value={weDays} min={0} max={10} onChange={setWeDays} />
          </div>
          <Slider label="Monthly target achieved" value={totalPct} min={0} max={200} step={5} suffix="%" onChange={setTotalPct} />
          <Slider label="EC target achieved" value={ecPct} min={0} max={150} step={5} suffix="%" onChange={setEcPct} />
          <Slider label="Typical weekly target achieved" value={weekPct} min={0} max={200} step={5} suffix="%" onChange={setWeekPct} />
          <Slider label="EC / office visits" value={visits} min={0} max={25} onChange={setVisits} />
        </div>
        <div className="rounded-3xl border border-white/10 bg-black/30 p-6">
          <div className="flex items-center gap-2 text-sm">
            {out.unlocked ? <LockOpen size={16} className="text-lime" aria-hidden /> : <Lock size={16} className="text-rose" aria-hidden />}
            <span className={out.unlocked ? 'text-lime' : 'text-rose'}>
              {inr(out.slabs)} of slab money {out.unlocked ? 'unlocked' : 'locked: targets not met'}
            </span>
          </div>
          <ul className="mt-5 space-y-4">
            {lines.map((x) => (
              <li key={x.l} className="flex items-start justify-between gap-4">
                <span>
                  <span className="flex items-center gap-2 text-sm text-ink"><span className="size-2 rounded-full" style={{ background: x.c }} aria-hidden />{x.l}</span>
                  {x.sub && <span className="ml-4 block text-xs text-faint">{x.sub}</span>}
                </span>
                <motion.span key={x.v} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="num text-sm font-semibold">{inr(x.v)}</motion.span>
              </li>
            ))}
          </ul>
          <div className="mt-6 border-t border-dashed border-white/15 pt-5">
            <p className="text-xs uppercase tracking-widest text-faint">Month total</p>
            <motion.p key={out.total} initial={{ scale: 0.92, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }} className="text-money font-display text-5xl font-black">
              {inr(out.total)}
            </motion.p>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function PolicyPage({ policy }: { policy: Policy }) {
  const segs = [policy.segments.HQ, policy.segments.LQ];
  const hqTop = policy.segments.HQ.weekend.at(-1);
  const hqWeekendSum = policy.segments.HQ.weekend.reduce((a, x) => a + x.amount, 0);
  const terms = [
    { l: 'Daily meetings', c: '#c6ff3d', note: 'if unlocked' },
    { l: 'Weekly target', c: '#2dd4bf', note: 'if unlocked' },
    { l: 'Monthly target', c: '#8b5cf6', note: 'if unlocked' },
    { l: 'EC visits', c: '#fbbf24', note: 'if unlocked' },
    { l: 'Bonus', c: '#38bdf8', note: 'from data' },
    { l: 'Manager bonus', c: '#f472d0', note: 'managers' },
    { l: 'Arrears', c: '#fb7185', note: 'from data' },
  ];
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <Eyebrow>{policy.title}</Eyebrow>
        <h1 className="mt-3 max-w-4xl font-display text-[clamp(2.2rem,5.5vw,4.2rem)] font-black leading-[1.02] tracking-tight">
          <Kinetic text="The maths," /> <Kinetic text="out in the open." className="text-holo" delay={0.3} />
        </h1>
        <p className="mt-4 flex items-center gap-2 text-sm text-muted">
          <FileSpreadsheet size={15} className="text-lime" aria-hidden />
          {policy.parsedFrom === 'sheet' ? 'Read live from the policy sheet: change a number there and this page follows.' : "Using the Nov '26 policy (the sheet could not be read)."}
        </p>
      </div>

      <Card className="p-6 sm:p-8" aria-label="Formula">
        <Eyebrow>Your month</Eyebrow>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {terms.map((t, i) => (
            <motion.span key={t.l} className="flex items-center gap-3" initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }} whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }} viewport={{ once: true }} transition={{ delay: i * 0.12, duration: 0.6, ease }}>
              {i > 0 && <Plus size={18} className="text-faint" aria-hidden />}
              <span className="rounded-2xl border px-4 py-2.5" style={{ borderColor: `${t.c}55`, background: `${t.c}14` }}>
                <span className="font-display text-sm font-bold" style={{ color: t.c }}>{t.l}</span>
                {t.note && <span className="ml-1.5 text-xs text-muted">({t.note})</span>}
              </span>
            </motion.span>
          ))}
          <motion.span className="flex items-center gap-3" initial={{ opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.7, type: 'spring' }}>
            <Equal size={20} className="text-faint" aria-hidden />
            <span className="text-money font-display text-2xl font-black">Your incentive</span>
          </motion.span>
        </div>
        <p className="mt-5 text-sm text-muted">Every ladder pays the <strong className="text-ink">highest step reached</strong>, never the steps added together.</p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {segs.map((s, si) => (
          <Card key={s.key} className="p-6 sm:p-8" delay={si * 0.1} aria-label={`${s.title} rules`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold">{s.title}</h2>
              <Chip tone={s.key === 'HQ' ? 'lime' : 'violet'}>Daily meeting slabs</Chip>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-6">
              <Stairs slabs={s.weekday} title="Weekday (per day)" color="#c6ff3d" unit={(x) => `${x.op === '>' ? '>' : ''}${x.threshold}${x === s.weekday.at(-1) ? '+' : ''} mtgs`} />
              <Stairs slabs={s.weekend} title="Sat / Sun (per day)" color="#c4b5fd" unit={(x) => `${x.threshold}+ mtgs`} />
            </div>
            <p className="mt-7 text-[11px] font-semibold uppercase tracking-widest text-faint">Unlocks when any one is hit</p>
            <ul className="mt-2 space-y-2">
              {s.targetCombos.map((c) => (
                <Rule key={c.label} icon={<LockOpen size={16} className="text-lime" />}>
                  {c.ecPct > 0 ? (
                    <><strong>{c.totalPct}%</strong> of total target <strong>and</strong> <strong>{c.ecPct}%</strong> of EC target</>
                  ) : (
                    <><strong>{c.totalPct}%</strong> of total target, <strong>no EC</strong> needed (0% of EC target)</>
                  )}
                </Rule>
              ))}
            </ul>
            {s.minMonthlyMeetings != null && (
              <>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-widest text-faint">And always</p>
                <ul className="mt-2 space-y-2">
                  {s.minMonthlyMeetings != null && <Rule icon={<Check size={16} className="text-amber" />}>At least <strong>{s.minMonthlyMeetings} meetings</strong> in the month (mandatory)</Rule>}
                </ul>
              </>
            )}
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 sm:p-8" aria-label="Weekly target">
          <Stairs slabs={policy.weekly} title="Weekly target achievement" color="#2dd4bf" unit={(x) => `${x.threshold}%`} />
          <p className="mt-4 text-sm text-muted">Paid for every week, on that week's target.</p>
        </Card>
        <Card className="p-6 sm:p-8" delay={0.08} aria-label="Monthly target">
          <Stairs slabs={policy.monthly} title="Monthly target achievement" color="#8b5cf6" unit={(x) => `${x.threshold}%`} />
          <p className="mt-4 text-sm text-muted">Paid once a month, on the month's total target.</p>
        </Card>
        <Card className="flex flex-col justify-between gap-6 p-6 sm:p-8" delay={0.16} aria-label="EC visits and manager bonus">
          <div>
            <p className="text-sm font-semibold text-muted">EC / office visit</p>
            <p className="mt-2 font-display text-4xl font-black text-amber"><Counter value={policy.ecPerVisit} /><span className="text-base font-semibold text-muted"> per visit</span></p>
          </div>
          <div>
            <p className="text-sm font-semibold text-muted">IS managers</p>
            {policy.manager.map((m) => (
              <p key={m.threshold} className="mt-2 font-display text-4xl font-black text-pink"><Counter value={m.amount} /><span className="block text-base font-semibold text-muted">team {m.op === '>' ? 'above' : 'at'} {m.threshold}% of monthly target</span></p>
            ))}
          </div>
        </Card>
      </div>

      <Calculator policy={policy} />

      <Card className="p-6 sm:p-8" aria-label="How the sheet is read">
        <div className="flex items-center gap-2">
          <Info size={18} className="text-sky" aria-hidden />
          <h2 className="font-display text-xl font-bold">How the sheet is read</h2>
        </div>
        <p className="mt-2 text-sm text-muted">Where the policy leaves room for interpretation, this is what the tracker does. Tell the team owner if any of these are wrong.</p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {[
            `Each day pays one slab: the highest one reached (${hqTop ? `${hqTop.threshold} weekend meetings for HQ pays ${inr(hqTop.amount)}, not ${inr(hqWeekendSum)}` : 'never the steps added together'}).`,
            'Weekdays are Monday to Friday; Saturday and Sunday use the weekend slabs.',
            `${policy.segments.HQ.title}: ${routeCount(policy.segments.HQ.targetCombos.length)} unlocks the month's incentive.${policy.segments.HQ.targetCombos.some((c) => c.ecPct <= 0) ? ' A route with 0% EC is decided by the total target alone.' : ''}`,
            `${policy.segments.LQ.title}: the target route${policy.segments.LQ.minMonthlyMeetings != null ? ` and at least ${policy.segments.LQ.minMonthlyMeetings} meetings` : ''} unlock the month's incentive. The audit line is not applied.`,
            'Daily, weekly, monthly and EC-visit money is paid only when the month is unlocked, as in the Nov final sheet. Bonus, ad hoc, manager incentive and arrears are paid on their own.',
            'An EC target of 0 means there is no EC to hit: the total target alone unlocks the month.',
            'Meetings tagged Offline are left out of the monthly total but count for daily and weekly slabs.',
            'Total target is meetings. If Metabase gives no "achieved" figure, meetings are counted from the daily data.',
            'Weeks run Monday to Sunday. When a month has fewer weekly targets than calendar weeks, the shortest end piece joins the week next to it.',
            `Managers are measured on all IS under them (direct and through other managers) and need ${policy.manager[0]?.op === '>' ? 'strictly more than' : 'at least'} ${policy.manager[0]?.threshold ?? 100}%. They are not paid slabs for their own meetings.`,
            'Type (HQ, LQ, CP or Inc) comes from the targets. Inc uses the HQ rules. With no targets yet, the last known type is used, and after that HQ, marked "assumed".',
            'Past months are closed; the current month updates live as data syncs.',
          ].map((t) => (
            <li key={t} className="flex gap-3 rounded-2xl border border-white/8 bg-white/[0.02] p-3.5 text-sm text-ink">
              <Check size={16} className="mt-0.5 shrink-0 text-lime" aria-hidden />
              {t}
            </li>
          ))}
        </ul>
        {policy.references.length > 0 && (
          <div className="mt-6">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-faint">Reference sheets named in the policy</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {policy.references.map((r) => (
                /^https?:/.test(r.ref)
                  ? <a key={r.label} href={r.ref} target="_blank" rel="noreferrer" className="rounded-full border border-white/10 px-3 py-1 text-xs text-sky hover:border-sky/40">{r.label}</a>
                  : <Chip key={r.label}>{r.label}</Chip>
              ))}
            </div>
          </div>
        )}
        {policy.warnings.length > 0 && (
          <ul className="mt-5 space-y-1 text-sm text-amber">
            {policy.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
          </ul>
        )}
      </Card>
    </div>
  );
}
