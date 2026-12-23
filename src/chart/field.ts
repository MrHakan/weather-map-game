/** Anything the chart can draw isobars from: the analytic model, or a grid of real data. */
import { gradientAt, pressureAt, sampleBilinear, type Grid } from '../sim/pressureField';
import { mapToLonLat } from '../sim/geo';
import { INFLOW_LAND_DEG, INFLOW_SEA_DEG, SURFACE_FACTOR_LAND, SURFACE_FACTOR_SEA, surfaceWind, type WindVector } from '../sim/wind';
import { isLandFast } from '../sim/land';
import type { Scene } from '../sim/observe';

export interface Field {
  pressure(x: number, y: number): number;
  /** surface wind in m/s on the chart's axes */
  wind(x: number, y: number): WindVector;
}

function windFrom(grad: [number, number], x: number, y: number): WindVector {
  const land = isLandFast(x, y);
  const w = surfaceWind(grad, mapToLonLat(x, y)[1], land ? INFLOW_LAND_DEG : INFLOW_SEA_DEG);
  const k = land ? SURFACE_FACTOR_LAND : SURFACE_FACTOR_SEA;
  return { u: w.u * k, v: w.v * k };
}

export function sceneField(sc: Pick<Scene, 'systems' | 'troughs'>): Field {
  return {
    pressure: (x, y) => pressureAt(x, y, sc.systems, sc.troughs),
    wind: (x, y) => windFrom(gradientAt(x, y, sc.systems, sc.troughs), x, y),
  };
}

export function functionField(p: (x: number, y: number) => number): Field {
  const h = 20;
  return {
    pressure: p,
    wind: (x, y) => windFrom([(p(x + h, y) - p(x - h, y)) / (2 * h), (p(x, y + h) - p(x, y - h)) / (2 * h)], x, y),
  };
}

export const gridField = (g: Grid): Field => {
  const h = Math.max(20, g.dx);
  const p = (x: number, y: number) => sampleBilinear(g, x, y);
  return {
    pressure: p,
    wind: (x, y) => windFrom([(p(x + h, y) - p(x - h, y)) / (2 * h), (p(x, y + h) - p(x, y - h)) / (2 * h)], x, y),
  };
};
