/**
 * Chapter 4: one planning task per role. Pure data and scoring so it can be unit-tested.
 * Pilot: route + altitude through a cold front (cross-section). Mariner: route + departure
 * time while a gale sweeps the Bay of Biscay. Curious: tomorrow's weather in three towns.
 */
import { lonLatToMap, trueBearing, vectorForBearing, type Vec2 } from '../sim/geo';
import type { PressureSystem } from '../sim/pressureField';
import type { Front, FrontType } from '../sim/fronts';
import { directionFromDeg, speed, windAt } from '../sim/wind';
import { msToKt } from '../sim/units';
import { icingBand } from '../sim/hazards';
import { isLandAt } from '../sim/land';
import type { CloudBaseMethod } from '../sim/cloudBase';
import { layerAt, tempAloft, weatherAt, type CbCell, type PointWeather, type Precip, type Sky, type WeatherSetup } from '../sim/weather';
import { troughsFor, tuneDepths, type Scenario } from './scenarios';

// ---------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------

export interface Place {
  id: string;
  lon: number;
  lat: number;
}

export const mapOf = (p: Place): Vec2 => lonLatToMap(p.lon, p.lat);

interface SysDef {
  id: string;
  kind: 'L' | 'H';
  lon: number;
  lat: number;
  target: number;
  sigma: number;
  /** moves with the frontal system */
  moves?: boolean;
}

interface FrontDef {
  id: string;
  type: FrontType;
  side: 1 | -1;
  /** lon/lat points */
  pts: [number, number][];
}

export interface MovingScenario {
  base: Scenario;
  moving: Set<string>;
  /** km per hour, map axes (x east, y north) */
  velocity: Vec2;
  /** chart values at t = 0 for the central pressures */
  targets: number[];
}

/** `track`: true bearing and speed of the low (km/h). */
export function buildMoving(systems: SysDef[], fronts: FrontDef[], track: { bearing: number; kmh: number }): MovingScenario {
  const sys: PressureSystem[] = systems.map((s) => {
    const [x, y] = lonLatToMap(s.lon, s.lat);
    return { id: s.id, kind: s.kind, x, y, depth: Math.abs(s.target - 1013), sigma: s.sigma };
  });
  const fr: Front[] = fronts.map((f) => ({ id: f.id, type: f.type, side: f.side, points: f.pts.map(([lon, lat]) => lonLatToMap(lon, lat)) }));
  const troughs = troughsFor(fr);
  const targets = systems.map((s) => s.target);
  const lead = sys[systems.findIndex((s) => s.moves)] ?? sys[0];
  const velocity = vectorForBearing(lead.x, lead.y, track.bearing, track.kmh);
  return {
    base: { systems: tuneDepths(sys, targets, troughs), fronts: fr, troughs },
    moving: new Set(systems.filter((s) => s.moves).map((s) => s.id)),
    velocity,
    targets,
  };
}

/** The chart `hours` after t = 0: the low and its fronts move, the highs stay. */
export function scenarioAt(ms: MovingScenario, hours: number): Scenario {
  if (hours === 0) return ms.base;
  const dx = ms.velocity[0] * hours;
  const dy = ms.velocity[1] * hours;
  const systems = ms.base.systems.map((s) => (ms.moving.has(s.id) ? { ...s, x: s.x + dx, y: s.y + dy } : s));
  const fronts = ms.base.fronts.map((f) => ({ ...f, points: f.points.map(([x, y]) => [x + dx, y + dy] as Vec2) }));
  return { systems, fronts, troughs: troughsFor(fronts) };
}

export function routeLength(pts: Vec2[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return d;
}

/** Points every `step` km along a polyline, with the distance flown so far. */
export function sampleRoute(pts: Vec2[], step: number): { at: Vec2; km: number }[] {
  const out: { at: Vec2; km: number }[] = [];
  let km = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      out.push({ at: [ax + (bx - ax) * t, ay + (by - ay) * t], km: km + len * t });
    }
    km += len;
  }
  return out;
}

