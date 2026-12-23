/** Flight planning: find the gap between the thunderstorms, and a level without ice or cloud trouble. */
import { insideMap, lonLatToMap, mapToLonLat, type Vec2 } from '../../sim/geo';
import { cycloneAt } from '../../sim/cyclone';
import { pointAt, polylineLength } from '../../sim/fronts';
import { icingBand, type IcingBand } from '../../sim/hazards';
import type { CloudBaseMethod } from '../../sim/cloudBase';
import { layerAt, tempAloft, weatherAt, type CbCell, type PointWeather } from '../../sim/weather';
import type { Scene } from '../../sim/observe';
import { hashSeed, Rng } from '../../sim/rng';
import { makeSetup, makeWorld, sceneAt, type World } from '../world';
import { AIRPORTS, type Place } from '../places';
import { routeLength, sampleRoute } from './route';

export type FlightRules = 'vfr' | 'ifr';
export const ALT_STEP = 500;
export const FLIGHT_MAX = 1000;
/** SERA.5001: 5 km flight visibility below 10,000 ft AMSL, 8 km at and above; 1,000 ft vertically from cloud. */
export const VFR_VIS_KM = 5;
export const VFR_VIS_HIGH_KM = 8;
export const VFR_HIGH_FT = 10000;
export const VFR_CLOUD_FT = 1000;

export interface FlightMission {
  id: 'flight';
  seed: number;
  from: Place;
  to: Place;
  a: Vec2;
  b: Vec2;
  rules: FlightRules;
  /** the aircraft cannot climb higher than this, ft */
  ceiling: number;
  /** minimum safe altitude over the terrain on this route, ft */
  floor: number;
  world: World;
  scene: Scene;
  cells: CbCell[];
  par: number;
  best: { route: Vec2[]; alt: number };
}

/** The highest cloud top hides the ground below it; above all cloud the view is clear. */
export function flightVisKm(w: PointWeather, ft: number): number {
  const top = w.clouds.reduce((m, c) => Math.max(m, c.top), 0);
  return ft > top ? Math.max(10, w.visKm) : w.visKm;
}

export interface ProfilePoint {
  km: number;
  at: Vec2;
  w: PointWeather;
}

/** The weather along a route; the altitude and rules are applied to it afterwards. */
export function flightProfile(m: Pick<FlightMission, 'scene'>, route: Vec2[], method: CloudBaseMethod = 'phak', step = 10): ProfilePoint[] {
  return sampleRoute(route, step).map(({ at, km }) => ({ km, at, w: weatherAt(at, m.scene.fronts, m.scene.setup, method) }));
}

export interface FlightSample extends ProfilePoint {
  tAlt: number;
  inCloud: number;
  icing: IcingBand;
  vfrBust: boolean;
  tcu: boolean;
}

export interface FlightResult {
  samples: FlightSample[];
  km: number;
  cbKm: number | null;
  iceKm: number;
  vfrKm: number;
  tcuKm: number;
  lost: { ice: number; vfr: number; tcu: number; extra: number };
  score: number;
}

const COVER = { few: 0.15, sct: 0.4, bkn: 0.75, ovc: 1 } as const;

export function flyFlight(profile: ProfilePoint[], alt: number, rules: FlightRules, directKm: number): FlightResult {
  const samples: FlightSample[] = profile.map((p) => {
    const tAlt = tempAloft(p.w.tempC, alt);
    const layer = layerAt(p.w, alt);
    const inCloud = layer ? COVER[layer.cover] : 0;
    const near = p.w.clouds.some((c) => alt > c.base - VFR_CLOUD_FT && alt < c.top + VFR_CLOUD_FT && c.cover !== 'few');
    const need = alt >= VFR_HIGH_FT ? VFR_VIS_HIGH_KM : VFR_VIS_KM;
    return { ...p, tAlt, inCloud, icing: inCloud > 0 ? icingBand(tAlt, true) : 'none', vfrBust: rules === 'vfr' && (near || flightVisKm(p.w, alt) < need), tcu: layer?.type === 'TCu' };
  });
  let [iceKm, peakKm, vfrKm, tcuKm] = [0, 0, 0, 0];
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const seg = s.km - samples[i - 1].km;
    if (s.icing !== 'none') iceKm += seg * s.inCloud;
    if (s.icing === 'peak') peakKm += seg * s.inCloud;
    if (s.vfrBust) vfrKm += seg;
    if (s.tcu) tcuKm += seg * s.inCloud;
  }
  const km = samples[samples.length - 1].km;
  const cb = samples.find((s) => s.w.cb);
  const lost = {
    ice: Math.min(500, Math.round(2 * iceKm + 2 * peakKm)),
    vfr: Math.min(700, Math.round(3 * vfrKm)),
    tcu: Math.min(300, Math.round(3 * tcuKm)),
    extra: Math.round(Math.max(0, km - directKm)),
  };
  const total = lost.ice + lost.vfr + lost.tcu + lost.extra;
  return { samples, km, cbKm: cb ? cb.km : null, iceKm, vfrKm, tcuKm, lost, score: cb ? 0 : Math.max(0, FLIGHT_MAX - total) };
}

