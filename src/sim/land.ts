import landRings from './land.json';
import { GRID_NX, GRID_NY } from './pressureField';
import { MAP_H, MAP_W } from './geo';

/** Projected land rings: flat [x0, y0, x1, y1, ...] in screen km (y down). Natural Earth 1:10m, see scripts/build-land.ts. */
export const LAND: number[][] = (landRings as number[][]).map((d) => {
  const out = new Array<number>(d.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < d.length; i += 2) {
    out[i] = x += d[i];
    out[i + 1] = y += d[i + 1];
  }
  return out;
});

/** Even-odd point-in-land test in MAP coordinates (y north). */
export function isLandAt(x: number, y: number, rings: number[][] = LAND): boolean {
  const sy = -y;
  let inside = false;
  for (const r of rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2];
      const yi = r[i * 2 + 1];
      const xj = r[j * 2];
      const yj = r[j * 2 + 1];
      if (yi > sy !== yj > sy && x < ((xj - xi) * (sy - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Land mask on the pressure grid (row 0 = north), built with scanlines. */
export function landMaskGrid(nx = GRID_NX, ny = GRID_NY, rings: number[][] = LAND): Uint8Array {
  const mask = new Uint8Array(nx * ny);
  const dx = MAP_W / (nx - 1);
  const dy = MAP_H / (ny - 1);
  for (let j = 0; j < ny; j++) {
    const sy = -MAP_H / 2 + j * dy; // screen y of row j (north edge at -H/2)
    const xs: number[] = [];
    for (const r of rings) {
      const n = r.length / 2;
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const yi = r[i * 2 + 1];
        const yk = r[k * 2 + 1];
        if (yi > sy !== yk > sy) {
          const xi = r[i * 2];
          const xk = r[k * 2];
          xs.push(((xk - xi) * (sy - yi)) / (yk - yi) + xi);
        }
      }
    }
    xs.sort((a, b) => a - b);
    let c = 0;
    for (let i = 0; i < nx; i++) {
      const x = -MAP_W / 2 + i * dx;
      while (c < xs.length && xs[c] < x) c++;
      mask[j * nx + i] = c % 2;
    }
  }
  return mask;
}

// A 10 km raster of the land, built once: route checks and wind fields ask for thousands of points.
const FAST_STEP = 10;
const FAST_NX = MAP_W / FAST_STEP + 1;
const FAST_NY = MAP_H / FAST_STEP + 1;
let fast: Uint8Array | null = null;

/** Land test on the 10 km raster (map km, y north). Outside the chart counts as sea. */
export function isLandFast(x: number, y: number): boolean {
  if (!fast) fast = landMaskGrid(FAST_NX, FAST_NY);
  const i = Math.round((x + MAP_W / 2) / FAST_STEP);
  const j = Math.round((MAP_H / 2 - y) / FAST_STEP);
  return i >= 0 && j >= 0 && i < FAST_NX && j < FAST_NY && fast[j * FAST_NX + i] === 1;
}
