/**
 * Real data for the live chart.
 *
 * - Model analysis from Open-Meteo, fetched straight from the browser (the API allows CORS):
 *   one request for a 25 × 17 grid of points laid out evenly on the game's map, every 300 km,
 *   with the pressure forecast for the next 48 hours in 6-hour steps.
 * - METAR observations through a small Cloudflare Worker (aviationweather.gov sends no CORS
 *   headers); see worker/.
 *
 * Nothing is stored in the repo. The browser keeps the last answer for 30 minutes.
 */
import { MAP_H, MAP_W, lonLatToMap, mapToLonLat, trueBearing, type Vec2 } from '../sim/geo';
import type { Grid } from '../sim/pressureField';
import type { Observation, WxMark } from '../sim/observe';

export const LIVE_STEP_KM = 300;
export const LIVE_NX = MAP_W / LIVE_STEP_KM + 1; // 25
export const LIVE_NY = MAP_H / LIVE_STEP_KM + 1; // 17
export const STALE_HOURS = 2;
export const CACHE_MINUTES = 30;
export const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
export const METAR_PROXY = 'https://weather-map-metar.mrhakan.workers.dev/metar';
/** Give up on a service that does not answer, so the page can say so instead of waiting for ever. */
export const PRESSURE_TIMEOUT_MS = 15_000;
export const METAR_TIMEOUT_MS = 8_000;
const CACHE_KEY = 'weather-map-game:live:v2';
export const FORECAST_HOURS = 48;
export const STEP_HOURS = 6;

/** Grid points, row 0 = northern edge, west to east; [x, y, lon, lat]. */
export function livePoints(): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let j = 0; j < LIVE_NY; j++) {
    const y = MAP_H / 2 - j * LIVE_STEP_KM;
    for (let i = 0; i < LIVE_NX; i++) {
      const x = -MAP_W / 2 + i * LIVE_STEP_KM;
      const [lon, lat] = mapToLonLat(x, y);
      out.push([x, y, Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]);
    }
  }
  return out;
}

export function openMeteoUrl(forecast = true): string {
  const pts = livePoints();
  const q = new URLSearchParams({
    latitude: pts.map((p) => p[3]).join(','),
    longitude: pts.map((p) => p[2]).join(','),
    current: 'pressure_msl,temperature_2m,dew_point_2m,wind_speed_10m,wind_direction_10m',
    wind_speed_unit: 'kn',
    timezone: 'GMT',
    ...(forecast ? { hourly: 'pressure_msl', forecast_hours: String(FORECAST_HOURS + 1), temporal_resolution: `hourly_${STEP_HOURS}` } : {}),
  });
  return `${OPEN_METEO}?${q.toString()}`;
}

export interface LiveGrid {
  /** ISO time of the analysis, UTC */
  time: string;
  p: number[];
  t: number[];
  td: number[];
  windKt: number[];
  /** true direction the wind comes from */
  windFrom: number[];
  /** forecast pressure, `h` hours after `time`; empty when only the analysis was available */
  steps: { h: number; p: number[] }[];
}

interface OmPoint {
  current?: {
    time: string;
    pressure_msl: number | null;
    temperature_2m: number | null;
    dew_point_2m: number | null;
    wind_speed_10m: number | null;
    wind_direction_10m: number | null;
  };
  hourly?: { time: string[]; pressure_msl: (number | null)[] };
}

const utc = (iso: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);

/** The 6-hourly forecast fields. The API may answer in finer steps than asked, so pick by time. */
function forecastSteps(list: OmPoint[], start: string): LiveGrid['steps'] {
  const times = list[0].hourly?.time.map((x) => (utc(x) - utc(start)) / 3_600_000) ?? [];
  const out: LiveGrid['steps'] = [];
  for (let h = STEP_HOURS; h <= FORECAST_HOURS; h += STEP_HOURS) {
    const i = times.reduce((best, x, k) => (Math.abs(x - h) < Math.abs((times[best] ?? Infinity) - h) ? k : best), 0);
    if (times[i] === undefined || Math.abs(times[i] - h) > STEP_HOURS / 2) continue;
    const p = list.map((pt) => pt.hourly?.pressure_msl[i]);
    if (p.every((v): v is number => typeof v === 'number') && (!out.length || out[out.length - 1].h < times[i])) out.push({ h: times[i], p });
  }
  return out;
}

