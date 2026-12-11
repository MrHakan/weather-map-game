import { describe, expect, it } from 'vitest';
import { buildScenario, cycloneStage, CYCLONE_STAGES, LAB_SPECS, REF_FRONTS, REF_SPECS, WIND_ROUNDS } from '../src/game/scenarios';
import { pressureAt } from '../src/sim/pressureField';
import { lonLatToMap, insideMap } from '../src/sim/geo';
import { speed, windAt } from '../src/sim/wind';
import { msToKt } from '../src/sim/units';
import { motionDirection } from '../src/sim/fronts';
import { orderScore, seededShuffle, windGrade, windPoints } from '../src/game/scoring';
import { defaultCloudBase } from '../src/game/roles';

describe('scenarios', () => {
  it('reference chart shows L 976 and H 1032 with occluded, warm and cold fronts', () => {
    const sc = buildScenario(REF_SPECS, REF_FRONTS);
    const L = sc.systems.find((s) => s.id === 'L1')!;
    const H = sc.systems.find((s) => s.id === 'H1')!;
    expect(Math.round(pressureAt(L.x, L.y, sc.systems, sc.troughs))).toBe(976);
    expect(Math.round(pressureAt(H.x, H.y, sc.systems, sc.troughs))).toBe(1032);
    expect(sc.fronts.map((f) => f.type).sort()).toEqual(['cold', 'occluded', 'warm']);
    for (const f of sc.fronts) for (const [x, y] of f.points) expect(insideMap(x, y)).toBe(true);
  });

  it('reference fronts move the textbook way: cold to the east/south-east, warm to the north-east', () => {
    const sc = buildScenario(REF_SPECS, REF_FRONTS);
    const [cx, cy] = motionDirection(sc.fronts.find((f) => f.type === 'cold')!);
    expect(cx).toBeGreaterThan(0.5);
    expect(cy).toBeLessThan(0);
    const [wx, wy] = motionDirection(sc.fronts.find((f) => f.type === 'warm')!);
    expect(wx).toBeGreaterThan(0.3);
    expect(wy).toBeGreaterThan(0.3);
  });

  it('lab scenario hits its target pressures', () => {
    const sc = buildScenario(LAB_SPECS);
    LAB_SPECS.forEach((spec, i) => {
      const s = sc.systems[i];
      expect(Math.round(pressureAt(s.x, s.y, sc.systems))).toBe(spec.target);
    });
  });

  it('every wind question has a probe inside the chart with a clear wind (5–60 kt)', () => {
    for (const r of WIND_ROUNDS) {
      const sc = buildScenario(r.specs);
      const [x, y] = lonLatToMap(r.probe.lon, r.probe.lat);
      expect(insideMap(x, y, 200)).toBe(true);
      const kt = msToKt(speed(windAt(x, y, sc.systems)));
      expect(kt).toBeGreaterThan(5);
      expect(kt).toBeLessThan(60);
    }
  });

  it('cyclone stages: the low deepens to the mature/occluded stage, then fills', () => {
    const central = CYCLONE_STAGES.map((_, i) => {
      const sc = cycloneStage(i);
      const L = sc.systems.find((s) => s.id === 'L1');
      return L ? Math.round(pressureAt(L.x, L.y, sc.systems, sc.troughs)) : null;
    });
    expect(central[0]).toBeNull();
    expect(central[1]!).toBeGreaterThan(central[2]!);
    expect(central[2]!).toBeGreaterThan(central[3]!);
    expect(central[4]!).toBeGreaterThan(central[3]!);
    expect(cycloneStage(0).fronts[0].type).toBe('stationary');
    expect(cycloneStage(3).fronts.some((f) => f.type === 'occluded')).toBe(true);
  });
});

describe('scoring', () => {
  it('wind points and grades', () => {
    expect(windPoints(0)).toBe(100);
    expect(windPoints(5)).toBe(100);
    expect(windPoints(30)).toBe(50);
    expect(windPoints(90)).toBe(0);
    expect(windGrade(8)).toBe('perfect');
    expect(windGrade(20)).toBe('good');
    expect(windGrade(40)).toBe('ok');
    expect(windGrade(100)).toBe('miss');
  });
  it('order score and deterministic shuffle', () => {
    expect(orderScore([0, 1, 2, 3, 4])).toBe(5);
    expect(orderScore([1, 0, 2, 4, 3])).toBe(1);
    expect(seededShuffle([0, 1, 2, 3, 4], 42)).toEqual(seededShuffle([0, 1, 2, 3, 4], 42));
    expect([...seededShuffle([0, 1, 2, 3, 4], 9)].sort()).toEqual([0, 1, 2, 3, 4]);
  });
  it('cloud base default: both for pilots, PHAK otherwise', () => {
    expect(defaultCloudBase('pilot')).toBe('both');
    expect(defaultCloudBase('mariner')).toBe('phak');
    expect(defaultCloudBase('public')).toBe('phak');
    expect(defaultCloudBase(null)).toBe('phak');
  });
});
