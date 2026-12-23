/**
 * The course: six short lessons. A step is either a task done on the chart itself (drag, tilt,
 * slide, tap) or a question from the same generators the practice uses, with a fixed seed.
 */
import { lonLatToMap, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem } from '../sim/pressureField';
import { weatherAt } from '../sim/weather';
import { isLandFast } from '../sim/land';
import { angleDiff, directionFromDeg, speed, windAt } from '../sim/wind';
import { beaufort, msToKt } from '../sim/units';
import { trueBearing } from '../sim/geo';
import { cycloneAt, troughsFor, tuneDepths } from '../sim/cyclone';
import type { Scene } from '../sim/observe';
import { frontDistance } from '../sim/weather';
import { makeSetup, sceneAt, type World } from './world';
import { Rng } from '../sim/rng';
import type { Skill } from './questions/types';

export interface TaskState {
  scene: Scene;
  tilt: boolean;
  slider: number;
  tap: Vec2 | null;
}

export interface TaskStep {
  kind: 'task';
  /** i18n: course.<lesson>.<id>.do / .done */
  id: string;
  scene: (slider: number) => Scene;
  /** ids of the systems the player may drag */
  drag?: string[];
  tilt?: boolean;
  slider?: { min: number; max: number; step: number; start: number; unit: 'hours' | 'life' };
  tap?: boolean;
  /** a ship or station to watch */
  ship?: Vec2;
  /** target ring on the chart */
  ring?: { at: Vec2; km: number };
  view: Vec2[];
  minKm?: number;
  /** what the panel measures while the player works */
  gauge?: 'force' | 'from' | 'barograph' | 'depth';
  goal: (s: TaskState) => boolean;
}

export interface AskStep {
  kind: 'ask';
  skill: Skill;
  seed: number;
}

export type Step = TaskStep | AskStep;

export interface Lesson {
  id: 'pressure' | 'wind' | 'stations' | 'fronts' | 'cyclone' | 'weather';
  steps: Step[];
}

const at = (lon: number, lat: number) => lonLatToMap(lon, lat);
const ask = (skill: Skill, seed: number): AskStep => ({ kind: 'ask', skill, seed });

const SETUP = makeSetup(new Rng(5), 47);

/** Free systems with given central pressures and no fronts. */
function open(list: { id: string; kind: 'L' | 'H'; at: Vec2; p: number; sigma: number }[]): Scene {
  const systems: PressureSystem[] = list.map((s) => ({ id: s.id, kind: s.kind, x: s.at[0], y: s.at[1], depth: Math.abs(s.p - 1013), sigma: s.sigma }));
  return { systems: tuneDepths(systems, list.map((s) => s.p), [], pressureAt), fronts: [], troughs: [], setup: SETUP };
}

export function windAtPoint(p: Vec2, sc: Scene): { kt: number; from: number } {
  const w = windAt(p[0], p[1], sc.systems, sc.troughs, isLandFast(p[0], p[1]));
  return { kt: msToKt(speed(w)), from: trueBearing(directionFromDeg(w), p[0], p[1]) };
}

const iceland = at(-19, 64.5);
const ship = at(-22, 52);
const lab = open([
  { id: 'L1', kind: 'L', at: at(-8, 53), p: 988, sigma: 700 },
  { id: 'H1', kind: 'H', at: at(12, 44), p: 1030, sigma: 900 },
]);
const squeeze = open([
  { id: 'L1', kind: 'L', at: at(-24, 63), p: 974, sigma: 640 },
  { id: 'H1', kind: 'H', at: at(-8, 38), p: 1032, sigma: 850 },
]);
const northerly = open([
  { id: 'L1', kind: 'L', at: at(-30, 52), p: 984, sigma: 700 },
  { id: 'H1', kind: 'H', at: at(8, 42), p: 1026, sigma: 900 },
]);

/** A grown-up low that crosses a ship south-west of Ireland. */
const passing: World = {
  storm: { x: at(-27, 54.5)[0], y: at(-27, 54.5)[1], life: 0.47, rate: 0.003, bearing: 82, kmh: 42, shape: { scale: 1, vigor: 1.05, tilt: 0 } },
  fixed: [
    { id: 'H1', kind: 'H', x: at(-30, 36)[0], y: at(-30, 36)[1], target: 1027, depth: 14, sigma: 950 },
    { id: 'H2', kind: 'H', x: at(20, 48)[0], y: at(20, 48)[1], target: 1028, depth: 15, sigma: 1000 },
  ],
  setup: SETUP,
};
export const PASSING_SHIP = at(-13, 48.6);

