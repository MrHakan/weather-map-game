/**
 * A mid-latitude low that grows, occludes and dies, as one continuous curve (FAA-H-8083-28B §11.4).
 *
 * The textbook shows five stages. Here each stage is a key frame and everything between them is
 * interpolated, so a slider or a clock can run through the whole life without jumps.
 * Offsets are km from the low's centre, x east and y north, for a storm that moves east.
 */
import { northAngleDeg, type Vec2 } from './geo';
import type { Front } from './fronts';
import { troughBox, type PressureSystem, type Trough } from './pressureField';

export const TROUGH_DEPTH = 2.6;
export const TROUGH_WIDTH = 110;

type Key = { warm: Vec2[]; cold: Vec2[]; occ: Vec2[]; p: number; sigma: number };

/** Stage 0 stationary front, 1 wave, 2 mature low, 3 occlusion, 4 dissipation. */
const KEYS: Key[] = [
  {
    warm: [[0, 0], [450, 0], [900, -30], [1350, 0], [1800, 40]],
    cold: [[0, 0], [-450, 10], [-900, -20], [-1350, 20], [-1700, 60]],
    occ: [[0, 0], [0, 0], [0, 0], [0, 0]],
    p: 1012,
    sigma: 380,
  },
  {
    warm: [[0, 0], [430, -90], [820, -130], [1200, -120], [1560, -80]],
    cold: [[0, 0], [-320, -230], [-720, -330], [-1150, -330], [-1550, -260]],
    occ: [[0, 0], [0, 0], [0, 0], [0, 0]],
    p: 1005,
    sigma: 450,
  },
  {
    warm: [[0, 0], [330, -140], [630, -340], [900, -560], [1130, -780]],
    cold: [[0, 0], [-90, -330], [-290, -680], [-570, -970], [-900, -1180]],
    occ: [[0, 0], [0, 0], [0, 0], [0, 0]],
    p: 995,
    sigma: 600,
  },
  {
    warm: [[560, -200], [770, -350], [940, -530], [1070, -710], [1160, -880]],
    cold: [[560, -200], [470, -530], [280, -860], [10, -1120], [-330, -1300]],
    occ: [[0, 0], [210, 90], [430, 20], [560, -200]],
    p: 980,
    sigma: 740,
  },
  {
    warm: [[900, -500], [1010, -600], [1090, -700], [1150, -800], [1190, -890]],
    cold: [[900, -500], [840, -740], [700, -970], [500, -1160], [250, -1310]],
    occ: [[0, 0], [360, 140], [720, -60], [900, -500]],
    p: 994,
    sigma: 880,
  },
];

export const STAGES = ['stationary', 'wave', 'mature', 'occlusion', 'dissipation'] as const;
export type Stage = (typeof STAGES)[number];

/** Life 0..1 to the nearest textbook stage. */
export function stageOf(life: number): Stage {
  return STAGES[Math.max(0, Math.min(4, Math.round(life * 4)))];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Catmull-Rom through the control points, `per` steps between each pair. */
export function curve(pts: Vec2[], per = 6): Vec2[] {
  const out: Vec2[] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export interface CycloneShape {
  /** size of the front pattern; 1 is about 1200 km from the low to the tip of the cold front */
  scale: number;
  /** 1 = textbook depth (980 hPa at the deepest); 1.3 is a storm, 0.7 a shallow low */
  vigor: number;
  /** extra rotation in degrees, clockwise */
  tilt: number;
}

export interface CycloneState {
  target: number;
  sigma: number;
  fronts: Front[];
  /** true while there is no closed low yet: the chart shows a front without a letter */
  flat: boolean;
}

export function cycloneAt(centre: Vec2, life: number, shape: CycloneShape): CycloneState {
  const s = Math.max(0, Math.min(0.9999, life)) * 4;
  const i = Math.floor(s);
  const t = smooth(s - i);
  const a = KEYS[i];
  const b = KEYS[i + 1];
  // "north" in the key frames is true north at the low, turned by the storm's own tilt
  const rot = ((northAngleDeg(centre[0], centre[1]) + shape.tilt) * Math.PI) / 180;
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const place = ([x, y]: Vec2): Vec2 => [centre[0] + (x * c + y * n) * shape.scale, centre[1] + (-x * n + y * c) * shape.scale];
  const lerp = (p: Vec2[], q: Vec2[]) => curve(p.map((v, k) => place([mix(v[0], q[k][0], t), mix(v[1], q[k][1], t)])));

  const target = 1012 - (1012 - mix(a.p, b.p, t)) * shape.vigor;
  const sigma = mix(a.sigma, b.sigma, t) * shape.scale;
  if (life < 0.09) {
    const warm = lerp(a.warm, b.warm);
    const cold = lerp(a.cold, b.cold);
    return { target, sigma, flat: true, fronts: [{ id: 'stationary', type: 'stationary', side: -1, points: [...cold.reverse(), ...warm.slice(1)] }] };
  }
  const fronts: Front[] = [];
  const occ = lerp(a.occ, b.occ);
  const occLen = Math.hypot(occ[occ.length - 1][0] - occ[0][0], occ[occ.length - 1][1] - occ[0][1]);
  if (occLen > 50 * shape.scale) fronts.push({ id: 'occluded', type: 'occluded', side: 1, points: occ });
  fronts.push({ id: 'warm', type: 'warm', side: 1, points: lerp(a.warm, b.warm) });
  fronts.push({ id: 'cold', type: 'cold', side: 1, points: lerp(a.cold, b.cold) });
  return { target, sigma, fronts, flat: false };
}

/** A shallow trough under every moving front: that is what bends the isobars there. */
export function troughsFor(fronts: Front[]): Trough[] {
  return fronts
    .filter((f) => f.type !== 'stationary')
    .map((f) => {
      const points = f.points.filter((_, i) => i % 3 === 0 || i === f.points.length - 1);
      return { points, depth: TROUGH_DEPTH, width: TROUGH_WIDTH, box: troughBox(points) };
    });
}

/** Adjust depths until every centre shows its target pressure (neighbours and troughs included). */
export function tuneDepths(systems: PressureSystem[], targets: number[], troughs: Trough[], pressure: (x: number, y: number, s: PressureSystem[], t: Trough[]) => number): PressureSystem[] {
  const out = systems.map((s) => ({ ...s }));
  for (let iter = 0; iter < 10; iter++) {
    out.forEach((s, i) => {
      if (s.minor) return;
      const err = pressure(s.x, s.y, out, troughs) - targets[i];
      s.depth = Math.max(0.5, s.kind === 'L' ? s.depth + err : s.depth - err);
    });
  }
  return out;
}
