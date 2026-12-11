import { gradientAt, type PressureSystem, type Trough } from './pressureField';
import { mapToLonLat, type Vec2 } from './geo';

export const OMEGA = 7.2921e-5; // rad/s
export const RHO = 1.225; // kg/m³

/**
 * Cross-isobar angle of the surface wind (FAA-H-8083-28B §10.3): about 10° over the sea,
 * up to 45° over rough land. The model uses 10° over sea and 30° over land; the game's
 * wind question accepts any angle from 10° to 45° over land.
 */
export const INFLOW_SEA_DEG = 10;
export const INFLOW_LAND_DEG = 30;
export const INFLOW_LAND_RANGE: [number, number] = [10, 45];

/**
 * Friction also slows the surface wind. Rule of thumb used by the model: about 70 % of the
 * geostrophic speed over the sea and 50 % over land.
 */
export const SURFACE_FACTOR_SEA = 0.7;
export const SURFACE_FACTOR_LAND = 0.5;

export interface WindVector {
  /** east component, m/s */
  u: number;
  /** north component, m/s */
  v: number;
}

export function coriolis(latDeg: number): number {
  return 2 * OMEGA * Math.sin((latDeg * Math.PI) / 180);
}

/** Rotate a vector counter-clockwise by deg. */
export function rotate([x, y]: Vec2, deg: number): Vec2 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}

/**
 * Geostrophic wind from a pressure gradient in hPa/km: V = (1/ρf) k × ∇p.
 * Northern hemisphere: low pressure on the left, counter-clockwise round a low.
 */
export function geostrophicWind(grad: Vec2, latDeg: number): WindVector {
  const f = coriolis(latDeg);
  const k = 0.1 / (RHO * f); // hPa/km -> Pa/m is ×0.1
  return { u: -grad[1] * k, v: grad[0] * k };
}

/** Surface wind: the geostrophic wind turned towards low pressure by the friction angle. */
export function surfaceWind(grad: Vec2, latDeg: number, inflowDeg: number): WindVector {
  const g = geostrophicWind(grad, latDeg);
  const sign = latDeg >= 0 ? 1 : -1;
  const [u, v] = rotate([g.u, g.v], sign * inflowDeg);
  return { u, v };
}

export function speed(w: WindVector): number {
  return Math.hypot(w.u, w.v);
}

/** Direction the air moves TO, degrees clockwise from north. */
export function directionToDeg(w: WindVector): number {
  return ((Math.atan2(w.u, w.v) * 180) / Math.PI + 360) % 360;
}

/** Meteorological convention: direction the wind blows FROM. */
export function directionFromDeg(w: WindVector): number {
  return (directionToDeg(w) + 180) % 360;
}

/** Smallest absolute difference between two bearings. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d;
}

/** Wind at a map point for the given systems. `isLand` decides the friction angle. */
export function windAt(
  x: number,
  y: number,
  systems: PressureSystem[],
  troughs: Trough[] = [],
  isLand = false,
): WindVector {
  const grad = gradientAt(x, y, systems, troughs);
  const lat = mapToLonLat(x, y)[1];
  const w = surfaceWind(grad, lat, isLand ? INFLOW_LAND_DEG : INFLOW_SEA_DEG);
  const k = isLand ? SURFACE_FACTOR_LAND : SURFACE_FACTOR_SEA;
  return { u: w.u * k, v: w.v * k };
}

/**
 * The accepted arc of "air moves towards" bearings at a point: the geostrophic direction turned
 * towards the low by 10° (sea) or 10°..45° (land).
 */
export function acceptedArc(x: number, y: number, systems: PressureSystem[], troughs: Trough[], isLand: boolean): {
  from: number;
  to: number;
  geostrophic: number;
} {
  const grad = gradientAt(x, y, systems, troughs);
  const lat = mapToLonLat(x, y)[1];
  const g = geostrophicWind(grad, lat);
  const gDir = directionToDeg(g);
  // Turning counter-clockwise (towards the low in the NH) lowers the compass bearing.
  if (isLand) {
    return { from: (gDir - INFLOW_LAND_RANGE[1] + 360) % 360, to: (gDir - INFLOW_LAND_RANGE[0] + 360) % 360, geostrophic: gDir };
  }
  const d = (gDir - INFLOW_SEA_DEG + 360) % 360;
  return { from: d, to: d, geostrophic: gDir };
}

/** Distance in degrees from a bearing to an arc [from..to] measured clockwise. 0 when inside. */
export function distanceToArc(bearing: number, from: number, to: number): number {
  const span = (to - from + 360) % 360;
  const rel = (bearing - from + 360) % 360;
  if (rel <= span) return 0;
  return Math.min(angleDiff(bearing, from), angleDiff(bearing, to));
}
