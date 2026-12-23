import { describe, expect, it } from 'vitest';
import { cycloneAt, stageOf, troughsFor } from './cyclone';
import { frontDistance } from './weather';
import { polylineLength } from './fronts';
import { pressureAt, sampleWindow } from './pressureField';
import { isolines } from './isobars';
import { Rng, hashSeed } from './rng';
import { makeWorld, sceneAt } from '../game/world';

const shape = { scale: 1, vigor: 1, tilt: 0 };

describe('cyclone life', () => {
  it('starts as a stationary front, deepens until it occludes, then fills', () => {
    expect(cycloneAt([0, 0], 0, shape).fronts.map((f) => f.type)).toEqual(['stationary']);
    expect(cycloneAt([0, 0], 0.5, shape).fronts.map((f) => f.type).sort()).toEqual(['cold', 'warm']);
    expect(cycloneAt([0, 0], 0.75, shape).fronts.map((f) => f.type).sort()).toEqual(['cold', 'occluded', 'warm']);
    const p = [0, 0.25, 0.5, 0.75, 1].map((l) => cycloneAt([0, 0], l, shape).target);
    expect(Math.min(...p)).toBe(p[3]);
    expect(p[4]).toBeGreaterThan(p[3]);
    expect([0, 0.25, 0.5, 0.75, 1].map(stageOf)).toEqual(['stationary', 'wave', 'mature', 'occlusion', 'dissipation']);
  });

  it('changes without jumps', () => {
    let last = cycloneAt([0, 0], 0.12, shape);
    for (let l = 0.13; l <= 1; l += 0.01) {
      const now = cycloneAt([0, 0], l, shape);
      const a = last.fronts.find((f) => f.id === 'cold')!.points;
      const b = now.fronts.find((f) => f.id === 'cold')!.points;
      expect(Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])))).toBeLessThan(75);
      last = now;
    }
  });

  it('keeps the warm air between the fronts', () => {
    const { fronts } = cycloneAt([0, 0], 0.5, shape);
    const warm = fronts.find((f) => f.id === 'warm')!;
    const cold = fronts.find((f) => f.id === 'cold')!;
    const inside: [number, number] = [150, -700];
    expect(frontDistance(inside, warm).signed).toBeLessThan(0);
    expect(frontDistance(inside, cold).signed).toBeGreaterThan(0);
    expect(polylineLength(cold.points)).toBeGreaterThan(1200);
  });
});

describe('generated weather', () => {
  it('is the same for the same seed and different for another', () => {
    const at = (seed: number) => sceneAt(makeWorld(new Rng(seed)), 6).systems.map((s) => [s.x, s.y, s.depth]);
    expect(at(5)).toEqual(at(5));
    expect(at(5)).not.toEqual(at(6));
    expect(hashSeed('a', 1)).not.toBe(hashSeed('a', 2));
  });

  it('shows the central pressures it aims for', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = makeWorld(new Rng(seed));
      const sc = sceneAt(w);
      const target = cycloneAt([w.storm.x, w.storm.y], w.storm.life, w.storm.shape).target;
      expect(pressureAt(sc.systems[0].x, sc.systems[0].y, sc.systems, sc.troughs)).toBeCloseTo(target, 0);
    }
  });

  it('skips far troughs without changing the field', () => {
    const { fronts } = cycloneAt([0, 0], 0.6, shape);
    const boxed = troughsFor(fronts);
    const plain = boxed.map(({ box: _box, ...t }) => t);
    for (let x = -2000; x <= 2000; x += 250) for (let y = -2000; y <= 2000; y += 250) expect(Math.abs(pressureAt(x, y, [], boxed) - pressureAt(x, y, [], plain))).toBeLessThan(0.02);
  });

  it('traces closed isobars on any window', () => {
    const g = sampleWindow([-900, -900, 1800, 1800], 70, 70, [{ id: 'L', kind: 'L', x: 0, y: 0, depth: 30, sigma: 500 }]);
    const [ring] = isolines(g, 1000);
    expect(ring.closed).toBe(true);
    const r = ring.points.map((p) => Math.hypot(...p));
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(12);
  });
});
