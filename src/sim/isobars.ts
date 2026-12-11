import { gridX, gridY, ISOBAR_STEP, type Grid } from './pressureField';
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

// Edge keys: h(i,j) is the horizontal edge from (i,j) to (i+1,j); v(i,j) the vertical edge from (i,j) to (i,j+1).
type Seg = [string, string];

/**
 * Marching squares on the pressure grid. Returns open or closed polylines (not polygons),
 * so nothing is drawn along the chart border.
 */
export function isolines(g: Grid, level: number): Isoline[] {
  const { nx, ny, values } = g;
  const pts = new Map<string, Vec2>();
  const segs: Seg[] = [];

  const val = (i: number, j: number) => values[j * nx + i];
  const edgePoint = (key: string, i0: number, j0: number, i1: number, j1: number) => {
    if (pts.has(key)) return;
    const a = val(i0, j0);
    const b = val(i1, j1);
    const t = b === a ? 0.5 : (level - a) / (b - a);
    const x = gridX(g, i0) + (gridX(g, i1) - gridX(g, i0)) * t;
    const y = gridY(g, j0) + (gridY(g, j1) - gridY(g, j0)) * t;
    pts.set(key, [x, y]);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const tl = val(i, j);
      const tr = val(i + 1, j);
      const br = val(i + 1, j + 1);
      const bl = val(i, j + 1);
      const c = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const T = `h${i},${j}`;
      const B = `h${i},${j + 1}`;
      const L = `v${i},${j}`;
      const R = `v${i + 1},${j}`;
      const add = (a: string, b: string) => segs.push([a, b]);
      const centerHigh = (tl + tr + br + bl) / 4 > level;
      switch (c) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        case 5: // tr and bl high
          if (centerHigh) { add(L, T); add(B, R); } else { add(L, B); add(T, R); }
          break;
        case 10: // tl and br high
          if (centerHigh) { add(T, R); add(L, B); } else { add(L, T); add(B, R); }
          break;
      }
      for (const k of [T, B, L, R]) {
        if (k === T) edgePoint(k, i, j, i + 1, j);
        else if (k === B) edgePoint(k, i, j + 1, i + 1, j + 1);
        else if (k === L) edgePoint(k, i, j, i, j + 1);
        else edgePoint(k, i + 1, j, i + 1, j + 1);
      }
    }
  }

  // Join segments into polylines.
  const adj = new Map<string, number[]>();
  segs.forEach(([a, b], idx) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(idx);
    adj.get(b)!.push(idx);
  });
  const used = new Uint8Array(segs.length);
  const lines: Isoline[] = [];

  const walk = (start: string): Isoline => {
    const keys = [start];
    let cur = start;
    for (;;) {
      const next = (adj.get(cur) ?? []).find((s) => !used[s]);
      if (next === undefined) break;
      used[next] = 1;
      const [a, b] = segs[next];
      cur = a === cur ? b : a;
      keys.push(cur);
      if (cur === start) break;
    }
    const closed = keys.length > 2 && keys[0] === keys[keys.length - 1];
    return { level, points: keys.map((k) => pts.get(k)!), closed };
  };

  // Open lines start at an end with one segment.
  for (const [k, list] of adj) {
    if (list.length === 1 && !used[list[0]]) lines.push(walk(k));
  }
  // Remaining are loops.
  segs.forEach(([a], idx) => {
    if (!used[idx]) lines.push(walk(a));
  });
  return lines.filter((l) => l.points.length >= 3);
}

export function allIsobars(g: Grid, min: number, max: number, step = ISOBAR_STEP): Isoline[] {
  return isobarLevels(min, max, step).flatMap((lv) => isolines(g, lv));
}
