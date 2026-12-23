/**
 * Question generators. Each one builds a fresh weather chart from a seed, looks for a spot where
 * the answer is clear-cut, and gives up (returns null) when the chart does not offer one;
 * `makeQuestion` then tries the next seed. The same seed always gives the same question.
 */
import { insideMap, trueBearing, type Vec2 } from '../../sim/geo';
import { gradientAt, pressureAt } from '../../sim/pressureField';
import { directionFromDeg, directionToDeg, speed, windAt, acceptedArc } from '../../sim/wind';
import { msToKt } from '../../sim/units';
import { isLandFast } from '../../sim/land';
import { motionDirection, pointAt, polylineLength, type Front } from '../../sim/fronts';
import { codedPressure, observe, type Observation, type Scene } from '../../sim/observe';
import { stageOf, STAGES } from '../../sim/cyclone';
import { frontDistance, weatherAt, type Zone } from '../../sim/weather';
import { cloudBaseMgmFt, cloudBasePhakFt } from '../../sim/cloudBase';
import { Rng, hashSeed } from '../../sim/rng';
import { makeWorld, sceneAt, type WorldOptions } from '../world';
import { DIRS8, dir8 } from '../dirs';
import type { Question, QStation, Skill } from './types';
import { chartBearing } from './score';

const T = (key: string, vars?: Record<string, never> | object) => ({ key, vars: vars as never });
const LETTERS = ['A', 'B', 'C', 'D'];

const low = (sc: Scene): Vec2 => [sc.systems[0].x, sc.systems[0].y];
const front = (sc: Scene, id: string): Front | undefined => sc.fronts.find((f) => f.id === id);
const offset = (p: Vec2, deg: number, km: number): Vec2 => [p[0] + Math.sin((deg * Math.PI) / 180) * km, p[1] + Math.cos((deg * Math.PI) / 180) * km];
const windKt = (p: Vec2, sc: Scene) => msToKt(speed(windAt(p[0], p[1], sc.systems, sc.troughs, isLandFast(p[0], p[1]))));
const farFromCentres = (p: Vec2, sc: Scene, km: number) => sc.systems.every((s) => s.minor || Math.hypot(s.x - p[0], s.y - p[1]) > km);
const farFromFronts = (p: Vec2, sc: Scene, km: number) => sc.fronts.every((f) => frontDistance(p, f).dist > km);
const apart = (p: Vec2, others: Vec2[], km: number) => others.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > km);

function world(rng: Rng, o: WorldOptions = {}): { sc: Scene } {
  return { sc: sceneAt(makeWorld(rng, o)) };
}

/** Try up to n random points; the first that passes wins. */
function find(n: number, make: () => Vec2, ok: (p: Vec2) => boolean): Vec2 | null {
  for (let i = 0; i < n; i++) {
    const p = make();
    if (insideMap(p[0], p[1], 250) && ok(p)) return p;
  }
  return null;
}

/** Scatter stations round a point, at least `gap` km from each other and from `keep`. */
export function scatter(rng: Rng, sc: Scene, centre: Vec2, radius: number, count: number, gap: number, keep: Vec2[] = []): QStation[] {
  const at: Vec2[] = [];
  for (let i = 0; i < count * 14 && at.length < count; i++) {
    const p: Vec2 = [centre[0] + rng.range(-radius, radius), centre[1] + rng.range(-radius, radius)];
    if (insideMap(p[0], p[1], 160) && apart(p, at, gap) && apart(p, keep, gap * 0.7)) at.push(p);
  }
  return at.map((p, i) => ({ id: `s${i}`, obs: observe(p, sc) }));
}

type Gen = (rng: Rng, id: string) => Question | null;

// --- pressure: read a value off the isobars ----------------------------------------------------

const pressure: Gen = (rng, id) => {
  const { sc } = world(rng, { clean: true });
  const at = find(60, () => offset(low(sc), rng.range(0, 360), rng.range(350, 1300)), (p) => {
    const v = pressureAt(p[0], p[1], sc.systems, sc.troughs);
    const g = Math.hypot(...gradientAt(p[0], p[1], sc.systems, sc.troughs));
    // halfway between two isobars, where the lines are neither packed nor missing
    return Math.abs(((v % 4) + 4) % 4 - 2) < 0.45 && g > 0.009 && g < 0.03 && farFromFronts(p, sc, 200) && farFromCentres(p, sc, 300);
  });
  if (!at) return null;
  const v = Math.floor(pressureAt(at[0], at[1], sc.systems, sc.troughs) / 4) * 4 + 2;
  const wrong = rng.shuffle([v - 8, v - 4, v + 4, v + 8]).slice(0, 3);
  const options = [v, ...wrong].sort((a, b) => a - b);
  return {
    type: 'choice', id, skill: 'pressure', scene: sc, view: [low(sc), at], minKm: 2000,
    marks: [{ id: 'ship', at, label: '' }],
    prompt: T('q.pressure.ask'),
    options: options.map((o) => ({ id: String(o), label: T('q.value', { v: { hpa: o } }) })),
    answer: String(v),
    explain: [T('q.pressure.why', { a: { hpa: v - 2 }, b: { hpa: v + 2 }, v: { hpa: v } })],
  };
};

