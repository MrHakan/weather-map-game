import { lonLatToMap, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem, type SystemKind, type Trough } from '../sim/pressureField';
import type { Front, FrontType } from '../sim/fronts';

export interface Scenario {
  systems: PressureSystem[];
  fronts: Front[];
  troughs: Trough[];
}

export interface SystemSpec {
  id: string;
  kind: SystemKind;
  lon: number;
  lat: number;
  /** central pressure to aim for, hPa */
  target: number;
  sigma: number;
}

export interface FrontSpec {
  id: string;
  type: FrontType;
  /** km offsets from the anchor point (x east, y north) */
  offsets: Vec2[];
  side: 1 | -1;
}

export const FRONT_TROUGH_DEPTH = 2.5;
export const FRONT_TROUGH_WIDTH = 110;

export function troughsFor(fronts: Front[]): Trough[] {
  return fronts.map((f) => ({ points: f.points, depth: FRONT_TROUGH_DEPTH, width: FRONT_TROUGH_WIDTH }));
}

/** Adjust depths until every centre shows its target pressure (neighbours and troughs included). */
export function tuneDepths(systems: PressureSystem[], targets: number[], troughs: Trough[] = []): PressureSystem[] {
  const out = systems.map((s) => ({ ...s }));
  for (let iter = 0; iter < 12; iter++) {
    out.forEach((s, i) => {
      const p = pressureAt(s.x, s.y, out, troughs);
      const err = p - targets[i];
      s.depth = Math.max(1, s.kind === 'L' ? s.depth + err : s.depth - err);
    });
  }
  return out;
}

export function buildScenario(specs: SystemSpec[], fronts: FrontSpec[] = [], anchor?: Vec2): Scenario {
  const systems: PressureSystem[] = specs.map((s) => {
    const [x, y] = lonLatToMap(s.lon, s.lat);
    return { id: s.id, kind: s.kind, x, y, depth: Math.abs(s.target - 1013), sigma: s.sigma };
  });
  const base = anchor ?? (systems[0] ? ([systems[0].x, systems[0].y] as Vec2) : ([0, 0] as Vec2));
  const fr: Front[] = fronts.map((f) => ({
    id: f.id,
    type: f.type,
    side: f.side,
    points: f.offsets.map(([dx, dy]) => [base[0] + dx, base[1] + dy] as Vec2),
  }));
  const troughs = troughsFor(fr);
  return { systems: tuneDepths(systems, specs.map((s) => s.target), troughs), fronts: fr, troughs };
}

/** Re-run the depth tuning after a system was moved, keeping the central pressures. */
export function retune(systems: PressureSystem[], targets: Record<string, number>, troughs: Trough[] = []): PressureSystem[] {
  return tuneDepths(systems, systems.map((s) => targets[s.id] ?? (s.kind === 'L' ? 1013 - s.depth : 1013 + s.depth)), troughs);
}

// ---------------------------------------------------------------------------------------------
// Chapter 1: pressure lab
// ---------------------------------------------------------------------------------------------

export const LAB_SPECS: SystemSpec[] = [
  { id: 'L1', kind: 'L', lon: -15, lat: 57, target: 988, sigma: 750 },
  { id: 'H1', kind: 'H', lon: 14, lat: 45, target: 1028, sigma: 900 },
];

export interface WindRound {
  specs: SystemSpec[];
  probe: { lon: number; lat: number };
}

/** Five wind questions: sea and land, round lows and highs, Atlantic to Anatolia. */
export const WIND_ROUNDS: WindRound[] = [
  { specs: [{ id: 'L1', kind: 'L', lon: -20, lat: 55, target: 984, sigma: 700 }], probe: { lon: -20, lat: 49.5 } },
  { specs: [{ id: 'H1', kind: 'H', lon: 10, lat: 49, target: 1030, sigma: 800 }], probe: { lon: 10, lat: 52.5 } },
  {
    specs: [
      { id: 'L1', kind: 'L', lon: -12, lat: 60, target: 976, sigma: 800 },
      { id: 'H1', kind: 'H', lon: -20, lat: 40, target: 1028, sigma: 900 },
    ],
    probe: { lon: -12, lat: 50 },
  },
  { specs: [{ id: 'L1', kind: 'L', lon: 9, lat: 44.2, target: 1000, sigma: 450 }], probe: { lon: 11, lat: 39.5 } },
  {
    specs: [
      { id: 'H1', kind: 'H', lon: 42, lat: 52, target: 1036, sigma: 900 },
      { id: 'L1', kind: 'L', lon: 34, lat: 43, target: 1004, sigma: 500 },
    ],
    probe: { lon: 33, lat: 39 },
  },
];

// ---------------------------------------------------------------------------------------------
// Chapter 2: the reference chart (as in the reel: L 976, H 1032, occluded + warm + cold front)
// ---------------------------------------------------------------------------------------------

export const REF_SPECS: SystemSpec[] = [
  { id: 'L1', kind: 'L', lon: -18, lat: 56, target: 976, sigma: 800 },
  { id: 'H1', kind: 'H', lon: 14, lat: 46, target: 1032, sigma: 900 },
];

