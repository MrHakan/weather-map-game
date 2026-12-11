// Builds src/map2d/land.json: Natural Earth 1:50m land (via world-atlas, ISC / public domain),
// projected into the game's chart window and simplified to about 4 km.
// Run: node scripts/build-land.ts   (Node >= 22.18 strips the types)
import { readFileSync, writeFileSync } from 'node:fs';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { projection } from '../src/sim/geo.ts';

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-50m.json', import.meta.url), 'utf8'));
const land = feature(topo, topo.objects.land);

// Collect projected rings (screen coordinates, y down) through a path context.
const rings: number[][][] = [];
let ring: number[][] = [];
const ctx = {
  moveTo(x: number, y: number) { if (ring.length) rings.push(ring); ring = [[x, y]]; },
  lineTo(x: number, y: number) { ring.push([x, y]); },
  closePath() { if (ring.length) rings.push(ring); ring = []; },
  arc() {}, rect() {},
};
geoPath(projection, ctx as never)(land as never);
if (ring.length) rings.push(ring);

const MIN_STEP = 4; // km
const out: number[][] = [];
let points = 0;
for (const r of rings) {
  const simple: number[] = [];
  let lx = Infinity;
  let ly = Infinity;
  for (const [x, y] of r) {
    if (Math.hypot(x - lx, y - ly) < MIN_STEP) continue;
    simple.push(Math.round(x), Math.round(y));
    lx = x;
    ly = y;
  }
  if (simple.length >= 6) {
    out.push(simple);
    points += simple.length / 2;
  }
}
writeFileSync(new URL('../src/map2d/land.json', import.meta.url), JSON.stringify(out));
console.log(`rings: ${out.length}, points: ${points}`);
