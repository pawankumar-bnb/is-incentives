import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { FlaskConical, UploadCloud, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Backdrop } from './components/Backdrop';
import { Header } from './components/Header';
import { PeoplePicker } from './components/PeoplePicker';
import { ease } from './components/ui';
import { useLiveData } from './lib/data';
import { monthLabel, parseMonth, todayIST, ymOf, type Ym } from './lib/dates';
import { demoTables } from './lib/demo';
import { buildStore, compute, monthOptions, reportsOf, rosterFor, type Person } from './lib/engine';
import { DEFAULT_POLICY, parsePolicy } from './lib/policy';
import { applyUploads, useUploads } from './lib/uploads';
import { useRoute, type Page } from './lib/route';
import { DataPage } from './pages/DataPage';
import { ExportPage } from './pages/Export';
import { Home } from './pages/Home';
import { Leaderboard } from './pages/Leaderboard';
import { Me } from './pages/Me';
import { PolicyPage } from './pages/Policy';
import { UploadPage } from './pages/Upload';

const ME_KEY = 'is-incentives:me';
const DEMO_KEY = 'is-incentives:demo';

function Splash() {
  return (
    <motion.div className="fixed inset-0 z-[200] grid place-items-center bg-bg" exit={{ clipPath: 'circle(0% at 50% 50%)', transition: { duration: 0.8, ease } }} initial={{ clipPath: 'circle(150% at 50% 50%)' }}>
      <div className="flex flex-col items-center gap-6">
        <motion.span
          className="grid size-20 place-items-center rounded-3xl bg-gradient-to-br from-lime to-teal text-bg"
          animate={{ rotate: [0, -12, 12, 0], scale: [1, 1.1, 1], boxShadow: ['0 0 0px #c6ff3d', '0 0 60px #c6ff3d', '0 0 0px #c6ff3d'] }}
          transition={{ duration: 1.4, repeat: Infinity }}
        >
          <Zap size={38} strokeWidth={2.5} aria-hidden />
        </motion.span>
        <p className="font-display text-sm font-bold uppercase tracking-[0.4em] text-muted">Counting the money</p>
      </div>
    </motion.div>
  );
}