// --- gradient: where does it blow hardest? -----------------------------------------------------

const gradient: Gen = (rng, id) => {
  const { sc } = world(rng, { clean: true, vigor: [0.9, 1.25] });
  const pts: Vec2[] = [];
  const kts: number[] = [];
  for (let i = 0; i < 90 && pts.length < 4; i++) {
    const p = offset(low(sc), rng.range(0, 360), rng.range(260, 1700));
    // all over the sea: friction would mix a second rule into the question
    if (!insideMap(p[0], p[1], 300) || isLandFast(p[0], p[1]) || !apart(p, pts, 480) || !farFromFronts(p, sc, 230)) continue;
    const kt = windKt(p, sc);
    if (kts.some((k) => Math.abs(k - kt) < 5)) continue;
    pts.push(p);
    kts.push(kt);
  }
  if (pts.length < 4) return null;
  const sorted = [...kts].sort((a, b) => b - a);
  if (sorted[0] - sorted[1] < 9 || sorted[0] < 24) return null;
  const best = kts.indexOf(sorted[0]);
  return {
    type: 'choice', id, skill: 'gradient', scene: sc, view: [low(sc), ...pts], onChart: true, hide: { wind: true },
    marks: pts.map((at, i) => ({ id: LETTERS[i], at, label: LETTERS[i] })),
    prompt: T('q.gradient.ask'),
    options: LETTERS.map((l) => ({ id: l, label: T('q.point', { l }) })),
    answer: LETTERS[best],
    explain: [T('q.gradient.why', { l: LETTERS[best], v: { kt: sorted[0] }, w: { kt: sorted[3] } })],
  };
};

// --- wind: draw the arrow ----------------------------------------------------------------------

const wind: Gen = (rng, id) => {
  const { sc } = world(rng, { clean: true });
  const wantLand = rng.chance(0.45);
  const at = find(80, () => offset(rng.chance(0.7) ? low(sc) : ([sc.systems[1].x, sc.systems[1].y] as Vec2), rng.range(0, 360), rng.range(320, 1100)), (p) => {
    return isLandFast(p[0], p[1]) === wantLand && windKt(p, sc) > (wantLand ? 7 : 12) && farFromFronts(p, sc, 280) && farFromCentres(p, sc, 280);
  });
  if (!at) return null;
  const land = wantLand;
  const arc = acceptedArc(at[0], at[1], sc.systems, sc.troughs, land);
  const w = windAt(at[0], at[1], sc.systems, sc.troughs, land);
  const near = sc.systems.filter((s) => !s.minor).sort((a, b) => Math.hypot(a.x - at[0], a.y - at[1]) / a.sigma - Math.hypot(b.x - at[0], b.y - at[1]) / b.sigma)[0];
  return {
    type: 'arrow', id, skill: 'wind', scene: sc, view: [[near.x, near.y], at], minKm: 2000, at, land, arc, model: directionToDeg(w), hide: { wind: true },
    prompt: T(land ? 'q.wind.askLand' : 'q.wind.askSea'),
    explain: [T(near.kind === 'L' ? 'q.wind.low' : 'q.wind.high'), T(land ? 'q.wind.land' : 'q.wind.sea'), T('q.wind.model', { from: { from: trueBearing(directionFromDeg(w), at[0], at[1]) }, v: { kt: msToKt(speed(w)) } })],
  };
};

// --- ballot: back to the wind, low on your left ------------------------------------------------

