import type { Vec2 } from '../../sim/geo';
import { angleDiff, distanceToArc } from '../../sim/wind';
import { distToPolyline } from '../../sim/pressureField';
import { polylineLength, pointAt } from '../../sim/fronts';
import type { ArrowQ, BearingQ, DrawQ } from './types';

export const chartBearing = (a: Vec2, b: Vec2) => ((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI + 360) % 360;

/** Full marks up to `free` degrees off, none from `none` degrees. */
const ramp = (err: number, free: number, none: number) => Math.round(100 * Math.max(0, Math.min(1, (none - err) / (none - free))));

export function scoreArrow(q: ArrowQ, bearing: number): { points: number; off: number } {
  const off = distanceToArc(bearing, q.arc.from, q.arc.to);
  return { off, points: ramp(off, 8, 55) };
}

export function scoreBearing(q: BearingQ, tap: Vec2): { points: number; off: number } {
  const off = angleDiff(chartBearing(q.at, tap), q.bearing);
  return { off, points: ramp(off, 20, 80) };
}

/** Even samples along a polyline. */
export function resample(pts: Vec2[], n: number): Vec2[] {
  const len = polylineLength(pts);
  return Array.from({ length: n }, (_, i) => pointAt(pts, (len * i) / (n - 1)).at);
}

/**
 * How well a drawn line follows the real front: the mean distance in both directions, so a short
 * stroke that touches the front once does not count as the whole front.
 */
export function scoreStroke(q: Pick<DrawQ, 'truth'>, stroke: Vec2[]): { points: number; meanKm: number; covered: number } {
  const mine = resample(stroke, 40);
  const real = resample(q.truth, 40);
  const a = mine.reduce((s, p) => s + distToPolyline(p[0], p[1], q.truth), 0) / mine.length;
  const gaps = real.map((p) => distToPolyline(p[0], p[1], stroke));
  const b = gaps.reduce((s, d) => s + d, 0) / gaps.length;
  const meanKm = Math.max(a, b);
  const covered = gaps.filter((d) => d < 150).length / gaps.length;
  return { meanKm, covered, points: ramp(meanKm, 45, 320) };
}