const cellAt = (lon: number, lat: number, r: number): CbCell => {
  const [x, y] = lonLatToMap(lon, lat);
  return { x, y, r };
};

// ---------------------------------------------------------------------------------------------
// Pilot: İzmir (LTBJ) to Ankara (LTAC) across a cold front with thunderstorm cells
// ---------------------------------------------------------------------------------------------

export const PILOT_FROM: Place = { id: 'LTBJ', lon: 27.157, lat: 38.289 };
export const PILOT_TO: Place = { id: 'LTAC', lon: 32.995, lat: 40.128 };

/** A winter wave over Turkey: low over the Black Sea, cold front over western Anatolia. */
export const TURKEY = buildMoving(
  [
    { id: 'L1', kind: 'L', lon: 31.5, lat: 44.2, target: 1000, sigma: 650, moves: true },
    { id: 'H1', kind: 'H', lon: 17, lat: 38, target: 1024, sigma: 1000 },
    { id: 'H2', kind: 'H', lon: 47, lat: 47, target: 1022, sigma: 1000 },
  ],
  [
    { id: 'warm', type: 'warm', side: 1, pts: [[31.5, 44.2], [34, 43.4], [36.5, 42.2], [38.6, 40.7], [40.3, 38.9], [41.6, 37.0]] },
    { id: 'cold', type: 'cold', side: 1, pts: [[31.5, 44.2], [31.0, 42.5], [30.5, 40.6], [29.9, 38.8], [29.0, 37.0], [27.8, 35.4]] },
  ],
  { bearing: 100, kmh: 35 },
);

export const TURKEY_SETUP: WeatherSetup = {
  cold: { t: 7, td: 0 },
  warm: { t: 13, td: 11.5 },
  refLat: 39,
};

export const PILOT_CELLS: CbCell[] = [cellAt(30.72, 40.65, 35), cellAt(30.12, 39.15, 40), cellAt(29.5, 37.85, 35)];

export const PILOT_SETUP: WeatherSetup = { ...TURKEY_SETUP, cbCells: PILOT_CELLS };

export type FlightRules = 'vfr' | 'ifr';
export const ALT_MIN = 1500;
export const ALT_MAX = 12000;
export const ALT_STEP = 500;
/** SERA.5001: 5 km flight visibility below 10,000 ft AMSL, 8 km at and above; 1,000 ft vertically from cloud. */
export const VFR_VIS_KM = 5;
export const VFR_VIS_HIGH_KM = 8;
export const VFR_HIGH_FT = 10000;
export const VFR_CLOUD_FT = 1000;

/**
 * Flight visibility in the game: the surface visibility while the aircraft is at or below the
 * highest cloud top (in the murk), unlimited (10 km) above all the cloud.
 */
export function flightVisKm(w: PointWeather, ft: number): number {
  const top = w.clouds.reduce((m, c) => Math.max(m, c.top), 0);
  return ft > top ? Math.max(10, w.visKm) : w.visKm;
}

export interface FlightSample {
  km: number;
  at: Vec2;
  w: PointWeather;
  /** temperature at cruise altitude */
  tAlt: number;
  inCloud: number;
  icing: 'none' | 'common' | 'peak' | 'possible';
  vfrBust: boolean;
  cb: boolean;
  tcu: boolean;
}

export interface FlightResult {
  samples: FlightSample[];
  distanceKm: number;
  directKm: number;
  cbHit: boolean;
  cbKm: number | null;
  icingKm: number;
  peakIcingKm: number;
  vfrKm: number;
  tcuKm: number;
  penalties: { icing: number; vfr: number; tcu: number; detour: number };
  score: number;
}

export const FLIGHT_MAX = 1000;
const SAMPLE_KM = 10;

const coverFraction = { few: 0.15, sct: 0.4, bkn: 0.75, ovc: 1 } as const;

