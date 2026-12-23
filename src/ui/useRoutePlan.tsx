import { useState } from 'react';
import type { Vec2 } from '../sim/geo';
import { clampToMap } from '../sim/geo';
import { insertWaypoint } from '../game/missions/route';
import { Handle, type ChartApi } from '../chart/Chart';
import { useT } from '../i18n';

export const MAX_WAYPOINTS = 6;

/** A route with fixed ends: tap the chart to add a waypoint, drag it to move it. */
export function useRoutePlan(from: Vec2, to: Vec2, start: Vec2[], locked: boolean) {
  const t = useT();
  const [wps, setWps] = useState<Vec2[]>(start);
  const route = [from, ...wps, to];
  const add = (p: Vec2) => {
    if (locked || wps.length >= MAX_WAYPOINTS) return;
    const i = insertWaypoint(route, p);
    setWps([...wps.slice(0, i), p, ...wps.slice(i)]);
  };
  const overlay = (api: ChartApi, names: [string, string], bad: boolean) => {
    const px = route.map(api.P);
    const d = px.map((p, i) => `${i ? 'L' : 'M'}${p.join(',')}`).join('');
    return (
      <g className={`route${bad ? ' is-bad' : ''}`} data-testid="route">
        <path d={d} className="route-under" />
        <path d={d} className="route-line" />
        {[px[0], px[px.length - 1]].map((p, i) => (
          <g key={i} transform={`translate(${p.join(',')})`} className="route-end">
            <rect x="-6" y="-6" width="12" height="12" rx="2" />
            <text x="0" y={px[0][1] < px[px.length - 1][1] === (i === 0) ? -15 : 24}>{names[i]}</text>
          </g>
        ))}
        {!locked &&
          wps.map((w, i) => (
            <Handle key={i} api={api} at={w} r={22} stepKm={25} label={t('mission.waypoint', { n: i + 1 })} onMove={(p) => setWps((v) => v.map((q, k) => (k === i ? clampToMap(p[0], p[1], 60) : q)))} testId={`wp-${i}`}>
              <circle r="7.5" className="route-wp" />
            </Handle>
          ))}
      </g>
    );
  };
  return { route, wps, add, overlay, undo: () => setWps((v) => v.slice(0, -1)), reset: () => setWps(start), set: setWps };
}
