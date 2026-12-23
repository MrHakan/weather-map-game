import { afterEach, describe, expect, it, vi } from 'vitest';
import { ageHours, decodeSky, FORECAST_HOURS, pressureAtHour, findCentres, isStale, loadLive, LIVE_NX, LIVE_NY, LIVE_STEP_KM, livePoints, metarPlots, openMeteoUrl, parseOpenMeteo, upsample, type Metar } from '../src/data/live';
import { MAP_H, MAP_W, lonLatToMap, northAngleDeg } from '../src/sim/geo';

const N = LIVE_NX * LIVE_NY;

function fakeOpenMeteo(p: (i: number, j: number) => number) {
  return Array.from({ length: N }, (_, k) => ({
    current: {
      time: '2026-12-11T15:00',
      pressure_msl: p(k % LIVE_NX, Math.floor(k / LIVE_NX)),
      temperature_2m: 10,
      dew_point_2m: 5,
      wind_speed_10m: 12,
      wind_direction_10m: 270,
    },
  }));
}

describe('live grid', () => {
  it('covers the map every 300 km', () => {
    expect(LIVE_NX).toBe(25);
    expect(LIVE_NY).toBe(17);
    const pts = livePoints();
    expect(pts).toHaveLength(N);
    expect(pts[0][0]).toBe(-MAP_W / 2);
    expect(pts[0][1]).toBe(MAP_H / 2);
    expect(pts[N - 1][0]).toBe(MAP_W / 2);
    const url = new URL(openMeteoUrl());
    expect(url.searchParams.get('latitude')!.split(',')).toHaveLength(N);
    expect(url.searchParams.get('current')).toContain('pressure_msl');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kn');
  });

  it('parses the Open-Meteo answer and rejects a short one', () => {
    const g = parseOpenMeteo(fakeOpenMeteo(() => 1013));
    expect(g.p).toHaveLength(N);
    expect(g.time).toBe('2026-12-11T15:00');
    expect(() => parseOpenMeteo(fakeOpenMeteo(() => 1013).slice(1))).toThrow();
  });

  it('upsamples through the original points to the 50 km chart grid', () => {
    const vals = Array.from({ length: N }, (_, k) => 1000 + (k % 7) * 3 + Math.floor(k / LIVE_NX));
    const g = upsample(vals, LIVE_NX, LIVE_NY, 6);
    expect(g.nx).toBe(145);
    expect(g.ny).toBe(97);
    expect(g.dx).toBeCloseTo(50);
    for (const [i, j] of [[0, 0], [3, 5], [24, 16], [10, 8]]) expect(g.values[j * 6 * g.nx + i * 6]).toBeCloseTo(vals[j * LIVE_NX + i], 9);
  });

  it('finds a low and a high', () => {
    const low = [8, 6];
    const high = [18, 10];
    const p = (i: number, j: number) =>
      1013 - 20 * Math.exp(-((i - low[0]) ** 2 + (j - low[1]) ** 2) / 8) + 15 * Math.exp(-((i - high[0]) ** 2 + (j - high[1]) ** 2) / 10);
    const vals = Array.from({ length: N }, (_, k) => p(k % LIVE_NX, Math.floor(k / LIVE_NX)));
    const c = findCentres(vals, LIVE_NX, LIVE_NY);
    const L = c.filter((x) => x.kind === 'L');
    const H = c.filter((x) => x.kind === 'H');
    expect(L).toHaveLength(1);
    expect(H).toHaveLength(1);
    expect(L[0].at).toEqual([-MAP_W / 2 + low[0] * LIVE_STEP_KM, MAP_H / 2 - low[1] * LIVE_STEP_KM]);
    expect(findCentres(new Array(N).fill(1013), LIVE_NX, LIVE_NY)).toHaveLength(0);
  });

  it('flags data older than two hours', () => {
    const now = Date.parse('2026-12-11T18:00:00Z');
    expect(ageHours('2026-12-11T15:00', now)).toBe(3);
    expect(isStale('2026-12-11T15:00', now)).toBe(true);
    expect(isStale('2026-12-11T17:00', now)).toBe(false);
    expect(isStale('2026-12-11T17:00Z', now)).toBe(false);
  });
});

