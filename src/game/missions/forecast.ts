/** Tomorrow's weather in three towns: move the low and its fronts in your head, then commit. */
import { insideMap, lonLatToMap, trueBearing, vectorForBearing, type Vec2 } from '../../sim/geo';
import { directionFromDeg, speed, windAt } from '../../sim/wind';
import { msToKt } from '../../sim/units';
import { weatherAt, type PointWeather } from '../../sim/weather';
import type { Scene } from '../../sim/observe';
import { hashSeed, Rng } from '../../sim/rng';
import { makeWorld, sceneCache, stormCentre, type World } from '../world';
import { DIRS8, dir8, type Dir8 } from '../dirs';
import { TOWNS, type Place } from '../places';

export const FORECAST_H = 24;
export const SKIES = ['sun', 'cloud', 'rain', 'storm'] as const;
export type SkyPick = (typeof SKIES)[number];
export const TRENDS = ['colder', 'same', 'warmer'] as const;
export type Trend = (typeof TRENDS)[number];
export const PTS = { sky: 40, wind: 30, temp: 30 } as const;

export interface TownForecast {
  sky: SkyPick;
  wind: Dir8;
  temp: Trend;
}

export interface TownTruth extends TownForecast {
  town: Place;
  at: Vec2;
  now: PointWeather;
  then: PointWeather;
  windKt: number;
  windFrom: number;
  change: number;
}

export interface ForecastMission {
  id: 'forecast';
  seed: number;
  world: World;
  scene: (h: number) => Scene;
  towns: TownTruth[];
}

export const skyOf = (w: PointWeather): SkyPick => (w.precip === 'showers' || w.precip === 'thunder' ? 'storm' : w.precip !== 'none' ? 'rain' : w.sky === 'overcast' ? 'cloud' : 'sun');

export function townTruth(town: Place, scene: (h: number) => Scene): TownTruth {
  const at = lonLatToMap(town.lon, town.lat);
  const s0 = scene(0);
  const s1 = scene(FORECAST_H);
  const now = weatherAt(at, s0.fronts, s0.setup);
  const then = weatherAt(at, s1.fronts, s1.setup);
  const w = windAt(at[0], at[1], s1.systems, s1.troughs, true);
  const windFrom = trueBearing(directionFromDeg(w), at[0], at[1]);
  const change = then.tempC - now.tempC;
  return { town, at, now, then, windKt: msToKt(speed(w)), windFrom, change, sky: skyOf(then), wind: dir8(windFrom), temp: change > 2 ? 'warmer' : change < -2 ? 'colder' : 'same' };
}

export function scoreTown(g: TownForecast, t: TownForecast): { sky: number; wind: number; temp: number; total: number } {
  const di = Math.abs(DIRS8.indexOf(g.wind) - DIRS8.indexOf(t.wind));
  const steps = Math.min(di, 8 - di);
  const sky = g.sky === t.sky ? PTS.sky : 0;
  const wind = steps === 0 ? PTS.wind : steps === 1 ? PTS.wind / 2 : 0;
  const temp = g.temp === t.temp ? PTS.temp : 0;
  return { sky, wind, temp, total: sky + wind + temp };
}

export function makeForecast(seed: number): ForecastMission {
  for (let i = 0; i < 400; i++) {
    const rng = new Rng(hashSeed('forecast', seed, i));
    // aim at a town, so that tomorrow's fronts end up over land with people under them
    const target = rng.pick(TOWNS);
    const [tx, ty] = lonLatToMap(target.lon, target.lat);
    const bearing = rng.range(65, 105);
    const kmh = rng.range(28, 46);
    const back = vectorForBearing(tx, ty, bearing + 180, kmh * FORECAST_H);
    const centre: Vec2 = [tx + rng.range(-350, 150) + back[0], ty + rng.range(250, 800) + back[1]];
    if (!insideMap(centre[0], centre[1], 350)) continue;
    const world = makeWorld(rng, { centre, life: [0.42, 0.6], bearing: [bearing, bearing], kmh: [kmh, kmh], vigor: [0.8, 1.15], clean: true });
    const scene = sceneCache(world);
    const c1 = stormCentre(world.storm, FORECAST_H);
    const near = TOWNS.map((t) => townTruth(t, scene)).filter((t) => {
      if (!insideMap(t.at[0], t.at[1], 200) || Math.hypot(t.at[0] - c1[0], t.at[1] - c1[1]) > 1350 || t.windKt < 6) return false;
      // no knife-edge answers: two hours earlier or later must bring the same weather
      return [-2, 2].every((d) => skyOf(weatherAt(t.at, scene(FORECAST_H + d).fronts, world.setup)) === t.sky) && Math.abs(Math.abs(t.change) - 2) > 0.5;
    });
    const picks: TownTruth[] = [];
    const twins = rng.chance(0.45); // sometimes two towns share the same weather
    for (const t of rng.shuffle(near)) {
      if (picks.length === 3) break;
      if (picks.filter((q) => q.sky === t.sky).length > (twins ? 1 : 0) || picks.some((q) => Math.hypot(q.at[0] - t.at[0], q.at[1] - t.at[1]) < 260)) continue;
      picks.push(t);
    }
    if (picks.length === 3 && new Set(picks.map((q) => q.sky)).size > 1 && picks.some((t) => skyOf(t.now) !== t.sky)) return { id: 'forecast', seed, world, scene, towns: picks.sort((a, b) => a.at[0] - b.at[0]) };
  }
  throw new Error(`no forecast for seed ${seed}`);
}
