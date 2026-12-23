import type { Vec2 } from '../../sim/geo';
import { isLandFast } from '../../sim/land';

export function routeLength(pts: Vec2[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return d;
}

/** Points every `step` km along a polyline (corners included), with the distance so far. */
export function sampleRoute(pts: Vec2[], step: number): { at: Vec2; km: number }[] {
  const out: { at: Vec2; km: number }[] = [{ at: pts[0], km: 0 }];
  let km = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) out.push({ at: [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n], km: km + (len * k) / n });
    km += len;
  }
  return out;
}

/** The harbours sit on the coast, so the first and last kilometres may touch land. */
const HARBOUR_KM = 45;

export function landOnRoute(pts: Vec2[]): Vec2 | null {
  const s = sampleRoute(pts, 8);
  const total = s[s.length - 1].km;
  return s.find((p) => p.km > HARBOUR_KM && p.km < total - HARBOUR_KM && isLandFast(p.at[0], p.at[1]))?.at ?? null;
}

/** Where to put a new waypoint: into the leg that gets the smallest detour. */
export function insertWaypoint(route: Vec2[], p: Vec2): number {
  let best = 0;
  let cost = Infinity;
  for (let k = 0; k < route.length - 1; k++) {
    const a = route[k];
    const b = route[k + 1];
    const c = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (c < cost) {
      cost = c;
      best = k;
    }
  }
  return best;
}

/** Three stars close to the best plan the game knows, two for a sound one. */
export function starsFor(score: number, par: number): number {
  if (score <= 0) return 0;
  const r = score / Math.max(1, par);
  return r >= 0.95 ? 3 : r >= 0.8 ? 2 : 1;
}
