import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { Database, Hourglass } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** Percent rounded down, so 69.6% never reads as a 70% that was not reached. */
export const pctText = (n: number | null, digits = 0) => {
  if (n == null) return '—';
  const f = 10 ** digits;
  return `${(Math.floor(n * f + 1e-9) / f).toFixed(digits)}%`;
};

export const spring = { type: 'spring', stiffness: 260, damping: 26 } as const;
export const ease = [0.22, 1, 0.36, 1] as const;

/** Bento card: rises in on scroll, and a light follows the cursor across it. */
export function Card({
  children, className = '', delay = 0, style, as = 'section', ...rest
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  style?: CSSProperties;
  as?: 'section' | 'div' | 'article';
  'aria-label'?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const M = motion[as];
  return (
    <M
      ref={ref as never}
      className={`card ${className}`}
      style={style}
      initial={{ opacity: 0, y: 28, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.7, delay, ease }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
      {...rest}
    >
      {children}
    </M>
  );
}

/** Number that counts up to its value when it scrolls into view, and glides on change. */
export function Counter({ value, format = inr, className = '', duration = 1.4 }: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, ease });
    return () => c.stop();
  }, [value, inView, reduce, duration, mv]);
  return (
    <motion.span ref={ref} className={`num ${className}`}>
      {text}
    </motion.span>
  );
}

/** Progress ring with slab markers (e.g. 100 / 125 / 150%). */
export function Ring({
  value, max = 150, size = 168, stroke = 14, markers = [], color = '#c6ff3d', track = 'rgb(255 255 255 / 0.07)', children, label,
}: {
  value: number | null;
  max?: number;
  size?: number;
  stroke?: number;
  markers?: { at: number; label: string; hit: boolean }[];
  color?: string;
  track?: string;
  children?: ReactNode;
  label: string;
}) {
  const r = (size - stroke) / 2 - 6;
  const c = size / 2;
  const frac = value == null ? 0 : Math.min(1, value / max);
  const gid = `g${label.replace(/\W/g, '')}`;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${value == null ? 'awaiting data' : `${Math.round(value)}%`}`}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={color} />
            <stop offset="1" stopColor="#2dd4bf" />
          </linearGradient>
        </defs>
        <circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={c} cy={c} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={stroke} strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: frac }}
          transition={{ duration: 1.6, ease }}
          style={{ filter: `drop-shadow(0 0 10px ${color}88)` }}
        />
        {markers.map((m) => {
          const a = (Math.min(m.at, max) / max) * Math.PI * 2;
          const x = c + Math.cos(a) * r;
          const y = c + Math.sin(a) * r;
          return <circle key={m.at} cx={x} cy={y} r={stroke / 2 - 1} fill={m.hit ? '#06070d' : '#1b1e2b'} stroke={m.hit ? color : 'rgb(255 255 255 / 0.35)'} strokeWidth={2} />;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Chip({ children, tone = 'muted', className = '' }: { children: ReactNode; tone?: 'muted' | 'lime' | 'rose' | 'amber' | 'violet' | 'sky'; className?: string }) {
  const tones = {
    muted: 'bg-white/5 text-muted border-white/10',
    lime: 'bg-lime/10 text-lime border-lime/25',
    rose: 'bg-rose/10 text-rose border-rose/25',
    amber: 'bg-amber/10 text-amber border-amber/25',
    violet: 'bg-violet/15 text-[#c4b5fd] border-violet/30',
    sky: 'bg-sky/10 text-sky border-sky/25',
  };
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide ${tones[tone]} ${className}`}>{children}</span>;
}

/** Placeholder for a block whose Metabase feed has not arrived yet. */
export function Awaiting({ what, className = '', compact = false }: { what: string; className?: string; compact?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-dashed border-white/12 ${compact ? 'p-3' : 'p-5'} ${className}`}>
      <div className="shimmer-block absolute inset-0" aria-hidden />
      <div className="relative flex items-center gap-3">
        <motion.span
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber/10 text-amber"
          animate={{ rotate: [0, 180, 180, 360] }}
          transition={{ duration: 3, repeat: Infinity, times: [0, 0.35, 0.65, 1], ease: 'easeInOut' }}
        >
          <Hourglass size={18} aria-hidden />
        </motion.span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Awaiting data</p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Database size={12} aria-hidden /> {what} will flow in from Metabase
          </p>
        </div>
      </div>
    </div>
  );
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`text-[11px] font-semibold uppercase tracking-[0.22em] text-faint ${className}`}>{children}</p>;
}

/** Splits text into letters that rise in one after another. */
export function Kinetic({ text, className = '', delay = 0, stagger = 0.035 }: { text: string; className?: string; delay?: number; stagger?: number }) {
  return (
    <span className={className} aria-label={text}>
      {text.split(' ').map((word, wi, words) => (
        <span key={wi} className="inline-block whitespace-nowrap" aria-hidden>
          {[...word].map((ch, i) => (
            <span key={i} className="inline-block overflow-hidden align-bottom">
              <motion.span
                className="inline-block"
                initial={{ y: '110%', rotate: 8 }}
                animate={{ y: '0%', rotate: 0 }}
                transition={{ duration: 0.8, delay: delay + (wi * 4 + i) * stagger, ease }}
              >
                {ch}
              </motion.span>
            </span>
          ))}
          {wi < words.length - 1 && <span className="inline-block">&nbsp;</span>}
        </span>
      ))}
    </span>
  );
}