const ballot: Gen = (rng, id) => {
  const { sc } = world(rng, { clean: true, vigor: [0.9, 1.3] });
  const c = low(sc);
  const at = find(60, () => offset(c, rng.range(0, 360), rng.range(450, 1000)), (p) => {
    if (isLandFast(p[0], p[1]) || windKt(p, sc) < 15 || !farFromFronts(p, sc, 260)) return false;
    // the neighbours must not bend the wind so much that the rule points somewhere else
    const to = directionToDeg(windAt(p[0], p[1], sc.systems, sc.troughs));
    const b = chartBearing(p, c);
    return Math.abs(((to - 80 - b + 540) % 360) - 180) < 14;
  });
  if (!at) return null;
  const obs = observe(at, sc);
  return {
    type: 'bearing', id, skill: 'ballot', scene: sc, view: [c, at], minKm: 3000, at, target: c, bearing: chartBearing(at, c),
    hide: { isobars: true, fronts: true, centres: true, wind: true },
    stations: [{ id: 'ship', obs, style: { scale: 1.35, hide: ['t', 'td', 'p', 'wx'] } }],
    prompt: T('q.ballot.ask', { from: { from: obs.fromTrue }, v: { kt: Math.round(obs.windKt / 5) * 5 } }),
    explain: [T('q.ballot.why'), T('q.ballot.src')],
  };
};

// --- station: decode a plot --------------------------------------------------------------------

const roundObs = (o: Observation): Observation => ({ ...o, windKt: Math.max(5, Math.round(o.windKt / 5) * 5), pressure: Math.round(o.pressure * 10) / 10 });

const station: Gen = (rng, id) => {
  const { sc } = world(rng);
  const kind = rng.pick(['p', 'wind', 'from', 'wx'] as const);
  const at = find(80, () => offset(low(sc), rng.range(0, 360), rng.range(200, 1300)), (p) => {
    const o = observe(p, sc);
    if (kind === 'wx') return o.wx.precip !== 'none' || o.wx.seaFog;
    return o.windKt > 9 && Math.abs(o.pressure - 1000) > 3;
  });
  if (!at) return null;
  const obs = roundObs(observe(at, sc));
  const base = { type: 'choice' as const, id, skill: 'station' as const, scene: sc, view: [low(sc), at], minKm: 2400, stations: [{ id: 'S', obs, style: { selected: true } }], plot: { id: 'S', obs } };
  if (kind === 'p') {
    const p = obs.pressure;
    const other = p >= 1000 ? p - 100 : p + 100; // the classic slip: the wrong leading 9 or 10
    const set = [p, other, p + (rng.chance(0.5) ? 10 : -10), (Math.round(p * 10) % 1000) / 1 + (p >= 1000 ? 100 : 0)];
    const options = rng.shuffle([...new Set(set.map((v) => Math.round(v * 10) / 10))]);
    return { ...base, prompt: T('q.station.askP', { code: codedPressure(p) }), options: options.map((v) => ({ id: String(v), label: T('q.value', { v: { hpa: v, digits: 1 } }) })), answer: String(p), explain: [T(p >= 1000 ? 'q.station.whyP10' : 'q.station.whyP9', { code: codedPressure(p), v: { hpa: p, digits: 1 } })] };
  }
  if (kind === 'wind') {
    const k = obs.windKt;
    const options = [...new Set([k, k + 10, Math.max(5, k - 10), k * 2, k + 5])].slice(0, 4).sort((a, b) => a - b);
    return { ...base, prompt: T('q.station.askWind'), options: options.map((v) => ({ id: String(v), label: T('units.kt', { v }) })), answer: String(k), explain: [T('q.station.whyWind', { v: T('units.kt', { v: k }) })] };
  }
  if (kind === 'from') {
    const d = dir8(obs.fromTrue);
    const i = DIRS8.indexOf(d);
    const options = rng.shuffle([d, DIRS8[(i + 4) % 8], DIRS8[(i + 2) % 8], DIRS8[(i + 6) % 8]]);
    // the plot is drawn on a chart whose north leans: skip borderline directions
    if (Math.abs(((obs.fromChart - i * 45 + 540) % 360) - 180) > 26) return null;
    return { ...base, prompt: T('q.station.askFrom'), options: options.map((v) => ({ id: v, label: T('q.fromDir', { dir: T(`compass.${v}`) }) })), answer: d, explain: [T('q.station.whyFrom', { dir: T(`compass.${d}`) })] };
  }
  const wx = obs.wx.seaFog ? 'fog' : obs.wx.precip;
  const options = rng.shuffle([wx, ...rng.shuffle(['rain', 'drizzle', 'showers', 'thunder', 'fog'].filter((x) => x !== wx)).slice(0, 3)]);
  return { ...base, prompt: T('q.station.askWx'), options: options.map((v) => ({ id: v, label: T(`wx.sym.${v}`) })), answer: wx, explain: [T('q.station.whyWx', { wx: T(`wx.sym.${wx}`) }), T(`wx.symWhy.${wx}`)] };
};

