/** Draws the chart on any 2D canvas: the screen, the texture of the 3D sheet, or a small preview. */
import { geoGraticule, geoPath } from 'd3-geo';
import { DRAW_H, DRAW_W, projection, type Vec2 } from '../sim/geo';
import { allIsobars, type Isoline } from '../sim/isobars';
import type { Grid } from '../sim/pressureField';
import { placeSymbols, polylineLength, symbolOutline, type Front, type FrontType } from '../sim/fronts';
import { LAND } from '../sim/land';
import { barbParts, codedPressure, type Observation, type WxMark } from '../sim/observe';
import type { Cam, Size } from './camera';
import { toPx, visible } from './camera';
import type { Field } from './field';
import type { Theme } from './theme';

export const DISPLAY = '"National Park Variable", "Instrument Sans Variable", system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;

let landPath: Path2D | null = null;
let gratPath: Path2D | null = null;

function paths(): { land: Path2D; grat: Path2D } {
  if (!landPath) {
    landPath = new Path2D();
    for (const r of LAND) {
      landPath.moveTo(r[0], r[1]);
      for (let i = 2; i < r.length; i += 2) landPath.lineTo(r[i], r[i + 1]);
      landPath.closePath();
    }
  }
  if (!gratPath) gratPath = new Path2D(geoPath(projection)(geoGraticule().step([10, 10]).extent([[-80, 10], [100, 85]])()) ?? '');
  return { land: landPath, grat: gratPath };
}