export function evaluateFlight(route: Vec2[], altFt: number, rules: FlightRules, method: CloudBaseMethod, sc: Scenario = TURKEY.base, setup: WeatherSetup = PILOT_SETUP): FlightResult {
  const samples: FlightSample[] = sampleRoute(route, SAMPLE_KM).map(({ at, km }) => {
    const w = weatherAt(at, sc.fronts, setup, method);
    const tAlt = tempAloft(w.tempC, altFt);
    const layer = layerAt(w, altFt);
    const inCloud = layer ? coverFraction[layer.cover] : 0;
    const icing = inCloud > 0 ? icingBand(tAlt, true) : 'none';
    const near = w.clouds.some((c) => altFt > c.base - VFR_CLOUD_FT && altFt < c.top + VFR_CLOUD_FT && c.cover !== 'few');
    const needVis = altFt >= VFR_HIGH_FT ? VFR_VIS_HIGH_KM : VFR_VIS_KM;
    const vfrBust = rules === 'vfr' && (near || flightVisKm(w, altFt) < needVis);
    return { km, at, w, tAlt, inCloud, icing, vfrBust, cb: w.cb, tcu: layer?.type === 'TCu' };
  });
  const distanceKm = routeLength(route);
  const directKm = routeLength([route[0], route[route.length - 1]]);
  const cbSample = samples.find((s) => s.cb);
  let icingKm = 0;
  let peakIcingKm = 0;
  let vfrKm = 0;
  let tcuKm = 0;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const seg = s.km - samples[i - 1].km;
    if (s.icing !== 'none') icingKm += seg * s.inCloud;
    if (s.icing === 'peak') peakIcingKm += seg * s.inCloud;
    if (s.vfrBust) vfrKm += seg;
    if (s.tcu) tcuKm += seg * s.inCloud;
  }
  const penalties = {
    icing: Math.min(500, Math.round(2 * icingKm + 2 * peakIcingKm)),
    vfr: Math.min(700, Math.round(4 * vfrKm)),
    tcu: Math.min(300, Math.round(3 * tcuKm)),
    detour: Math.round(Math.max(0, distanceKm - directKm)),
  };
  const total = penalties.icing + penalties.vfr + penalties.tcu + penalties.detour;
  const score = cbSample ? 0 : Math.max(0, FLIGHT_MAX - total);
  return {
    samples,
    distanceKm,
    directKm,
    cbHit: !!cbSample,
    cbKm: cbSample ? cbSample.km : null,
    icingKm,
    peakIcingKm,
    vfrKm,
    tcuKm,
    penalties,
    score,
  };
}

// ---------------------------------------------------------------------------------------------
// Mariner: Brest to A Coruña across the Bay of Biscay, a gale passing
// ---------------------------------------------------------------------------------------------

export const SEA_FROM: Place = { id: 'brest', lon: -5.1, lat: 48.25 };
export const SEA_TO: Place = { id: 'coruna', lon: -8.55, lat: 43.55 };

export const BISCAY = buildMoving(
  [
    { id: 'L1', kind: 'L', lon: -17, lat: 50.5, target: 986, sigma: 600, moves: true },
    { id: 'H1', kind: 'H', lon: -28, lat: 37, target: 1022, sigma: 1100 },
    { id: 'H2', kind: 'H', lon: 18, lat: 47, target: 1020, sigma: 1000 },
  ],
  [
    { id: 'warm', type: 'warm', side: 1, pts: [[-17, 50.5], [-13, 49.2], [-9.5, 47.6], [-6.5, 45.8]] },
    { id: 'cold', type: 'cold', side: 1, pts: [[-17, 50.5], [-15.6, 48.4], [-15.4, 46.0], [-16.2, 43.4], [-17.8, 40.8]] },
  ],
  { bearing: 75, kmh: 42 },
);