export function solveFlight(m: Pick<FlightMission, 'scene' | 'a' | 'b' | 'rules' | 'cells' | 'ceiling' | 'floor'>): { par: number; best: { route: Vec2[]; alt: number } } {
  const direct = routeLength([m.a, m.b]);
  const cold = m.scene.fronts.find((f) => f.id === 'cold')!;
  const len = polylineLength(cold.points);
  const routes: Vec2[][] = [[m.a, m.b]];
  for (let s = 15; s < len; s += 28) {
    const p = pointAt(cold.points, s).at;
    if (Math.min(...m.cells.map((c) => Math.hypot(c.x - p[0], c.y - p[1]) - c.r)) > 10 && routeLength([m.a, p, m.b]) < direct * 1.6) routes.push([m.a, p, m.b]);
  }
  let par = -1;
  let best = { route: routes[0], alt: 6000 };
  for (const route of routes) {
    const prof = flightProfile(m, route, 'phak', 14);
    if (prof.some((p) => p.w.cb)) continue;
    for (let alt = m.floor; alt <= m.ceiling; alt += ALT_STEP) {
      const { score } = flyFlight(prof, alt, m.rules, direct);
      if (score > par) {
        par = score;
        best = { route, alt };
      }
    }
  }
  if (par >= 0) par = flyFlight(flightProfile(m, best.route), best.alt, m.rules, direct).score;
  return { par, best };
}

export function makeFlight(seed: number): FlightMission {
  let fallback: FlightMission | null = null;
  for (let i = 0; i < 120; i++) {
    const rng = new Rng(hashSeed('flight', seed, i));
    const from = rng.pick(AIRPORTS);
    const to = rng.pick(AIRPORTS);
    const a = lonLatToMap(from.lon, from.lat);
    const b = lonLatToMap(to.lon, to.lat);
    const direct = routeLength([a, b]);
    if (direct < 480 || direct > 1150) continue;
    const f = rng.range(0.38, 0.62);
    const mid: Vec2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    // place the low so that its cold front runs through that point
    const life = rng.range(0.45, 0.68);
    const shape = { scale: rng.range(0.7, 0.95), vigor: rng.range(0.7, 1.1), tilt: rng.range(-25, 25) };
    const along = rng.range(0.35, 0.6);
    let centre: Vec2 = mid;
    for (let k = 0; k < 3; k++) {
      const cold = cycloneAt(centre, life, shape).fronts.find((x) => x.id === 'cold')!;
      const q = pointAt(cold.points, polylineLength(cold.points) * along).at;
      centre = [centre[0] + mid[0] - q[0], centre[1] + mid[1] - q[1]];
    }
    if (!insideMap(centre[0], centre[1], 200)) continue;
    const world = makeWorld(rng, { centre, life: [life, life], clean: true });
    world.storm.shape = shape;
    world.setup = makeSetup(rng, mapToLonLat(mid[0], mid[1])[1]);
    world.setup.sst = undefined;
    const base = sceneAt(world);
    const cold = base.fronts.find((x) => x.id === 'cold')!;
    const len = polylineLength(cold.points);
    const { at: hit, tangent } = pointAt(cold.points, len * along);
    const dir: Vec2 = [(b[0] - a[0]) / direct, (b[1] - a[1]) / direct];
    if (Math.abs(dir[0] * -tangent[1] + dir[1] * tangent[0]) < 0.6) continue; // flying along the front is no puzzle
    // one cell sits on the straight line; its neighbours leave gaps of different widths
    const cells: CbCell[] = [{ x: hit[0], y: hit[1], r: rng.range(34, 48) }];
    for (const sgn of [-1, 1]) {
      let s = len * along;
      let prev = cells[0].r;
      for (let k = 0; k < 4; k++) {
        const r = rng.range(26, 46);
        s += sgn * (prev + r + rng.range(26, 95));
        if (s < 150 || s > len - 20) break;
        const p = pointAt(cold.points, s).at;
        cells.push({ x: p[0] + rng.range(-12, 12), y: p[1] + rng.range(-12, 12), r });
        prev = r;
      }
    }
    if (cells.length < 3) continue;
    const hundred = (lo: number, hi: number) => Math.round(rng.range(lo, hi) / 500) * 500;
    world.setup = { ...world.setup, cbCells: cells, tops: { st: hundred(3500, 7000), tcu: hundred(7500, 12500), cu: hundred(4500, 8500) } };
    const scene: Scene = { ...base, setup: world.setup };
    const rules: FlightRules = rng.chance(0.5) ? 'vfr' : 'ifr';
    const ceiling = rng.pick([7000, 8000, 9000, 10000, 12000]);
    const floor = rng.pick([2500, 3000, 4000, 5000]);
    const part = { scene, a, b, rules, cells, ceiling, floor };
    const { par, best } = solveFlight(part);
    const m: FlightMission = { id: 'flight', seed, from, to, world, ...part, par, best };
    if (par >= 600) return m;
    if (par > 0 && (!fallback || par > fallback.par)) fallback = m;
  }
  if (!fallback) throw new Error(`no flight for seed ${seed}`);
  return fallback;
}