export const REF_FRONTS: FrontSpec[] = [
  { id: 'occ', type: 'occluded', side: 1, offsets: [[0, 0], [250, 120], [520, 80], [700, -60]] },
  { id: 'warm', type: 'warm', side: 1, offsets: [[700, -60], [950, -300], [1150, -560]] },
  { id: 'cold', type: 'cold', side: 1, offsets: [[700, -60], [520, -420], [250, -800], [-100, -1150], [-450, -1400]] },
];

/** Stations for the front questions, as km offsets from the low. */
export const REF_STATIONS: Record<'S1' | 'S2', Vec2> = {
  S1: [760, -520], // warm sector, ahead of the cold front
  S2: [1250, -150], // cold air ahead of the warm front
};

// ---------------------------------------------------------------------------------------------
// Chapter 3: wave cyclone life cycle (FAA-H-8083-28B §11.4)
// ---------------------------------------------------------------------------------------------

export const CYCLONE_ANCHOR = { lon: -12, lat: 50 };

interface StageDef {
  systems: { id: string; kind: SystemKind; dx: number; dy: number; target: number; sigma: number }[];
  fronts: FrontSpec[];
}

export const CYCLONE_STAGES: StageDef[] = [
  {
    systems: [
      { id: 'HN', kind: 'H', dx: 0, dy: 1300, target: 1024, sigma: 1000 },
      { id: 'HS', kind: 'H', dx: 300, dy: -1300, target: 1026, sigma: 1000 },
    ],
    fronts: [{ id: 'st', type: 'stationary', side: -1, offsets: [[-1700, 60], [-800, -20], [0, 20], [900, -30], [1800, 40]] }],
  },
  {
    systems: [
      { id: 'L1', kind: 'L', dx: 0, dy: 0, target: 1006, sigma: 450 },
      { id: 'HN', kind: 'H', dx: 0, dy: 1300, target: 1024, sigma: 1000 },
      { id: 'HS', kind: 'H', dx: 300, dy: -1300, target: 1026, sigma: 1000 },
    ],
    fronts: [
      { id: 'warm', type: 'warm', side: 1, offsets: [[0, 0], [450, -60], [900, -40], [1800, 40]] },
      { id: 'cold', type: 'cold', side: 1, offsets: [[0, 0], [-350, -200], [-900, -150], [-1700, 60]] },
    ],
  },
  {
    systems: [
      { id: 'L1', kind: 'L', dx: 0, dy: 0, target: 996, sigma: 600 },
      { id: 'HN', kind: 'H', dx: -300, dy: 1400, target: 1024, sigma: 1000 },
      { id: 'HS', kind: 'H', dx: 600, dy: -1500, target: 1026, sigma: 1000 },
    ],
    fronts: [
      { id: 'warm', type: 'warm', side: 1, offsets: [[0, 0], [400, -250], [900, -550]] },
      { id: 'cold', type: 'cold', side: 1, offsets: [[0, 0], [-150, -400], [-450, -850], [-800, -1150]] },
    ],
  },
  {
    systems: [
      { id: 'L1', kind: 'L', dx: 0, dy: 0, target: 980, sigma: 750 },
      { id: 'HN', kind: 'H', dx: -500, dy: 1500, target: 1022, sigma: 1000 },
      { id: 'HS', kind: 'H', dx: 900, dy: -1600, target: 1026, sigma: 1000 },
    ],
    fronts: [
      { id: 'occ', type: 'occluded', side: 1, offsets: [[0, 0], [300, -80], [550, -200]] },
      { id: 'warm', type: 'warm', side: 1, offsets: [[550, -200], [850, -480], [1150, -750]] },
      { id: 'cold', type: 'cold', side: 1, offsets: [[550, -200], [400, -550], [100, -950], [-300, -1250]] },
    ],
  },
  {
    systems: [
      { id: 'L1', kind: 'L', dx: 0, dy: 0, target: 998, sigma: 900 },
      { id: 'HN', kind: 'H', dx: -600, dy: 1500, target: 1020, sigma: 1000 },
      { id: 'HS', kind: 'H', dx: 1000, dy: -1600, target: 1024, sigma: 1000 },
    ],
    fronts: [{ id: 'occ', type: 'occluded', side: 1, offsets: [[0, 0], [350, -50], [700, -250], [900, -500]] }],
  },
];

export function cycloneStage(i: number): Scenario {
  const def = CYCLONE_STAGES[i];
  const [ax, ay] = lonLatToMap(CYCLONE_ANCHOR.lon, CYCLONE_ANCHOR.lat);
  const systems: PressureSystem[] = def.systems.map((s) => ({
    id: s.id,
    kind: s.kind,
    x: ax + s.dx,
    y: ay + s.dy,
    depth: Math.abs(s.target - 1013),
    sigma: s.sigma,
  }));
  const fronts: Front[] = def.fronts.map((f) => ({
    id: f.id,
    type: f.type,
    side: f.side,
    points: f.offsets.map(([dx, dy]) => [ax + dx, ay + dy] as Vec2),
  }));
  const troughs = troughsFor(fronts.filter((f) => f.type !== 'stationary'));
  return { systems: tuneDepths(systems, def.systems.map((s) => s.target), troughs), fronts, troughs };
}
