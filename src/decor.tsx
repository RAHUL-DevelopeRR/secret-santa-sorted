import { useEffect, useRef } from 'react';

/** Scalloped wax-seal outline, centred on (cx, cy). */
function sealPath(cx: number, cy: number, r: number, bumps: number, depth: number): string {
  const steps = bumps * 12;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r + depth * Math.cos(a * bumps);
    const x = cx + rr * Math.cos(a);
    const y = cy + rr * Math.sin(a);
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${d}Z`;
}

const SEAL = sealPath(32, 32, 27, 14, 1.6);

/** The brand mark: a cranberry wax seal pressed with a gold star and a holly sprig. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="seal-wax" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#d4453f" />
          <stop offset="0.55" stopColor="#a61e24" />
          <stop offset="1" stopColor="#6f1016" />
        </radialGradient>
        <linearGradient id="seal-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6e3a6" />
          <stop offset="0.5" stopColor="#d4ac55" />
          <stop offset="1" stopColor="#a87a2a" />
        </linearGradient>
      </defs>
      <path d={SEAL} fill="url(#seal-wax)" />
      <circle cx="32" cy="32" r="20.5" fill="none" stroke="#e8a59b" strokeOpacity="0.35" strokeWidth="1" />
      <circle cx="32" cy="32" r="18.5" fill="none" stroke="#5b0c12" strokeOpacity="0.45" strokeWidth="0.8" />
      {/* holly leaves */}
      <path d="M22 41c3-1 6 0 8 2-3 2-6 2-8 0 0 0 1-1 0-2z" fill="#2f6b4a" />
      <path d="M42 41c-3-1-6 0-8 2 3 2 6 2 8 0 0 0-1-1 0-2z" fill="#2f6b4a" />
      <circle cx="32" cy="42.5" r="2.1" fill="#f2c8c2" />
      <circle cx="29.6" cy="44.2" r="1.6" fill="#e9b3ac" />
      {/* eight-point star */}
      <path
        d="M32 15.5l2.2 7.1 6.6-3.5-3.5 6.6 7.1 2.2-7.1 2.2 3.5 6.6-6.6-3.5L32 40.3l-2.2-7.1-6.6 3.5 3.5-6.6-7.1-2.2 7.1-2.2-3.5-6.6 6.6 3.5z"
        fill="url(#seal-gold)"
      />
      <circle cx="32" cy="27.9" r="1.6" fill="#fff6dc" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="wordmark-main">Secret Santa</span>
      <span className="wordmark-sub">Sorted</span>
    </span>
  );
}

type Ornament = { x: number; len: number; r: number; kind: 'ball' | 'drop' | 'star'; color: string; delay: number };

const ORNAMENTS: Ornament[] = [
  { x: 70, len: 34, r: 15, kind: 'ball', color: 'berry', delay: 0 },
  { x: 175, len: 66, r: 12, kind: 'drop', color: 'gold', delay: 0.6 },
  { x: 285, len: 40, r: 17, kind: 'ball', color: 'pine', delay: 1.1 },
  { x: 400, len: 82, r: 14, kind: 'star', color: 'gold', delay: 0.3 },
  { x: 515, len: 44, r: 16, kind: 'ball', color: 'berry', delay: 1.4 },
  { x: 625, len: 70, r: 12, kind: 'drop', color: 'pine', delay: 0.9 },
  { x: 730, len: 36, r: 14, kind: 'ball', color: 'gold', delay: 0.2 },
];

/** The rope dips in two drapes between hooks at x = 0, 400 and 800. */
const ropeY = (x: number) => 6 + 30 * Math.sin((Math.PI * (((x % 400) + 400) % 400)) / 400);
const ROPE = Array.from({ length: 82 }, (_, i) => {
  const x = -10 + i * 10;
  return `${i === 0 ? 'M' : 'L'}${x} ${ropeY(x).toFixed(1)}`;
}).join(' ');

/** A draped garland of hanging ornaments that sway gently. Purely decorative. */
export function Garland() {
  return (
    <svg className="garland" viewBox="0 0 800 140" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        {(['berry', 'gold', 'pine'] as const).map((c) => (
          <radialGradient key={c} id={`orn-${c}`} cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor={c === 'berry' ? '#f08a80' : c === 'gold' ? '#fff1c4' : '#8fd1ad'} />
            <stop offset="0.45" stopColor={c === 'berry' ? '#b8242c' : c === 'gold' ? '#d9ad4f' : '#2b7a52'} />
            <stop offset="1" stopColor={c === 'berry' ? '#5e0d13' : c === 'gold' ? '#7d5718' : '#123b27'} />
          </radialGradient>
        ))}
      </defs>
      <path className="garland-rope" d={ROPE} />
      {ORNAMENTS.map((o, i) => {
        const top = ropeY(o.x);
        return (
          <g key={i} className="ornament" style={{ transformOrigin: `${o.x}px ${top}px`, animationDelay: `${o.delay}s` }}>
            <line x1={o.x} y1={top} x2={o.x} y2={top + o.len} className="ornament-string" />
            <rect x={o.x - 4} y={top + o.len - 3} width="8" height="6" rx="1.5" className="ornament-cap" />
            {o.kind === 'ball' && <circle cx={o.x} cy={top + o.len + o.r + 2} r={o.r} fill={`url(#orn-${o.color})`} />}
            {o.kind === 'drop' && (
              <path
                d={`M${o.x} ${top + o.len + 2} C ${o.x + o.r} ${top + o.len + o.r}, ${o.x + o.r} ${top + o.len + o.r * 2.4}, ${o.x} ${top + o.len + o.r * 3} C ${o.x - o.r} ${top + o.len + o.r * 2.4}, ${o.x - o.r} ${top + o.len + o.r}, ${o.x} ${top + o.len + 2}Z`}
                fill={`url(#orn-${o.color})`}
              />
            )}
            {o.kind === 'star' && (
              <path
                transform={`translate(${o.x} ${top + o.len + o.r + 4}) scale(${o.r / 12})`}
                d="M0 -14 L3.6 -4.6 13.3 -4.3 5.8 1.8 8.2 11.3 0 5.8 -8.2 11.3 -5.8 1.8 -13.3 -4.3 -3.6 -4.6Z"
                fill={`url(#orn-${o.color})`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number; alpha: number };

/** Soft snowfall on a fixed canvas. Off for people who ask for reduced motion, and paused in background tabs. */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    const make = (anywhere: boolean): Flake => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -10,
      r: 0.6 + Math.random() * 2.2,
      speed: 0.25 + Math.random() * 0.75,
      drift: 0.3 + Math.random() * 0.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.55,
    });
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(110, (w * h) / 14000));
      flakes = Array.from({ length: count }, () => make(true));
    };
    resize();

    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 0.01;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.speed;
        f.x += Math.sin(t + f.phase) * f.drift * 0.35;
        if (f.y > h + 10) Object.assign(f, make(false));
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 252, 244, ${f.alpha})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(tick);
    };
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}

