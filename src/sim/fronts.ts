import type { Vec2 } from './geo';

export type FrontType = 'warm' | 'cold' | 'stationary' | 'occluded';

export interface Front {
  id: string;
  type: FrontType;
  /** map km, y north */
  points: Vec2[];
  /**
   * Which side of the line (walking from the first point to the last) the symbols are on.
   * +1 = left, -1 = right. Symbols face the direction the front moves (for a stationary
   * front: the triangles; its semicircles sit on the other side).
   */
  side: 1 | -1;
}

/** Typical speeds from FAA-H-8083-28B §11.3: warm 10–25 mph, cold 25–30 mph (up to 60). */
export const FRONT_SPEED_MPH: Record<FrontType, [number, number] | null> = {
  warm: [10, 25],
  cold: [25, 30],
  stationary: [0, 0],
  occluded: null,
};

export const FRONT_COLORS = {
  warm: '#d7263d',
  cold: '#1f5fd1',
  occluded: '#7b3fb0',
} as const;

export type SymbolShape = 'triangle' | 'semicircle';

export interface FrontSymbol {
  shape: SymbolShape;
  color: string;
  /** base centre on the line, map km */
  at: Vec2;
  /** unit tangent along the line */
  tangent: Vec2;
  /** unit normal pointing to the symbol's side */
  normal: Vec2;
}

export function polylineLength(pts: Vec2[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return len;
}

/** Point and unit tangent at distance s along the polyline. */
export function pointAt(pts: Vec2[], s: number): { at: Vec2; tangent: Vec2 } {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const seg = Math.hypot(bx - ax, by - ay);
    if (seg === 0) continue;
    if (acc + seg >= s || i === pts.length - 2) {
      const t = Math.max(0, Math.min(1, (s - acc) / seg));
      return { at: [ax + (bx - ax) * t, ay + (by - ay) * t], tangent: [(bx - ax) / seg, (by - ay) / seg] };
    }
    acc += seg;
  }
  const last = pts[pts.length - 1];
  return { at: last, tangent: [1, 0] };
}

/** Left normal of a tangent (map coordinates, y north). */
export function leftNormal([tx, ty]: Vec2): Vec2 {
  return [-ty, tx];
}

/**
 * Place chart symbols along a front every `spacing` km, starting half a spacing in.
 * Cold: blue triangles. Warm: red semicircles. Occluded: purple, alternating, same side.
 * Stationary: alternating blue triangles (on `side`) and red semicircles (opposite side).
 */
export function placeSymbols(front: Front, spacing: number): FrontSymbol[] {
  const len = polylineLength(front.points);
  const out: FrontSymbol[] = [];
  let k = 0;
  for (let s = spacing / 2; s < len; s += spacing, k++) {
    const { at, tangent } = pointAt(front.points, s);
    const n = leftNormal(tangent);
    const normal: Vec2 = [n[0] * front.side, n[1] * front.side];
    switch (front.type) {
      case 'cold':
        out.push({ shape: 'triangle', color: FRONT_COLORS.cold, at, tangent, normal });
        break;
      case 'warm':
        out.push({ shape: 'semicircle', color: FRONT_COLORS.warm, at, tangent, normal });
        break;
      case 'occluded':
        out.push({ shape: k % 2 === 0 ? 'triangle' : 'semicircle', color: FRONT_COLORS.occluded, at, tangent, normal });
        break;
      case 'stationary':
        if (k % 2 === 0) out.push({ shape: 'triangle', color: FRONT_COLORS.cold, at, tangent, normal });
        else out.push({ shape: 'semicircle', color: FRONT_COLORS.warm, at, tangent, normal: [-normal[0], -normal[1]] });
        break;
    }
  }
  return out;
}

/** Polygon (map km) for one symbol. `size` is the base width in km. */
export function symbolOutline(sym: FrontSymbol, size: number): Vec2[] {
  const [x, y] = sym.at;
  const [tx, ty] = sym.tangent;
  const [nx, ny] = sym.normal;
  const h = size / 2;
  if (sym.shape === 'triangle') {
    return [
      [x - tx * h, y - ty * h],
      [x + nx * size * 0.8, y + ny * size * 0.8],
      [x + tx * h, y + ty * h],
    ];
  }
  const pts: Vec2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * i) / steps; // 0..π from -tangent side over the normal to +tangent side
    const c = -Math.cos(a) * h;
    const s = Math.sin(a) * h;
    pts.push([x + tx * c + nx * s, y + ty * c + ny * s]);
  }
  return pts;
}

/** The direction (unit vector) a front is moving: the side its symbols face (triangles for stationary). */
export function motionDirection(front: Front): Vec2 {
  const mid = pointAt(front.points, polylineLength(front.points) / 2);
  const n = leftNormal(mid.tangent);
  return [n[0] * front.side, n[1] * front.side];
}

export function translateFront(f: Front, dx: number, dy: number): Front {
  return { ...f, points: f.points.map(([x, y]) => [x + dx, y + dy] as Vec2) };
}
