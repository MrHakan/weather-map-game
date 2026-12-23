/** What a weather station would report at a point of the model chart. */
import { trueBearing, type Vec2 } from './geo';
import { pressureAt, type PressureSystem, type Trough } from './pressureField';
import type { Front } from './fronts';
import { directionFromDeg, speed, windAt } from './wind';
import { msToKt } from './units';
import { isLandFast } from './land';
import { weatherAt, type PointWeather, type Precip, type WeatherSetup } from './weather';

export interface Scene {
  systems: PressureSystem[];
  fronts: Front[];
  troughs: Trough[];
  setup: WeatherSetup;
}

/** Present-weather marks a station plot can carry. */
export type WxMark = Precip | 'fog' | 'snow';

export interface Observation {
  at: Vec2;
  land: boolean;
  tempC: number;
  dewC: number;
  pressure: number;
  windKt: number;
  /** bearing on the chart (clockwise from up) the wind comes from: for drawing */
  fromChart: number;
  /** true bearing the wind comes from: for reading */
  fromTrue: number;
  /** cloud cover in eighths; -1 = not reported */
  okta: number;
  /** present weather, when it does not come from the model */
  mark?: WxMark;
  wx: PointWeather;
}

const OKTA = { few: 2, sct: 4, bkn: 6, ovc: 8 } as const;

export function observe(p: Vec2, sc: Scene): Observation {
  const land = isLandFast(p[0], p[1]);
  const w = windAt(p[0], p[1], sc.systems, sc.troughs, land);
  const wx = weatherAt(p, sc.fronts, sc.setup, 'phak', !land);
  const fromChart = directionFromDeg(w);
  return {
    at: p,
    land,
    tempC: wx.tempC,
    dewC: wx.dewC,
    pressure: pressureAt(p[0], p[1], sc.systems, sc.troughs),
    windKt: msToKt(speed(w)),
    fromChart,
    fromTrue: trueBearing(fromChart, p[0], p[1]),
    okta: wx.clouds.reduce((m, c) => Math.max(m, OKTA[c.cover]), 0),
    wx,
  };
}

/** Coded pressure: tenths of hPa, last three digits (1004.2 -> "042"). FAA-H-8083-28B §25.2.3.4. */
export function codedPressure(p: number): string {
  return String(Math.round(p * 10) % 1000).padStart(3, '0');
}

/** Barb elements for a speed rounded to 5 kt: pennants (50), full (10), half (5). */
export function barbParts(kt: number): { pennants: number; full: number; half: number } {
  let r = Math.round(kt / 5) * 5;
  const pennants = Math.floor(r / 50);
  r -= pennants * 50;
  const full = Math.floor(r / 10);
  r -= full * 10;
  return { pennants, full, half: r >= 5 ? 1 : 0 };
}
