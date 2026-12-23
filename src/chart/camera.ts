import { DRAW_H, DRAW_W, type Vec2 } from '../sim/geo';

/** How much of the map may be shown, km [width, height]; real data only covers the inner part. */
export type Extent = [number, number];
export const WHOLE: Extent = [DRAW_W, DRAW_H];

/** What the chart shows: the map point in the middle and how many kilometres one CSS pixel covers. */
export interface Cam {
  x: number;
  y: number;
  k: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Room taken by panels that float over the chart, in pixels. */
export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSET: Inset = { top: 0, right: 0, bottom: 0, left: 0 };
export const MIN_K = 0.45;

export const toPx = (c: Cam, s: Size, p: Vec2): Vec2 => [(p[0] - c.x) / c.k + s.w / 2, (c.y - p[1]) / c.k + s.h / 2];
export const toMap = (c: Cam, s: Size, px: number, py: number): Vec2 => [c.x + (px - s.w / 2) * c.k, c.y - (py - s.h / 2) * c.k];

/** Keep the chart covering the screen: never zoom or pan past the edge of the map. */
export function clampCam(c: Cam, s: Size, [ew, eh]: Extent = WHOLE): Cam {
  const maxK = Math.min(ew / Math.max(1, s.w), eh / Math.max(1, s.h));
  const k = Math.max(MIN_K, Math.min(maxK, c.k));
  const hx = Math.max(0, ew / 2 - (s.w * k) / 2);
  const hy = Math.max(0, eh / 2 - (s.h * k) / 2);
  return { k, x: Math.max(-hx, Math.min(hx, c.x)), y: Math.max(-hy, Math.min(hy, c.y)) };
}

export interface Frame {
  /** map points that must be visible */
  points: Vec2[];
  /** free space around them, px */
  pad?: number;
  /** never show less than this many km across */
  minKm?: number;
}

/** The camera that fits a frame into the part of the chart no panel covers. */
export function frameCam(f: Frame, s: Size, inset: Inset = NO_INSET, extent: Extent = WHOLE): Cam {
  // on a small chart the margins shrink with it
  const pad = Math.min(f.pad ?? 60, 0.13 * Math.min(s.w, s.h));
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of f.points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const fw = Math.max(80, s.w - inset.left - inset.right - 2 * pad);
  const fh = Math.max(80, s.h - inset.top - inset.bottom - 2 * pad);
  const k = Math.max((x1 - x0) / fw, (y1 - y0) / fh, (f.minKm ?? 900) / Math.min(fw, fh * 1.6), MIN_K);
  const k2 = Math.min(k, extent[0] / s.w, extent[1] / s.h);
  const cx = (x0 + x1) / 2 + ((inset.right - inset.left) / 2) * k2;
  const cy = (y0 + y1) / 2 - ((inset.bottom - inset.top) / 2) * k2;
  return clampCam({ x: cx, y: cy, k: k2 }, s, extent);
}

/** Zoom by a factor while the map point under (px, py) stays put. */
export function zoomAt(c: Cam, s: Size, px: number, py: number, factor: number, extent: Extent = WHOLE): Cam {
  const p = toMap(c, s, px, py);
  const k = clampCam({ ...c, k: c.k * factor }, s, extent).k;
  return clampCam({ k, x: p[0] - (px - s.w / 2) * k, y: p[1] + (py - s.h / 2) * k }, s, extent);
}

export const visible = (c: Cam, s: Size): [number, number, number, number] => [c.x - (s.w / 2) * c.k, c.y - (s.h / 2) * c.k, s.w * c.k, s.h * c.k];
