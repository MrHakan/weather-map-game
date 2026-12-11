import { describe, expect, it } from 'vitest';
import { lonLatToMap, mapToLonLat, northAngleDeg, trueBearing, vectorForBearing } from '../src/sim/geo';
import { convectiveBaseFt, freezingLevelFt, frontDistance, tempAloft, weatherAt, zoneAt } from '../src/sim/weather';
import {
  BISCAY, evaluateFlight, evaluateVoyage, flightVisKm, mapOf, PILOT_CELLS, PILOT_FROM, PILOT_TO, scenarioAt, scoreForecast, SEA_FROM, SEA_TO, TOWNS, townTruth, TURKEY,
  TURKEY_SETUP, dir8, strengthOf,
} from '../src/game/missions';
import { drift, frontsForLow, nextId } from '../src/chapters/Sandbox';
import type { PressureSystem } from '../src/sim/pressureField';

const at = (lon: number, lat: number) => lonLatToMap(lon, lat);

describe('chart north', () => {
  it('is straight up on the central meridian and leans over Turkey', () => {
    expect(Math.abs(northAngleDeg(...at(5, 50)))).toBeLessThan(0.5);
    const tr = northAngleDeg(...at(29, 41));
    expect(Math.abs(tr)).toBeGreaterThan(12);
    expect(Math.abs(tr)).toBeLessThan(30);
  });

  it('turns chart bearings into true bearings and back', () => {
    const p = at(29, 41);
    const [dx, dy] = vectorForBearing(p[0], p[1], 90, 100);
    const [lon, lat] = mapToLonLat(p[0] + dx, p[1] + dy);
    expect(lon).toBeGreaterThan(29.9);
    expect(Math.abs(lat - 41)).toBeLessThan(0.1);
    const chart = (Math.atan2(dx, dy) * 180) / Math.PI;
    expect(trueBearing(chart, p[0], p[1])).toBeCloseTo(90, 5);
  });
});

describe('point weather', () => {
  const fronts = TURKEY.base.fronts;

  it('puts the towns in the right part of the wave', () => {
    expect(zoneAt(mapOf(TOWNS[0]), fronts).zone).toBe('postCold'); // İstanbul, behind the cold front
    expect(zoneAt(mapOf(TOWNS[1]), fronts).zone).toBe('warmSector'); // Ankara
    expect(zoneAt(at(30.5, 40.6), fronts).zone).toBe('coldFront');
  });

  it('measures the side of a front', () => {
    const cold = fronts.find((f) => f.type === 'cold')!;
    // the cold front moves east: Ankara is ahead of it, İzmir behind
    expect(frontDistance(mapOf(TOWNS[1]), cold).signed).toBeGreaterThan(0);
    expect(frontDistance(mapOf(PILOT_FROM), cold).signed).toBeLessThan(0);
  });

  it('gives a warm sector stratus and drizzle, and a Cb squall line by default', () => {
    const ws = weatherAt(mapOf(TOWNS[1]), fronts, TURKEY_SETUP);
    expect(ws.clouds[0].type).toBe('St');
    expect(ws.precip).toBe('drizzle');
    const cf = weatherAt(at(30.5, 40.6), fronts, TURKEY_SETUP);
    expect(cf.cb).toBe(true);
    expect(cf.precip).toBe('thunder');
  });

  it('uses the lower cloud base when both rules are on', () => {
    expect(convectiveBaseFt(10, 4, 'both')).toBe(Math.min(convectiveBaseFt(10, 4, 'phak'), convectiveBaseFt(10, 4, 'mgm')));
  });

  it('cools 2 °C per 1,000 ft', () => {
    expect(tempAloft(10, 5000)).toBe(0);
    expect(freezingLevelFt(10)).toBe(5000);
    expect(freezingLevelFt(-3)).toBe(0);
  });
});

