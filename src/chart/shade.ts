/** Pencil shading: areas of rain, fog or gale, hatched like a hand-coloured chart. */
import type { Cam, Size } from './camera';
import { toMap } from './camera';
import type { Theme } from './theme';

export type ShadeKind = 'rain' | 'drizzle' | 'showers' | 'fog' | 'gale' | 'storm';

/** Strength 0..1 of each kind at a map point. */
export type ShadeSampler = (x: number, y: number) => Partial<Record<ShadeKind, number>>;

const tiles = new Map<string, HTMLCanvasElement>();

/** A 96 px tile of slightly uneven parallel strokes. */
function tile(color: string, angle: 1 | -1, gap: number, width: number): HTMLCanvasElement {
  const key = `${color}${angle}${gap}${width}`;
  const old = tiles.get(key);
  if (old) return old;
  const N = 96;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.strokeStyle = color;
  g.lineCap = 'butt';
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const count = Math.round(N / gap);
  for (let i = 0; i < count; i++) {
    const o = (i * N) / count;
    g.lineWidth = width * (0.75 + rnd() * 0.5);
    g.globalAlpha = 0.6 + rnd() * 0.4;
    for (const s of [-N, 0, N]) {
      g.beginPath();
      if (angle > 0) {
        g.moveTo(o + s - 2, N + 2);
        g.lineTo(o + s + N + 2, -2);
      } else {
        g.moveTo(o + s - 2, -2);
        g.lineTo(o + s + N + 2, N + 2);
      }
      g.stroke();
    }
  }
  tiles.set(key, c);
  return c;
}

/** Two passes of a small blur turn the yes/no samples of a rain band into a smooth outline. */
function soften(v: Float32Array, nx: number, ny: number): Float32Array {
  let a = v;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(a.length);
    for (let j = 0; j < ny; j++) {
      const up = Math.max(0, j - 1) * nx;
      const mid = j * nx;
      const dn = Math.min(ny - 1, j + 1) * nx;
      for (let i = 0; i < nx; i++) {
        const l = Math.max(0, i - 1);
        const r = Math.min(nx - 1, i + 1);
        b[mid + i] = (4 * a[mid + i] + 2 * (a[mid + l] + a[mid + r] + a[up + i] + a[dn + i]) + a[up + l] + a[up + r] + a[dn + l] + a[dn + r]) / 16;
      }
    }
    a = b;
  }
  return a;
}

/** Where the samples exceed one half, as one path: whole cells in rows, cut cells as small polygons. */
function outline(v: Float32Array, nx: number, ny: number, cell: number): Path2D {
  const path = new Path2D();
  const H = 0.5;
  for (let j = 0; j < ny - 1; j++) {
    let run = -1;
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      const last = i === nx - 1;
      const q = last ? [0, 0, 0, 0] : [v[n], v[n + 1], v[n + nx + 1], v[n + nx]];
      const inside = q.map((x) => x > H);
      const all = !last && inside.every(Boolean);
      if (all && run < 0) run = i;
      if (!all && run >= 0) {
        path.rect(run * cell, j * cell, (i - run) * cell, cell);
        run = -1;
      }
      if (all || last || !inside.some(Boolean)) continue;
      const corner = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      let pen = false;
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4;
        const put = (x: number, y: number) => {
          if (pen) path.lineTo(x * cell, y * cell);
          else path.moveTo(x * cell, y * cell);
          pen = true;
        };
        if (inside[k]) put(corner[k][0], corner[k][1]);
        if (inside[k] !== inside[m]) {
          const t = (H - q[k]) / (q[m] - q[k]);
          put(corner[k][0] + (corner[m][0] - corner[k][0]) * t, corner[k][1] + (corner[m][1] - corner[k][1]) * t);
        }
      }
      path.closePath();
    }
  }
  return path;
}

export function drawShade(ctx: CanvasRenderingContext2D, sample: ShadeSampler, cam: Cam, s: Size, th: Theme, cell = 15): void {
  const nx = Math.ceil(s.w / cell) + 1;
  const ny = Math.ceil(s.h / cell) + 1;
  const grids = new Map<ShadeKind, Float32Array>();
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, y] = toMap(cam, s, i * cell, j * cell);
      const v = sample(x, y);
      for (const k in v) {
        const a = v[k as ShadeKind]!;
        if (a <= 0) continue;
        let g = grids.get(k as ShadeKind);
        if (!g) grids.set(k as ShadeKind, (g = new Float32Array(nx * ny)));
        g[j * nx + i] = a;
      }
    }
  }
  const styles: Record<ShadeKind, [string, 1 | -1, number, number][]> = {
    rain: [[th.green, 1, 8, 1.9]],
    drizzle: [[th.green, 1, 19, 1.5]],
    showers: [[th.green, -1, 16, 1.9]],
    fog: [[th.yellow, 1, 6, 2.6]],
    gale: [[th.red, -1, 12, 1.4]],
    storm: [[th.red, -1, 8, 2], [th.red, 1, 8, 2]],
  };
  // anchor the strokes to the map so they do not swim while panning
  const [ox, oy] = [(-cam.x / cam.k) % 96, (cam.y / cam.k) % 96];
  const shift = new DOMMatrix([1, 0, 0, 1, ox, oy]);
  ctx.save();
  ctx.globalAlpha = 0.72;
  for (const [kind, grid] of grids) {
    const area = outline(soften(grid, nx, ny), nx, ny, cell);
    for (const [color, angle, gap, width] of styles[kind]) {
      const p = ctx.createPattern(tile(color, angle, gap, width), 'repeat')!;
      p.setTransform(shift);
      ctx.fillStyle = p;
      ctx.fill(area);
    }
  }
  ctx.restore();
}