// --- front: which kind is it? ------------------------------------------------------------------

const frontType: Gen = (rng, id) => {
  const flat = rng.chance(0.2);
  const { sc } = world(rng, { life: flat ? [0.0, 0.06] : [0.4, 0.9], vigor: [0.8, 1.2] });
  const f = rng.pick(sc.fronts);
  const len = polylineLength(f.points);
  if (len < 450) return null;
  const mid = pointAt(f.points, len / 2).at;
  if (!insideMap(mid[0], mid[1], 500)) return null;
  // reports on both sides of the line give it away
  const near = scatter(rng, sc, mid, 620, 9, 300);
  if (near.length < 6) return null;
  const options = ['warm', 'cold', 'occluded', 'stationary'];
  return {
    type: 'choice', id, skill: 'front', scene: sc, view: [...f.points, ...near.map((s) => s.obs.at)], minKm: 1500, blank: f.id, stations: near,
    prompt: T('q.front.ask'),
    options: options.map((o) => ({ id: o, label: T(`fronts.${o}.name`) })),
    answer: f.type,
    explain: [T(`q.front.${f.type}`), T(`fronts.${f.type}.symbol`)],
  };
};

// --- motion: which way does it go? -------------------------------------------------------------

const motion: Gen = (rng, id) => {
  const { sc } = world(rng, { life: [0.4, 0.8] });
  const f = rng.pick(sc.fronts.filter((x) => x.type === 'cold' || x.type === 'warm' || x.type === 'occluded'));
  if (!f) return null;
  const mid = pointAt(f.points, polylineLength(f.points) / 2).at;
  if (!insideMap(mid[0], mid[1], 500)) return null;
  const m = motionDirection(f);
  const deg = trueBearing(chartBearing([0, 0], m), mid[0], mid[1]);
  const d = dir8(deg);
  const i = DIRS8.indexOf(d);
  if (Math.abs(((deg - i * 45 + 540) % 360) - 180) > 17) return null;
  const options = rng.shuffle([d, DIRS8[(i + 4) % 8], DIRS8[(i + 2) % 8], DIRS8[(i + 6) % 8]]);
  return {
    type: 'choice', id, skill: 'motion', scene: sc, view: [low(sc), ...f.points], minKm: 1700, highlight: f.id,
    prompt: T('q.motion.ask', { front: T(`fronts.${f.type}.inline`) }),
    options: options.map((o) => ({ id: o, label: T('q.toDir', { dir: T(`compassLong.${o}`) }) })),
    answer: d,
    explain: [T('q.motion.why', { dir: T(`compassLong.${d}`) })],
  };
};

// --- passage: what does a station see when the front arrives? ----------------------------------

const passage: Gen = (rng, id) => {
  const { sc } = world(rng, { life: [0.42, 0.62] });
  const which = rng.pick(['cold', 'warm'] as const);
  const f = front(sc, which);
  if (!f) return null;
  const len = polylineLength(f.points);
  const foot = pointAt(f.points, len * rng.range(0.35, 0.65)).at;
  const n = motionDirection(f);
  const at: Vec2 = [foot[0] + n[0] * 170, foot[1] + n[1] * 170];
  const after: Vec2 = [foot[0] - n[0] * 210, foot[1] - n[1] * 210];
  if (!insideMap(at[0], at[1], 400)) return null;
  const a = observe(at, sc);
  const b = observe(after, sc);
  if (which === 'cold' && a.wx.zone !== 'warmSector') return null;
  if (which === 'warm' && (a.wx.zone !== 'warmFront' || b.wx.zone !== 'warmSector')) return null;
  const dt = b.tempC - a.tempC;
  if (Math.abs(dt) < 2) return null;
  const options = rng.shuffle(['colderRise', 'warmerSteady', 'warmerRise', 'colderFall']);
  return {
    type: 'choice', id, skill: 'passage', scene: sc, view: [low(sc), ...f.points, at], minKm: 1700, highlight: which,
    stations: [{ id: 'S', obs: a, style: { selected: true } }],
    prompt: T('q.passage.ask', { front: T(`fronts.${which}.inline`) }),
    options: options.map((o) => ({ id: o, label: T(`q.passage.${o}`) })),
    answer: which === 'cold' ? 'colderRise' : 'warmerSteady',
    explain: [T(which === 'cold' ? 'q.passage.whyCold' : 'q.passage.whyWarm', { a: { degC: Math.round(a.tempC) }, b: { degC: Math.round(b.tempC) } })],
  };
};