const lifeCentre = at(-12, 52);
export function lifeScene(life: number): Scene {
  const c = cycloneAt(lifeCentre, life, { scale: 1, vigor: 1, tilt: 0 });
  const troughs = troughsFor(c.fronts);
  const systems: PressureSystem[] = [
    { id: 'L1', kind: 'L', x: lifeCentre[0], y: lifeCentre[1], depth: 1013 - c.target, sigma: c.sigma, minor: c.flat },
    { id: 'H1', kind: 'H', x: lifeCentre[0] - 300, y: lifeCentre[1] + 1500, depth: 11, sigma: 1000 },
    { id: 'H2', kind: 'H', x: lifeCentre[0] + 700, y: lifeCentre[1] - 1750, depth: 13, sigma: 1000 },
  ];
  return { systems: tuneDepths(systems, [c.target, 1023, 1025], troughs, pressureAt), fronts: c.fronts, troughs, setup: SETUP };
}

const wxAt = (s: TaskState) => (s.tap ? weatherAt(s.tap, s.scene.fronts, s.scene.setup, 'phak', !isLandFast(s.tap[0], s.tap[1])) : null);
const mature = lifeScene(0.55);
const aroundLow: Vec2[] = [
  [lifeCentre[0] - 1000, lifeCentre[1] - 1250],
  [lifeCentre[0] + 1250, lifeCentre[1] + 450],
];
const first = (id: string, sc: Scene): Vec2 => {
  const s = sc.systems.find((x) => x.id === id)!;
  return [s.x, s.y];
};

export const COURSE: Lesson[] = [
  {
    id: 'pressure',
    steps: [
      { kind: 'task', id: 'move', scene: () => lab, drag: ['L1'], ring: { at: iceland, km: 260 }, view: [iceland, first('L1', lab), first('H1', lab)], goal: ({ scene }) => Math.hypot(first('L1', scene)[0] - iceland[0], first('L1', scene)[1] - iceland[1]) < 260 },
      { kind: 'task', id: 'tilt', scene: () => lab, tilt: true, view: [iceland, first('L1', lab), first('H1', lab)], goal: ({ tilt }) => tilt },
      { kind: 'task', id: 'squeeze', scene: () => squeeze, drag: ['L1', 'H1'], ship, gauge: 'force', view: [first('L1', squeeze), first('H1', squeeze), ship], goal: ({ scene }) => beaufort(windAtPoint(ship, scene).kt) >= 8 },
      ask('pressure', 3),
      ask('gradient', 5),
    ],
  },
  {
    id: 'wind',
    steps: [
      { kind: 'task', id: 'north', scene: () => northerly, drag: ['L1'], ship, gauge: 'from', view: [first('L1', northerly), ship, at(2, 50), at(-20, 62)], goal: ({ scene }) => { const w = windAtPoint(ship, scene); return angleDiff(w.from, 0) < 16 && w.kt > 12; } },
      ask('wind', 4),
      ask('wind', 9),
      ask('ballot', 2),
      ask('ballot', 7),
    ],
  },
  { id: 'stations', steps: [ask('station', 1), ask('station', 2), ask('station', 6), ask('station', 11), ask('cloud', 3)] },
  {
    id: 'fronts',
    steps: [
      { kind: 'task', id: 'pass', scene: (h) => sceneAt(passing, h), slider: { min: 0, max: 48, step: 1, start: 0, unit: 'hours' }, ship: PASSING_SHIP, gauge: 'barograph', view: [at(-27, 54.5), at(0, 56), PASSING_SHIP, at(-15, 42)], minKm: 2400, goal: ({ scene }) => { const c = scene.fronts.find((f) => f.id === 'cold'); return !!c && frontDistance(PASSING_SHIP, c).dist < 55; } },
      ask('front', 2),
      ask('motion', 3),
      ask('passage', 4),
      ask('draw', 2),
    ],
  },
  {
    id: 'cyclone',
    steps: [
      { kind: 'task', id: 'deepest', scene: lifeScene, slider: { min: 0, max: 1, step: 0.01, start: 0, unit: 'life' }, gauge: 'depth', view: aroundLow, minKm: 2600, goal: ({ slider }) => Math.abs(slider - 0.75) < 0.05 },
      ask('stage', 4),
      ask('stage', 8),
      ask('stage', 13),
      ask('draw', 5),
    ],
  },
  {
    id: 'weather',
    steps: [
      { kind: 'task', id: 'rain', scene: () => mature, tap: true, view: aroundLow, minKm: 2600, goal: (s) => wxAt(s)?.precip === 'rain' },
      { kind: 'task', id: 'thunder', scene: () => mature, tap: true, view: aroundLow, minKm: 2600, goal: (s) => wxAt(s)?.precip === 'thunder' },
      ask('weather', 2),
      ask('weather', 6),
      ask('passage', 9),
    ],
  },
];
