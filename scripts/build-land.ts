// Builds src/sim/land.json: Natural Earth 1:10m land (via world-atlas, ISC / public domain),
// projected into the game's chart window, simplified (Douglas-Peucker, about 2 km) and
// delta-encoded: each ring is [x0, y0, dx1, dy1, ...] in whole kilometres, y down.
// Run: node scripts/build-land.ts   (Node >= 22.18 strips the types)
import { readFileSync, writeFileSync } from 'node:fs';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { DRAW_H, DRAW_W, projection } from '../src/sim/geo.ts';

type P = [number, number];
const TOLERANCE_KM = 1.8;
const MIN_AREA_KM2 = 45;

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-10m.json', import.meta.url), 'utf8'));
const land = feature(topo, topo.objects.land);

const rings: P[][] = [];
let ring: P[] = [];
const flush = () => {
  if (ring.length > 3) rings.push(ring);
  ring = [];
};
const ctx = {
  moveTo(x: number, y: number) { flush(); ring = [[x, y]]; },
  lineTo(x: number, y: number) { ring.push([x, y]); },
  closePath() { flush(); },
  arc() {}, rect() {},
};
geoPath(projection, ctx as never)(land as never);
flush();

const area = (r: P[]) => Math.abs(r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0) / 2);

function simplify(pts: P[], tol: number): P[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const L = Math.hypot(bx - ax, by - ay);
    let far = -1;
    let best = tol;
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((pts[i][0] - ax) * (by - ay) - (pts[i][1] - ay) * (bx - ax)) / L;
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const out: number[][] = [];
let points = 0;
for (const r of rings) {
  if (area(r) < MIN_AREA_KM2) continue;
  // one tiny island in the 1:10m file is wound the wrong way round, which d3 reads as "everything
  // but the island" and clips to the whole window: drop that frame, its hole is the island itself
  if (area(r) > 0.98 * DRAW_W * DRAW_H) continue;
  // split the closed ring in two so Douglas-Peucker has distinct end points
  const mid = Math.floor(r.length / 2);
  const s = [...simplify(r.slice(0, mid + 1), TOLERANCE_KM), ...simplify([...r.slice(mid), r[0]], TOLERANCE_KM).slice(1, -1)];
  const flat: number[] = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of s) {
    const X = Math.round(x);
    const Y = Math.round(y);
    if (flat.length && X === px && Y === py) continue;
    flat.push(X - px, Y - py);
    px = X;
    py = Y;
  }
  if (flat.length >= 6) { out.push(flat); points += flat.length / 2; }
}
writeFileSync(new URL('../src/sim/land.json', import.meta.url), JSON.stringify(out));
console.log(`rings: ${out.length}, points: ${points}`);
