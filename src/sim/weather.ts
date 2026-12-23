/**
 * Point weather for the role tasks: which part of a frontal system a point is in, and the
 * surface values, clouds, precipitation and visibility that go with it.
 *
 * This is a teaching model built on the textbook picture of a wave cyclone
 * (FAA-H-8083-28B §11.3–11.4): layered cloud and steady rain ahead of a warm front, low
 * stratus and drizzle in the warm sector, a narrow band of cumulonimbus along the cold front
 * and showery cumulus behind it. Distances and cloud tops are game values, not climatology.
 */
import { mapToLonLat, type Vec2 } from './geo';
import { leftNormal, type Front } from './fronts';
import { cloudBaseMgmFt, cloudBasePhakFt, type CloudBaseMethod } from './cloudBase';

/** Standard lapse rate used for temperatures aloft: 2 °C per 1,000 ft (FAA PHAK, chapter 12). */
export const LAPSE_C_PER_1000FT = 2;

/** Half-width of the squall band along a cold front, km. */
export const COLD_BAND_KM = 70;
/** Width of the steady-rain band ahead of a warm front, km. */
export const WARM_RAIN_KM = 250;
/** How far ahead of the warm front the cloud shield reaches, km. */
export const WARM_SHIELD_KM = 700;
/** Shower zone behind the cold front, km. */
export const POST_COLD_SHOWERS_KM = 300;
export const POST_COLD_KM = 650;
export const OCCLUDED_BAND_KM = 220;

export type Zone = 'fair' | 'preWarm' | 'warmFront' | 'warmSector' | 'coldFront' | 'postCold' | 'occluded';
export type Precip = 'none' | 'drizzle' | 'rain' | 'showers' | 'thunder';
export type Cover = 'few' | 'sct' | 'bkn' | 'ovc';
export type CloudType = 'Ci' | 'Cs' | 'As' | 'Ns' | 'St' | 'Cu' | 'TCu' | 'Cb';
export type Sky = 'clear' | 'partly' | 'overcast';

export interface CloudLayer {
  type: CloudType;
  /** ft above the surface (the game treats the surface as sea level) */
  base: number;
  top: number;
  cover: Cover;
}

export interface AirMass {
  /** surface temperature at `refLat`, °C */
  t: number;
  /** surface dew point at `refLat`, °C */
  td: number;
}

export interface CbCell {
  x: number;
  y: number;
  /** radius, km */
  r: number;
}

export interface WeatherSetup {
  cold: AirMass;
  warm: AirMass;
  refLat: number;
  /** °C per degree of latitude north of refLat (negative = colder to the north) */
  latGradient?: number;
  /**
   * Thunderstorm cells along the cold front. When given, only these are Cb and the rest of
   * the band is towering cumulus; when absent the whole band is a Cb squall line.
   */
  cbCells?: CbCell[];
  /** Cloud tops in ft; the defaults are the usual game values. */
  tops?: { st?: number; tcu?: number; cu?: number };
  /** Sea-surface temperature, °C, for sea fog. Default: none (no sea fog). */
  sst?: (lat: number) => number;
}

export interface PointWeather {
  zone: Zone;
  tempC: number;
  dewC: number;
  clouds: CloudLayer[];
  precip: Precip;
  sky: Sky;
  visKm: number;
  cb: boolean;
  seaFog: boolean;
}

export interface FrontDistance {
  /** signed km: positive on the side the front moves towards */
  signed: number;
  /** unsigned km to the line */
  dist: number;
  /** km past the nearest end of the line (0 when the foot of the perpendicular is on it) */
  beyond: number;
}