export default function App() {
  const { data, error, refreshing, refresh } = useLiveData();
  const [route, go] = useRoute();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [demo, setDemo] = useState(() => new URLSearchParams(window.location.search).has('demo') || localStorage.getItem(DEMO_KEY) === '1');
  const [rememberedId, setRememberedId] = useState(() => localStorage.getItem(ME_KEY));
  const [today, setToday] = useState(() => todayIST());
  useEffect(() => {
    const id = setInterval(() => setToday(todayIST()), 60_000);
    return () => clearInterval(id);
  }, []);
  const current = ymOf(today);

  useEffect(() => {
    localStorage.setItem(DEMO_KEY, demo ? '1' : '0');
  }, [demo]);

  const policy = useMemo(() => {
    const raw = data?.tables.policy.raw ?? [];
    return raw.length ? parsePolicy(raw) : DEFAULT_POLICY;
  }, [data]);

  const uploads = useUploads();
  const applied = useMemo(() => {
    if (!data) return null;
    const { team, meetings, monthly, weekly, ecVisits } = data.tables;
    return applyUploads({ team, meetings, monthly, weekly, ecVisits }, { files: uploads.files, picks: uploads.picks }, today);
  }, [data, uploads.files, uploads.picks, today]);
  const realStore = useMemo(() => (applied ? buildStore(policy, applied.tables, today) : null), [applied, policy, today]);

  const programStart = data?.config.programStart ? parseMonth(data.config.programStart, today) : null;
  const months = useMemo(() => (realStore ? monthOptions(realStore, current, programStart) : [current]), [realStore, current, programStart]);

  const store = useMemo(() => {
    if (!data || !realStore) return null;
    if (!demo) return realStore;
    const people = rosterFor(realStore, current).people;
    const fake = demoTables(people, months, today);
    return buildStore(policy, { team: data.tables.team, ...fake }, today);
  }, [demo, data, realStore, policy, months, today, current]);

  const month: Ym = route.month && months.includes(route.month) ? route.month : months[0] ?? current;
  const people = useMemo(() => (store ? rosterFor(store, month).people : []), [store, month]);
  const managers = useMemo(() => new Set(people.filter((p) => reportsOf(people, p.empId).direct.length).map((p) => p.empId)), [people]);
  const results = useMemo(() => (store ? people.map((p) => compute(store, p, month, today, people)) : []), [store, people, month, today]);

  const remembered = people.find((p) => p.empId === rememberedId) ?? null;
  const selected = route.page === 'me' ? results.find((r) => r.person.empId === route.empId) : undefined;
  const awaitingAll = !!store && !store.has.meetings && !store.has.monthly && !store.has.weekly && !store.has.ecVisits;

  const nav = useCallback(
    (page: Page) => {
      if (page === 'me') {
        const id = route.empId ?? rememberedId;
        if (id) go({ page: 'me', empId: id, month });
        else setPickerOpen(true);
        return;
      }
      go({ page, month });
    },
    [go, month, route.empId, rememberedId],
  );

  const pick = useCallback(
    (p: Person) => {
      localStorage.setItem(ME_KEY, p.empId);
      setRememberedId(p.empId);
      setPickerOpen(false);
      go({ page: 'me', empId: p.empId, month });
    },
    [go, month],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPickerOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.title = selected ? `${selected.person.name} · ${monthLabel(month, 'short')} · IS Incentives` : 'IS Incentives · Live';
  }, [selected, month]);

  const pageKey = `${route.page}|${route.empId ?? ''}|${month}|${demo}`;

  return (
    <MotionConfig reducedMotion="user">
      <Backdrop />
      <AnimatePresence>{!data && !error && <Splash key="splash" />}</AnimatePresence>

      <Header
        page={route.page}
        onNav={nav}
        months={months}
        month={month}
        current={current}
        onMonth={(m) => go({ ...route, month: m })}
        onSearch={() => setPickerOpen(true)}
        loadedAt={data?.loadedAt ?? null}
        refreshing={refreshing}
        onRefresh={refresh}
        demo={demo}
        onDemo={setDemo}
        showBoard={data?.config.showLeaderboard ?? true}
      />

      <AnimatePresence>
        {demo && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex items-center justify-center gap-2 bg-[repeating-linear-gradient(135deg,rgba(244,114,208,0.16)_0_12px,rgba(244,114,208,0.06)_12px_24px)] px-4 py-2 text-center text-sm font-semibold text-pink" role="status">
              <FlaskConical size={15} aria-hidden /> Sample numbers for previewing the design. Not real incentives.
              <button type="button" onClick={() => setDemo(false)} className="ml-2 cursor-pointer underline underline-offset-4">Turn off</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!demo && uploads.files.length > 0 && route.page !== 'upload' && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 border-b border-violet/20 bg-violet/10 px-4 py-2 text-center text-sm text-[#c4b5fd]" role="status">
          <UploadCloud size={15} aria-hidden /> Showing your uploaded files. Only this browser sees them.
          <button type="button" onClick={() => nav('upload')} className="cursor-pointer font-semibold underline underline-offset-4">Manage files</button>
        </div>
      )}

      <main className="min-h-[70vh]">
        {error && (
          <div className="mx-auto max-w-3xl px-4 py-20 text-center">
            <p className="font-display text-2xl font-bold">Couldn't load the data</p>
            <p className="mt-2 text-muted">{error}</p>
            <button type="button" onClick={refresh} className="mt-6 h-11 cursor-pointer rounded-2xl bg-lime px-5 font-semibold text-bg">Try again</button>
          </div>
        )}
        {store && data && (
          <AnimatePresence mode="wait">
            <motion.div
              key={pageKey}
              initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, filter: 'blur(6px)', transition: { duration: 0.2 } }}
              transition={{ duration: 0.5, ease }}
            >
              {route.page === 'me' && selected && <Me r={selected} policy={policy} onPick={pick} month={month} />}
              {route.page === 'me' && !selected && (
                <div className="mx-auto max-w-xl px-4 py-24 text-center">
                  <p className="font-display text-2xl font-bold">No one with Emp ID {route.empId} in {monthLabel(month)}</p>
                  <button type="button" onClick={() => setPickerOpen(true)} className="mt-6 h-11 cursor-pointer rounded-2xl bg-lime px-5 font-semibold text-bg">Find yourself</button>
                </div>
              )}
              {route.page === 'home' && (
                <Home people={people} managers={managers} policy={policy} month={month} current={current} remembered={remembered} onSearch={() => setPickerOpen(true)} onPick={pick} onPolicy={() => go({ page: 'policy', month })} />
              )}
              {route.page === 'board' && <Leaderboard results={results} month={month} onPick={pick} awaiting={awaitingAll} />}
              {route.page === 'policy' && <PolicyPage policy={policy} />}
              {route.page === 'export' && <ExportPage results={results} month={month} current={current} demo={demo} awaiting={awaitingAll} uploaded={!demo && uploads.files.length > 0} onPick={pick} onUpload={() => nav('upload')} />}
              {route.page === 'upload' && applied && (
                <UploadPage uploads={uploads} names={applied.names} team={data.tables.team} results={results} month={month} months={months} today={today} demo={demo} onDemoOff={() => setDemo(false)} onMonth={(m) => go({ page: 'upload', month: m })} onSheet={() => nav('export')} />
              )}
              {route.page === 'data' && <DataPage statuses={data.statuses} meta={data.meta} loadedAt={data.loadedAt} warnings={[...policy.warnings, ...store.warnings]} demo={demo} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <footer className="mx-auto mt-16 flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-white/6 px-4 py-8 text-xs text-faint sm:px-6">
        <span>IS Incentives · Brick &amp; Bolt Inside Sales</span>
        <span>
          Policy: {policy.parsedFrom === 'sheet' ? 'live from sheet' : "Nov '26 defaults"} · Data refreshes every {data?.config.refreshMinutes ?? 10} min ·{' '}
          <button type="button" onClick={() => go({ page: 'data', month })} className="cursor-pointer underline underline-offset-4 hover:text-ink">Data status</button>
        </span>
      </footer>

      <PeoplePicker open={pickerOpen} onClose={() => setPickerOpen(false)} people={people} managers={managers} onPick={pick} />
    </MotionConfig>
  );
}
