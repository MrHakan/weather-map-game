import { geoConicConformal } from 'd3-geo';

/**
 * The chart is a fixed North Atlantic / Europe / Turkey window.
 * Map coordinates are kilometres on a conic conformal projection centred on 5°E 50°N.
 * "Screen" coordinates have y pointing down (SVG / canvas); "map" coordinates have y pointing north.
 */
export const MAP_W = 7200; // km
export const MAP_H = 4800; // km
/** The coastlines reach this far, so a panel over the chart never uncovers the end of the map. */
export const DRAW_W = 9600; // km
export const DRAW_H = 6000; // km
export const EARTH_RADIUS_KM = 6371;

export const projection = geoConicConformal()
  .parallels([35, 65])
  .rotate([-5, 0])
  .center([0, 50])
  .scale(EARTH_RADIUS_KM)
  .translate([0, 0])
  .clipExtent([
    [-DRAW_W / 2, -DRAW_H / 2],
    [DRAW_W / 2, DRAW_H / 2],
  ]);

export type Vec2 = [number, number];

/** lon/lat (degrees) -> map km (y north). */
export function lonLatToMap(lon: number, lat: number): Vec2 {
  const p = projection([lon, lat]);
  if (!p) throw new Error(`Point ${lon},${lat} is outside the projection`);
  return [p[0], -p[1]];
}

/** map km (y north) -> lon/lat degrees. */
export function mapToLonLat(x: number, y: number): Vec2 {
  const p = projection.invert?.([x, -y]);
  if (!p) throw new Error('Projection has no inverse');
  return [p[0], p[1]];
}

export function insideMap(x: number, y: number, margin = 0): boolean {
  return Math.abs(x) <= MAP_W / 2 - margin && Math.abs(y) <= MAP_H / 2 - margin;
}

export function clampToMap(x: number, y: number, margin = 150): Vec2 {
  const hx = MAP_W / 2 - margin;
  const hy = MAP_H / 2 - margin;
  return [Math.max(-hx, Math.min(hx, x)), Math.max(-hy, Math.min(hy, y))];
}

/**
 * Clockwise angle in degrees from "up" on the chart to true north at a map point. On a conic
 * chart the meridians lean towards the pole, so over Turkey north is about 20° left of up.
 */
export function northAngleDeg(x: number, y: number): number {
  const [lon, lat] = mapToLonLat(x, y);
  const [x2, y2] = lonLatToMap(lon, Math.min(89.9, lat + 0.05));
  return (Math.atan2(x2 - x, y2 - y) * 180) / Math.PI;
}

/** A bearing measured on the chart (clockwise from up) as a true bearing (clockwise from north). */
export function trueBearing(chartDeg: number, x: number, y: number): number {
  return (((chartDeg - northAngleDeg(x, y)) % 360) + 360) % 360;
}

/** Map vector (km per unit) for a true bearing at a point; the projection is conformal, so this is exact locally. */
export function vectorForBearing(x: number, y: number, bearingDeg: number, length = 1): Vec2 {
  const b = ((bearingDeg + northAngleDeg(x, y)) * Math.PI) / 180;
  return [length * Math.sin(b), length * Math.cos(b)];
}