describe('forecast steps', () => {
  const withHours = (stepH: number) =>
    fakeOpenMeteo(() => 1000).map((pt) => {
      const n = FORECAST_HOURS / stepH + 1;
      const t0 = Date.parse('2026-12-11T15:00Z');
      return { ...pt, hourly: { time: Array.from({ length: n }, (_, k) => new Date(t0 + k * stepH * 3600_000).toISOString().slice(0, 16)), pressure_msl: Array.from({ length: n }, (_, k) => 1000 + k * stepH) } };
    });

  it('asks for 48 hours in 6-hour steps, or for the analysis alone', () => {
    const q = new URL(openMeteoUrl()).searchParams;
    expect(q.get('hourly')).toBe('pressure_msl');
    expect(q.get('temporal_resolution')).toBe('hourly_6');
    expect(new URL(openMeteoUrl(false)).searchParams.has('hourly')).toBe(false);
  });

  it('picks the 6-hour steps whether the service answers in 6-hour or 1-hour steps', () => {
    for (const step of [1, 6]) {
      const g = parseOpenMeteo(withHours(step));
      expect(g.steps.map((s) => s.h)).toEqual([6, 12, 18, 24, 30, 36, 42, 48]);
      expect(pressureAtHour(g, 0)[0]).toBe(1000);
      expect(pressureAtHour(g, 9)[0]).toBeCloseTo(1009);
      expect(pressureAtHour(g, 48)[0]).toBe(1048);
      expect(pressureAtHour(g, 99)[0]).toBe(1048);
    }
  });

  it('works without a forecast', () => {
    const g = parseOpenMeteo(fakeOpenMeteo(() => 1013));
    expect(g.steps).toEqual([]);
    expect(pressureAtHour(g, 12)[0]).toBe(1013);
  });
});

describe('loading', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  type Reply = 'stall' | number | object;
  /** Answers each service as told; 'stall' never answers until the request is given up. */
  function services(pressure: (forecast: boolean) => Reply, metar: Reply) {
    const asked: string[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(20));
    vi.stubGlobal('fetch', (url: string, init?: { signal?: AbortSignal }) => {
      const om = url.includes('open-meteo');
      const forecast = url.includes('hourly=');
      asked.push(om ? (forecast ? 'forecast' : 'analysis') : 'metar');
      const reply = om ? pressure(forecast) : metar;
      if (reply === 'stall') return new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(init.signal!.reason)));
      return Promise.resolve(typeof reply === 'number' ? new Response('{}', { status: reply }) : Response.json(reply));
    });
    return asked;
  }
  const grid = fakeOpenMeteo(() => 1013);

  it('gives up when the pressure service does not answer, without asking twice', async () => {
    const asked = services(() => 'stall', { stations: [] });
    await expect(loadLive(true)).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(asked.sort()).toEqual(['forecast', 'metar']);
  });

  it('shows the chart even when the airport reports do not come', async () => {
    services(() => grid, 'stall');
    const r = await loadLive(true);
    expect(r.metarError).toBe(true);
    expect(r.data.grid.p).toHaveLength(N);
  });

  it('falls back to the analysis when the forecast request fails', async () => {
    const asked = services((forecast) => (forecast ? 400 : grid), { stations: [] });
    expect((await loadLive(true)).data.grid.steps).toEqual([]);
    expect(asked).toContain('analysis');
  });

  it('does not ask again over the daily limit', async () => {
    const asked = services(() => 429, { stations: [] });
    await expect(loadLive(true)).rejects.toMatchObject({ status: 429 });
    expect(asked).not.toContain('analysis');
  });
});

describe('sky and weather from the METAR text', () => {
  it.each([
    ['METAR LTFM 111550Z 23014KT 9999 BKN012 OVC030 09/06 Q1002', 8, 'none'],
    ['METAR EGLL 111550Z 23014KT CAVOK 09/06 Q1002', 0, 'none'],
    ['METAR LFPG 111550Z 23014KT 4000 -RA SCT010 09/06 Q1002', 4, 'rain'],
    ['METAR LEMD 111550Z 23014KT 4000 +TSRA FEW020CB 09/06 Q1002', 2, 'thunder'],
    ['METAR ENGM 111550Z 23014KT 4000 -SHSN VV001 M02/M03 Q1002', 8, 'snow'],
    ['METAR LTAC 111550Z 00000KT 0200 FG VV001 01/01 Q1030', 8, 'fog'],
    ['METAR EIDW 111550Z 23014KT 9999 VCSH 09/06 Q1002', -1, 'none'],
    ['METAR EPWA 111550Z 23014KT 9999 FEW020 09/06 Q1002 TEMPO SHRA BKN010', 2, 'none'],
  ])('%s', (raw, okta, mark) => {
    expect(decodeSky(raw)).toEqual({ okta, mark });
  });
});

describe('metar plots', () => {
  const base: Metar = { id: 'LTFM', name: 'Istanbul', lat: 41.26, lon: 28.74, time: 0, t: 9, td: 6, wdir: 200, wspd: 9, p: 1010, raw: 'METAR LTFM' };

  it('turns the true wind direction into a chart direction', () => {
    const [s] = metarPlots([base]);
    const turn = northAngleDeg(...lonLatToMap(base.lon, base.lat));
    expect(s.windChartDeg).toBeCloseTo((200 + turn + 360) % 360, 6);
    expect(s.pressure).toBe(1010);
  });

  it('skips incomplete reports and stations off the chart', () => {
    expect(metarPlots([{ ...base, t: null }])).toHaveLength(0);
    expect(metarPlots([{ ...base, lon: -120, lat: 35 }])).toHaveLength(0);
    expect(metarPlots([{ ...base, wdir: null }])[0].windChartDeg).toBeTypeOf('number');
  });
});