/** Line icons for the landing features, drawn in the same gold as the seal. */
export function FeatureIcon({ name }: { name: 'draw' | 'wishlist' | 'changes' }) {
  return (
    <svg className="feature-icon" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      {name === 'draw' && (
        <>
          <circle cx="24" cy="24" r="15" />
          <path d="M24 9a15 15 0 0 1 13 7.5" className="accent" />
          <path d="M37 9.5v7h-7" className="accent" />
          <path d="M24 17.5l1.9 4.1 4.4.5-3.3 3 .9 4.4-3.9-2.2-3.9 2.2.9-4.4-3.3-3 4.4-.5z" className="fill" />
        </>
      )}
      {name === 'wishlist' && (
        <>
          <rect x="8" y="14" width="32" height="22" rx="2.5" />
          <path d="M8.8 15.2L24 27l15.2-11.8" />
          <circle cx="24" cy="30.5" r="4.6" className="fill-berry" />
          <path d="M22.4 30.5h3.2M24 28.9v3.2" className="seal-mark" />
        </>
      )}
      {name === 'changes' && (
        <>
          <path d="M12 12h17l7 7v17H12z" />
          <circle cx="31.5" cy="16.5" r="1.6" />
          <path d="M17 24h12m0 0l-3.5-3.5M29 24l-3.5 3.5" className="accent" />
          <path d="M31 30H19m0 0l3.5-3.5M19 30l3.5 3.5" className="accent" />
        </>
      )}
    </svg>
  );
}

/** A small gift box used beside empty states and headings. */
export function GiftGlyph() {
  return (
    <svg className="gift-glyph" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <rect x="5" y="13" width="22" height="15" rx="1.5" fill="#a61e24" />
      <rect x="3.5" y="9.5" width="25" height="5" rx="1.2" fill="#c0342f" />
      <rect x="14.4" y="9.5" width="3.2" height="18.5" fill="#e0bd6b" />
      <path d="M16 9.5c-2.5-4.5-7.5-5-7.5-2s5 2.4 7.5 2zM16 9.5c2.5-4.5 7.5-5 7.5-2s-5 2.4-7.5 2z" fill="none" stroke="#e0bd6b" strokeWidth="1.6" />
    </svg>
  );
}
