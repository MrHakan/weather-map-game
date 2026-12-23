/**
 * Builds whole weather situations from a seed: one travelling low with its fronts, the highs
 * around it, a few small bumps, and the air masses. `sceneAt` gives the chart at any hour.
 */
import { MAP_H, MAP_W, lonLatToMap, vectorForBearing, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem } from '../sim/pressureField';
import { cycloneAt, troughsFor, tuneDepths, type CycloneShape } from '../sim/cyclone';
import type { WeatherSetup } from '../sim/weather';
import type { Scene } from '../sim/observe';
import { Rng } from '../sim/rng';

export interface Storm {
  /** centre at hour 0, map km */
  x: number;
  y: number;
  /** life at hour 0, 0..1 (see sim/cyclone) */
  life: number;
  /** life gained per hour */
  rate: number;
  /** true bearing and speed of the centre */
  bearing: number;
  kmh: number;
  shape: CycloneShape;
}

interface Fixed extends PressureSystem {
  target: number;
}

export interface World {
  storm: Storm;
  fixed: Fixed[];
  setup: WeatherSetup;
}

export interface WorldOptions {
  /** where the low is at hour 0 (map km); default: a random spot over the Atlantic or Europe */
  centre?: Vec2;
  life?: [number, number];
  vigor?: [number, number];
  scale?: [number, number];
  kmh?: [number, number];
  bearing?: [number, number];
  tilt?: [number, number];
  rate?: number;
  /** leave out the small bumps (cleaner isobars for the first lessons) */
  clean?: boolean;
}

const inMap = (x: number, y: number, m: number) => Math.abs(x) < MAP_W / 2 - m && Math.abs(y) < MAP_H / 2 - m;

export function makeSetup(rng: Rng, lat: number): WeatherSetup {
  // the farther north, the colder both air masses; the contrast across the front stays 6 to 9 °C
  const coldT = Math.round(rng.range(5, 9) - (lat - 45) * 0.35);
  const contrast = rng.range(6, 9);
  const warmT = Math.round(coldT + contrast);
  return {
    cold: { t: coldT, td: coldT - Math.round(rng.range(5, 8)) },
    warm: { t: warmT, td: warmT - 1.5 },
    refLat: lat,
    latGradient: -0.45,
    // a little cooler than the warm air's dew point, so the warm sector can bring sea fog
    sst: (la) => warmT - 2.2 - 0.6 * (la - lat),
  };
}

export function makeWorld(rng: Rng, o: WorldOptions = {}): World {
  let centre = o.centre;
  if (!centre) centre = lonLatToMap(rng.range(-28, 12), rng.range(48, 60));
  const shape: CycloneShape = {
    scale: rng.range(...(o.scale ?? [0.8, 1.1])),
    vigor: rng.range(...(o.vigor ?? [0.75, 1.25])),
    tilt: rng.range(...(o.tilt ?? [-18, 18])),
  };
  const storm: Storm = {
    x: centre[0],
    y: centre[1],
    life: rng.range(...(o.life ?? [0.45, 0.75])),
    rate: o.rate ?? 0.006,
    bearing: rng.range(...(o.bearing ?? [60, 95])),
    kmh: rng.range(...(o.kmh ?? [30, 50])),
    shape,
  };

  const fixed: Fixed[] = [];
  const high = (id: string, at: Vec2, target: number) =>
    fixed.push({ id, kind: 'H', x: at[0], y: at[1], target, depth: target - 1013, sigma: rng.range(800, 1100), stretch: rng.range(1, 1.7), angle: rng.range(-0.5, 0.5) });
  const around = (deg: number, km: number): Vec2 => [centre[0] + Math.sin((deg * Math.PI) / 180) * km, centre[1] + Math.cos((deg * Math.PI) / 180) * km];
  high('H1', around(rng.range(185, 225), rng.range(1750, 2200)), Math.round(rng.range(1022, 1034)));
  high('H2', around(rng.range(70, 125), rng.range(1900, 2500)), Math.round(rng.range(1020, 1036)));
  // a second, quieter low far from the first keeps the chart from being empty at the other end
  const far = around(rng.range(-60, 40), rng.range(2300, 2900));
  if (rng.chance(0.6) && inMap(far[0], far[1], 300)) {
    const target = Math.round(rng.range(996, 1006));
    fixed.push({ id: 'L2', kind: 'L', x: far[0], y: far[1], target, depth: 1013 - target, sigma: rng.range(420, 620), stretch: rng.range(1, 1.6), angle: rng.range(-0.6, 0.6) });
  }
  if (!o.clean) {
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, 360);
      const at = around(a, rng.range(900, 2600));
      fixed.push({ id: `m${i}`, kind: rng.chance(0.5) ? 'L' : 'H', x: at[0], y: at[1], target: 0, depth: rng.range(1, 2.6), sigma: rng.range(260, 420), minor: true });
    }
  }
  return { storm, fixed, setup: makeSetup(rng, 47) };
}

export function stormCentre(s: Storm, hours: number): Vec2 {
  const v = vectorForBearing(s.x, s.y, s.bearing, s.kmh * hours);
  return [s.x + v[0], s.y + v[1]];
}

export function sceneAt(w: World, hours = 0): Scene {
  const centre = stormCentre(w.storm, hours);
  const life = Math.max(0, Math.min(1, w.storm.life + w.storm.rate * hours));
  const c = cycloneAt(centre, life, w.storm.shape);
  const troughs = troughsFor(c.fronts);
  const systems: PressureSystem[] = [{ id: 'L1', kind: 'L', x: centre[0], y: centre[1], depth: Math.max(0.5, 1013 - c.target), sigma: c.sigma, minor: c.flat }, ...w.fixed];
  return { systems: tuneDepths(systems, [c.target, ...w.fixed.map((f) => f.target)], troughs, pressureAt), fronts: c.fronts, troughs, setup: w.setup };
}

/** Scenes for hours 0, 1, 2 ... computed once: the voyage solver asks for them thousands of times. */
export function sceneCache(w: World): (hours: number) => Scene {
  const cache = new Map<number, Scene>();
  return (h) => {
    const k = Math.round(h);
    let s = cache.get(k);
    if (!s) cache.set(k, (s = sceneAt(w, k)));
    return s;
  };
}
