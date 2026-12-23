import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PE, type ReactNode, type Ref } from 'react';
import type { Vec2 } from '../sim/geo';
import type { Front } from '../sim/fronts';
import type { Observation } from '../sim/observe';
import { clampCam, frameCam, NO_INSET, toMap, toPx, WHOLE, zoomAt, type Cam, type Extent, type Frame, type Inset, type Size } from './camera';
import { covers, DISPLAY, drawCentres, drawFronts, drawIsobars, drawMap, drawStation, traceIsobars, type Centre, type FrontStyle, type IsobarSet, type StationStyle } from './draw';
import type { Field } from './field';
import { drawShade, type ShadeSampler } from './shade';
import { Streaks } from './streaks';
import { Sheet3D } from './sheet3d';
import { useMotion, useTheme } from '../ui/env';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';

export interface ChartStation {
  id: string;
  obs: Observation;
  style?: StationStyle;
}

export interface ChartApi {
  /** map km to screen px */
  P(p: Vec2): Vec2;
  /** pointer position to map km */
  M(clientX: number, clientY: number): Vec2;
  cam: Cam;
  size: Size;
}

export interface ChartHandle {
  /** the flat chart as a picture, for sharing */
  canvas(): HTMLCanvasElement | null;
}

export interface ChartProps {
  field: Field;
  fronts?: Front[];
  centres?: Centre[];
  stations?: ChartStation[];
  shade?: ShadeSampler | null;
  frame: Frame;
  inset?: Inset;
  /** the part of the map that has data; the camera stays inside it */
  extent?: Extent;
  isobars?: boolean;
  isobarLabels?: boolean;
  isobarWeight?: number;
  streaks?: boolean;
  streakStrength?: number;
  frontStyle?: FrontStyle;
  holes?: [number, number, number, number][];
  /** bend the sheet into 3D */
  tilt?: boolean;
  onTilt?: (on: boolean) => void;
  /** a new value plays the fax-style reveal once */
  reveal?: string | number;
  /** the chart is being animated: trade detail for speed */
  moving?: boolean;
  /** drawing mode: one finger draws, two fingers move the chart */
  pencil?: { color: string; onStroke: (pts: Vec2[]) => void } | null;
  onTap?: (p: Vec2, px: Vec2) => void;
  onHover?: (p: Vec2 | null) => void;
  /** no pan or zoom (the home chart) */
  fixed?: boolean;
  tools?: boolean;
  letterSize?: number;
  children?: (api: ChartApi) => ReactNode;
  testId?: string;
  label?: string;
  ref?: Ref<ChartHandle>;
}

const EMPTY: never[] = [];

/** A part of the chart kept as a picture, with the camera it was drawn for. */
interface Layer {
  canvas: HTMLCanvasElement;
  cam: Cam;
  size: Size;
  key: unknown;
  ink: string;
  dpr: number;
}

function place(l: Layer, cam: Cam, s: Size): { x: number; y: number; w: number; h: number; z: number } {
  const z = l.cam.k / cam.k;
  const w = l.size.w * z;
  const h = l.size.h * z;
  return { x: (l.cam.x - cam.x) / cam.k + (s.w - w) / 2, y: (cam.y - l.cam.y) / cam.k + (s.h - h) / 2, w, h, z };
}

/** Good enough to show: it covers the screen, and at rest it is not stretched. */
function fits(l: Layer, cam: Cam, s: Size, resting: boolean): boolean {
  const r = place(l, cam, s);
  const covers = r.x <= 0.5 && r.y <= 0.5 && r.x + r.w >= s.w - 0.5 && r.y + r.h >= s.h - 0.5;
  return resting ? covers && Math.abs(r.z - 1) < 1e-6 : (covers && r.z < 1.8) || (r.z > 0.75 && r.z < 1.8 && l.key !== 'map');
}

function blit(ctx: CanvasRenderingContext2D, l: Layer, cam: Cam, s: Size, dpr: number): void {
  const r = place(l, cam, s);
  const snap = (v: number) => Math.round(v * dpr) / dpr; // whole pixels keep an unscaled layer sharp
  if (Math.abs(r.z - 1) < 1e-6) ctx.drawImage(l.canvas, snap(r.x), snap(r.y), l.canvas.width / dpr, l.canvas.height / dpr);
  else ctx.drawImage(l.canvas, r.x, r.y, r.w, r.h);
}