export function parseOpenMeteo(json: unknown): LiveGrid {
  const list = (Array.isArray(json) ? json : [json]) as OmPoint[];
  if (list.length !== LIVE_NX * LIVE_NY) throw new Error(`expected ${LIVE_NX * LIVE_NY} points, got ${list.length}`);
  const g: LiveGrid = { time: '', p: [], t: [], td: [], windKt: [], windFrom: [], steps: [] };
  for (const pt of list) {
    const c = pt.current;
    if (!c || typeof c.pressure_msl !== 'number') throw new Error('missing pressure');
    g.time = g.time || c.time;
    g.p.push(c.pressure_msl);
    g.t.push(c.temperature_2m ?? NaN);
    g.td.push(c.dew_point_2m ?? NaN);
    g.windKt.push(c.wind_speed_10m ?? 0);
    g.windFrom.push(c.wind_direction_10m ?? 0);
  }
  g.steps = forecastSteps(list, g.time);
  return g;
}

/** Pressure field `h` hours after the analysis, straight-line between the forecast steps. */
export function pressureAtHour(g: LiveGrid, h: number): number[] {
  const all = [{ h: 0, p: g.p }, ...g.steps];
  if (h <= 0) return g.p;
  const i = all.findIndex((s) => s.h >= h);
  if (i < 1) return all[all.length - 1].p; // past the last step: hold it
  const a = all[i - 1];
  const b = all[i];
  const k = (h - a.h) / (b.h - a.h);
  return a.p.map((v, n) => v + (b.p[n] - v) * k);
}

/** Catmull-Rom weights for one axis. */
function cr(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

/** Smooth a coarse row-major grid (row 0 north) up by `factor` with bicubic Catmull-Rom. */
export function upsample(values: number[], nx: number, ny: number, factor: number): Grid {
  const NX = (nx - 1) * factor + 1;
  const NY = (ny - 1) * factor + 1;
  const out = new Float64Array(NX * NY);
  const at = (i: number, j: number) => values[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let J = 0; J < NY; J++) {
    const fj = J / factor;
    const j = Math.min(ny - 2, Math.floor(fj));
    const wy = cr(fj - j);
    for (let I = 0; I < NX; I++) {
      const fi = I / factor;
      const i = Math.min(nx - 2, Math.floor(fi));
      const wx = cr(fi - i);
      let v = 0;
      for (let b = 0; b < 4; b++) {
        let row = 0;
        for (let a = 0; a < 4; a++) row += wx[a] * at(i - 1 + a, j - 1 + b);
        v += wy[b] * row;
      }
      out[J * NX + I] = v;
    }
  }
  const dx = MAP_W / (NX - 1);
  const dy = MAP_H / (NY - 1);
  return { nx: NX, ny: NY, x0: -MAP_W / 2, y0: MAP_H / 2, dx, dy, values: out };
}

export interface Centre {
  kind: 'H' | 'L';
  at: Vec2;
  p: number;
}

/**
 * Highs and lows: grid points that are the extreme of their 5 × 5 neighbourhood and stand out
 * from the ring around them by at least `minDiff` hPa. Edges are skipped (no full window).
 */
export function findCentres(values: number[], nx: number, ny: number, minDiff = 2): Centre[] {
  const out: Centre[] = [];
  const v = (i: number, j: number) => values[j * nx + i];
  for (let j = 2; j < ny - 2; j++) {
    for (let i = 2; i < nx - 2; i++) {
      const c = v(i, j);
      let isMin = true;
      let isMax = true;
      let ring = 0;
      let n = 0;
      for (let b = -2; b <= 2; b++) {
        for (let a = -2; a <= 2; a++) {
          if (!a && !b) continue;
          const q = v(i + a, j + b);
          if (q < c) isMin = false;
          if (q > c) isMax = false;
          if (Math.max(Math.abs(a), Math.abs(b)) === 2) {
            ring += q;
            n++;
          }
        }
      }
      const mean = ring / n;
      const at: Vec2 = [-MAP_W / 2 + i * LIVE_STEP_KM, MAP_H / 2 - j * LIVE_STEP_KM];
      if (isMin && mean - c >= minDiff) out.push({ kind: 'L', at, p: c });
      if (isMax && c - mean >= minDiff) out.push({ kind: 'H', at, p: c });
    }
  }
  return out;
}

export function ageHours(iso: string, now = Date.now()): number {
  return (now - utc(iso)) / 3_600_000;
}

export const isStale = (iso: string, now = Date.now()) => ageHours(iso, now) > STALE_HOURS;

export interface Metar {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** unix seconds */
  time: number;
  t: number | null;
  td: number | null;
  wdir: number | null;
  wspd: number | null;
  p: number | null;
  raw: string;
}

/** Sky cover (eighths, -1 = not reported) and present weather from the METAR text. */
export function decodeSky(raw: string): { okta: number; mark: WxMark } {
  const body = raw.split(/ (?:RMK|TEMPO|BECMG|NOSIG)\b/)[0];
  const cover = [...body.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(?:\d{3}|\/\/\/)/g)].map((m) => ({ FEW: 2, SCT: 4, BKN: 6, OVC: 8, VV: 8 })[m[1] as 'FEW']);
  const okta = cover.length ? Math.max(...cover) : /\b(CAVOK|NSC|SKC|CLR|NCD)\b/.test(body) ? 0 : -1;
  const wx = body.split(/\s+/).slice(3).filter((w) => /^[-+]?(?:VC|MI|BC|PR|DR|BL|SH|TS|FZ)*(?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|HZ|FU|TS|SH)+$/.test(w) && !w.startsWith('VC'));
  const has = (k: string) => wx.some((w) => w.includes(k));
  const mark: WxMark = has('TS') ? 'thunder' : has('SN') || has('SG') ? 'snow' : has('SH') ? 'showers' : has('RA') ? 'rain' : has('DZ') ? 'drizzle' : has('FG') ? 'fog' : 'none';
  return { okta, mark };
}

