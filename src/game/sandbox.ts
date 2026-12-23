/** The sandbox chart as plain data, small enough to travel in a link. */
import { clampToMap, vectorForBearing, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem } from '../sim/pressureField';
import { cycloneAt, troughsFor, tuneDepths } from '../sim/cyclone';
import type { Front } from '../sim/fronts';
import { weatherAt, type PointWeather } from '../sim/weather';
import type { Scene } from '../sim/observe';
import { makeSetup } from './world';
import { Rng } from '../sim/rng';

export interface Item {
  id: string;
  kind: 'L' | 'H';
  x: number;
  y: number;
  /** central pressure, hPa */
  p: number;
  sigma: number;
  /** 0..1 when the low carries fronts */
  life: number | null;
}

export const MAX_ITEMS = 7;
export const DRIFT = { bearing: 78, kmh: 38, life: 0.006 };
export const SETUP = makeSetup(new Rng(5), 47);

export const START: Item[] = [
  { id: 'a', kind: 'L', x: -1050, y: 520, p: 978, sigma: 700, life: 0.55 },
  { id: 'b', kind: 'H', x: 650, y: -420, p: 1031, sigma: 900, life: null },
];

/** Where a system is after `hours`: lows drift, highs stay. */
export function drifted(i: Item, hours: number): Item {
  if (i.kind === 'H' || !hours) return i;
  const v = vectorForBearing(i.x, i.y, DRIFT.bearing, DRIFT.kmh * hours);
  return { ...i, x: i.x + v[0], y: i.y + v[1], life: i.life === null ? null : Math.min(1, i.life + DRIFT.life * hours) };
}

const frontsOf = (i: Item): Front[] =>
  i.life === null ? [] : cycloneAt([i.x, i.y], i.life, { scale: Math.max(0.5, Math.min(1.35, i.sigma / 720)), vigor: 1, tilt: 0 }).fronts.map((f) => ({ ...f, id: `${f.id}-${i.id}` }));

export interface SandboxScene extends Scene {
  weather: (p: Vec2, sea: boolean) => PointWeather;
}

export function sandboxScene(items: Item[], hours = 0): SandboxScene {
  const now = items.map((i) => drifted(i, hours));
  const groups = now.map((i) => ({ i, fronts: frontsOf(i) }));
  const fronts = groups.flatMap((g) => g.fronts);
  const troughs = troughsFor(fronts);
  const systems: PressureSystem[] = now.map((i) => ({ id: i.id, kind: i.kind, x: i.x, y: i.y, depth: Math.max(1, Math.abs(i.p - 1013)), sigma: i.sigma }));
  const live = groups.filter((g) => g.fronts.length);
  return {
    systems: tuneDepths(systems, now.map((i) => i.p), troughs, pressureAt),
    fronts,
    troughs,
    setup: SETUP,
    // each point belongs to the nearest low that has fronts
    weather: (p, sea) => {
      const g = live.reduce<(typeof live)[number] | null>((a, b) => (!a || Math.hypot(b.i.x - p[0], b.i.y - p[1]) < Math.hypot(a.i.x - p[0], a.i.y - p[1]) ? b : a), null);
      return weatherAt(p, g?.fronts ?? [], SETUP, 'phak', sea);
    },
  };
}

export const encode = (items: Item[]) => items.map((i) => [i.kind, Math.round(i.x), Math.round(i.y), Math.round(i.p), Math.round(i.sigma), i.life === null ? 'x' : Math.round(i.life * 100)].join(',')).join(';');

const within = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;

/** Reads a shared chart; anything out of range makes the whole link invalid. */
export function decode(text: string | undefined): Item[] | null {
  if (!text) return null;
  const items: Item[] = [];
  for (const part of text.split(';').slice(0, MAX_ITEMS)) {
    const [kind, x, y, p, s, life] = part.split(',');
    const n = [x, y, p, s].map(Number);
    if ((kind !== 'L' && kind !== 'H') || !within(n[2], 930, 1060) || !within(n[3], 200, 1500) || !Number.isFinite(n[0]) || !Number.isFinite(n[1])) return null;
    if (life !== 'x' && !within(Number(life), 0, 100)) return null;
    const [cx, cy] = clampToMap(n[0], n[1], 100);
    items.push({ id: String.fromCharCode(97 + items.length), kind, x: cx, y: cy, p: n[2], sigma: n[3], life: kind === 'H' || life === 'x' ? null : Number(life) / 100 });
  }
  return items.length ? items : null;
}
