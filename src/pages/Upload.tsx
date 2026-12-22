import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, CircleAlert, FileSpreadsheet, Gift, ListChecks, Lock, Sparkles, Target, Trash2, UploadCloud, UserCheck, UserX, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type DragEvent } from 'react';
import { Card, Chip, Counter, Eyebrow, Kinetic, ease, inr } from '../components/ui';
import type { Table } from '../lib/csv';
import { dayLabel, monthLabel, type Ym, type Ymd } from '../lib/dates';
import type { Result } from '../lib/engine';
import { buildExport, downloadCsv } from '../lib/export';
import { ReadError, type UploadKind } from '../lib/readers';
import { dateRange, fileMonths, rosterPeople, type NameCheck, type UploadApi, type UploadFile } from '../lib/uploads';

const KINDS: { kind: UploadKind; title: string; what: string; icon: typeof Gift; color: string; template?: string[][] }[] = [
  {
    kind: 'pipeline', title: 'Pipeline sheet', icon: ListChecks, color: '#c6ff3d',
    what: 'One row per meeting, with the IS name and date. Gives daily, weekly and EC amounts.',
  },
  {
    kind: 'adhoc', title: 'Ad hoc incentive', icon: Sparkles, color: '#f472d0',
    what: 'Name and Amount. A Category of Manager or Arrears goes to that column instead.',
    template: [['Month', 'Team Members', 'Mail', 'Amount', 'Category', 'Reason']],
  },
  {
    kind: 'bonus', title: 'Bonus incentive', icon: Gift, color: '#38bdf8',
    what: 'The contest tab: Team Members, Mail and Amount. Several contests add up.',
    template: [['City', 'Team Members', 'Mail', 'Type', 'Meetings', 'Amount']],
  },
  {
    kind: 'targets', title: 'Targets', icon: Target, color: '#fbbf24',
    what: "The KPI tab. Without the month's targets nobody can be unlocked.",
    template: [['Team Members', 'Mail', 'Type', 'Month Target (F2F)', 'Month Target (EC / Office Visit)', 'Month Total Target', 'W1 Total Target', 'W2 Total Target', 'W3 Total Target', 'W4 Total Target', 'W5 Total Target']],
  },
];

