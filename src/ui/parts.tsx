import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { drawStation, type StationStyle } from '../chart/draw';
import type { Observation } from '../sim/observe';
import { NO_INSET, type Inset } from '../chart/camera';
import { useNarrow, useTheme } from './env';
import { Icon } from './Icon';

/**
 * A slip of film on the chart. Its outline has the weight of an isobar, and its title breaks the
 * line the way a pressure value does.
 */
export function Slip({ tag, children, className = '', testId }: { tag?: ReactNode; children: ReactNode; className?: string; testId?: string }) {
  return (
    <fieldset className={`slip ${className}`} data-testid={testId}>
      {tag && <legend>{tag}</legend>}
      {children}
    </fieldset>
  );
}

/**
 * The panel beside the chart, and the room it takes from it. On a phone it sits below: there the
 * chart ends where the panel begins (see --panel-h in styles.css), so nothing is covered.
 */
export function usePanel(): { ref: React.RefObject<HTMLDivElement | null>; inset: Inset } {
  const ref = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const [inset, setInset] = useState<Inset>(NO_INSET);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      if (narrow) document.documentElement.style.setProperty('--panel-h', `${Math.round(r.height)}px`);
      const next = narrow ? { top: 50, right: 0, left: 0, bottom: 20 } : { top: 64, left: 0, bottom: 0, right: Math.round(window.innerWidth - r.left) };
      setInset((p) => (p.top === next.top && p.right === next.right && p.bottom === next.bottom ? p : next));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', read);
    };
  }, [narrow]);
  return { ref, inset };
}

export function Panel({ panelRef, tag, children }: { panelRef: React.RefObject<HTMLDivElement | null>; tag?: ReactNode; children: ReactNode }) {
  return (
    <div className="panel" ref={panelRef}>
      <Slip tag={tag} className="panel-slip">
        <div className="panel-body">{children}</div>
      </Slip>
    </div>
  );
}

/** Progress as a wind barb: one feather per step. */
export function Barb({ total, done, label }: { total: number; done: number; label: string }) {
  const gap = Math.min(15, 128 / total);
  const w = gap * total + 26;
  return (
    <svg className="barb" width={w} height={24} viewBox={`0 0 ${w} 24`} role="img" aria-label={label}>
      <circle cx="6" cy="17" r="4.2" className="barb-dot" />
      <path d={`M10.500 17H${w - 4}`} className="barb-staff" />
      {Array.from({ length: total }, (_, i) => {
        const x = w - 4 - (total - 1 - i) * gap;
        return <path key={i} d={`M${x} 17l4-12`} className={i < done ? 'barb-on' : 'barb-off'} />;
      })}
    </svg>
  );
}

/** Points as a sky-cover circle: overcast means full marks. */
export function Okta({ points, size = 22 }: { points: number; size?: number }) {
  const f = Math.max(0, Math.min(1, points / 100));
  const a = f * Math.PI * 2;
  const r = 8;
  const d = f >= 0.995 ? `M12 4a8 8 0 110 16 8 8 0 010-16z` : `M12 12V4A${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${12 + r * Math.sin(a)} ${12 - r * Math.cos(a)}z`;
  return (
    <svg className="okta" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r={r} />
      {f > 0.01 && <path d={d} />}
    </svg>
  );
}

export function Stars({ n }: { n: number }) {
  const t = useT();
  return (
    <span className="stars" role="img" aria-label={t('common.stars', { n })}>
      {[1, 2, 3].map((i) => (
        <Icon key={i} name="star" fill={i <= n} size={26} />
      ))}
    </span>
  );
}

/** A large station plot, drawn by the same code as the ones on the chart. */
export function BigPlot({ obs, style, scale = 2.6 }: { obs: Observation; style?: StationStyle; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const t = useT();
  const W = 210;
  const H = 176;
  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const draw = () => {
      c.width = W * dpr;
      c.height = H * dpr;
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      drawStation(g, W / 2, H / 2, obs, { ...theme, shoal: theme.sheet }, { scale, ...style });
    };
    draw();
    void document.fonts.ready.then(draw);
  }, [obs, style, scale, theme]);
  return <canvas ref={ref} className="big-plot" style={{ width: W, height: H }} role="img" aria-label={t('station.plot')} />;
}

export function Seg<V extends string>({ value, options, onChange, label, testId, disabled }: { value: V | null; options: { v: V; label: ReactNode; aria?: string }[]; onChange: (v: V) => void; label: string; testId?: string; disabled?: boolean }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} aria-label={o.aria} className={value === o.v ? 'is-on' : ''} onClick={() => onChange(o.v)} disabled={disabled} data-testid={testId && `${testId}-${o.v}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, testId, disabled, valueText }: { label: ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void; testId?: string; disabled?: boolean; valueText?: string }) {
  return (
    <label className="slider">
      <span className="slider-head">
        <span>{label}</span>
        {valueText && <b>{valueText}</b>}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} data-testid={testId} aria-valuetext={valueText} style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    </label>
  );
}

/** Runs `tick` every frame with the seconds since the last one while `on` is true. */
export function useTicker(on: boolean, tick: (dt: number) => void): void {
  const fn = useRef(tick);
  fn.current = tick;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      raf = requestAnimationFrame(loop);
      fn.current(dt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

/** A small line graph with one moving pen, like a barograph drum. */
export function Trace({ points, at, bands = [], unit, label }: { points: { x: number; y: number }[]; at?: number; bands?: { y: number; label: string }[]; unit: (y: number) => string; label: string }) {
  const W = 336;
  const H = 112;
  const L = 44;
  const xs = points.map((p) => p.x);
  const ys = [...points.map((p) => p.y), ...bands.map((b) => b.y)];
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const pad = (hi - lo || 1) * 0.12;
  const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - 8);
  const Y = (y: number) => 8 + (1 - (y - lo + pad) / (hi - lo + 2 * pad)) * (H - 16);
  const upTo = at === undefined ? points : points.filter((p) => p.x <= at + 1e-6);
  const pen = upTo[upTo.length - 1] ?? points[0];
  return (
    <svg className="trace" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${L + ((W - L - 8) * i) / 8} 6q3 ${(H - 12) / 2} 0 ${H - 12}`} className="trace-grid" />
      ))}
      {bands.map((b) => (
        <g key={b.label}>
          <path d={`M${L} ${Y(b.y)}H${W - 8}`} className="trace-band" />
          <text x={L - 6} y={Y(b.y)} className="trace-text">
            {b.label}
          </text>
        </g>
      ))}
      {!bands.length && (
        <>
          <text x={L - 6} y={Y(hi)} className="trace-text">{unit(hi)}</text>
          <text x={L - 6} y={Y(lo)} className="trace-text">{unit(lo)}</text>
        </>
      )}
      <path d={upTo.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('')} className="trace-line" />
      <circle cx={X(pen.x)} cy={Y(pen.y)} r="4" className="trace-pen" />
    </svg>
  );
}