export const BISCAY_SETUP: WeatherSetup = {
  cold: { t: 10, td: 4 },
  warm: { t: 14, td: 13 },
  refLat: 46,
  latGradient: -0.5,
  sst: (lat) => 13.5 - 0.6 * (lat - 45),
};

export const SHIP_KT = 12;
export const SHIP_KMH = SHIP_KT * 1.852;
export const DEPART_MAX_H = 36;
export const DEPART_STEP_H = 3;
export const GALE_KT = 34; // Beaufort 8
export const NEAR_GALE_KT = 28; // Beaufort 7

export interface VoyageSample {
  h: number;
  km: number;
  at: Vec2;
  windKt: number;
  w: PointWeather;
}

export interface VoyageResult {
  samples: VoyageSample[];
  landHit: boolean;
  galeAtH: number | null;
  maxWindKt: number;
  nearGaleKm: number;
  fogKm: number;
  frontCrossings: number;
  distanceKm: number;
  directKm: number;
  hours: number;
  penalties: { nearGale: number; fog: number; squall: number; delay: number; detour: number };
  score: number;
}

export const VOYAGE_MAX = 1000;

export function routeCrossesLand(route: Vec2[], step = 15): boolean {
  const pts = sampleRoute(route, step);
  // the end points are harbour entrances: ignore the first and last few kilometres
  return pts.some((p, i) => i > 1 && i < pts.length - 2 && isLandAt(p.at[0], p.at[1]));
}

export function evaluateVoyage(route: Vec2[], departH: number, ms: MovingScenario = BISCAY, setup: WeatherSetup = BISCAY_SETUP): VoyageResult {
  const pts = sampleRoute(route, SHIP_KMH / 2); // every half hour
  const samples: VoyageSample[] = pts.map(({ at, km }) => {
    const h = departH + km / SHIP_KMH;
    const sc = scenarioAt(ms, h);
    const windKt = msToKt(speed(windAt(at[0], at[1], sc.systems, sc.troughs, false)));
    return { h, km, at, windKt, w: weatherAt(at, sc.fronts, setup, 'phak', true) };
  });
  const landHit = routeCrossesLand(route);
  const gale = samples.find((s) => s.windKt >= GALE_KT);
  let nearGaleKm = 0;
  let fogKm = 0;
  let frontCrossings = 0;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const seg = s.km - samples[i - 1].km;
    if (s.windKt >= NEAR_GALE_KT) nearGaleKm += seg;
    if (s.w.seaFog) fogKm += seg;
    const was = samples[i - 1].w.zone;
    if (s.w.zone === 'coldFront' && was !== 'coldFront') frontCrossings++;
  }
  const distanceKm = routeLength(route);
  const directKm = routeLength([route[0], route[route.length - 1]]);
  const penalties = {
    nearGale: Math.min(400, Math.round(2 * nearGaleKm)),
    fog: Math.min(300, Math.round(3 * fogKm)),
    squall: frontCrossings * 150,
    delay: Math.round(departH * 8),
    detour: Math.round(Math.max(0, distanceKm - directKm)),
  };
  const total = penalties.nearGale + penalties.fog + penalties.squall + penalties.delay + penalties.detour;
  const score = landHit || gale ? 0 : Math.max(0, VOYAGE_MAX - total);
  return {
    samples,
    landHit,
    galeAtH: gale ? gale.h : null,
    maxWindKt: samples.reduce((m, s) => Math.max(m, s.windKt), 0),
    nearGaleKm,
    fogKm,
    frontCrossings,
    distanceKm,
    directKm,
    hours: distanceKm / SHIP_KMH,
    penalties,
    score,
  };
}

