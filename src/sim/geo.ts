import { geoConicConformal } from 'd3-geo';

/**
 * The chart is a fixed North Atlantic / Europe / Turkey window.
 * Map coordinates are kilometres on a conic conformal projection centred on 5°E 50°N.
 * "Screen" coordinates have y pointing down (SVG / canvas); "map" coordinates have y pointing north.
 */
export const MAP_W = 7200; // km
export const MAP_H = 4800; // km
export const EARTH_RADIUS_KM = 6371;

export const projection = geoConicConformal()
  .parallels([35, 65])
  .rotate([-5, 0])
  .center([0, 50])
  .scale(EARTH_RADIUS_KM)
  .translate([0, 0])
  .clipExtent([
    [-MAP_W / 2, -MAP_H / 2],
    [MAP_W / 2, MAP_H / 2],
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
