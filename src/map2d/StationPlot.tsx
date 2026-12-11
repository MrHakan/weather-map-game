import type { Vec2 } from '../sim/geo';

export interface StationPlotProps {
  id: string;
  at: Vec2; // map km
  tempC: number;
  dewC: number;
  pressure: number; // hPa
  windKt: number;
  /** direction the wind comes FROM, degrees */
  windFromDeg: number;
  kmPerPx: number;
  selected?: boolean;
  onSelect?: (id: string) => void;
  label: string;
}

/** Coded pressure: tenths of hPa, last three digits (1004.2 -> "042"). FAA-H-8083-28B §25.2.3.4. */
export function codedPressure(p: number): string {
  return String(Math.round(p * 10) % 1000).padStart(3, '0');
}

/** Barb elements for a speed rounded to 5 kt: pennants (50), full (10), half (5). */
export function barbParts(kt: number): { pennants: number; full: number; half: number } {
  let r = Math.round(kt / 5) * 5;
  const pennants = Math.floor(r / 50);
  r -= pennants * 50;
  const full = Math.floor(r / 10);
  r -= full * 10;
  return { pennants, full, half: r >= 5 ? 1 : 0 };
}

export function StationPlot({ id, at, tempC, dewC, pressure, windKt, windFromDeg, kmPerPx, selected, onSelect, label }: StationPlotProps) {
  const k = kmPerPx;
  const r = 5 * k;
  const staff = 34 * k;
  const font = 11 * k;
  const rad = (windFromDeg * Math.PI) / 180;
  // unit vector pointing to where the wind comes from, svg coords (y down)
  const ux = Math.sin(rad);
  const uy = -Math.cos(rad);
  // feathers point towards low pressure: left of the direction the wind goes (NH)
  const fx = uy;
  const fy = -ux;
  const { pennants, full, half } = barbParts(windKt);
  const parts: string[] = [];
  const ex = ux * (r + staff);
  const ey = uy * (r + staff);
  const calm = pennants + full + half === 0;
  if (!calm) parts.push(`M${ux * r},${uy * r}L${ex},${ey}`);
  let pos = 0;
  const gap = 6 * k;
  const flen = 13 * k;
  for (let i = 0; i < pennants; i++) {
    const bx = ex - ux * pos;
    const by = ey - uy * pos;
    const b2x = ex - ux * (pos + gap * 1.1);
    const b2y = ey - uy * (pos + gap * 1.1);
    parts.push(`M${bx},${by}L${bx + fx * flen},${by + fy * flen}L${b2x},${b2y}Z`);
    pos += gap * 1.4;
  }
  for (let i = 0; i < full; i++) {
    const bx = ex - ux * pos;
    const by = ey - uy * pos;
    parts.push(`M${bx},${by}L${bx + fx * flen + ux * 4 * k},${by + fy * flen + uy * 4 * k}`);
    pos += gap;
  }
  if (half) {
    if (pos === 0) pos = gap; // a lone half barb sits one step in from the end
    const bx = ex - ux * pos;
    const by = ey - uy * pos;
    parts.push(`M${bx},${by}L${bx + fx * flen * 0.5 + ux * 2 * k},${by + fy * flen * 0.5 + uy * 2 * k}`);
  }
  return (
    <g
      className={`station${selected ? ' is-selected' : ''}${onSelect ? ' is-clickable' : ''}`}
      transform={`translate(${at[0]},${-at[1]})`}
      onClick={onSelect ? () => onSelect(id) : undefined}
      data-station={id}
    >
      {onSelect && <circle r={30 * k} className="station-hit" />}
      <circle r={r} className="station-dot" />
      {calm && <circle r={r * 1.8} className="station-calm" />}
      <path d={parts.join('')} className="station-barb" />
      <text x={-10 * k} y={-6 * k} fontSize={font} className="station-t" textAnchor="end">
        {Math.round(tempC)}
      </text>
      <text x={-10 * k} y={14 * k} fontSize={font} className="station-td" textAnchor="end">
        {Math.round(dewC)}
      </text>
      <text x={10 * k} y={-6 * k} fontSize={font} className="station-p">
        {codedPressure(pressure)}
      </text>
      <text x={10 * k} y={16 * k} fontSize={font * 0.95} className="station-id">
        {label}
      </text>
    </g>
  );
}
