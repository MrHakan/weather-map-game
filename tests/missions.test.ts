import { describe, expect, it } from 'vitest';
import { makeVoyage, sailVoyage, VOYAGE_MAX } from '../src/game/missions/voyage';
import { FLIGHT_MAX, flightProfile, flyFlight, makeFlight } from '../src/game/missions/flight';
import { FORECAST_H, makeForecast, scoreTown, townTruth } from '../src/game/missions/forecast';
import { insertWaypoint, landOnRoute, routeLength, sampleRoute, starsFor } from '../src/game/missions/route';
import { AIRPORTS, PASSAGES, PORTS, TOWNS } from '../src/game/places';
import { insideMap, lonLatToMap, type Vec2 } from '../src/sim/geo';
import { isLandFast } from '../src/sim/land';

const SEEDS = Array.from({ length: 24 }, (_, i) => i * 37 + 1);

describe('routes', () => {
  it('samples corners and keeps the distance', () => {
    const r: Vec2[] = [[0, 0], [30, 0], [30, 40]];
    expect(routeLength(r)).toBe(70);
    const s = sampleRoute(r, 10);
    expect(s.at(-1)).toEqual({ at: [30, 40], km: 70 });
    expect(s.some((p) => p.at[0] === 30 && p.at[1] === 0)).toBe(true);
    expect(insertWaypoint(r, [30, 20])).toBe(1);
    expect([0, 500, 760, 900].map((x) => starsFor(x, 900))).toEqual([0, 1, 2, 3]);
  });

  it.each(PASSAGES)('$from to $to starts on open water', (p) => {
    const pts = [[PORTS[p.from].lon, PORTS[p.from].lat], ...(p.via ?? []), [PORTS[p.to].lon, PORTS[p.to].lat]].map(([a, b]) => lonLatToMap(a, b));
    expect(pts.every((q) => insideMap(q[0], q[1], 60))).toBe(true);
    expect(landOnRoute(pts)).toBeNull();
  });

  it('finds land in the way', () => {
    expect(landOnRoute([lonLatToMap(-9.6, 38.6), lonLatToMap(2.35, 41.3)])).not.toBeNull();
  });

  it('airports and towns are on the map; the towns on land', () => {
    for (const a of [...AIRPORTS, ...TOWNS]) expect(insideMap(...lonLatToMap(a.lon, a.lat), 100), a.id).toBe(true);
    const inland = TOWNS.filter((t) => ['ankara', 'madrid', 'paris', 'berlin', 'van', 'budapest'].includes(t.id));
    for (const t of inland) expect(isLandFast(...lonLatToMap(t.lon, t.lat)), t.id).toBe(true);
  });
});

describe('voyage', () => {
  it('always has a good plan, and sailing at once is clearly worse', () => {
    for (const seed of SEEDS) {
      const m = makeVoyage(seed);
      const naive = sailVoyage(m, m.base, 0);
      const best = sailVoyage(m, m.best.route, m.best.depart);
      expect(m.par).toBeGreaterThanOrEqual(620);
      expect(best.score).toBe(m.par);
      expect(m.par - naive.score).toBeGreaterThanOrEqual(150);
      expect(landOnRoute(m.best.route)).toBeNull();
      const lost = Object.values(best.lost).reduce((a, b) => a + b, 0);
      expect(best.score).toBe(Math.max(0, VOYAGE_MAX - lost));
    }
  });
  it('the same number is the same passage', () => {
    const [a, b] = [makeVoyage(42), makeVoyage(42)];
    expect([a.from.id, a.to.id, a.par, a.best]).toEqual([b.from.id, b.to.id, b.par, b.best]);
  });
});

describe('flight', () => {
  it('has a storm on the straight line, a gap beside it and a workable level', () => {
    for (const seed of SEEDS) {
      const m = makeFlight(seed);
      const direct = routeLength([m.a, m.b]);
      const straight = flyFlight(flightProfile(m, [m.a, m.b]), m.best.alt, m.rules, direct);
      expect(straight.cbKm).not.toBeNull();
      expect(straight.score).toBe(0);
      const best = flyFlight(flightProfile(m, m.best.route), m.best.alt, m.rules, direct);
      expect(best.cbKm).toBeNull();
      expect(best.score).toBe(m.par);
      expect(m.par).toBeGreaterThanOrEqual(500);
      expect(m.par).toBeLessThanOrEqual(FLIGHT_MAX);
      expect(m.best.alt).toBeGreaterThanOrEqual(m.floor);
      expect(m.best.alt).toBeLessThanOrEqual(m.ceiling);
    }
  });
});

describe('forecast', () => {
  it('picks three towns with a mix of weather, and the truth scores full marks', () => {
    for (const seed of SEEDS) {
      const m = makeForecast(seed);
      expect(m.towns).toHaveLength(3);
      expect(new Set(m.towns.map((t) => t.sky)).size).toBeGreaterThan(1);
      for (const t of m.towns) {
        expect(townTruth(t.town, m.scene)).toEqual(t);
        expect(scoreTown(t, t).total).toBe(100);
      }
    }
    expect(FORECAST_H).toBe(24);
  });
  it('gives half marks for a neighbouring wind direction', () => {
    const t = { sky: 'sun', wind: 'N', temp: 'same' } as const;
    expect(scoreTown({ ...t, wind: 'NW' }, t)).toEqual({ sky: 40, wind: 15, temp: 30, total: 85 });
    expect(scoreTown({ sky: 'rain', wind: 'S', temp: 'colder' }, t).total).toBe(0);
  });
});