export function frontDistance([px, py]: Vec2, f: Front): FrontDistance {
  let best: FrontDistance = { signed: Infinity, dist: Infinity, beyond: Infinity };
  const n = f.points.length;
  for (let i = 0; i < n - 1; i++) {
    const [ax, ay] = f.points[i];
    const [bx, by] = f.points[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const tx = dx / len;
    const ty = dy / len;
    const along = (px - ax) * tx + (py - ay) * ty;
    const clamped = Math.max(0, Math.min(len, along));
    const fx = ax + tx * clamped;
    const fy = ay + ty * clamped;
    const dist = Math.hypot(px - fx, py - fy);
    if (dist < best.dist) {
      const [nx, ny] = leftNormal([tx, ty]);
      const signed = ((px - ax) * nx + (py - ay) * ny) * f.side;
      let beyond = 0;
      if (i === 0 && along < 0) beyond = -along;
      if (i === n - 2 && along > len) beyond = along - len;
      best = { signed, dist, beyond };
    }
  }
  return best;
}

export function insideCb(p: Vec2, cells: CbCell[] | undefined): boolean {
  return !!cells?.some((c) => Math.hypot(p[0] - c.x, p[1] - c.y) <= c.r);
}

/** Which part of the frontal system a point is in. */
export function zoneAt(p: Vec2, fronts: Front[]): { zone: Zone; dWarm?: number; dCold?: number } {
  const warm = fronts.find((f) => f.type === 'warm');
  const cold = fronts.find((f) => f.type === 'cold');
  const occ = fronts.find((f) => f.type === 'occluded');
  const w = warm ? frontDistance(p, warm) : null;
  const c = cold ? frontDistance(p, cold) : null;
  const o = occ ? frontDistance(p, occ) : null;
  const dWarm = w?.signed;
  const dCold = c?.signed;

  if (c && c.dist < COLD_BAND_KM && c.beyond < 40) return { zone: 'coldFront', dWarm, dCold };
  if (o && o.dist < OCCLUDED_BAND_KM && o.beyond < 120) return { zone: 'occluded', dWarm, dCold };
  if (w && c && w.signed < 0 && c.signed > 0 && w.beyond < 250 && c.beyond < 250) return { zone: 'warmSector', dWarm, dCold };
  if (w && w.signed >= 0 && w.signed < WARM_RAIN_KM && w.beyond < 150) return { zone: 'warmFront', dWarm, dCold };
  if (w && w.signed >= WARM_RAIN_KM && w.signed < WARM_SHIELD_KM && w.beyond < 300) return { zone: 'preWarm', dWarm, dCold };
  if (c && c.signed < 0 && c.signed > -POST_COLD_KM && c.beyond < 250) return { zone: 'postCold', dWarm, dCold };
  return { zone: 'fair', dWarm, dCold };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Cumulus base from the surface spread with the chosen rule; `both` takes the lower (safer) value. */
export function convectiveBaseFt(tempC: number, dewC: number, method: CloudBaseMethod): number {
  if (method === 'phak') return cloudBasePhakFt(tempC, dewC);
  if (method === 'mgm') return cloudBaseMgmFt(tempC, dewC);
  return Math.min(cloudBasePhakFt(tempC, dewC), cloudBaseMgmFt(tempC, dewC));
}

export function weatherAt(p: Vec2, fronts: Front[], setup: WeatherSetup, method: CloudBaseMethod = 'phak', overSea = false): PointWeather {
  const { zone, dWarm = 0, dCold = 0 } = zoneAt(p, fronts);
  const lat = mapToLonLat(p[0], p[1])[1];
  const shift = (lat - setup.refLat) * (setup.latGradient ?? -0.6);
  const cold = { t: setup.cold.t + shift, td: setup.cold.td + shift };
  const warm = { t: setup.warm.t + shift, td: setup.warm.td + shift };

  let t = cold.t;
  let td = cold.td;
  let clouds: CloudLayer[] = [];
  let precip: Precip = 'none';
  let visKm = 25;
  let cb = false;
  let seaFog = false;

  switch (zone) {
    case 'fair':
      t = cold.t + 1;
      td = cold.td - 2;
      break;
    case 'preWarm': {
      const k = (WARM_SHIELD_KM - dWarm) / (WARM_SHIELD_KM - WARM_RAIN_KM); // 0 far ahead, 1 at the rain band
      t = cold.t;
      td = lerp(cold.td, cold.t - 2, k);
      clouds = k < 0.5 ? [{ type: 'Cs', base: 20000, top: 25000, cover: 'bkn' }] : [{ type: 'As', base: Math.round(lerp(14000, 8000, (k - 0.5) * 2) / 100) * 100, top: 18000, cover: 'ovc' }];
      visKm = 20;
      break;
    }
    case 'warmFront': {
      t = lerp(cold.t, (cold.t + warm.t) / 2, 1 - dWarm / WARM_RAIN_KM);
      td = t - 1;
      clouds = [{ type: 'Ns', base: 0, top: 16000, cover: 'ovc' }];
      precip = 'rain';
      visKm = 4;
      break;
    }
    case 'warmSector':
      t = warm.t;
      td = warm.td;
      clouds = [{ type: 'St', base: 0, top: setup.tops?.st ?? 5000, cover: 'ovc' }];
      precip = 'drizzle';
      visKm = 5;
      break;
    case 'coldFront': {
      t = (cold.t + warm.t) / 2;
      td = t - 3;
      const cells = setup.cbCells;
      if (!cells || insideCb(p, cells)) {
        cb = true;
        clouds = [{ type: 'Cb', base: 0, top: 35000, cover: 'bkn' }];
        precip = 'thunder';
        visKm = 3;
      } else {
        clouds = [{ type: 'TCu', base: 0, top: setup.tops?.tcu ?? 9500, cover: 'sct' }];
        precip = 'showers';
        visKm = 8;
      }
      break;
    }
    case 'postCold':
      t = cold.t;
      td = cold.td;
      clouds = [{ type: 'Cu', base: 0, top: setup.tops?.cu ?? 7000, cover: 'sct' }];
      precip = -dCold < POST_COLD_SHOWERS_KM ? 'showers' : 'none';
      visKm = 30;
      break;
    case 'occluded':
      t = cold.t + 1;
      td = t - 1;
      clouds = [{ type: 'Ns', base: 0, top: 15000, cover: 'ovc' }];
      precip = 'rain';
      visKm = 5;
      break;
  }

  // Cloud bases that start at the surface spread (all but the high/mid layers ahead of a warm front).
  const base = Math.max(200, Math.round(convectiveBaseFt(t, td, method) / 100) * 100);
  clouds = clouds.map((c) => (c.base === 0 ? { ...c, base: Math.min(base, c.top - 500) } : c));

  if (overSea && setup.sst && zone === 'warmSector' && td >= setup.sst(lat)) {
    seaFog = true;
    visKm = 0.5;
  }

  const sky: Sky = !clouds.length ? 'clear' : clouds.some((c) => c.cover === 'ovc' || c.type === 'Cb') ? 'overcast' : 'partly';
  return { zone, tempC: r1(t), dewC: r1(td), clouds, precip, sky, visKm, cb, seaFog };
}

/** Temperature at a height above the surface, standard lapse rate. */
export function tempAloft(surfaceC: number, ft: number): number {
  return surfaceC - (LAPSE_C_PER_1000FT * ft) / 1000;
}

/** Height of the 0 °C level above the surface, ft (0 when the surface is already freezing). */
export function freezingLevelFt(surfaceC: number): number {
  return Math.max(0, (surfaceC / LAPSE_C_PER_1000FT) * 1000);
}

export function layerAt(w: PointWeather, ft: number): CloudLayer | undefined {
  return w.clouds.find((c) => ft >= c.base && ft <= c.top);
}