// --- draw: find the front in the reports -------------------------------------------------------

const draw: Gen = (rng, id) => {
  const { sc } = world(rng, { life: [0.45, 0.68], vigor: [0.9, 1.25], scale: [0.95, 1.15] });
  const which = rng.chance(0.75) ? 'cold' : 'warm';
  const f = front(sc, which);
  if (!f || !f.points.every((p) => insideMap(p[0], p[1], 260))) return null;
  const mid = pointAt(f.points, polylineLength(f.points) / 2).at;
  // two staggered rows of stations on each side, so the wind shift and temperature jump are visible
  const at: Vec2[] = [];
  const len = polylineLength(f.points);
  for (const [side, dist] of [[1, 150], [-1, 170], [1, 430], [-1, 460]] as const) {
    for (let s = len * rng.range(0.03, 0.12); s < len; s += rng.range(270, 340)) {
      const { at: q, tangent } = pointAt(f.points, s);
      const nrm: Vec2 = [-tangent[1] * f.side, tangent[0] * f.side];
      const d = side * (dist + rng.range(-35, 45));
      const p: Vec2 = [q[0] + nrm[0] * d, q[1] + nrm[1] * d];
      if (insideMap(p[0], p[1], 120) && apart(p, at, 175)) at.push(p);
    }
  }
  if (at.length < 10) return null;
  const stations = at.map((p, i) => ({ id: `s${i}`, obs: observe(p, sc) }));
  // the contrast has to be there: average temperature on both sides
  const mean = (s: number) => {
    const v = stations.filter((q) => Math.sign(frontDistance(q.obs.at, f).signed) === s).map((q) => q.obs.tempC);
    return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  };
  const warmSide = which === 'cold' ? mean(1) : mean(-1);
  const coldSide = which === 'cold' ? mean(-1) : mean(1);
  if (warmSide - coldSide < 3) return null;
  return {
    type: 'draw', id, skill: 'draw', scene: sc, view: [...f.points, ...at, mid], minKm: 1500, frontId: which, truth: f.points, stations,
    hide: { fronts: true, wind: true },
    prompt: T(which === 'cold' ? 'q.draw.askCold' : 'q.draw.askWarm'),
    explain: [T(which === 'cold' ? 'q.draw.whyCold' : 'q.draw.whyWarm', { a: { degC: Math.round(warmSide) }, b: { degC: Math.round(coldSide) } })],
  };
};

// --- stage: how old is this low? ---------------------------------------------------------------

const stage: Gen = (rng, id) => {
  const i = rng.int(0, 4);
  const life = Math.max(0, Math.min(1, i / 4 + rng.range(-0.05, 0.05)));
  const { sc } = world(rng, { life: [life, life], clean: true });
  if (stageOf(life) !== STAGES[i]) return null;
  if (!sc.fronts.every((f) => insideMap(f.points[0][0], f.points[0][1], 200))) return null;
  const options = rng.shuffle([STAGES[i], ...rng.shuffle(STAGES.filter((s) => s !== STAGES[i])).slice(0, 3)]);
  return {
    type: 'choice', id, skill: 'stage', scene: sc, view: [low(sc), ...sc.fronts.flatMap((f) => f.points).filter((p) => insideMap(p[0], p[1]))], minKm: 1900,
    prompt: T('q.stage.ask'),
    options: options.map((o) => ({ id: o, label: T(`stages.${o}.name`) })),
    answer: STAGES[i],
    explain: [T(`stages.${STAGES[i]}.body`)],
  };
};

// --- weather: which place gets it? -------------------------------------------------------------

const TARGETS: Partial<Record<Zone, string>> = { warmFront: 'rain', coldFront: 'thunder', warmSector: 'drizzle', postCold: 'showers' };

