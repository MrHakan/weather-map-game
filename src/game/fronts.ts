import { curve } from '../sim/cyclone';
import type { Front, FrontType } from '../sim/fronts';
import type { Vec2 } from '../sim/geo';
import { resample } from './questions/score';

/** A front from a freehand stroke: even points, smoothed, symbols on the left of the stroke. */
export function strokeToFront(stroke: Vec2[], type: FrontType, id: string): Front {
  const len = stroke.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - stroke[i - 1][0], p[1] - stroke[i - 1][1]) : 0), 0);
  const n = Math.max(4, Math.min(14, Math.round(len / 160)));
  const pts = resample(stroke, n * 3);
  const calm = Array.from({ length: n }, (_, i) => {
    const c = Math.round((i / (n - 1)) * (pts.length - 1));
    const w = [c - 1, c, c + 1].filter((k) => k >= 0 && k < pts.length);
    return i === 0 || i === n - 1 ? pts[c] : ([w.reduce((a, k) => a + pts[k][0], 0) / w.length, w.reduce((a, k) => a + pts[k][1], 0) / w.length] as Vec2);
  });
  return { id, type, side: 1, points: curve(calm, 5) };
}
