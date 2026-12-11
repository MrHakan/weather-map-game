import { memo, useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { geoGraticule10, geoPath } from 'd3-geo';
import { MAP_H, MAP_W, clampToMap, projection, type Vec2 } from '../sim/geo';
import { gridRange, pressureAt, sampleGrid, type Grid, type PressureSystem, type Trough } from '../sim/pressureField';
import { allIsobars, type Isoline } from '../sim/isobars';
import { placeSymbols, symbolOutline, FRONT_COLORS, type Front } from '../sim/fronts';
import { windAt, speed } from '../sim/wind';
import { LAND, landMask } from '../sim/land';

/** Visible part of the chart in map km: [west, south, width, height] (y north). */
export type View = [number, number, number, number];
export const FULL_VIEW: View = [-MAP_W / 2, -MAP_H / 2, MAP_W, MAP_H];
const viewBoxOf = (v: View) => `${v[0]} ${-(v[1] + v[3])} ${v[2]} ${v[3]}`;

/** A 3:2 view that contains all points plus padding, clamped to the chart. */
export function fitView(points: Vec2[], pad = 400, minW = 3000): View {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  let w = Math.max(minW, x1 - x0 + 2 * pad, ((y1 - y0 + 2 * pad) * 3) / 2);
  w = Math.min(w, MAP_W);
  const h = (w * 2) / 3;
  const cx = Math.min(Math.max((x0 + x1) / 2, -MAP_W / 2 + w / 2), MAP_W / 2 - w / 2);
  const cy = Math.min(Math.max((y0 + y1) / 2, -MAP_H / 2 + h / 2), MAP_H / 2 - h / 2);
  return [cx - w / 2, cy - h / 2, w, h];
}

/** map (y north) -> svg (y down) */
export const sx = (p: Vec2): Vec2 => [p[0], -p[1]];

export function pathOf(points: Vec2[], closed = false): string {
  if (!points.length) return '';
  let d = `M${points[0][0].toFixed(1)},${(-points[0][1]).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) d += `L${points[i][0].toFixed(1)},${(-points[i][1]).toFixed(1)}`;
  return closed ? `${d}Z` : d;
}

const LAND_PATH = LAND.map((r) => {
  let d = `M${r[0]},${r[1]}`;
  for (let i = 2; i < r.length; i += 2) d += `L${r[i]},${r[i + 1]}`;
  return `${d}Z`;
}).join('');

const GRATICULE_PATH = geoPath(projection)(geoGraticule10()) ?? '';

/** Kilometres per CSS pixel of the rendered chart, so text and symbols keep a readable size. */
export function useKmPerPx(ref: React.RefObject<SVGSVGElement | null>, view: View = FULL_VIEW): number {
  const [k, setK] = useState(8);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setK(Math.max(view[2] / r.width, view[3] / r.height));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, view]);
  return k;
}

export function clientToMap(svg: SVGSVGElement, clientX: number, clientY: number): Vec2 {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const m = svg.getScreenCTM();
  if (!m) return [0, 0];
  const p = pt.matrixTransform(m.inverse());
  return [p.x, -p.y];
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Greedy label placement: walk each isobar from a preferred point and take the first spot that is inside the
 * chart, clear of other labels, of fronts and of the system letters.
 */
export function placeIsobarLabels(lines: Isoline[], font: number, avoidLines: Vec2[][], avoidPoints: Vec2[], view: View = FULL_VIEW): { line: number; at: Vec2 }[] {
  const out: { line: number; at: Vec2 }[] = [];
  const margin = font * 2;
  const minGap = font * 4.5;
  const inside = (p: Vec2) => p[0] > view[0] + margin && p[0] < view[0] + view[2] - margin && p[1] > view[1] + margin && p[1] < view[1] + view[3] - margin;
  const clear = (p: Vec2) => {
    for (const q of out) if (Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < minGap) return false;
    for (const q of avoidPoints) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < font * 3.5) return false;
    for (const l of avoidLines) for (let i = 1; i < l.length; i++) if (distToSegment(p, l[i - 1], l[i]) < font * 2) return false;
    return true;
  };
  const order = lines.map((_, i) => i).sort((a, b) => lines[b].points.length - lines[a].points.length);
  for (const i of order) {
    const pts = lines[i].points;
    if (pts.length < 12) continue;
    // closed rings: start at the westernmost point; open lines: a third of the way along
    let start = Math.floor(pts.length / 3);
    if (lines[i].closed) start = pts.reduce((best, p, k) => (p[0] < pts[best][0] ? k : best), 0);
    const step = Math.max(1, Math.floor(pts.length / 48));
    for (let k = 0; k < pts.length; k += step) {
      const p = pts[(start + k) % pts.length];
      if (inside(p) && clear(p)) {
        out.push({ line: i, at: p });
        break;
      }
    }
  }
  return out;
}

interface IsobarLayerProps {
  systems: PressureSystem[];
  troughs: Trough[];
  fronts: Front[];
  kmPerPx: number;
  view: View;
  grid?: Grid;
}

const IsobarLayer = memo(function IsobarLayer({ systems, troughs, fronts, kmPerPx, view, grid }: IsobarLayerProps) {
  const lines = useMemo(() => {
    const g = grid ?? sampleGrid(systems, troughs);
    const [lo, hi] = gridRange(g);
    return allIsobars(g, lo, hi);
  }, [systems, troughs, grid]);
  const font = 11 * kmPerPx;
  const labels = useMemo(
    () =>
      placeIsobarLabels(
        lines,
        font,
        fronts.map((f) => f.points),
        systems.map((s) => [s.x, s.y] as Vec2),
        view,
      ),
    [lines, font, fronts, systems, view],
  );
  return (
    <g className="isobars">
      {lines.map((l, i) => (
        <path key={`${l.level}-${i}`} d={pathOf(l.points, l.closed)} className={l.level === 1012 ? 'isobar isobar-ref' : 'isobar'} />
      ))}
      {labels.map(({ line, at }) => (
        <text key={`t${line}`} x={at[0]} y={-at[1]} className="isobar-label" fontSize={font} dy={font * 0.35}>
          {lines[line].level}
        </text>
      ))}
    </g>
  );
});

interface WindLayerProps {
  systems: PressureSystem[];
  troughs: Trough[];
  kmPerPx: number;
}

const WindLayer = memo(function WindLayer({ systems, troughs, kmPerPx }: WindLayerProps) {
  const arrows = useMemo(() => {
    const mask = landMask();
    const out: { x: number; y: number; u: number; v: number; s: number }[] = [];
    const step = Math.max(300, Math.round((kmPerPx * 46) / 50) * 50);
    for (let y = MAP_H / 2 - step / 2; y > -MAP_H / 2; y -= step) {
      for (let x = -MAP_W / 2 + step / 2; x < MAP_W / 2; x += step) {
        const i = Math.round((x + MAP_W / 2) / 50);
        const j = Math.round((MAP_H / 2 - y) / 50);
        const land = mask[j * 145 + i] === 1;
        const w = windAt(x, y, systems, troughs, land);
        const s = speed(w);
        if (s < 0.5) continue;
        out.push({ x, y, u: w.u / s, v: w.v / s, s });
      }
    }
    return out;
  }, [systems, troughs, kmPerPx]);
  return (
    <g className="wind">
      {arrows.map((a, i) => {
        const len = Math.min(30, 6 + a.s * 1.2) * kmPerPx;
        const x0 = a.x - (a.u * len) / 2;
        const y0 = a.y - (a.v * len) / 2;
        const x1 = a.x + (a.u * len) / 2;
        const y1 = a.y + (a.v * len) / 2;
        const h = 5 * kmPerPx;
        const lx = x1 - a.u * h - a.v * h * 0.6;
        const ly = y1 - a.v * h + a.u * h * 0.6;
        const rx = x1 - a.u * h + a.v * h * 0.6;
        const ry = y1 - a.v * h - a.u * h * 0.6;
        return <path key={i} d={`M${x0},${-y0}L${x1},${-y1}M${lx},${-ly}L${x1},${-y1}L${rx},${-ry}`} />;
      })}
    </g>
  );
});

export interface FrontLayerProps {
  fronts: Front[];
  kmPerPx: number;
  highlight?: string | null;
  onFront?: (id: string) => void;
}

export const FrontLayer = memo(function FrontLayer({ fronts, kmPerPx, highlight, onFront }: FrontLayerProps) {
  const size = 13 * kmPerPx;
  return (
    <g className="fronts">
      {fronts.map((f) => {
        const color = f.type === 'stationary' ? null : FRONT_COLORS[f.type];
        const syms = placeSymbols(f, size * 3.2);
        const d = pathOf(f.points);
        return (
          <g
            key={f.id}
            className={`front front-${f.type}${highlight === f.id ? ' is-highlight' : ''}${onFront ? ' is-clickable' : ''}`}
            data-front={f.id}
            onClick={onFront ? () => onFront(f.id) : undefined}
          >
            {highlight === f.id && <path d={d} className="front-glow" />}
            {f.type === 'stationary' ? (
              <path d={d} stroke={FRONT_COLORS.cold} strokeDasharray="10 10" className="front-line front-line-st" />
            ) : (
              <path d={d} stroke={color ?? undefined} className="front-line" />
            )}
            {f.type === 'stationary' && <path d={d} stroke={FRONT_COLORS.warm} strokeDasharray="10 10" strokeDashoffset={10} className="front-line front-line-st" />}
            {syms.map((s, i) => (
              <path key={i} d={pathOf(symbolOutline(s, size), true)} fill={s.color} className="front-symbol" />
            ))}
            {onFront && <path d={d} className="front-hit" />}
          </g>
        );
      })}
    </g>
  );
});

export interface CentreMarkersProps {
  systems: PressureSystem[];
  troughs: Trough[];
  kmPerPx: number;
  draggable?: boolean;
  onDragStart?: (id: string, e: RPointerEvent<SVGGElement>) => void;
}

export function CentreMarkers({ systems, troughs, kmPerPx, draggable, onDragStart }: CentreMarkersProps) {
  const { t } = useTranslation();
  const big = 30 * kmPerPx;
  const small = 11 * kmPerPx;
  return (
    <g className="centres">
      {systems.map((s) => {
        const p = Math.round(pressureAt(s.x, s.y, systems, troughs));
        const isLow = s.kind === 'L';
        return (
          <g
            key={s.id}
            className={`centre ${isLow ? 'centre-low' : 'centre-high'}${draggable ? ' is-draggable' : ''}`}
            transform={`translate(${s.x},${-s.y})`}
            data-system={s.id}
            onPointerDown={draggable && onDragStart ? (e) => onDragStart(s.id, e) : undefined}
            role={draggable ? 'button' : undefined}
            aria-label={draggable ? t(isLow ? 'map.dragLow' : 'map.dragHigh') : undefined}
          >
            {draggable && <circle r={big * 0.9} className="centre-halo" />}
            <text className="centre-letter" fontSize={big} dy={big * 0.35}>
              {t(isLow ? 'map.low' : 'map.high')}
            </text>
            <text className="centre-value" fontSize={small} dy={big * 0.35 + small * 1.3}>
              {p}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export interface ChartSvgProps {
  systems: PressureSystem[];
  troughs?: Trough[];
  fronts?: Front[];
  showWind?: boolean;
  showLabels?: boolean;
  draggable?: boolean;
  onMoveSystem?: (id: string, x: number, y: number) => void;
  highlightFront?: string | null;
  onFront?: (id: string) => void;
  onHover?: (p: Vec2 | null) => void;
  onPointerDownMap?: (p: Vec2, e: RPointerEvent<SVGSVGElement>) => void;
  onPointerMoveMap?: (p: Vec2, e: RPointerEvent<SVGSVGElement>) => void;
  onPointerUpMap?: (p: Vec2, e: RPointerEvent<SVGSVGElement>) => void;
  /** extra overlay; receives km-per-pixel for sizing */
  overlay?: (kmPerPx: number) => ReactNode;
  className?: string;
  compact?: boolean;
  /** pressure grid from real data; when set, isobars come from it instead of `systems` */
  grid?: Grid;
  attribution?: string;
  testId?: string;
  /** zoomed part of the chart; defaults to the whole chart */
  view?: View;
}

const NO_TROUGHS: Trough[] = [];
const NO_FRONTS: Front[] = [];

export function ChartSvg({
  systems,
  troughs = NO_TROUGHS,
  fronts = NO_FRONTS,
  showWind = false,
  showLabels = true,
  draggable = false,
  onMoveSystem,
  highlightFront,
  onFront,
  onHover,
  onPointerDownMap,
  onPointerMoveMap,
  onPointerUpMap,
  overlay,
  className,
  compact,
  testId,
  view = FULL_VIEW,
  grid,
  attribution,
}: ChartSvgProps) {
  const { t } = useTranslation();
  const ref = useRef<SVGSVGElement>(null);
  const kmPerPx = useKmPerPx(ref, view);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const startDrag = (id: string, e: RPointerEvent<SVGGElement>) => {
    const svg = ref.current;
    const s = systems.find((q) => q.id === id);
    if (!svg || !s) return;
    e.stopPropagation();
    const [mx, my] = clientToMap(svg, e.clientX, e.clientY);
    drag.current = { id, dx: s.x - mx, dy: s.y - my };
    svg.setPointerCapture(e.pointerId);
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const svg = ref.current;
    if (!svg) return;
    const p = clientToMap(svg, e.clientX, e.clientY);
    if (drag.current && onMoveSystem) {
      const [x, y] = clampToMap(p[0] + drag.current.dx, p[1] + drag.current.dy, 250);
      onMoveSystem(drag.current.id, x, y);
    }
    onHover?.(p);
    onPointerMoveMap?.(p, e);
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    const svg = ref.current;
    if (drag.current && svg?.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    drag.current = null;
    if (svg) onPointerUpMap?.(clientToMap(svg, e.clientX, e.clientY), e);
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const svg = ref.current;
    if (!svg || drag.current) return;
    onPointerDownMap?.(clientToMap(svg, e.clientX, e.clientY), e);
  };

  return (
    <svg
      ref={ref}
      viewBox={viewBoxOf(view)}
      className={`chart${compact ? ' chart-compact' : ''}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={t('map.chartLabel')}
      data-testid={testId}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerDown={onDown}
      onPointerLeave={() => onHover?.(null)}
    >
      <rect x={-MAP_W / 2} y={-MAP_H / 2} width={MAP_W} height={MAP_H} className="sea" />
      <path d={GRATICULE_PATH} className="graticule" />
      <path d={LAND_PATH} className="land" />
      <IsobarLayer systems={systems} troughs={troughs} fronts={fronts} kmPerPx={compact ? kmPerPx * 0.8 : kmPerPx} view={view} grid={grid} />
      {showWind && <WindLayer systems={systems} troughs={troughs} kmPerPx={kmPerPx} />}
      <FrontLayer fronts={fronts} kmPerPx={kmPerPx} highlight={highlightFront} onFront={onFront} />
      {showLabels && <CentreMarkers systems={systems} troughs={troughs} kmPerPx={kmPerPx} draggable={draggable} onDragStart={startDrag} />}
      {overlay?.(kmPerPx)}
      {!compact && (
        <text x={view[0] + view[2] - 8 * kmPerPx} y={-view[1] - 8 * kmPerPx} className="attribution" fontSize={10 * kmPerPx}>
          {attribution ?? t('map.attribution')}
        </text>
      )}
    </svg>
  );
}