export function Chart(props: ChartProps) {
  const { field, frame, inset = NO_INSET, extent = WHOLE, streaks = true, tilt = false, reveal, pencil, onTap, onHover, fixed, tools = true, children, testId, onTilt } = props;
  const t = useT();
  const theme = useTheme();
  const motion = useMotion();
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const wind = useRef<HTMLCanvasElement>(null);
  const sheetCanvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<Sheet3D | null>(null);
  const flow = useRef<Streaks | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [cam, setCam] = useState<Cam | null>(null);
  const [bent, setBent] = useState(false);
  const [noGl, setNoGl] = useState(false);
  const [fonts, setFonts] = useState(false);
  const iso = useRef<{ field: Field; set: IsobarSet } | null>(null);
  /** slow-to-draw layers are kept as pictures and moved with the camera until it rests */
  const mapLayer = useRef<Layer | null>(null);
  const shadeLayer = useRef<Layer | null>(null);
  const restTimer = useRef(0);
  const latest = useRef(props);
  latest.current = props;
  const camRef = useRef<Cam | null>(null);
  camRef.current = cam;
  const dpr = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);

  useImperativeHandle(props.ref, () => ({ canvas: () => base.current }), []);

  useEffect(() => {
    let on = true;
    // canvas text does not trigger font loading by itself
    void Promise.all([document.fonts.load(`700 14px ${DISPLAY}`, 'LHAY 0123'), document.fonts.load(`800 38px ${DISPLAY}`, 'LHAY')]).finally(() => on && setFonts(true));
    return () => {
      on = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w && h) setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // --- camera: glide to the frame whenever it changes ---
  const frameKey = size ? JSON.stringify([frame, size, inset]) : '';
  const glide = useRef(0);
  useLayoutEffect(() => {
    if (!size) return;
    const goal = frameCam(frame, size, inset, extent);
    const from = camRef.current;
    cancelAnimationFrame(glide.current);
    if (!from || !motion) {
      setCam(goal);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 650);
      const e = 1 - (1 - p) ** 3;
      setCam({ x: from.x + (goal.x - from.x) * e, y: from.y + (goal.y - from.y) * e, k: Math.exp(Math.log(from.k) + (Math.log(goal.k) - Math.log(from.k)) * e) });
      if (p < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(glide.current);
    // frameKey stands for frame, size and inset
  }, [frameKey]);

  // --- painting ---
  const paint = useCallback(() => {
    const c = base.current;
    const cm = camRef.current;
    if (!c || !cm || !size) return;
    const p = latest.current;
    const W = Math.round(size.w * dpr);
    const H = Math.round(size.h * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const resting = !restTimer.current;
    const keep = (ref: { current: Layer | null }, key: unknown, margin: number, draw: (g: CanvasRenderingContext2D, area: Size) => void) => {
      const old = ref.current;
      if (old && old.key === key && old.ink === theme.ink && old.dpr === dpr && fits(old, cm, size, resting)) {
        blit(ctx, old, cm, size, dpr);
        return;
      }
      const area = { w: Math.ceil(size.w * (1 + 2 * margin)), h: Math.ceil(size.h * (1 + 2 * margin)) };
      const canvas = old?.canvas ?? document.createElement('canvas');
      canvas.width = Math.round(area.w * dpr);
      canvas.height = Math.round(area.h * dpr);
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(g, area);
      ref.current = { canvas, cam: cm, size: area, key, ink: theme.ink, dpr };
      blit(ctx, ref.current, cm, size, dpr);
    };
    keep(mapLayer, 'map', p.fixed ? 0 : 0.15, (g, area) => drawMap(g, cm, area, dpr, theme));
    if (p.shade) {
      const fn = p.shade;
      // while time runs every frame has new weather: paint it straight onto the chart
      if (p.moving) drawShade(ctx, fn, cm, size, theme, 24);
      else keep(shadeLayer, fn, 0, (g, area) => drawShade(g, fn, cm, area, theme));
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (p.isobars !== false) {
      const have = iso.current;
      if (!have || have.field !== p.field || !covers(have.set, cm, size)) {
        iso.current = { field: p.field, set: traceIsobars(p.field, cm, size, p.moving ? 15 : 9, p.moving ? 0.02 : 0.2) };
      }
      const avoid: Vec2[] = [...(p.centres ?? EMPTY).map((q) => toPx(cm, size, q.at)), ...(p.stations ?? EMPTY).map((q) => toPx(cm, size, q.obs.at)), ...(p.fronts ?? EMPTY).flatMap((f) => f.points.filter((_, i) => i % 2 === 0).map((q) => toPx(cm, size, q)))];
      drawIsobars(ctx, iso.current!.set, cm, size, theme, { avoid, holes: p.holes, labels: p.isobarLabels, weight: p.isobarWeight });
    }
    if (p.fronts?.length) drawFronts(ctx, p.fronts, cm, size, theme, p.frontStyle);
    for (const st of p.stations ?? EMPTY) {
      const [x, y] = toPx(cm, size, st.obs.at);
      if (x > -50 && y > -50 && x < size.w + 50 && y < size.h + 50) drawStation(ctx, x, y, st.obs, theme, st.style);
    }
    if (p.centres?.length) drawCentres(ctx, p.centres, { L: t('map.low'), H: t('map.high') }, cm, size, theme, p.letterSize);
    c.dataset.isobars = String(iso.current?.set.lines.length ?? 0);
    c.dataset.ready = '1';
    if (sheet.current) {
      const f = p.field;
      const i = p.inset ?? NO_INSET;
      sheet.current.aside = (i.left - i.right) / size.w;
      sheet.current.update(c, (u, v) => {
        const [x, y] = toMap(cm, size, u * size.w, v * size.h);
        return f.pressure(x, y) - 1013;
      });
    }
  }, [size, theme, dpr, t]);

  const { fronts, centres, stations, shade, isobars, isobarLabels, frontStyle, holes, moving, letterSize } = props;
  useLayoutEffect(() => {
    const id = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(id);
  }, [paint, cam, field, fronts, centres, stations, shade, isobars, isobarLabels, frontStyle, holes, moving, letterSize, bent, fonts]);

  // while the camera moves the kept layers are stretched; draw them sharp once it rests
  useEffect(() => {
    if (!mapLayer.current) return;
    restTimer.current = window.setTimeout(() => {
      restTimer.current = 0;
      paint();
    }, 130);
    return () => {
      clearTimeout(restTimer.current);
      restTimer.current = 0;
    };
  }, [cam, paint]);

  // --- wind streaks ---
  const flowAt = useRef(0);
  const flowCam = useRef<Cam | null>(null);
  const showStreaks = streaks && motion && !bent;
  useEffect(() => {
    if (!showStreaks || !wind.current) return;
    const f = (flow.current ??= new Streaks(wind.current));
    f.start();
    return () => {
      f.stop();
      flow.current = null;
      flowCam.current = null;
    };
  }, [showStreaks]);
  useEffect(() => {
    if (!showStreaks || !cam || !size || !flow.current) return;
    flow.current.color = theme.ink;
    flow.current.strength = latest.current.streakStrength ?? 1;
    // the streaks do not need every step of a running clock
    const now = performance.now();
    if (moving && flowCam.current === cam && now - flowAt.current < 130) return;
    flowAt.current = now;
    flowCam.current = cam;
    flow.current.set(field, cam, size, dpr);
  }, [showStreaks, cam, size, field, theme, dpr, moving]);

  // --- the bent sheet ---
  useEffect(() => {
    if (tilt && !bent) {
      if (!Sheet3D.supported()) {
        setNoGl(true);
        onTilt?.(false);
        return;
      }
      setBent(true);
    } else if (!tilt && bent && sheet.current) {
      sheet.current.onFlat = () => {
        sheet.current = null;
        setBent(false);
      };
      sheet.current.bendTo(0, !motion);
    } else if (tilt && bent && sheet.current) sheet.current.bendTo(1);
  }, [tilt]);
  useLayoutEffect(() => {
    if (!bent || !sheetCanvas.current) return;
    const s = new Sheet3D(sheetCanvas.current);
    sheet.current = s;
    paint();
    s.bendTo(1, !motion);
    return () => {
      s.dispose();
      if (sheet.current === s) sheet.current = null;
    };
  }, [bent]);

  // --- pointers ---
  const pts = useRef(new Map<number, Vec2>());
  const gesture = useRef<{ start: Vec2; moved: boolean; cam: Cam; dist: number; mid: Vec2 } | null>(null);
  const stroke = useRef<Vec2[] | null>(null);
  const [live, setLive] = useState<Vec2[] | null>(null);
  const local = (e: { clientX: number; clientY: number }): Vec2 => {
    const r = box.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const begin = () => {
    const v = [...pts.current.values()];
    const mid: Vec2 = v.length > 1 ? [(v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2] : v[0];
    const dist = v.length > 1 ? Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]) : 0;
    gesture.current = { start: v[0], moved: gesture.current?.moved ?? false, cam: camRef.current!, dist, mid };
  };

  const onDown = (e: PE<SVGSVGElement>) => {
    if (!cam || !size || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelAnimationFrame(glide.current);
    const p = local(e);
    pts.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pts.current.size === 1) gesture.current = null;
    begin();
    if (pencil && pts.current.size === 1 && !bent) {
      stroke.current = [toMap(cam, size, ...p)];
      setLive(stroke.current);
    } else if (stroke.current) {
      stroke.current = null;
      setLive(null);
    }
  };
  const onMove = (e: PE<SVGSVGElement>) => {
    if (!cam || !size) return;
    const p = local(e);
    if (!pts.current.has(e.pointerId)) {
      onHover?.(toMap(cam, size, ...p));
      return;
    }
    const prev = pts.current.get(e.pointerId)!;
    pts.current.set(e.pointerId, p);
    const g = gesture.current!;
    if (Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) > 6) g.moved = true;
    if (bent) {
      if (pts.current.size === 1) sheet.current?.orbit(p[0] - prev[0], p[1] - prev[1]);
      else {
        const v = [...pts.current.values()];
        const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
        sheet.current?.scale(d / (g.dist || d));
        g.dist = d;
      }
      return;
    }
    if (stroke.current) {
      const q = toMap(cam, size, ...p);
      const l = stroke.current[stroke.current.length - 1];
      if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 4 * cam.k) {
        stroke.current = [...stroke.current, q];
        setLive(stroke.current);
      }
      return;
    }
    onHover?.(toMap(cam, size, ...p));
    if (fixed || !g.moved) return;
    const v = [...pts.current.values()];
    if (v.length === 1) setCam(clampCam({ ...g.cam, x: g.cam.x - (p[0] - g.start[0]) * g.cam.k, y: g.cam.y + (p[1] - g.start[1]) * g.cam.k }, size, extent));
    else {
      const mid: Vec2 = [(v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2];
      const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
      const z = zoomAt(g.cam, size, g.mid[0], g.mid[1], g.dist / Math.max(20, d), extent);
      setCam(clampCam({ ...z, x: z.x - (mid[0] - g.mid[0]) * z.k, y: z.y + (mid[1] - g.mid[1]) * z.k }, size, extent));
    }
  };
  const onUp = (e: PE<SVGSVGElement>) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    const g = gesture.current;
    if (stroke.current) {
      const s = stroke.current;
      stroke.current = null;
      setLive(null);
      if (e.type === 'pointerup' && s.length > 5) pencil?.onStroke(s);
      return;
    }
    if (pts.current.size) {
      begin();
      return;
    }
    if (g && !g.moved && e.type === 'pointerup' && cam && size && !bent) {
      const p = local(e);
      onTap?.(toMap(cam, size, ...p), p);
    }
    gesture.current = null;
  };

  // wheel needs a non-passive listener to stop the page from scrolling
  useEffect(() => {
    const el = box.current!;
    const on = (e: WheelEvent) => {
      if (latest.current.fixed && !sheet.current) return;
      e.preventDefault();
      const f = Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0032);
      if (sheet.current) sheet.current.scale(1 / f);
      else if (size) {
        cancelAnimationFrame(glide.current);
        const p = local(e);
        setCam((c) => c && zoomAt(c, size, p[0], p[1], f, latest.current.extent));
      }
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [size]);

  const zoom = (f: number) => {
    if (sheet.current) sheet.current.scale(1 / f);
    else if (size) setCam((c) => c && zoomAt(c, size, inset.left + (size.w - inset.left - inset.right) / 2, inset.top + (size.h - inset.top - inset.bottom) / 2, f, extent));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget || fixed || !size) return;
    const d: Record<string, Vec2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (d[e.key]) {
      e.preventDefault();
      if (sheet.current) sheet.current.orbit(-d[e.key][0] * 18, -d[e.key][1] * 18);
      else setCam((c) => c && clampCam({ ...c, x: c.x + d[e.key][0] * 60 * c.k, y: c.y + d[e.key][1] * 60 * c.k }, size, extent));
    } else if (e.key === '+' || e.key === '=') zoom(0.8);
    else if (e.key === '-') zoom(1.25);
  };

  const api: ChartApi | null = cam && size ? { cam, size, P: (p) => toPx(cam, size, p), M: (x, y) => toMap(cam, size, ...local({ clientX: x, clientY: y })) } : null;

  return (
    <div ref={box} className={`chart${bent ? ' is-bent' : ''}${pencil ? ' is-pencil' : ''}`} data-testid={testId}>
      <div className={reveal !== undefined && motion ? 'fax' : 'fax-off'} key={reveal}>
        <canvas ref={base} className="chart-base" />
      </div>
      <canvas ref={wind} className="chart-wind" />
      {bent && <canvas ref={sheetCanvas} className="chart-sheet" data-testid="sheet3d" />}
      <svg
        className="chart-ink"
        width={size?.w}
        height={size?.h}
        role="group"
        aria-label={props.label ?? t('map.chartLabel')}
        tabIndex={fixed ? undefined : 0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => onHover?.(null)}
        onKeyDown={onKey}
      >
        {api && !bent && children?.(api)}
        {api && live && <path d={live.map((p, i) => `${i ? 'L' : 'M'}${api.P(p).join(',')}`).join('')} className="pencil-line" style={{ stroke: pencil?.color }} />}
      </svg>
      {tools && !fixed && (
        <div className="chart-tools" style={{ left: inset.left + 14, bottom: inset.bottom + 14 }}>
          {onTilt && (
            <button type="button" className={`tool${tilt ? ' is-on' : ''}`} aria-pressed={tilt} onClick={() => onTilt(!tilt)} data-testid="tilt">
              <Icon name="tilt" />
              <span>{t(tilt ? 'view.flat' : 'view.tilt')}</span>
            </button>
          )}
          <button type="button" className="tool" onClick={() => zoom(0.75)} aria-label={t('view.zoomIn')}>
            <Icon name="plus" />
          </button>
          <button type="button" className="tool" onClick={() => zoom(1.33)} aria-label={t('view.zoomOut')}>
            <Icon name="minus" />
          </button>
        </div>
      )}
      {noGl && <p className="chart-note">{t('view.noWebgl')}</p>}
    </div>
  );
}

/** A point on the chart the player can drag, or move with the arrow keys. */
export function Handle({ api, at, onMove, onEnd, label, r = 26, children, testId, stepKm = 60 }: { api: ChartApi; at: Vec2; onMove: (p: Vec2) => void; onEnd?: () => void; label: string; r?: number; children?: ReactNode; testId?: string; stepKm?: number }) {
  const off = useRef<Vec2 | null>(null);
  const [x, y] = api.P(at);
  return (
    <g
      className="handle"
      transform={`translate(${x},${y})`}
      role="button"
      tabIndex={0}
      aria-label={label}
      data-testid={testId}
      onPointerDown={(e) => {
        e.stopPropagation();
        const m = api.M(e.clientX, e.clientY);
        off.current = [at[0] - m[0], at[1] - m[1]];
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!off.current) return;
        e.stopPropagation();
        const m = api.M(e.clientX, e.clientY);
        onMove([m[0] + off.current[0], m[1] + off.current[1]]);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        off.current = null;
        onEnd?.();
      }}
      onPointerCancel={() => {
        off.current = null;
      }}
      onKeyDown={(e) => {
        const d: Record<string, Vec2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
        if (!d[e.key]) return;
        e.preventDefault();
        e.stopPropagation();
        const s = e.shiftKey ? stepKm / 4 : stepKm;
        onMove([at[0] + d[e.key][0] * s, at[1] + d[e.key][1] * s]);
        onEnd?.();
      }}
    >
      <circle r={r} className="handle-hit" />
      {children}
    </g>
  );
}
