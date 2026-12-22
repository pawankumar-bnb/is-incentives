import { motion } from 'framer-motion';
import { BookOpenText, Database, FileDown, FlaskConical, RefreshCw, Search, Trophy, UploadCloud, UserRound, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Ym } from '../lib/dates';
import type { Page } from '../lib/route';
import { MonthPicker } from './MonthPicker';

const NAV: { page: Page; label: string; icon: typeof Trophy }[] = [
  { page: 'me', label: 'My incentive', icon: UserRound },
  { page: 'board', label: 'Leaderboard', icon: Trophy },
  { page: 'policy', label: 'Policy', icon: BookOpenText },
  { page: 'upload', label: 'Upload', icon: UploadCloud },
  { page: 'export', label: 'Overall sheet', icon: FileDown },
  { page: 'data', label: 'Data', icon: Database },
];

function ago(d: Date | null, now: number) {
  if (!d) return '…';
  const s = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

export function Header({
  page, onNav, months, month, current, onMonth, onSearch, loadedAt, refreshing, onRefresh, demo, onDemo, showBoard,
}: {
  page: Page;
  onNav: (p: Page) => void;
  months: Ym[];
  month: Ym;
  current: Ym;
  onMonth: (m: Ym) => void;
  onSearch: () => void;
  loadedAt: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
  demo: boolean;
  onDemo: (v: boolean) => void;
  showBoard: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);
  const nav = NAV.filter((n) => showBoard || n.page !== 'board');
  const activePage = page;

  // On a phone the row of sections scrolls: keep the open one in sight.
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>('[aria-current=page]');
    if (el && on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2 });
  }, [page]);

  return (
    <header className="sticky top-0 z-40 border-b border-white/6 bg-bg/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <button type="button" onClick={() => onNav('home')} className="group flex cursor-pointer items-center gap-2.5" aria-label="IS Incentives home">
          <motion.span
            className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-lime to-teal text-bg shadow-[0_0_30px_-4px_rgba(198,255,61,0.7)]"
            whileHover={{ rotate: -12, scale: 1.08 }}
            transition={{ type: 'spring', stiffness: 400, damping: 12 }}
          >
            <Zap size={20} strokeWidth={2.6} aria-hidden />
          </motion.span>
          <span className="hidden whitespace-nowrap text-left leading-tight sm:block">
            <span className="block font-display text-[15px] font-bold tracking-tight">IS Incentives</span>
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
              <span className="size-1.5 animate-pulse-dot rounded-full bg-lime" aria-hidden /> Live tracker
            </span>
          </span>
        </button>

        <nav className="ml-4 hidden items-center gap-1 rounded-2xl border border-white/8 bg-white/3 p-1 xl:flex" aria-label="Sections">
          {nav.map(({ page: p, label, icon: Icon }) => (
            <button
              key={p}
              type="button"
              onClick={() => onNav(p)}
              aria-current={activePage === p ? 'page' : undefined}
              className={`relative flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold transition-colors ${activePage === p ? 'text-bg' : 'text-muted hover:text-ink'}`}
            >
              {activePage === p && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-lime" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <Icon size={15} className="relative" aria-hidden />
              <span className="relative">{label}</span>
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onSearch}
            className="flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-muted transition-colors hover:border-lime/40 hover:text-ink"
            aria-label="Find a person (Ctrl K)"
          >
            <Search size={16} aria-hidden />
            <span className="hidden md:inline xl:hidden">Find yourself</span>
            <kbd className="hidden rounded-md border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-faint md:inline">⌘K</kbd>
          </button>
          <MonthPicker months={months} value={month} current={current} onChange={onMonth} />
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 pb-3 sm:px-6">
        <nav ref={strip} className="scrollbar-none relative -mx-1 flex flex-1 items-center gap-1 overflow-x-auto px-1 xl:hidden" aria-label="Sections">
          {nav.map(({ page: p, label, icon: Icon }) => (
            <button
              key={p}
              type="button"
              onClick={() => onNav(p)}
              aria-current={activePage === p ? 'page' : undefined}
              className={`relative flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[13px] font-semibold ${activePage === p ? 'text-bg' : 'text-muted'}`}
            >
              {activePage === p && <motion.span layoutId="nav-pill-m" className="absolute inset-0 rounded-xl bg-lime" />}
              <Icon size={14} className="relative" aria-hidden />
              <span className="relative">{label}</span>
            </button>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 whitespace-nowrap text-xs text-muted lg:flex">
          <span>Synced {ago(loadedAt, now)}</span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="hidden size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-white/8 text-muted hover:text-ink sm:grid"
          aria-label="Refresh data now"
          title={`Synced ${ago(loadedAt, now)}`}
        >
          <motion.span animate={refreshing ? { rotate: 360 } : { rotate: 0 }} transition={refreshing ? { duration: 0.9, repeat: Infinity, ease: 'linear' } : { duration: 0 }}>
            <RefreshCw size={15} aria-hidden />
          </motion.span>
        </button>
        <label aria-label="Preview with sample data" className={`flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition-colors sm:px-3 ${demo ? 'border-pink/40 bg-pink/10 text-pink' : 'border-white/8 text-muted hover:text-ink'}`}>
          <FlaskConical size={14} aria-hidden />
          <span className="hidden sm:inline">Sample data</span>
          <input type="checkbox" className="peer sr-only" checked={demo} onChange={(e) => onDemo(e.target.checked)} />
          <span className={`relative h-4 w-7 rounded-full transition-colors ${demo ? 'bg-pink' : 'bg-white/15'}`} aria-hidden>
            <motion.span className="absolute top-0.5 size-3 rounded-full bg-white" animate={{ left: demo ? 14 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
          </span>
        </label>
      </div>
    </header>
  );
}
