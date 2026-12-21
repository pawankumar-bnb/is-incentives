import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { monthLabel, type Ym } from '../lib/dates';
import { ease } from './ui';

/** Month dropdown: the current month (live) first, then past months (closed). */
export function MonthPicker({ months, value, current, onChange }: { months: Ym[]; value: Ym; current: Ym; onChange: (m: Ym) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, months.indexOf(value)));
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    requestAnimationFrame(() => list.current?.focus());
    return () => window.removeEventListener('pointerdown', close);
  }, [open, months, value]);

  const pick = (m: Ym) => {
    onChange(m);
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Month: ${monthLabel(value)}`}
        className="flex h-11 cursor-pointer items-center gap-2 rounded-2xl border border-white/10 bg-white/5 pl-3 pr-2.5 text-sm font-semibold text-ink transition-colors hover:border-lime/40 hover:bg-white/8"
      >
        <CalendarDays size={16} className="text-lime" aria-hidden />
        <span className="whitespace-nowrap">{monthLabel(value)}</span>
        {value === current && (
          <span className="rounded-full bg-lime px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-bg">LIVE</span>
        )}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }}>
          <ChevronDown size={16} className="text-muted" aria-hidden />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.ul
            ref={list}
            id={id}
            role="listbox"
            tabIndex={-1}
            aria-label="Choose a month"
            aria-activedescendant={`${id}-${active}`}
            initial={{ opacity: 0, y: -8, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, scale: 0.97, filter: 'blur(4px)', transition: { duration: 0.15 } }}
            transition={{ duration: 0.28, ease }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(months.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(months[active]); }
              else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false);
            }}
            className="absolute right-0 z-50 mt-2 max-h-80 w-60 origin-top-right overflow-auto rounded-2xl border border-white/10 bg-[#0d0f18]/95 p-1.5 shadow-2xl shadow-black/60 outline-none backdrop-blur-xl"
          >
            {months.map((m, i) => {
              const selected = m === value;
              return (
                <motion.li
                  key={m}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={selected}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.03 }}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(m)}
                  className={`relative flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-sm ${i === active ? 'text-ink' : 'text-muted'}`}
                >
                  {i === active && <motion.span layoutId={`${id}-hl`} className="absolute inset-0 rounded-xl bg-white/8" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <span className="relative flex items-center gap-2 font-medium">
                    {monthLabel(m)}
                    {m === current ? (
                      <span className="rounded-full bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold text-lime">LIVE</span>
                    ) : (
                      <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-faint">CLOSED</span>
                    )}
                  </span>
                  {selected && <Check size={15} className="relative text-lime" aria-hidden />}
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