describe('pilot task', () => {
  const A = mapOf(PILOT_FROM);
  const B = mapOf(PILOT_TO);
  const gap = at((30.72 + 30.12) / 2, (40.65 + 39.15) / 2);

  it('scores 0 for the direct route through a thunderstorm', () => {
    const r = evaluateFlight([A, B], 6500, 'ifr', 'both');
    expect(r.cbHit).toBe(true);
    expect(r.score).toBe(0);
  });

  it('rewards the gap between the cells above the cloud', () => {
    const high = evaluateFlight([A, gap, B], 10500, 'ifr', 'both');
    const mid = evaluateFlight([A, gap, B], 6500, 'ifr', 'both');
    expect(high.cbHit).toBe(false);
    expect(high.score).toBeGreaterThan(900);
    expect(mid.icingKm).toBeGreaterThan(0);
    expect(mid.score).toBeLessThan(high.score);
  });

  it('applies the VFR cloud separation', () => {
    const low = evaluateFlight([A, gap, B], 8500, 'vfr', 'both');
    expect(low.vfrKm).toBeGreaterThan(0);
    const ifr = evaluateFlight([A, gap, B], 8500, 'ifr', 'both');
    expect(ifr.vfrKm).toBe(0);
  });

  it('needs 8 km above 10,000 ft only inside the murk', () => {
    const w = weatherAt(mapOf(TOWNS[1]), TURKEY.base.fronts, TURKEY_SETUP);
    expect(flightVisKm(w, 3000)).toBe(w.visKm);
    expect(flightVisKm(w, 11000)).toBeGreaterThanOrEqual(10);
  });

  it('keeps the cells on the cold front', () => {
    for (const c of PILOT_CELLS) expect(zoneAt([c.x, c.y], TURKEY.base.fronts).zone).toBe('coldFront');
  });
});

describe('mariner task', () => {
  const S = mapOf(SEA_FROM);
  const E = mapOf(SEA_TO);

  it('moves the low and its fronts but not the highs', () => {
    const later = scenarioAt(BISCAY, 24);
    const l0 = BISCAY.base.systems.find((s) => s.id === 'L1')!;
    const l1 = later.systems.find((s) => s.id === 'L1')!;
    expect(Math.hypot(l1.x - l0.x, l1.y - l0.y)).toBeCloseTo(42 * 24, 0);
    expect(later.systems.find((s) => s.id === 'H1')).toEqual(BISCAY.base.systems.find((s) => s.id === 'H1'));
  });

  it('meets a gale when leaving at once and sea fog in the warm sector', () => {
    const r = evaluateVoyage([S, E], 0);
    expect(r.galeAtH).not.toBeNull();
    expect(r.score).toBe(0);
    expect(r.fogKm).toBeGreaterThan(0);
  });

  it('rewards waiting for the front to pass', () => {
    const r = evaluateVoyage([S, E], 24);
    expect(r.galeAtH).toBeNull();
    expect(r.landHit).toBe(false);
    expect(r.score).toBeGreaterThanOrEqual(750);
  });

  it('scores 0 for a route over land', () => {
    const r = evaluateVoyage([S, at(0.5, 45), E], 24);
    expect(r.landHit).toBe(true);
    expect(r.score).toBe(0);
  });
});

describe('town forecast', () => {
  it('knows tomorrow after the cold front', () => {
    const ist = townTruth(TOWNS[0]);
    const ank = townTruth(TOWNS[1]);
    const van = townTruth(TOWNS[2]);
    expect(ist.windFrom).toBe('NW');
    expect(ank.then.zone).toBe('postCold');
    expect(ank.temp).toBe('colder');
    expect(van.temp).toBe('warmer');
    expect(van.precip).toBe('rain');
  });

  it('scores each item, half points for a neighbouring wind direction', () => {
    const truth = townTruth(TOWNS[1]);
    expect(scoreForecast(truth, truth).total).toBe(100);
    const off = scoreForecast({ ...truth, windFrom: 'W' }, truth);
    expect(off.items.windFrom).toBe(10);
    expect(off.total).toBe(90);
  });

  it('names directions and wind strengths', () => {
    expect(dir8(350)).toBe('N');
    expect(dir8(310)).toBe('NW');
    expect(strengthOf(5)).toBe('light');
    expect(strengthOf(15)).toBe('moderate');
    expect(strengthOf(30)).toBe('strong');
  });
});

describe('sandbox', () => {
  const sys: PressureSystem[] = [
    { id: 'L1', kind: 'L', x: 0, y: 0, depth: 20, sigma: 700 },
    { id: 'H1', kind: 'H', x: 1500, y: -800, depth: 15, sigma: 900 },
  ];

  it('drifts lows towards the east-north-east and leaves highs', () => {
    const later = drift(sys, 10);
    const [lon0, lat0] = mapToLonLat(0, 0);
    const [lon1, lat1] = mapToLonLat(later[0].x, later[0].y);
    expect(lon1).toBeGreaterThan(lon0);
    expect(lat1).toBeGreaterThan(lat0 - 0.1);
    expect(later[1]).toEqual(sys[1]);
  });

  it('builds fronts from the low centre and new ids', () => {
    const fr = frontsForLow(sys[0]);
    expect(fr.map((f) => f.type)).toEqual(['warm', 'cold']);
    expect(fr[0].points[0]).toEqual([0, 0]);
    expect(nextId(sys, 'L')).toBe('L2');
    expect(nextId(sys, 'H')).toBe('H2');
  });
});
