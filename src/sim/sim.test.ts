import { describe, expect, it } from 'vitest';
import { lonLatToMap, mapToLonLat } from './geo';
import { BASE_P, gradientAt, pressureAt, sampleGrid, sampleBilinear, type PressureSystem } from './pressureField';
import { allIsobars, isobarLevels, isolines } from './isobars';
import { acceptedArc, angleDiff, directionToDeg, distanceToArc, geostrophicWind, speed, surfaceWind, windAt } from './wind';
import { cloudBase, cloudBaseMgmFt, cloudBasePhakFt, cloudBasePhakFtFromF } from './cloudBase';
import { fogLikely, icingBand } from './hazards';
import { beaufort, compass16, msToKt } from './units';
import { motionDirection, placeSymbols, polylineLength, symbolOutline, type Front } from './fronts';
import { isLandAt, landMaskGrid } from './land';

const low: PressureSystem = { id: 'L', kind: 'L', x: 0, y: 0, depth: 30, sigma: 700 };
const high: PressureSystem = { id: 'H', kind: 'H', x: 0, y: 0, depth: 20, sigma: 800 };

describe('projection', () => {
  it('round-trips lon/lat', () => {
    const [x, y] = lonLatToMap(-10, 55);
    const [lon, lat] = mapToLonLat(x, y);
    expect(lon).toBeCloseTo(-10, 6);
    expect(lat).toBeCloseTo(55, 6);
  });
  it('puts the centre at 5°E 50°N and north up', () => {
    const [x, y] = lonLatToMap(5, 50);
    expect(Math.abs(x)).toBeLessThan(1e-6);
    expect(Math.abs(y)).toBeLessThan(1e-6);
    expect(lonLatToMap(5, 60)[1]).toBeGreaterThan(1000);
  });
});

describe('pressure field', () => {
  it('has the central pressure at a lone low', () => {
    expect(pressureAt(0, 0, [low])).toBeCloseTo(BASE_P - 30, 6);
    expect(pressureAt(5000, 0, [low])).toBeCloseTo(BASE_P, 1);
  });
  it('gradient points away from a low and towards a high', () => {
    const [gx] = gradientAt(500, 0, [low]);
    expect(gx).toBeGreaterThan(0);
    const [hx] = gradientAt(500, 0, [high]);
    expect(hx).toBeLessThan(0);
  });
  it('bilinear sampling matches the analytic field', () => {
    const g = sampleGrid([low]);
    expect(sampleBilinear(g, 123, -456)).toBeCloseTo(pressureAt(123, -456, [low]), 1);
  });
});

describe('isobars', () => {
  it('are drawn every 4 hPa on multiples of 4', () => {
    expect(isobarLevels(981.3, 1013)).toEqual([984, 988, 992, 996, 1000, 1004, 1008, 1012]);
    for (const l of isobarLevels(950, 1050)) expect(l % 4).toBe(0);
  });
  it('form a closed ring of equal pressure round a low', () => {
    const g = sampleGrid([low]);
    const lines = isolines(g, 1000);
    expect(lines).toHaveLength(1);
    expect(lines[0].closed).toBe(true);
    for (const [x, y] of lines[0].points) expect(Math.abs(pressureAt(x, y, [low]) - 1000)).toBeLessThan(0.15);
  });
  it('produces open lines that end at the chart edge', () => {
    const edgeLow: PressureSystem = { ...low, x: -3600, y: 0 };
    const g = sampleGrid([edgeLow]);
    const lines = allIsobars(g, 983, 1012);
    expect(lines.some((l) => !l.closed)).toBe(true);
  });
});

describe('wind', () => {
  // Points round the low, counter-clockwise order: E, N, W, S.
  const ring: [number, number][] = [
    [800, 0],
    [0, 800],
    [-800, 0],
    [0, -800],
  ];
  it('blows counter-clockwise round a low (northern hemisphere)', () => {
    for (const [x, y] of ring) {
      const w = windAt(x, y, [low]);
      // cross product r × v > 0 means counter-clockwise
      expect(x * w.v - y * w.u).toBeGreaterThan(0);
    }
  });
  it('crosses the isobars inwards towards the low near the surface', () => {
    for (const [x, y] of ring) {
      const w = windAt(x, y, [low]);
      expect(x * w.u + y * w.v).toBeLessThan(0); // radial component points inward
    }
  });
  it('blows clockwise and outward round a high', () => {
    for (const [x, y] of ring) {
      const w = windAt(x, y, [high]);
      expect(x * w.v - y * w.u).toBeLessThan(0);
      expect(x * w.u + y * w.v).toBeGreaterThan(0);
    }
  });
  it('is parallel to the isobars aloft (geostrophic) and turned 10° over the sea', () => {
    const grad = gradientAt(800, 0, [low]);
    const g = geostrophicWind(grad, 50);
    expect(directionToDeg(g)).toBeCloseTo(0, 6); // east of a low: northward
    const s = surfaceWind(grad, 50, 10);
    expect(directionToDeg(s)).toBeCloseTo(350, 6);
  });
  it('is stronger where isobars are closer', () => {
    const tight: PressureSystem = { ...low, sigma: 500 };
    const wide: PressureSystem = { ...low, sigma: 1100 };
    expect(speed(windAt(500, 0, [tight]))).toBeGreaterThan(speed(windAt(500, 0, [wide])));
  });
  it('gives a plausible geostrophic speed (4 hPa per 300 km at 50°N ≈ 20 kt)', () => {
    const kt = msToKt(speed(geostrophicWind([4 / 300, 0], 50)));
    expect(kt).toBeGreaterThan(15);
    expect(kt).toBeLessThan(25);
  });
  it('accepts 10°–45° over land and exactly 10° over sea', () => {
    const sea = acceptedArc(800, 0, [low], [], false);
    expect(sea.from).toBeCloseTo(350, 6);
    expect(sea.to).toBeCloseTo(350, 6);
    const land = acceptedArc(800, 0, [low], [], true);
    expect(land.from).toBeCloseTo(315, 6);
    expect(land.to).toBeCloseTo(350, 6);
    expect(distanceToArc(330, land.from, land.to)).toBe(0);
    expect(distanceToArc(0, land.from, land.to)).toBeCloseTo(10, 6);
    expect(angleDiff(350, 10)).toBe(20);
  });
});