export interface MetarPlot {
  id: string;
  at: Vec2;
  tempC: number;
  dewC: number;
  pressure: number;
  windKt: number;
  /** chart direction for drawing the barb */
  windChartDeg: number;
  raw: string;
  time: number;
  okta: number;
  mark: WxMark;
}

/** A report in the shape the station plot draws. */
export function plotToObs(p: MetarPlot): Observation {
  return { at: p.at, land: true, tempC: p.tempC, dewC: p.dewC, pressure: p.pressure, windKt: p.windKt, fromChart: p.windChartDeg, fromTrue: 0, okta: p.okta, mark: p.mark, wx: { zone: 'fair', tempC: p.tempC, dewC: p.dewC, clouds: [], precip: 'none', sky: 'clear', visKm: 10, cb: false, seaFog: false } };
}

/** METARs inside the map with all the numbers a station plot needs. */
export function metarPlots(list: Metar[]): MetarPlot[] {
  const out: MetarPlot[] = [];
  for (const m of list) {
    if (m.t === null || m.td === null || m.p === null) continue;
    const at = lonLatToMap(m.lon, m.lat);
    if (Math.abs(at[0]) > MAP_W / 2 || Math.abs(at[1]) > MAP_H / 2) continue;
    const dir = m.wdir ?? 0;
    // true -> chart: add the angle between chart-up and north (inverse of trueBearing)
    const chartDeg = (dir - trueBearing(0, at[0], at[1]) + 360) % 360;
    out.push({ id: m.id, at, tempC: m.t, dewC: m.td, pressure: m.p, windKt: m.wspd ?? 0, windChartDeg: chartDeg, raw: m.raw, time: m.time, ...decodeSky(m.raw) });
  }
  return out;
}

export interface LiveData {
  grid: LiveGrid;
  metars: Metar[];
  savedAt: number;
}

function readCache(): LiveData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as LiveData) : null;
  } catch {
    return null;
  }
}

async function getGrid(forecast: boolean): Promise<LiveGrid> {
  const r = await fetch(openMeteoUrl(forecast), { signal: AbortSignal.timeout(PRESSURE_TIMEOUT_MS) });
  if (!r.ok) throw Object.assign(new Error(`open-meteo ${r.status}`), { status: r.status });
  return parseOpenMeteo(await r.json());
}

/** With the forecast when the service gives it, otherwise the analysis alone. */
const fetchPressure = () =>
  getGrid(true).catch((e: { status?: number; name?: string }) => {
    // over the daily limit or not answering: asking again only makes it worse
    if (e.status === 429 || e.name === 'TimeoutError') throw e;
    return getGrid(false);
  });

/** Fresh data, or the cached copy when it is younger than 30 minutes or the network fails. */
export async function loadLive(force = false): Promise<{ data: LiveData; fromCache: boolean; metarError: boolean }> {
  const cached = readCache();
  if (!force && cached && Date.now() - cached.savedAt < CACHE_MINUTES * 60_000) return { data: cached, fromCache: true, metarError: false };
  try {
    const [om, mt] = await Promise.allSettled([
      fetchPressure(),
      fetch(METAR_PROXY, { signal: AbortSignal.timeout(METAR_TIMEOUT_MS) }).then((r) => {
        if (!r.ok) throw new Error(`metar ${r.status}`);
        return r.json() as Promise<{ stations: Metar[] }>;
      }),
    ]);
    if (om.status === 'rejected') throw om.reason;
    const data: LiveData = { grid: om.value, metars: mt.status === 'fulfilled' ? mt.value.stations : (cached?.metars ?? []), savedAt: Date.now() };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      /* storage full or blocked: keep going without the cache */
    }
    return { data, fromCache: false, metarError: mt.status === 'rejected' };
  } catch (e) {
    if (cached) return { data: cached, fromCache: true, metarError: false };
    throw e;
  }
}