function FileRow({ f, months, onMonth, onView, onRemove }: { f: UploadFile; months: Ym[]; onMonth: (m: Ym) => void; onView: (m: Ym) => void; onRemove: () => void }) {
  const range = dateRange(f);
  const covers = fileMonths(f);
  const amount = f.amounts.reduce((s, a) => s + a.amount, 0);
  const meetings = f.days.reduce((s, d) => s + d[2], 0);
  // The file says its own month only when every row does.
  const asksMonth = f.kind !== 'pipeline' && !f.month && (f.kind === 'targets' || f.amounts.some((a) => !a.month));
  const options = [...new Set([...months, f.forMonth])];
  return (
    <motion.li layout initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.3, ease }} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
      <div className="flex items-start gap-2">
        <Check size={16} strokeWidth={3} className="mt-0.5 shrink-0 text-lime" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={f.fileName}>{f.fileName}</p>
          <p className="num mt-0.5 text-xs text-muted">
            {f.kind === 'pipeline' && range && `${meetings.toLocaleString('en-IN')} meetings · ${dayLabel(range[0])} – ${dayLabel(range[1])}`}
            {f.kind === 'targets' && `${f.targets.length} people`}
            {(f.kind === 'bonus' || f.kind === 'adhoc') && `${f.amounts.length} amounts · ${inr(amount)}`}
          </p>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remove ${f.fileName}`} className="-m-1.5 grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl text-faint transition-colors hover:bg-rose/10 hover:text-rose">
          <Trash2 size={15} aria-hidden />
        </button>
      </div>
      {asksMonth ? (
        <label className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          Goes into
          <select value={f.forMonth} onChange={(e) => onMonth(e.target.value)} className="h-9 cursor-pointer rounded-xl border border-white/12 bg-bg px-2 text-sm font-semibold text-ink">
            {options.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {covers.map((m) => (
            <button key={m} type="button" onClick={() => onView(m)} className="h-8 cursor-pointer rounded-full border border-white/10 px-3 text-xs font-semibold text-muted transition-colors hover:border-lime/40 hover:text-lime">{monthLabel(m)}</button>
          ))}
        </div>
      )}
      {f.notes.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-white/8 pt-2 text-xs text-muted">
          {f.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </motion.li>
  );
}

function DropCard({ i, spec, files, error, busy, onFiles, children }: {
  i: number;
  spec: (typeof KINDS)[number];
  files: number;
  error?: string;
  busy: boolean;
  onFiles: (files: File[]) => void;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const id = useId();
  const { icon: Icon, color } = spec;
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    onFiles([...e.dataTransfer.files]);
  };
  return (
    <Card className="flex min-w-0 flex-col p-5" delay={i * 0.07} aria-label={spec.title}>
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ background: `${color}1f`, color }}><Icon size={20} aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold leading-tight">{spec.title}</h2>
          {files > 0 && <p className="text-xs font-semibold text-lime">{files} file{files > 1 ? 's' : ''} in use</p>}
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">{spec.what}</p>
      <motion.label
        htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        animate={{ scale: over ? 1.03 : 1 }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="relative mt-4 flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed px-3 py-5 text-center transition-colors focus-within:ring-2 focus-within:ring-lime"
        style={{ borderColor: over ? color : 'rgb(255 255 255 / 0.16)', background: over ? `${color}1a` : 'rgb(255 255 255 / 0.02)' }}
      >
        <motion.span animate={busy ? { rotate: 360 } : over ? { y: -6 } : { y: [0, -4, 0] }} transition={busy ? { duration: 0.8, repeat: Infinity, ease: 'linear' } : over ? {} : { duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: i * 0.3 }} style={{ color }}>
          <UploadCloud size={26} aria-hidden />
        </motion.span>
        <span className="text-sm font-semibold text-ink">{over ? 'Drop it here' : busy ? 'Reading…' : 'Drop CSV or click to choose'}</span>
        <input
          id={id} type="file" accept=".csv,text/csv" multiple className="sr-only" aria-label={`${spec.title} CSV`}
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])]);
            e.target.value = ''; // the same file can be chosen again after a fix
          }}
        />
      </motion.label>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 flex gap-2 text-sm text-rose">
            <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> <span>{error}</span>
          </motion.p>
        )}
      </AnimatePresence>
      <ul className="mt-3 space-y-2"><AnimatePresence initial={false}>{children}</AnimatePresence></ul>
      {spec.template && (
        <button type="button" onClick={() => downloadCsv(`${spec.template!.map((r) => r.join(',')).join('\n')}\n`, `${spec.title} template.csv`)} className="mt-auto flex h-9 cursor-pointer items-center gap-1.5 self-start pt-2 text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
          <FileSpreadsheet size={13} aria-hidden /> Blank template
        </button>
      )}
    </Card>
  );
}

const NEEDS: Record<string, number> = { none: 0, close: 1, picked: 2, skipped: 3 };

function Names({ names, team, onPick }: { names: NameCheck[]; team: Table; onPick: (key: string, empId: string) => void }) {
  const roster = useMemo(() => rosterPeople(team).sort((a, b) => a.name.localeCompare(b.name)), [team]);
  const byId = useMemo(() => new Map(roster.map((p) => [p.empId, p])), [roster]);
  // Files spell the same person the same way in several places: one line per spelling.
  const list = useMemo(() => {
    const by = new Map<string, NameCheck>();
    for (const n of names) {
      const had = by.get(n.key);
      by.set(n.key, had ? { ...(NEEDS[n.match.how] ?? 9) < (NEEDS[had.match.how] ?? 9) ? n : had, meetings: had.meetings + n.meetings, amount: had.amount + n.amount } : n);
    }
    return [...by.values()];
  }, [names]);
  const check = list.filter((n) => n.match.how in NEEDS).sort((a, b) => NEEDS[a.match.how] - NEEDS[b.match.how] || b.meetings - a.meetings);
  const open = check.filter((n) => n.match.how === 'none').length;
  if (!list.length) return null;
  return (
    <Card className="p-5 sm:p-7" aria-label="Name matching">
      <div className="flex flex-wrap items-center gap-3">
        <UserCheck size={20} className="text-lime" aria-hidden />
        <h2 className="font-display text-xl font-bold">Names</h2>
        <Chip tone="lime">{list.length - check.length} matched exactly</Chip>
        {check.length - open > 0 && <Chip tone="sky">{check.length - open} matched by closest name</Chip>}
        {open > 0 && <Chip tone="rose">{open} not found: left out until you pick</Chip>}
      </div>
      {check.length > 0 && (
        <>
          <p className="mt-2 text-sm text-muted">Check these. A change here is remembered for later uploads.</p>
          <ul className="mt-4 grid gap-2 lg:grid-cols-2">
            {check.map((n) => {
              const { how, empId, guesses } = n.match;
              const none = how === 'none';
              return (
                <motion.li layout key={n.key} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border p-3 ${none ? 'border-rose/30 bg-rose/[0.06]' : 'border-white/8 bg-white/[0.03]'}`}>
                  {none ? <CircleAlert size={18} className="shrink-0 text-rose" aria-label="Not found" /> : how === 'skipped' ? <UserX size={18} className="shrink-0 text-faint" aria-label="Left out" /> : <Check size={18} className="shrink-0 text-lime" aria-label="Matched" />}
                  <span className="min-w-0 flex-1 basis-32">
                    <span className="block truncate text-sm font-semibold">{n.who.label}</span>
                    <span className="num block text-xs text-muted">{[n.meetings && `${n.meetings} meetings`, n.amount && inr(n.amount)].filter(Boolean).join(' · ') || 'In the targets file'}</span>
                  </span>
                  <ArrowRight size={15} className="hidden shrink-0 text-faint sm:block" aria-hidden />
                  <select
                    aria-label={`Person for ${n.who.label}`}
                    value={empId ?? (how === 'skipped' ? 'skip' : '')}
                    onChange={(e) => onPick(n.key, e.target.value)}
                    className="h-11 w-full min-w-0 cursor-pointer rounded-xl border border-white/12 bg-bg px-3 text-sm font-semibold text-ink sm:w-52"
                  >
                    <option value="">Pick a person</option>
                    <option value="skip">Not on the team: leave out</option>
                    {guesses.length > 0 && <optgroup label="Closest names">{guesses.map((g) => <option key={g} value={g}>{byId.get(g)?.name}</option>)}</optgroup>}
                    <optgroup label="Everyone">{roster.filter((p) => !guesses.includes(p.empId)).map((p) => <option key={p.empId} value={p.empId}>{p.name}</option>)}</optgroup>
                  </select>
                </motion.li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}

