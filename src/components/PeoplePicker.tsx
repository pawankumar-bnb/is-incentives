import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, Crown, MapPin, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Person } from '../lib/engine';
import { ease } from './ui';

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

const HUES = ['#c6ff3d', '#8b5cf6', '#2dd4bf', '#f472d0', '#fbbf24', '#38bdf8', '#3dffa8'];
export const hueFor = (id: string) => HUES[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % HUES.length];

export function Avatar({ person, size = 44, ring = true }: { person: Pick<Person, 'name' | 'empId'>; size?: number; ring?: boolean }) {
  const hue = hueFor(person.empId);
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-2xl font-display font-bold text-bg"
      style={{ width: size, height: size, fontSize: size * 0.34, background: `linear-gradient(135deg, ${hue}, #ffffff 160%)`, boxShadow: ring ? `0 0 0 2px #06070d, 0 0 0 4px ${hue}55` : undefined }}
      aria-hidden
    >
      {initials(person.name)}
    </span>
  );
}

function score(p: Person, q: string): number {
  if (!q) return 1;
  const hay = `${p.name} ${p.empId} ${p.email} ${p.city} ${p.managerName}`.toLowerCase();
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const t of terms) {
    const i = hay.indexOf(t);
    if (i < 0) return 0;
    s += i === 0 || hay[i - 1] === ' ' ? 3 : 1;
    if (p.empId === t) s += 10;
  }
  return s;
}

/** Command palette to find yourself by name, Emp ID, email or city. Opens with Ctrl/⌘ K. */
export function PeoplePicker({ open, onClose, people, managers, onPick }: {
  open: boolean;
  onClose: () => void;
  people: Person[];
  managers: Set<string>;
  onPick: (p: Person) => void;
}) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useMemo(
    () => people.map((p) => ({ p, s: score(p, q.trim()) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name)).map((r) => r.p),
    [people, q],
  );

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => input.current?.focus(), 30);
    }
  }, [open]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} aria-hidden />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Find yourself"
            initial={{ y: 30, scale: 0.94, opacity: 0, filter: 'blur(10px)' }}
            animate={{ y: 0, scale: 1, opacity: 1, filter: 'blur(0px)' }}
            exit={{ y: 16, scale: 0.97, opacity: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 0.4, ease }}
            className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-white/12 bg-[#0b0d16]/95 shadow-[0_40px_120px_-20px_rgba(139,92,246,0.45)]"
          >
            <div className="flex items-center gap-3 border-b border-white/8 px-5">
              <Search size={18} className="text-lime" aria-hidden />
              <label htmlFor="people-q" className="sr-only">Search by name, Emp ID, email or city</label>
              <input
                id="people-q"
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
                  else if (e.key === 'Enter' && results[active]) onPick(results[active]);
                  else if (e.key === 'Escape') onClose();
                }}
                placeholder="Type your name, Emp ID or city…"
                autoComplete="off"
                className="h-16 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-faint"
              />
              <button type="button" onClick={onClose} className="grid size-9 cursor-pointer place-items-center rounded-xl text-muted hover:bg-white/8 hover:text-ink" aria-label="Close search">
                <X size={18} />
              </button>
            </div>
            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2" role="listbox" aria-label="People">
              {results.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted">No one matches “{q}”.</p>}
              {results.map((p, i) => (
                <motion.button
                  type="button"
                  key={p.empId}
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 12) * 0.02 }}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => onPick(p)}
                  className="relative flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left"
                >
                  {i === active && <motion.span layoutId="pp-hl" className="absolute inset-0 rounded-2xl bg-white/7" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <span className="relative"><Avatar person={p} size={38} ring={false} /></span>
                  <span className="relative min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <span className="truncate">{p.name}</span>
                      {managers.has(p.empId) && <Crown size={13} className="shrink-0 text-amber" aria-label="Manager" />}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      <span className="num">#{p.empId}</span>
                      <span className="inline-flex items-center gap-1"><MapPin size={11} aria-hidden />{p.city || '—'}</span>
                    </span>
                  </span>
                  {i === active && <CornerDownLeft size={15} className="relative text-faint" aria-hidden />}
                </motion.button>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-white/8 px-5 py-2.5 text-[11px] text-faint">
              <span>{results.length} of {people.length} people</span>
              <span>↑ ↓ to move · Enter to open · Esc to close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
