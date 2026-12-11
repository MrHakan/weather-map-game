import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { sx, type View } from '../map2d/ChartSvg';
import type { Vec2 } from '../sim/geo';

export const MAX_WAYPOINTS = 6;
const HIT_PX = 14;

/**
 * Route with fixed ends and up to six waypoints. Tap the chart to add a waypoint (it goes in
 * the leg closest to the tap), drag a waypoint to move it, use the buttons to undo or clear.
 */
export function useRouteEditor(from: Vec2, to: Vec2, locked: boolean) {
  const [wps, setWps] = useState<Vec2[]>([]);
  const kRef = useRef(10);
  const drag = useRef<number | null>(null);
  const route: Vec2[] = [from, ...wps, to];

  const hit = (p: Vec2) => wps.findIndex((w) => Math.hypot(w[0] - p[0], w[1] - p[1]) < HIT_PX * kRef.current);

  const onDown = (p: Vec2) => {
    if (locked) return;
    const i = hit(p);
    if (i >= 0) {
      drag.current = i;
      return;
    }
    if (wps.length >= MAX_WAYPOINTS) return;
    // insert into the leg whose detour is the smallest
    let best = 0;
    let bestCost = Infinity;
    for (let k = 0; k < route.length - 1; k++) {
      const a = route[k];
      const b = route[k + 1];
      const cost = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (cost < bestCost) {
        bestCost = cost;
        best = k;
      }
    }
    const next = [...wps];
    next.splice(best, 0, p);
    setWps(next);
    drag.current = best;
  };
  const onMove = (p: Vec2) => {
    if (drag.current === null || locked) return;
    const i = drag.current;
    setWps((w) => w.map((q, k) => (k === i ? p : q)));
  };
  const onUp = () => {
    drag.current = null;
  };

  const overlay = (k: number, labels: [string, string], cls = '') => {
    kRef.current = k;
    const d = route.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${-p[1]}`).join('');
    return (
      <g className={`route ${cls}`} data-testid="route">
        <path d={d} className="route-line" strokeWidth={3 * k} />
        {wps.map((w, i) => (
          <circle key={i} cx={w[0]} cy={-w[1]} r={6 * k} className="route-wp" data-testid={`wp-${i}`} />
        ))}
        {[from, to].map((p, i) => (
          <g key={`end${i}`} transform={`translate(${sx(p)[0]},${sx(p)[1]})`} className="route-end">
            <rect x={-6 * k} y={-6 * k} width={12 * k} height={12 * k} />
            <text x={9 * k} y={-8 * k} fontSize={12 * k}>
              {labels[i]}
            </text>
          </g>
        ))}
      </g>
    );
  };

  return {
    route,
    waypoints: wps,
    undo: () => setWps((w) => w.slice(0, -1)),
    clear: () => setWps([]),
    handlers: {
      onPointerDownMap: (p: Vec2) => onDown(p),
      onPointerMoveMap: (p: Vec2) => onMove(p),
      onPointerUpMap: () => onUp(),
    },
    overlay,
  };
}

/** True when the screen is phone-sized; used to zoom charts in. */
export function useNarrow(query = '(max-width: 880px)'): boolean {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return !!m;
}

export type { View, RPointerEvent };