/** Grid of wind speeds (kt) over a box, for shading gale areas on the chart. */
export function windCells(sc: Scenario, box: [number, number, number, number], step: number): { x: number; y: number; kt: number }[] {
  const [x0, y0, w, h] = box;
  const out: { x: number; y: number; kt: number }[] = [];
  for (let y = y0 + step / 2; y < y0 + h; y += step) {
    for (let x = x0 + step / 2; x < x0 + w; x += step) {
      if (isLandAt(x, y)) continue;
      out.push({ x, y, kt: msToKt(speed(windAt(x, y, sc.systems, sc.troughs, false))) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Curious: tomorrow in three towns, same Turkish chart moving east for 24 hours
// ---------------------------------------------------------------------------------------------

export const TOWNS: Place[] = [
  { id: 'istanbul', lon: 28.98, lat: 41.01 },
  { id: 'ankara', lon: 32.86, lat: 39.93 },
  { id: 'van', lon: 43.38, lat: 38.5 },
];

export const FORECAST_H = 24;

export type WindStrength = 'light' | 'moderate' | 'strong';
export type TempTrend = 'colder' | 'same' | 'warmer';
export type PrecipGuess = 'none' | 'rain' | 'showers';
export const DIRS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Dir8 = (typeof DIRS8)[number];

export interface TownForecast {
  sky: Sky;
  precip: PrecipGuess;
  windFrom: Dir8;
  windStrength: WindStrength;
  temp: TempTrend;
}

export interface TownTruth extends TownForecast {
  now: PointWeather;
  then: PointWeather;
  windKt: number;
  windFromDeg: number;
  tempChange: number;
}

export function precipGuessOf(p: Precip): PrecipGuess {
  if (p === 'none') return 'none';
  return p === 'showers' || p === 'thunder' ? 'showers' : 'rain';
}

export function dir8(deg: number): Dir8 {
  return DIRS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function strengthOf(kt: number): WindStrength {
  if (kt < 11) return 'light'; // Beaufort 0–3
  if (kt < 22) return 'moderate'; // Beaufort 4–5
  return 'strong'; // Beaufort 6 and up
}

export function townTruth(town: Place, ms: MovingScenario = TURKEY, setup: WeatherSetup = TURKEY_SETUP, hours = FORECAST_H): TownTruth {
  const at = mapOf(town);
  const now = weatherAt(at, ms.base.fronts, setup);
  const sc = scenarioAt(ms, hours);
  const then = weatherAt(at, sc.fronts, setup);
  const w = windAt(at[0], at[1], sc.systems, sc.troughs, true);
  const windKt = msToKt(speed(w));
  const windFromDeg = trueBearing(directionFromDeg(w), at[0], at[1]);
  const tempChange = then.tempC - now.tempC;
  return {
    now,
    then,
    windKt,
    windFromDeg,
    tempChange,
    sky: then.sky,
    precip: precipGuessOf(then.precip),
    windFrom: dir8(windFromDeg),
    windStrength: strengthOf(windKt),
    temp: tempChange > 2 ? 'warmer' : tempChange < -2 ? 'colder' : 'same',
  };
}

export const TOWN_ITEM_POINTS = 20;
export const TOWN_MAX = TOWNS.length * 5 * TOWN_ITEM_POINTS;

export function scoreForecast(guess: TownForecast, truth: TownForecast): { items: Record<keyof TownForecast, number>; total: number } {
  const di = Math.abs(DIRS8.indexOf(guess.windFrom) - DIRS8.indexOf(truth.windFrom));
  const dirSteps = Math.min(di, 8 - di);
  const items = {
    sky: guess.sky === truth.sky ? TOWN_ITEM_POINTS : 0,
    precip: guess.precip === truth.precip ? TOWN_ITEM_POINTS : 0,
    windFrom: dirSteps === 0 ? TOWN_ITEM_POINTS : dirSteps === 1 ? TOWN_ITEM_POINTS / 2 : 0,
    windStrength: guess.windStrength === truth.windStrength ? TOWN_ITEM_POINTS : 0,
    temp: guess.temp === truth.temp ? TOWN_ITEM_POINTS : 0,
  };
  return { items, total: Object.values(items).reduce((a, b) => a + b, 0) };
}

