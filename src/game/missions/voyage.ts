/** Passage planning: when to sail and which way round, while a gale crosses the route. */
import { insideMap, lonLatToMap, mapToLonLat, vectorForBearing, type Vec2 } from '../../sim/geo';
import { speed, windAt } from '../../sim/wind';
import { beaufort, msToKt } from '../../sim/units';
import { weatherAt, type PointWeather } from '../../sim/weather';
import type { Scene } from '../../sim/observe';
import { hashSeed, Rng } from '../../sim/rng';
import { makeSetup, makeWorld, sceneCache, type World } from '../world';
import { PASSAGES, PORTS, type Place } from '../places';
import { landOnRoute, routeLength, sampleRoute } from './route';

export const SHIP_KT = 13;
export const SHIP_KMH = SHIP_KT * 1.852;
export const DEPART_MAX_H = 48;
export const DEPART_STEP_H = 3;
export const VOYAGE_MAX = 1000;

/** Points lost per hour (or per event). */
export const COST = { gale: 90, near: 22, fog: 14, squall: 60, wait: 6, extra: 9 } as const;

export interface VoyageMission {
  id: 'voyage';
  seed: number;
  from: Place;
  to: Place;
  /** first plan: harbour to harbour, clear of land */
  base: Vec2[];
  world: World;
  scene: (h: number) => Scene;
  /** score of the best plan the solver found, and that plan */
  par: number;
  best: { route: Vec2[]; depart: number };
}

export interface VoyageSample {
  h: number;
  km: number;
  at: Vec2;
  windKt: number;
  force: number;
  w: PointWeather;
}

export interface VoyageResult {
  samples: VoyageSample[];
  km: number;
  hours: number;
  maxKt: number;
  maxAt: number;
  galeH: number;
  nearH: number;
  fogH: number;
  squalls: number;
  lost: { gale: number; near: number; fog: number; squall: number; wait: number; extra: number };
  score: number;
}

export function sailVoyage(m: Pick<VoyageMission, 'scene' | 'base'>, route: Vec2[], depart: number, stepH = 0.5): VoyageResult {
  const samples: VoyageSample[] = sampleRoute(route, SHIP_KMH * stepH).map(({ at, km }) => {
    const h = depart + km / SHIP_KMH;
    const sc = m.scene(h);
    const windKt = msToKt(speed(windAt(at[0], at[1], sc.systems, sc.troughs, false)));
    return { h, km, at, windKt, force: beaufort(windKt), w: weatherAt(at, sc.fronts, sc.setup, 'phak', true) };
  });
  let [galeH, nearH, fogH, squalls] = [0, 0, 0, 0];
  let top = samples[0];
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const dt = s.h - samples[i - 1].h;
    if (s.force >= 8) galeH += dt;
    else if (s.force === 7) nearH += dt;
    if (s.w.seaFog) fogH += dt;
    if (s.w.zone === 'coldFront' && samples[i - 1].w.zone !== 'coldFront') squalls++;
    if (s.windKt > top.windKt) top = s;
  }
  const km = routeLength(route);
  const lost = {
    gale: Math.round(galeH * COST.gale),
    near: Math.round(nearH * COST.near),
    fog: Math.round(fogH * COST.fog),
    squall: squalls * COST.squall,
    wait: Math.round(depart * COST.wait),
    extra: Math.round((Math.max(0, km - routeLength(m.base)) / SHIP_KMH) * COST.extra),
  };
  const total = Object.values(lost).reduce((a, b) => a + b, 0);
  return { samples, km, hours: km / SHIP_KMH, maxKt: top.windKt, maxAt: top.h, galeH, nearH, fogH, squalls, lost, score: Math.max(0, VOYAGE_MAX - total) };
}

/** The first plan pushed sideways by `d` km in the middle, a natural "go round it" route. */
function bend(base: Vec2[], d: number): Vec2[] {
  if (d === 0) return base;
  const a = base[0];
  const b = base[base.length - 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n: Vec2 = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  const total = routeLength(base);
  const s = sampleRoute(base, 12);
  const pick = [0.25, 0.5, 0.75].map((f) => s.reduce((x, y) => (Math.abs(y.km - f * total) < Math.abs(x.km - f * total) ? y : x)));
  return [a, ...pick.map((p, i) => { const k = d * (i === 1 ? 1 : 0.72); return [p.at[0] + n[0] * k, p.at[1] + n[1] * k] as Vec2; }), b];
}

export function solveVoyage(m: Pick<VoyageMission, 'scene' | 'base'>): { par: number; best: { route: Vec2[]; depart: number } } {
  const routes = [0, -90, 90, -200, 200, -340, 340].map((d) => bend(m.base, d)).filter((r) => r.every((p) => insideMap(p[0], p[1], 60)) && !landOnRoute(r));
  let best = { route: m.base, depart: 0 };
  let par = -1;
  const tryPlan = (route: Vec2[], depart: number, step: number) => {
    const { score } = sailVoyage(m, route, depart, step);
    if (score > par) {
      par = score;
      best = { route, depart };
    }
  };
  for (const route of routes) for (let d = 0; d <= DEPART_MAX_H; d += 6) tryPlan(route, d, 1.5);
  const rough = best;
  par = -1;
  for (const d of [rough.depart - 3, rough.depart, rough.depart + 3]) if (d >= 0 && d <= DEPART_MAX_H) for (const r of new Set([rough.route, m.base])) tryPlan(r, d, 0.5);
  return { par, best };
}

export function makeVoyage(seed: number): VoyageMission {
  let fallback: VoyageMission | null = null;
  for (let i = 0; i < 60; i++) {
    const rng = new Rng(hashSeed('voyage', seed, i));
    const p = rng.pick(PASSAGES);
    const from0 = PORTS[p.from];
    const to0 = PORTS[p.to];
    const flip = rng.chance(0.5);
    const pts = [[from0.lon, from0.lat], ...(p.via ?? []), [to0.lon, to0.lat]].map(([lon, lat]) => lonLatToMap(lon, lat));
    const base = flip ? pts.slice().reverse() : pts;
    // the low passes on the poleward side of the route's middle some hours from now
    const s = sampleRoute(base, 20);
    const mid = s[Math.floor(s.length * rng.range(0.3, 0.7))].at;
    const when = rng.range(4, 20);
    const bearing = rng.range(62, 98);
    const kmh = rng.range(34, 52);
    const side = vectorForBearing(mid[0], mid[1], bearing - 90, rng.range(180, 620));
    const back = vectorForBearing(mid[0], mid[1], bearing + 180, kmh * when);
    const centre: Vec2 = [mid[0] + side[0] + back[0], mid[1] + side[1] + back[1]];
    if (!insideMap(centre[0], centre[1], 150)) continue;
    const world = makeWorld(rng, { centre, life: [0.36, 0.56], vigor: [1, 1.4], bearing: [bearing, bearing], kmh: [kmh, kmh], clean: true });
    world.setup = makeSetup(rng, mapToLonLat(mid[0], mid[1])[1]);
    const scene = sceneCache(world);
    const naive = sailVoyage({ scene, base }, base, 0, 1.5).score;
    if (naive > 640) continue;
    const { par, best } = solveVoyage({ scene, base });
    const m: VoyageMission = { id: 'voyage', seed, from: flip ? to0 : from0, to: flip ? from0 : to0, base, world, scene, par, best };
    if (par >= 660 && par - naive >= 220) return m;
    if (!fallback || par > fallback.par) fallback = m;
  }
  if (!fallback) throw new Error(`no voyage for seed ${seed}`);
  return fallback;
}