describe('cloud base', () => {
  it('PHAK: spread ÷ 4.4 °F × 1000 ft (book example 85/71 °F -> 3,180 ft), metric 10 °C -> 4000 ft', () => {
    expect(Math.floor(cloudBasePhakFtFromF(85, 71) / 10) * 10).toBe(3180);
    expect(cloudBasePhakFt(10, 0)).toBeCloseTo(4000, 6);
  });
  it('MGM: spread ÷ 3 °C × 1000 ft (book example 33/23 °C -> ~3,300 ft)', () => {
    expect(cloudBaseMgmFt(33, 23)).toBeCloseTo(3333.3, 0);
  });
  it('both returns both values, zero spread means base at the surface', () => {
    const r = cloudBase(20, 10, 'both');
    expect(r.phakFt).toBeGreaterThan(r.mgmFt!);
    expect(cloudBase(12, 12, 'both')).toEqual({ phakFt: 0, mgmFt: 0 });
    expect(cloudBase(12, 2, 'phak').mgmFt).toBeUndefined();
  });
});

describe('hazards', () => {
  it('flags icing in cloud from 0 to -20 °C with a peak at -8..-12', () => {
    expect(icingBand(-5, true)).toBe('common');
    expect(icingBand(-10, true)).toBe('peak');
    expect(icingBand(-25, true)).toBe('possible');
    expect(icingBand(-10, false)).toBe('none');
    expect(icingBand(3, true)).toBe('none');
  });
  it('fog rule', () => {
    expect(fogLikely(10, 9.5, 3)).toBe(true);
    expect(fogLikely(10, 9.5, 15)).toBe(false);
  });
});

describe('units', () => {
  it('Beaufort limits follow the Met Office table', () => {
    const cases: [number, number][] = [[0, 0], [1, 1], [3, 1], [4, 2], [10, 3], [11, 4], [21, 5], [22, 6], [33, 7], [34, 8], [40, 8], [41, 9], [55, 10], [63, 11], [64, 12], [90, 12]];
    for (const [kt, f] of cases) expect(beaufort(kt)).toBe(f);
  });
  it('compass points', () => {
    expect(compass16(0)).toBe('N');
    expect(compass16(225)).toBe('SW');
    expect(compass16(350)).toBe('N');
  });
});

describe('fronts', () => {
  const cold: Front = { id: 'c', type: 'cold', points: [[0, 0], [0, -1000]], side: 1 };
  it('places symbols along the line, facing the side of motion', () => {
    const syms = placeSymbols(cold, 200);
    expect(syms).toHaveLength(5);
    // walking south, left is east
    for (const s of syms) expect(s.normal[0]).toBeCloseTo(1, 6);
    expect(motionDirection(cold)[0]).toBeCloseTo(1, 6);
  });
  it('alternates shapes on occluded and sides on stationary fronts', () => {
    const occ = placeSymbols({ ...cold, type: 'occluded' }, 200);
    expect(occ.map((s) => s.shape)).toEqual(['triangle', 'semicircle', 'triangle', 'semicircle', 'triangle']);
    const st = placeSymbols({ ...cold, type: 'stationary' }, 200);
    expect(st[0].normal[0]).toBeCloseTo(1, 6);
    expect(st[1].normal[0]).toBeCloseTo(-1, 6);
  });
  it('triangle apex sits on the normal side', () => {
    const [s] = placeSymbols(cold, 200);
    const tri = symbolOutline(s, 80);
    expect(tri[1][0]).toBeGreaterThan(0);
    expect(polylineLength(cold.points)).toBe(1000);
  });
});

describe('land mask', () => {
  it('knows land from sea', () => {
    const [px, py] = lonLatToMap(2.35, 48.85); // Paris
    expect(isLandAt(px, py)).toBe(true);
    const [ax, ay] = lonLatToMap(-30, 45); // mid Atlantic
    expect(isLandAt(ax, ay)).toBe(false);
    const [bx, by] = lonLatToMap(34, 43.3); // Black Sea
    expect(isLandAt(bx, by)).toBe(false);
    const [kx, ky] = lonLatToMap(32.85, 39.93); // Ankara
    expect(isLandAt(kx, ky)).toBe(true);
  });
  it('grid mask agrees with the point test', () => {
    const nx = 37;
    const ny = 25;
    const mask = landMaskGrid(nx, ny);
    let agree = 0;
    let n = 0;
    // The chart border itself is ambiguous (clipped polygons run along it); test the interior.
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        n++;
        const x = -3600 + (i * 7200) / (nx - 1);
        const y = 2400 - (j * 4800) / (ny - 1);
        if ((mask[j * nx + i] === 1) === isLandAt(x, y)) agree++;
      }
    }
    expect(agree / n).toBeGreaterThan(0.99);
  });
});