const weather: Gen = (rng, id) => {
  const { sc } = world(rng, { life: [0.42, 0.66], scale: [0.95, 1.15] });
  const want = rng.pick(['warmFront', 'coldFront', 'warmSector', 'postCold'] as Zone[]);
  const zones: Zone[] = [want, ...rng.shuffle((['warmFront', 'coldFront', 'warmSector', 'postCold', 'fair'] as Zone[]).filter((z) => z !== want)).slice(0, 3)];
  const pts: Vec2[] = [];
  for (const z of zones) {
    const p = find(220, () => offset(low(sc), rng.range(0, 360), rng.range(250, 1500)), (q) => {
      const w = weatherAt(q, sc.fronts, sc.setup, 'phak', !isLandFast(q[0], q[1]));
      if (w.zone !== z || !apart(q, pts, 260)) return false;
      if (z === 'coldFront') return frontDistance(q, front(sc, 'cold')!).dist < 25;
      if (z === 'postCold') return w.precip === 'showers' && frontDistance(q, front(sc, 'cold')!).dist > 130;
      if (z === 'fair') return farFromFronts(q, sc, 750);
      return farFromFronts(q, sc, 70);
    });
    if (!p) return null;
    pts.push(p);
  }
  const order = rng.shuffle([0, 1, 2, 3]);
  const marks = order.map((k, i) => ({ id: LETTERS[i], at: pts[k], label: LETTERS[i] }));
  const answer = LETTERS[order.indexOf(0)];
  return {
    type: 'choice', id, skill: 'weather', scene: sc, view: [low(sc), ...pts], minKm: 1700, onChart: true, marks,
    prompt: T(`q.weather.ask_${TARGETS[want]}`),
    options: LETTERS.map((l) => ({ id: l, label: T('q.point', { l }) })),
    answer,
    explain: [T(`q.weather.why_${TARGETS[want]}`, { l: answer })],
  };
};

// --- cloud: base from the spread ---------------------------------------------------------------

const cloud: Gen = (rng, id) => {
  const { sc } = world(rng, { life: [0.45, 0.7] });
  const at = find(60, () => offset(low(sc), rng.range(0, 360), rng.range(500, 1500)), (p) => farFromFronts(p, sc, 200));
  if (!at) return null;
  const mgm = rng.chance(0.5);
  const spread = mgm ? rng.pick([3, 6, 9, 12]) : rng.pick([5, 10, 15]);
  const o0 = observe(at, sc);
  const t = Math.max(6, Math.round(o0.tempC) + 4);
  const obs: Observation = { ...o0, tempC: t, dewC: t - spread, wx: { ...o0.wx, precip: 'none', seaFog: false }, okta: 4 };
  const right = Math.round(mgm ? cloudBaseMgmFt(t, t - spread) : cloudBasePhakFt(t, t - spread));
  const options = [...new Set([right, right * 2, Math.round(right / 2), right + 2000])].sort((a, b) => a - b);
  return {
    type: 'choice', id, skill: 'cloud', scene: sc, view: [low(sc), at], minKm: 2400, stations: [{ id: 'S', obs, style: { selected: true } }], plot: { id: 'S', obs },
    prompt: T(mgm ? 'q.cloud.askMgm' : 'q.cloud.askPhak'),
    options: options.map((v) => ({ id: String(v), label: T('q.value', { v: { ft: v } }) })),
    answer: String(right),
    explain: [T(mgm ? 'q.cloud.whyMgm' : 'q.cloud.whyPhak', { s: spread, t: { degC: t }, td: { degC: t - spread }, v: { ft: right } })],
  };
};

const GENERATORS: Record<Skill, Gen> = { pressure, gradient, wind, ballot, station, front: frontType, motion, passage, draw, stage, weather, cloud };

export function makeQuestion(skill: Skill, seed: number): Question {
  for (let i = 0; i < 200; i++) {
    const q = GENERATORS[skill](new Rng(hashSeed(skill, seed, i)), `${skill}-${seed}`);
    if (q) return q;
  }
  throw new Error(`no ${skill} question for seed ${seed}`);
}

/** A mixed round: the weakest skills first in line, never the same skill twice in a row. */
export function pickSkills(rng: Rng, count: number, levels: Partial<Record<Skill, { n: number; level: number }>>, pool: readonly Skill[]): Skill[] {
  const out: Skill[] = [];
  const weight = (s: Skill) => 0.25 + (1 - (levels[s]?.level ?? 0.35)) + (levels[s] ? 0 : 0.3);
  for (let i = 0; i < count; i++) {
    const used = (s: Skill) => out.filter((x) => x === s).length;
    const cand = pool.filter((s) => pool.length === 1 || s !== out[i - 1]);
    const ws = cand.map((s) => weight(s) / (1 + 3 * used(s)));
    let r = rng.next() * ws.reduce((a, b) => a + b, 0);
    let k = 0;
    while (k < cand.length - 1 && (r -= ws[k]) > 0) k++;
    out.push(cand[k]);
  }
  return out;
}