export function drawMap(ctx: Ctx, cam: Cam, s: Size, dpr: number, th: Theme): void {
  const { land, grat } = paths();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = th.sea;
  ctx.fillRect(0, 0, s.w, s.h);
  const z = dpr / cam.k;
  ctx.setTransform(z, 0, 0, z, (s.w / 2) * dpr - cam.x * z, (s.h / 2) * dpr + cam.y * z);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // the pale band along the coast that printed charts have
  ctx.strokeStyle = th.shoal;
  ctx.lineWidth = 9 * cam.k;
  ctx.stroke(land);
  ctx.strokeStyle = th.faint;
  ctx.lineWidth = cam.k;
  ctx.stroke(grat);
  ctx.fillStyle = th.land;
  ctx.fill(land, 'evenodd');
  ctx.strokeStyle = th.coast;
  ctx.lineWidth = 1.1 * cam.k;
  ctx.stroke(land);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// --- isobars -----------------------------------------------------------------------------------

export interface IsobarSet {
  lines: Isoline[];
  /** window the grid covers, map km [west, south, width, height] */
  win: [number, number, number, number];
  k: number;
}

/** Trace the isobars for the visible part of the chart plus a margin, `cell` pixels per grid step. */
export function traceIsobars(field: Field, cam: Cam, s: Size, cell = 9, margin = 0.2, step = 4): IsobarSet {
  const [vx, vy, vw, vh] = visible(cam, s);
  const x0 = Math.max(-DRAW_W / 2, vx - vw * margin);
  const y0 = Math.max(-DRAW_H / 2, vy - vh * margin);
  const x1 = Math.min(DRAW_W / 2, vx + vw * (1 + margin));
  const y1 = Math.min(DRAW_H / 2, vy + vh * (1 + margin));
  const km = Math.max(6, cell * cam.k);
  const nx = Math.max(8, Math.ceil((x1 - x0) / km) + 1);
  const ny = Math.max(8, Math.ceil((y1 - y0) / km) + 1);
  const dx = (x1 - x0) / (nx - 1);
  const dy = (y1 - y0) / (ny - 1);
  const values = new Float64Array(nx * ny);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v = field.pressure(x0 + i * dx, y1 - j * dy);
      values[j * nx + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const g: Grid = { nx, ny, x0, y0: y1, dx, dy, values };
  return { lines: allIsobars(g, lo, hi, step), win: [x0, y0, x1 - x0, y1 - y0], k: cam.k };
}

export function covers(set: IsobarSet, cam: Cam, s: Size): boolean {
  const [vx, vy, vw, vh] = visible(cam, s);
  const [x, y, w, h] = set.win;
  const e = 1;
  const okX = x <= Math.max(vx, -DRAW_W / 2) + e && x + w >= Math.min(vx + vw, DRAW_W / 2) - e;
  const okY = y <= Math.max(vy, -DRAW_H / 2) + e && y + h >= Math.min(vy + vh, DRAW_H / 2) - e;
  return okX && okY && cam.k > set.k * 0.62 && cam.k < set.k * 1.5;
}

interface Placed {
  at: Vec2;
  text: string;
}

/** Stroke a polyline but leave a gap of `gap` px centred at arc length s0: the label breaks the line. */
function strokeWithGaps(ctx: Ctx, pts: Vec2[], gaps: { s: number; g: number }[]): void {
  ctx.beginPath();
  let acc = 0;
  let pen = false;
  const hidden = (s: number) => gaps.some((q) => Math.abs(s - q.s) < q.g / 2);
  for (let i = 0; i < pts.length; i++) {
    if (i) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (hidden(acc)) {
      pen = false;
      continue;
    }
    if (pen) ctx.lineTo(pts[i][0], pts[i][1]);
    else ctx.moveTo(pts[i][0], pts[i][1]);
    pen = true;
  }
  ctx.stroke();
}

/** Insert points so no step is longer than `max` px; the gap for a label then has clean ends. */
function densify(pts: Vec2[], max: number): Vec2[] {
  const out: Vec2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / max);
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

export interface IsobarStyle {
  /** points (px) labels must stay clear of */
  avoid?: Vec2[];
  labels?: boolean;
  /** px boxes [x, y, w, h] where no line may be drawn (menu labels on the home chart) */
  holes?: [number, number, number, number][];
  weight?: number;
}

export function drawIsobars(ctx: Ctx, set: IsobarSet, cam: Cam, s: Size, th: Theme, st: IsobarStyle = {}): void {
  const placed: Placed[] = [];
  const avoid = st.avoid ?? [];
  const weight = st.weight ?? 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.font = `600 12.5px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const order = set.lines.map((_, i) => i).sort((a, b) => set.lines[b].points.length - set.lines[a].points.length);
  const m = 26;
  for (const li of order) {
    const line = set.lines[li];
    const raw = line.points.map((p) => toPx(cam, s, p));
    // a speck of a ring right under the letter says nothing
    if (line.closed && polylineLength(raw) < 130) continue;
    const pts = densify(raw, 5);
    const major = line.level % 20 === 0;
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = (major ? 2.1 : 1.25) * weight;
    const text = String(line.level);
    const gaps: { s: number; g: number }[] = [];
    if (st.holes?.length) {
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const [x, y] = pts[i];
        if (st.holes.some((h) => x > h[0] && x < h[0] + h[2] && y > h[1] && y < h[1] + h[3])) gaps.push({ s: acc, g: 12 });
      }
    }
    if (st.labels !== false && pts.length > 26) {
      // walk the line and take the first calm, uncrowded spots; long lines get a second label
      let acc = 0;
      let last = -Infinity;
      const start = Math.floor(pts.length * (line.closed ? 0.06 : 0.3));
      const cum: number[] = [0];
      for (let i = 1; i < pts.length; i++) cum.push((acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
      for (let n = 0; n < pts.length && gaps.length < 40; n += 3) {
        const i = (start + n) % pts.length;
        const [x, y] = pts[i];
        if (x < m || y < m || x > s.w - m || y > s.h - m) continue;
        if (Math.abs(cum[i] - last) < 1100 || i < 6 || i > pts.length - 7) continue;
        const a = Math.atan2(pts[i + 5][1] - pts[i - 5][1], pts[i + 5][0] - pts[i - 5][0]);
        const b = Math.atan2(pts[i + 2][1] - pts[i - 2][1], pts[i + 2][0] - pts[i - 2][0]);
        if (Math.abs(Math.sin(a - b)) > 0.2) continue;
        if (avoid.some((q) => Math.hypot(q[0] - x, q[1] - y) < 40)) continue;
        if (placed.some((q) => Math.hypot(q.at[0] - x, q.at[1] - y) < (q.text === text ? 220 : 52))) continue;
        placed.push({ at: [x, y], text });
        gaps.push({ s: cum[i], g: ctx.measureText(text).width + 9 });
        last = cum[i];
        let ang = a;
        if (ang > Math.PI / 2) ang -= Math.PI;
        if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.fillStyle = th.ink;
        ctx.fillText(text, 0, 0.5);
        ctx.restore();
      }
    }
    strokeWithGaps(ctx, pts, gaps);
  }
}

// --- fronts ------------------------------------------------------------------------------------

const frontColor = (t: FrontType, th: Theme) => (t === 'warm' ? th.red : t === 'cold' ? th.blue : t === 'occluded' ? th.violet : th.ink);

export interface FrontStyle {
  /** draw this front as a plain ink line without symbols: "what is it?" */
  blank?: string | null;
  highlight?: string | null;
  size?: number;
  width?: number;
}

export function drawFronts(ctx: Ctx, fronts: Front[], cam: Cam, s: Size, th: Theme, st: FrontStyle = {}): void {
  const size = st.size ?? 15;
  const width = st.width ?? 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const f of fronts) {
    const pts = f.points.map((p) => toPx(cam, s, p));
    const trace = () => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    };
    if (st.highlight === f.id || st.blank === f.id) {
      trace();
      ctx.strokeStyle = th.shoal;
      ctx.lineWidth = width + 9;
      ctx.stroke();
    }
    if (st.blank === f.id) {
      trace();
      ctx.setLineDash([2, 9]);
      ctx.strokeStyle = th.ink;
      ctx.lineWidth = width + 2;
      ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    trace();
    if (f.type === 'stationary') {
      ctx.lineWidth = width;
      ctx.lineCap = 'butt';
      ctx.setLineDash([size * 2, size * 2]);
      ctx.strokeStyle = th.blue;
      ctx.stroke();
      ctx.lineDashOffset = size * 2;
      ctx.strokeStyle = th.red;
      ctx.stroke();
      ctx.lineDashOffset = 0;
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
    } else {
      ctx.strokeStyle = frontColor(f.type, th);
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (const sym of placeSymbols(f, size * 2.9 * cam.k)) {
      ctx.fillStyle = f.type === 'occluded' ? th.violet : sym.shape === 'triangle' ? th.blue : th.red;
      ctx.beginPath();
      symbolOutline(sym, size * cam.k).forEach((p, i) => {
        const [x, y] = toPx(cam, s, p);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
}

// --- centres -----------------------------------------------------------------------------------

export interface Centre {
  id: string;
  kind: 'L' | 'H';
  at: Vec2;
  p: number;
}

export function drawCentres(ctx: Ctx, centres: Centre[], letters: { L: string; H: string }, cam: Cam, s: Size, th: Theme, size = 38): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const c of centres) {
    const [x, y] = toPx(cam, s, c.at);
    if (x < -40 || y < -40 || x > s.w + 40 || y > s.h + 40) continue;
    const col = c.kind === 'L' ? th.red : th.blue;
    ctx.font = `800 ${size}px ${DISPLAY}`;
    ctx.strokeStyle = th.shoal;
    ctx.lineWidth = 6;
    ctx.strokeText(letters[c.kind], x, y);
    ctx.fillStyle = col;
    ctx.fillText(letters[c.kind], x, y);
    ctx.font = `700 14px ${DISPLAY}`;
    ctx.lineWidth = 5;
    ctx.strokeText(String(Math.round(c.p)), x, y + size * 0.72);
    ctx.fillStyle = th.ink;
    ctx.fillText(String(Math.round(c.p)), x, y + size * 0.72);
  }
}

// --- stations ----------------------------------------------------------------------------------

/** WMO-style present-weather marks, drawn round (0, 0) in a box of about 14 px × u. */
export function drawWeatherSymbol(ctx: Ctx, wx: WxMark, u: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.7 * u;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const dot = (x: number, y: number, r = 2.1) => {
    ctx.beginPath();
    ctx.arc(x * u, y * u, r * u, 0, Math.PI * 2);
    ctx.fill();
  };
  const line = (...p: number[]) => {
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, p[i] * u, p[i + 1] * u);
    ctx.stroke();
  };
  if (wx === 'rain') {
    dot(-3.4, 0);
    dot(3.4, 0);
  } else if (wx === 'drizzle') {
    for (const x of [-3.4, 3.4]) {
      dot(x, -1.4, 1.8);
      ctx.beginPath();
      ctx.moveTo((x + 1.4) * u, -1.4 * u);
      ctx.quadraticCurveTo((x + 1.6) * u, 2.4 * u, (x - 1.2) * u, 3.8 * u);
      ctx.stroke();
    }
  } else if (wx === 'showers') {
    line(-4.6, 0, 4.6, 0, 0, 7.4, -4.6, 0);
    dot(0, -4, 2);
  } else if (wx === 'thunder') {
    line(-5.5, 6, -5.5, -6, 4.5, -6, 0, -0.4, 5, 5.8);
    line(1.6, 5.2, 5, 5.8, 5, 2.2);
  } else if (wx === 'snow') {
    for (const x of [-4, 4]) for (const a of [0, 60, 120]) {
      const [c, n] = [Math.cos((a * Math.PI) / 180) * 3.2, Math.sin((a * Math.PI) / 180) * 3.2];
      line(x - c, -n, x + c, n);
    }
  } else if (wx === 'fog') {
    line(-6, -4, 6, -4);
    line(-6, 0, 6, 0);
    line(-6, 4, 6, 4);
  }
  ctx.restore();
}

export interface StationStyle {
  scale?: number;
  label?: string;
  selected?: boolean;
  /** leave these parts out: the question asks for them */
  hide?: ('t' | 'td' | 'p' | 'wind' | 'wx')[];
}

export function drawStation(ctx: Ctx, x: number, y: number, o: Observation, th: Theme, st: StationStyle = {}): void {
  const u = st.scale ?? 1;
  const r = 5.4 * u;
  const hide = st.hide ?? [];
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (st.selected) {
    ctx.beginPath();
    ctx.arc(0, 0, 27 * u, 0, Math.PI * 2);
    ctx.fillStyle = th.sheet;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
  }
  // barb: the staff points to where the wind comes from, feathers on the low-pressure side
  if (!hide.includes('wind')) {
    const { pennants, full, half } = barbParts(o.windKt);
    const rad = (o.fromChart * Math.PI) / 180;
    const [ux, uy] = [Math.sin(rad), -Math.cos(rad)];
    const [fx, fy] = [-uy, ux];
    const len = 31 * u;
    ctx.strokeStyle = th.ink;
    ctx.fillStyle = th.ink;
    ctx.lineWidth = 1.7 * u;
    if (pennants + full + half === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const [ex, ey] = [ux * (r + len), uy * (r + len)];
      ctx.beginPath();
      ctx.moveTo(ux * r, uy * r);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      const gap = 5.2 * u;
      const fl = 12 * u;
      let pos = 0;
      for (let i = 0; i < pennants; i++) {
        ctx.beginPath();
        ctx.moveTo(ex - ux * pos, ey - uy * pos);
        ctx.lineTo(ex - ux * pos + fx * fl, ey - uy * pos + fy * fl);
        ctx.lineTo(ex - ux * (pos + gap * 1.2), ey - uy * (pos + gap * 1.2));
        ctx.closePath();
        ctx.fill();
        pos += gap * 1.7;
      }
      const feather = (k: number) => {
        ctx.beginPath();
        ctx.moveTo(ex - ux * pos, ey - uy * pos);
        ctx.lineTo(ex - ux * pos + (fx * fl + ux * 4 * u) * k, ey - uy * pos + (fy * fl + uy * 4 * u) * k);
        ctx.stroke();
        pos += gap;
      };
      for (let i = 0; i < full; i++) feather(1);
      if (half) {
        if (pos === 0) pos = gap;
        feather(0.5);
      }
    }
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = th.sheet;
  ctx.fill();
  if (o.okta > 0) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + (o.okta / 8) * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = th.ink;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = th.ink;
  ctx.lineWidth = 1.7 * u;
  ctx.stroke();
  if (o.okta < 0) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, r * 0.7);
    ctx.lineTo(r * 0.7, -r * 0.7);
    ctx.stroke();
  }

  ctx.font = `700 ${12.5 * u}px ${DISPLAY}`;
  ctx.textBaseline = 'middle';
  const put = (text: string, tx: number, ty: number, align: CanvasTextAlign, color = th.ink) => {
    ctx.textAlign = align;
    ctx.strokeStyle = th.shoal;
    ctx.lineWidth = 3.4 * u;
    ctx.strokeText(text, tx * u, ty * u);
    ctx.fillStyle = color;
    ctx.fillText(text, tx * u, ty * u);
  };
  if (!hide.includes('t')) put(String(Math.round(o.tempC)), -11, -12, 'right');
  if (!hide.includes('td')) put(String(Math.round(o.dewC)), -11, 13, 'right');
  if (!hide.includes('p')) put(codedPressure(o.pressure), 11, -11, 'left');
  const wx: WxMark = o.mark ?? (o.wx.seaFog ? 'fog' : o.wx.precip);
  if (!hide.includes('wx') && wx !== 'none') {
    ctx.save();
    ctx.translate(-22 * u, 0.5 * u);
    drawWeatherSymbol(ctx, wx, 0.8 * u, wx === 'fog' ? th.yellow : wx === 'thunder' ? th.red : th.green);
    ctx.restore();
  }
  if (st.label) put(st.label, 11, 13, 'left', th.soft);
  ctx.restore();
}
