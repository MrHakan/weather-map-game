import { ISOBAR_STEP, type Grid } from './pressureField';
import type { Vec2 } from './geo';

export interface Isoline {
  level: number;
  /** map km, y north */
  points: Vec2[];
  closed: boolean;
}

/** Multiples of `step` inside [min, max]: 996, 1000, 1004 ... */
export function isobarLevels(min: number, max: number, step = ISOBAR_STEP): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}

/**
 * Marching squares on the pressure grid. Returns open or closed polylines (not polygons),
 * so nothing is drawn along the chart border.
 *
 * Edges are numbered: horizontal edge (i,j)-(i+1,j) is 2·(j·nx+i), vertical edge
 * (i,j)-(i,j+1) is 2·(j·nx+i)+1. Each crossed edge belongs to at most two segments.
 */
export function isolines(g: Grid, level: number): Isoline[] {
  const { nx, ny, values, x0, y0, dx, dy } = g;
  const segA: number[] = [];
  const segB: number[] = [];
  const at = new Map<number, [number, number]>(); // edge -> up to two segment indices (-1 = none)

  const link = (edge: number, seg: number) => {
    const e = at.get(edge);
    if (!e) at.set(edge, [seg, -1]);
    else e[1] = seg;
  };
  const add = (a: number, b: number) => {
    const s = segA.length;
    segA.push(a);
    segB.push(b);
    link(a, s);
    link(b, s);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const n = j * nx + i;
      const tl = values[n];
      const tr = values[n + 1];
      const bl = values[n + nx];
      const br = values[n + nx + 1];
      const c = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const T = 2 * n;
      const B = 2 * (n + nx);
      const L = 2 * n + 1;
      const R = 2 * (n + 1) + 1;
      const high = (tl + tr + br + bl) / 4 > level;
      switch (c) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        case 5: if (high) { add(L, T); add(B, R); } else { add(L, B); add(T, R); } break;
        case 10: if (high) { add(T, R); add(L, B); } else { add(L, T); add(B, R); } break;
      }
    }
  }

  const point = (edge: number): Vec2 => {
    const n = edge >> 1;
    const i = n % nx;
    const j = (n - i) / nx;
    const a = values[n];
    const vertical = edge & 1;
    const b = vertical ? values[n + nx] : values[n + 1];
    const t = b === a ? 0.5 : (level - a) / (b - a);
    return vertical ? [x0 + i * dx, y0 - (j + t) * dy] : [x0 + (i + t) * dx, y0 - j * dy];
  };

  const used = new Uint8Array(segA.length);
  const walk = (start: number): Isoline => {
    const points: Vec2[] = [point(start)];
    let cur = start;
    let closed = false;
    for (;;) {
      const e = at.get(cur)!;
      const seg = e[0] >= 0 && !used[e[0]] ? e[0] : e[1] >= 0 && !used[e[1]] ? e[1] : -1;
      if (seg < 0) break;
      used[seg] = 1;
      cur = segA[seg] === cur ? segB[seg] : segA[seg];
      points.push(point(cur));
      if (cur === start) {
        closed = true;
        break;
      }
    }
    return { level, points, closed: closed && points.length > 3 };
  };

  const lines: Isoline[] = [];
  // open lines start on an edge with a single segment; what is left are loops
  for (const [edge, e] of at) if (e[1] < 0 && !used[e[0]]) lines.push(walk(edge));
  for (let s = 0; s < segA.length; s++) if (!used[s]) lines.push(walk(segA[s]));
  return lines.filter((l) => l.points.length >= 3);
}

export function allIsobars(g: Grid, min: number, max: number, step = ISOBAR_STEP): Isoline[] {
  return isobarLevels(min, max, step).flatMap((lv) => isolines(g, lv));
}
