import { MAP_H, MAP_W, type Vec2 } from './geo';

/** Standard sea-level pressure used as the chart's base value (PHAK ch.12: 1,013.2 mb). */
export const BASE_P = 1013;
/** Isobars every 4 hPa, as on the reference chart. */
export const ISOBAR_STEP = 4;

export type SystemKind = 'L' | 'H';

export interface PressureSystem {
  id: string;
  kind: SystemKind;
  /** centre, map km (y north) */
  x: number;
  y: number;
  /** |central pressure - base| in hPa */
  depth: number;
  /** e-folding radius of the Gaussian in km */
  sigma: number;
  /** how much longer than wide the system is (1 = round) */
  stretch?: number;
  /** direction of the long axis, radians counter-clockwise from map east */
  angle?: number;
  /** a small bump that roughens the isobars; it gets no letter on the chart */
  minor?: boolean;
}

/** A trough along a front: gives the isobars their kink at the front line. */
export interface Trough {
  points: Vec2[];
  depth: number; // hPa
  width: number; // km
  /** bounding box of the points, [x0, y0, x1, y1]; lets far points skip the distance test */
  box?: [number, number, number, number];
}

export function troughBox(points: Vec2[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

export function systemOffset(s: PressureSystem): number {
  return s.kind === 'L' ? -s.depth : s.depth;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  return Math.hypot(px - cx, py - cy);
}

export function distToPolyline(px: number, py: number, pts: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Simplified pressure field: P = 1013 + Σ A·exp(-d²/2σ²) - Σ trough.
 * Lows have A < 0, highs A > 0. Not a real atmosphere: a teaching model.
 */
export function pressureAt(x: number, y: number, systems: PressureSystem[], troughs: Trough[] = []): number {
  let p = BASE_P;
  for (const s of systems) {
    let dx = x - s.x;
    let dy = y - s.y;
    if (s.stretch && s.stretch !== 1) {
      const c = Math.cos(s.angle ?? 0);
      const n = Math.sin(s.angle ?? 0);
      const k = Math.sqrt(s.stretch);
      [dx, dy] = [(dx * c + dy * n) / k, (-dx * n + dy * c) * k];
    }
    p += systemOffset(s) * Math.exp(-(dx * dx + dy * dy) / (2 * s.sigma * s.sigma));
  }
  for (const t of troughs) {
    if (t.box) {
      const reach = t.width * 3.2;
      if (x < t.box[0] - reach || y < t.box[1] - reach || x > t.box[2] + reach || y > t.box[3] + reach) continue;
    }
    const d = distToPolyline(x, y, t.points);
    p -= t.depth * Math.exp(-(d * d) / (2 * t.width * t.width));
  }
  return p;
}

/** ∇P in hPa per km (x east, y north), central differences. */
export function gradientAt(x: number, y: number, systems: PressureSystem[], troughs: Trough[] = [], h = 5): Vec2 {
  const gx = (pressureAt(x + h, y, systems, troughs) - pressureAt(x - h, y, systems, troughs)) / (2 * h);
  const gy = (pressureAt(x, y + h, systems, troughs) - pressureAt(x, y - h, systems, troughs)) / (2 * h);
  return [gx, gy];
}

export interface Grid {
  nx: number;
  ny: number;
  /** map x of column 0 */
  x0: number;
  /** map y (north) of row 0, the northern edge */
  y0: number;
  dx: number;
  dy: number;
  values: Float64Array;
}

export const GRID_NX = 145; // 50 km spacing over 7200 km
export const GRID_NY = 97; // 50 km spacing over 4800 km

export function gridX(g: Grid, i: number): number {
  return g.x0 + i * g.dx;
}
export function gridY(g: Grid, j: number): number {
  return g.y0 - j * g.dy;
}

export function sampleGrid(systems: PressureSystem[], troughs: Trough[] = [], nx = GRID_NX, ny = GRID_NY): Grid {
  const dx = MAP_W / (nx - 1);
  const dy = MAP_H / (ny - 1);
  const x0 = -MAP_W / 2;
  const y0 = MAP_H / 2;
  const values = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = y0 - j * dy;
    for (let i = 0; i < nx; i++) {
      values[j * nx + i] = pressureAt(x0 + i * dx, y, systems, troughs);
    }
  }
  return { nx, ny, x0, y0, dx, dy, values };
}

/** The same field on any window of the map: [west, south, width, height] in km. */
export function sampleWindow(win: [number, number, number, number], nx: number, ny: number, systems: PressureSystem[], troughs: Trough[] = []): Grid {
  const [wx, wy, w, h] = win;
  const dx = w / (nx - 1);
  const dy = h / (ny - 1);
  const y0 = wy + h;
  const values = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values[j * nx + i] = pressureAt(wx + i * dx, y0 - j * dy, systems, troughs);
  return { nx, ny, x0: wx, y0, dx, dy, values };
}

/** Bilinear sample of a grid at map coordinates. */
export function sampleBilinear(g: Grid, x: number, y: number): number {
  const fi = Math.max(0, Math.min(g.nx - 1.0001, (x - g.x0) / g.dx));
  const fj = Math.max(0, Math.min(g.ny - 1.0001, (g.y0 - y) / g.dy));
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const tx = fi - i;
  const ty = fj - j;
  const v = g.values;
  const a = v[j * g.nx + i];
  const b = v[j * g.nx + i + 1];
  const c = v[(j + 1) * g.nx + i];
  const d = v[(j + 1) * g.nx + i + 1];
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
}

export function gridRange(g: Grid): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of g.values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** Central pressure shown under an L or H, rounded like on a chart. */
export function centralPressure(s: PressureSystem, systems: PressureSystem[], troughs: Trough[] = []): number {
  return Math.round(pressureAt(s.x, s.y, systems, troughs));
}
