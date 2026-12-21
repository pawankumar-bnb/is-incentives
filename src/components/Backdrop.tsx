import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { useEffect } from 'react';

const BLOBS = [
  { color: '#c6ff3d', size: 620, x: ['-10%', '18%', '-4%'], y: ['-18%', '6%', '-12%'], left: '-8%', top: '-12%', dur: 22, o: 0.2 },
  { color: '#8b5cf6', size: 720, x: ['8%', '-14%', '4%'], y: ['0%', '16%', '-6%'], left: '55%', top: '-20%', dur: 26, o: 0.28 },
  { color: '#2dd4bf', size: 560, x: ['0%', '12%', '-10%'], y: ['10%', '-8%', '14%'], left: '20%', top: '45%', dur: 30, o: 0.16 },
  { color: '#f472d0', size: 480, x: ['6%', '-8%', '10%'], y: ['-6%', '10%', '0%'], left: '75%', top: '55%', dur: 24, o: 0.14 },
];

/** Drifting aurora, a grid, film grain and a spotlight that trails the cursor. */
export function Backdrop() {
  const reduce = useReducedMotion();
  const mx = useMotionValue(-1000);
  const my = useMotionValue(-1000);
  const sx = useSpring(mx, { stiffness: 80, damping: 20 });
  const sy = useSpring(my, { stiffness: 80, damping: 20 });
  const bg = useTransform([sx, sy], ([x, y]) => `radial-gradient(600px circle at ${x}px ${y}px, rgb(198 255 61 / 0.07), transparent 60%)`);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      mx.set(e.clientX);
      my.set(e.clientY);
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [mx, my]);

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      {BLOBS.map((b, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: b.size, height: b.size, left: b.left, top: b.top, opacity: b.o,
            background: `radial-gradient(circle, ${b.color} 0%, transparent 65%)`, filter: 'blur(40px)',
          }}
          animate={reduce ? undefined : { x: b.x, y: b.y, scale: [1, 1.15, 1] }}
          transition={{ duration: b.dur, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut' }}
        />
      ))}
      <div className="grid-bg absolute inset-0" />
      <motion.div className="absolute inset-0" style={{ background: bg }} />
      <div className="noise absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-bg to-transparent" />
    </div>
  );
}