export function UploadPage({ uploads, names, team, results, month, months, today, demo, onDemoOff, onMonth, onSheet }: {
  uploads: UploadApi;
  names: NameCheck[];
  team: Table;
  results: Result[];
  month: Ym;
  months: Ym[];
  today: Ymd;
  demo: boolean;
  onDemoOff: () => void;
  onMonth: (m: Ym) => void;
  onSheet: () => void;
}) {
  const [errors, setErrors] = useState<Partial<Record<UploadKind, string>>>({});
  const [busy, setBusy] = useState<UploadKind | null>(null);

  // A file dropped beside a card would otherwise replace the page.
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  const read = async (kind: UploadKind, files: File[]) => {
    if (!files.length) return;
    setErrors((e) => ({ ...e, [kind]: undefined }));
    setBusy(kind);
    let show: Ym | null = null;
    for (const file of files) {
      try {
        const f = uploads.add(kind, await file.text(), file.name, month, today);
        const covers = fileMonths(f);
        if (covers.length && !covers.includes(month)) show = covers[covers.length - 1];
      } catch (err) {
        const why = err instanceof ReadError ? err.message : err instanceof DOMException ? 'This browser has no room left. Remove an older file and try again.' : 'This file could not be read as a CSV.';
        setErrors((e) => ({ ...e, [kind]: `${file.name}: ${why}` }));
      }
    }
    setBusy(null);
    if (demo) onDemoOff();
    if (show) onMonth(show);
  };

  const noTargets = results.every((r) => r.awaiting.targets);
  const sheet = useMemo(() => buildExport(results, { beforeTargets: noTargets }), [results, noTargets]);
  const meetings = results.reduce((s, r) => s + (r.meetingsInMonth ?? 0), 0);
  const unlocked = results.filter((r) => !r.leadsTeam && r.eligibility.state === 'met').length;
  const noType = results.filter((r) => r.segmentAssumed && !r.leadsTeam && (r.meetingsInMonth ?? 0) > 0).length;
  const has = uploads.files.length > 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <Eyebrow>Upload · {monthLabel(month)}</Eyebrow>
        <h1 className="mt-3 font-display text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight">
          <Kinetic text="Drop the sheets." /> <Kinetic text="Get the amounts." className="text-holo" delay={0.3} />
        </h1>
        <p className="mt-4 flex max-w-2xl items-start gap-2 text-sm text-muted">
          <Lock size={15} className="mt-0.5 shrink-0 text-lime" aria-hidden />
          <span>Files are read and kept in this browser only. Customer names are not kept, and nobody else sees these numbers until you share the sheet.</span>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {KINDS.map((spec, i) => {
          const mine = uploads.files.filter((f) => f.kind === spec.kind);
          return (
            <DropCard key={spec.kind} i={i} spec={spec} files={mine.length} error={errors[spec.kind]} busy={busy === spec.kind} onFiles={(f) => void read(spec.kind, f)}>
              {mine.map((f) => (
                <FileRow key={f.id} f={f} months={months} onMonth={(m) => uploads.setMonth(f.id, m)} onView={onMonth} onRemove={() => uploads.remove(f.id)} />
              ))}
            </DropCard>
          );
        })}
      </div>

      {has && !demo && (
        <Card className="overflow-hidden p-6 sm:p-8" aria-label="Result">
          <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-lime/15 blur-3xl" aria-hidden />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div>
              <Eyebrow>{monthLabel(month)} {noTargets ? 'if targets are hit' : 'overall total'}</Eyebrow>
              <Counter value={sheet.grand} className="text-money mt-2 block font-display text-[clamp(2.6rem,7vw,4.6rem)] font-black leading-none tracking-tight" />
              <p className="mt-3 max-w-xl text-sm text-muted">
                {meetings.toLocaleString('en-IN')} meetings counted.{' '}
                {noTargets
                  ? <span className="text-amber">Upload the {monthLabel(month)} targets to see who is unlocked and to add weekly and monthly amounts.</span>
                  : `${unlocked} IS unlocked.`}
              </p>
              {noType > 0 && (
                <p className="mt-1 max-w-xl text-sm text-muted">
                  {noType} {noType === 1 ? 'person has' : 'people have'} no HQ / LQ type yet, so HQ slabs are used for them. The type comes from the targets file; one from an earlier month works too.
                </p>
              )}
            </div>
            <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={onSheet} className="flex h-12 cursor-pointer items-center gap-2 rounded-2xl bg-lime px-5 font-display text-sm font-bold text-bg shadow-[0_0_40px_-8px_rgba(198,255,61,0.8)]">
              Open overall sheet <ArrowRight size={17} aria-hidden />
            </motion.button>
          </div>
          <ul className="relative mt-6 flex flex-wrap gap-2">
            {sheet.amountColumns.map((c, i) => sheet.sums[i] > 0 && (
              <li key={c} className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-2.5">
                <span className="block text-xs text-muted">{c}</span>
                <Counter value={sheet.sums[i]} className="font-semibold" />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!demo && <Names names={names} team={team} onPick={uploads.pick} />}
      {has && demo && (
        <p className="flex items-center gap-2 text-sm text-pink"><X size={15} aria-hidden /> Sample data is on, so your files are hidden. Turn it off to see them.</p>
      )}
    </div>
  );
}
