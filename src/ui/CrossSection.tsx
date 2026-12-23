import { useMemo, useRef, type ReactElement } from 'react';
import type { FlightSample } from '../game/missions/flight';
import { freezingLevelFt } from '../sim/weather';
import { useT } from '../i18n';
import { useFormat } from './format';

const H = 230;
const L = 66;
const R = 12;
const T = 14;
const B = 24;
export const TOP_FT = 14000;

interface Props {
  samples: FlightSample[];
  alt: number;
  floor: number;
  ceiling: number;
  onAlt?: (ft: number) => void;
  /** show where ice, turbulence and broken VFR rules were met */
  reveal: boolean;
  /** km flown so far, while flying */
  at?: number;
  names: [string, string];
  /** drawing width; the text keeps its size, so a phone gets a narrower drawing */
  width?: number;
}

/** The air along the route, seen from the side. Drag the line to change the altitude. */
export function CrossSection({ samples, alt, floor, ceiling, onAlt, reveal, at, names, width: W = 720 }: Props) {
  const t = useT();
  const f = useFormat();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef(false);
  const total = samples[samples.length - 1].km || 1;
  const X = (km: number) => L + (km / total) * (W - L - R);
  const Y = (ft: number) => T + (1 - Math.max(0, Math.min(ft, TOP_FT)) / TOP_FT) * (H - T - B);

  const air = useMemo(() => {
    const out: ReactElement[] = [];
    // join neighbouring samples with the same cloud into one shape with a lumpy top
    const types = [...new Set(samples.flatMap((s) => s.w.clouds.map((c) => c.type)))];
    for (const type of types) {
      let run: { km: number; base: number; top: number }[] = [];
      const flush = () => {
        if (run.length > 1) {
          const a = X(run[0].km);
          const b = X(run[run.length - 1].km);
          const top = Y(run[0].top);
          const lump = type === 'Cb' || type === 'TCu' || type === 'Cu' ? 9 : 3;
          const n = Math.max(1, Math.round((b - a) / (lump > 5 ? 22 : 40)));
          let d = `M${a} ${Y(run[0].base)}L${a} ${top}`;
          for (let i = 1; i <= n; i++) {
            const x0 = a + ((b - a) * (i - 1)) / n;
            const x1 = a + ((b - a) * i) / n;
            d += `Q${(x0 + x1) / 2} ${top - lump} ${x1} ${top}`;
          }
          for (const p of run.slice().reverse()) d += `L${X(p.km)} ${Y(p.base)}`;
          out.push(<path key={`${type}${a}`} d={`${d}z`} className={`xs-cloud xs-${type}`} />);
          if (b - a > 34) out.push(<text key={`t${type}${a}`} x={(a + b) / 2} y={(top + Y(run[0].base)) / 2} className="xs-type">{type}</text>);
        }
        run = [];
      };
      for (const s of samples) {
        const c = s.w.clouds.find((q) => q.type === type);
        if (c && (!run.length || Math.abs(run[run.length - 1].top - c.top) < 1500)) run.push({ km: s.km, base: c.base, top: c.top });
        else {
          flush();
          if (c) run.push({ km: s.km, base: c.base, top: c.top });
        }
      }
      flush();
    }
    samples.forEach((s, i) => {
      if (s.w.precip === 'none' || !s.w.clouds.length || i % 2) return;
      const base = Math.min(...s.w.clouds.map((c) => c.base));
      out.push(<path key={`r${i}`} d={`M${X(s.km)} ${Y(base)}l-5 ${Math.max(4, Y(0) - Y(base))}`} className="xs-rain" />);
    });
    return out;
  }, [samples, W]);

  const zero = samples.map((s, i) => `${i ? 'L' : 'M'}${X(s.km).toFixed(1)} ${Y(freezingLevelFt(s.w.tempC)).toFixed(1)}`).join('');
  const marks: { a: number; b: number; k: string }[] = [];
  if (reveal) {
    for (const k of ['ice', 'vfr', 'tcu'] as const) {
      let from: number | null = null;
      samples.forEach((s, i) => {
        const on = k === 'ice' ? s.icing !== 'none' : k === 'vfr' ? s.vfrBust : s.tcu;
        if (on && from === null) from = samples[Math.max(0, i - 1)].km;
        if ((!on || i === samples.length - 1) && from !== null) {
          marks.push({ a: from, b: s.km, k });
          from = null;
        }
      });
    }
  }
  const setFrom = (clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    const y = ((clientY - r.top) / r.height) * H;
    const ft = (1 - (y - T) / (H - T - B)) * TOP_FT;
    onAlt?.(Math.max(floor, Math.min(ceiling, Math.round(ft / 500) * 500)));
  };
  const ticks = [0, 4000, 8000, 12000];
  return (
    <svg
      ref={svg}
      className={`xs${onAlt ? ' is-live' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t('flight.section')}
      data-testid="section"
      onPointerDown={(e) => {
        if (!onAlt) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        setFrom(e.clientY);
      }}
      onPointerMove={(e) => drag.current && setFrom(e.clientY)}
      onPointerUp={() => {
        drag.current = false;
      }}
    >
      {ticks.map((ft) => (
        <g key={ft}>
          <path d={`M${L} ${Y(ft)}H${W - R}`} className="xs-grid" />
          <text x={L - 8} y={Y(ft)} className="xs-tick">{t('units.ft', { v: f.num(ft) })}</text>
        </g>
      ))}
      {air}
      <path d={zero} className="xs-zero" />
      <text x={W - R - 4} y={Y(freezingLevelFt(samples[samples.length - 1].w.tempC)) - 8} className="xs-zero-label">{f.degC(0)}</text>
      <path d={`M${L} ${Y(floor)}H${W - R}M${L} ${Y(ceiling)}H${W - R}`} className="xs-limit" />
      <path d={`M${L} ${Y(alt)}H${W - R}`} className="xs-alt" />
      {marks.map((m, i) => (
        <path key={i} d={`M${X(m.a)} ${Y(alt)}H${X(m.b)}`} className={`xs-mark xs-mark-${m.k}`} />
      ))}
      {onAlt && <circle cx={L + 26} cy={Y(alt)} r="9" className="xs-grip" />}
      {at !== undefined && <circle cx={X(at)} cy={Y(alt)} r="8" className="xs-plane" />}
      <text x={L} y={H - 7} className="xs-name">{names[0]}</text>
      <text x={W - R} y={H - 7} className="xs-name is-end">{names[1]}</text>
    </svg>
  );
}
