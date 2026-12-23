import { describe, expect, it } from 'vitest';
import { makeQuestion, pickSkills } from '../src/game/questions/make';
import { SKILLS, type ChoiceQ } from '../src/game/questions/types';
import { chartBearing, scoreArrow, scoreBearing, scoreStroke } from '../src/game/questions/score';
import { dailyQuestions, dayKey, dayNumber, markGlyph, streak } from '../src/game/daily';
import { COURSE, type TaskState, type TaskStep } from '../src/game/course';
import { decode, encode, sandboxScene, START } from '../src/game/sandbox';
import { strokeToFront } from '../src/game/fronts';
import { forceOf, migrateV1, xpForForce } from '../src/game/store';
import { parseRoute } from '../src/ui/router';
import { insideMap, lonLatToMap, type Vec2 } from '../src/sim/geo';
import { pressureAt } from '../src/sim/pressureField';
import { windAt, speed } from '../src/sim/wind';
import { isLandFast } from '../src/sim/land';
import { weatherAt } from '../src/sim/weather';
import { Rng } from '../src/sim/rng';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('questions', () => {
  it.each(SKILLS)('%s: repeatable, on the map and answerable', (skill) => {
    for (const seed of SEEDS) {
      const q = makeQuestion(skill, seed);
      expect(q.skill).toBe(skill);
      expect(q.view.every((p) => p.every(Number.isFinite))).toBe(true);
      if (q.type === 'choice') {
        const ids = q.options.map((o) => o.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBeGreaterThanOrEqual(3);
        expect(ids).toContain(q.answer);
      }
      for (const m of q.marks ?? []) expect(insideMap(...m.at)).toBe(true);
    }
    expect(JSON.stringify(makeQuestion(skill, 9))).toBe(JSON.stringify(makeQuestion(skill, 9)));
  });

  it('the pressure answer lies between the two isobars it names', () => {
    for (const seed of SEEDS) {
      const q = makeQuestion('pressure', seed) as ChoiceQ;
      const p = pressureAt(...q.marks![0].at, q.scene.systems, q.scene.troughs);
      expect(Math.abs(p - Number(q.answer))).toBeLessThan(0.5);
    }
  });

  it('the windiest point really is the windiest', () => {
    for (const seed of SEEDS) {
      const q = makeQuestion('gradient', seed) as ChoiceQ;
      const kt = q.marks!.map((m) => ({ id: m.id, v: speed(windAt(...m.at, q.scene.systems, q.scene.troughs, isLandFast(...m.at))) }));
      expect(kt.sort((a, b) => b.v - a.v)[0].id).toBe(q.answer);
    }
  });

  it('only the right point has the weather the question asks for', () => {
    for (const seed of SEEDS) {
      const q = makeQuestion('weather', seed) as ChoiceQ;
      const want = q.prompt.key.split('ask_')[1];
      const hits = q.marks!.filter((m) => weatherAt(m.at, q.scene.fronts, q.scene.setup, 'phak', !isLandFast(...m.at)).precip === want);
      expect(hits.map((m) => m.id)).toEqual([q.answer]);
    }
  });
});

describe('scoring', () => {
  it('arrows: full marks inside the arc, none the wrong way round', () => {
    const q = makeQuestion('wind', 3);
    if (q.type !== 'arrow') throw new Error('type');
    expect(scoreArrow(q, q.model).points).toBe(100);
    expect(scoreArrow(q, (q.model + 180) % 360).points).toBe(0);
  });

  it('Buys Ballot: towards the low scores, away from it does not', () => {
    for (const seed of SEEDS) {
      const q = makeQuestion('ballot', seed);
      if (q.type !== 'bearing') throw new Error('type');
      expect(scoreBearing(q, q.target).points).toBe(100);
      expect(scoreBearing(q, [2 * q.at[0] - q.target[0], 2 * q.at[1] - q.target[1]]).points).toBe(0);
    }
  });

  it('drawn fronts: tracing it wins, a dab on it or a line far away does not', () => {
    const q = makeQuestion('draw', 4);
    if (q.type !== 'draw') throw new Error('type');
    expect(scoreStroke(q, q.truth).points).toBe(100);
    expect(scoreStroke(q, q.truth.slice().reverse()).points).toBe(100);
    expect(scoreStroke(q, q.truth.map(([x, y]) => [x + 40, y] as Vec2)).points).toBeGreaterThan(90);
    expect(scoreStroke(q, q.truth.slice(0, 5)).points).toBeLessThan(60);
    expect(scoreStroke(q, q.truth.map(([x, y]) => [x + 900, y] as Vec2)).points).toBe(0);
  });

  it('chart bearings run clockwise from up', () => {
    expect([chartBearing([0, 0], [0, 1]), chartBearing([0, 0], [1, 0]), chartBearing([0, 0], [0, -1]), chartBearing([0, 0], [-1, 0])]).toEqual([0, 90, 180, 270]);
  });
});

describe('practice mix', () => {
  it('asks weak skills more often and never the same one twice in a row', () => {
    const levels = Object.fromEntries(SKILLS.map((s) => [s, { n: 5, level: s === 'draw' ? 0 : 1 }]));
    let weak = 0;
    for (const seed of SEEDS) {
      const s = pickSkills(new Rng(seed), 8, levels, SKILLS);
      weak += s.filter((x) => x === 'draw').length;
      expect(s.every((x, i) => i === 0 || x !== s[i - 1])).toBe(true);
    }
    expect(weak / SEEDS.length).toBeGreaterThan(1.2);
    expect(pickSkills(new Rng(1), 3, {}, ['wind'])).toEqual(['wind', 'wind', 'wind']);
  });
});

describe('chart of the day', () => {
  it('is the same all day, new tomorrow, and ends with a front to draw', () => {
    const a = dailyQuestions('2026-12-23');
    expect(a).toHaveLength(5);
    expect(a[4].type).toBe('draw');
    expect(a.map((q) => q.id)).toEqual(dailyQuestions('2026-12-23').map((q) => q.id));
    expect(a.map((q) => q.id)).not.toEqual(dailyQuestions('2026-12-24').map((q) => q.id));
    expect(dayNumber('2026-12-01')).toBe(1);
    expect(dayNumber('2027-01-01')).toBe(32);
    expect(dayKey(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });

  it('works for every day of the next two years', () => {
    for (let i = 0; i < 730; i += 7) expect(() => dailyQuestions(dayKey(new Date(2026, 11, 1 + i)))).not.toThrow();
  });

  it('counts days in a row, with today still open', () => {
    const today = new Date(2026, 11, 23);
    expect(streak({}, today)).toBe(0);
    expect(streak({ '2026-12-22': 1, '2026-12-21': 1 }, today)).toBe(2);
    expect(streak({ '2026-12-23': 1, '2026-12-22': 1 }, today)).toBe(2);
    expect(streak({ '2026-12-23': 1, '2026-12-20': 1 }, today)).toBe(1);
    expect([100, 70, 40, 5, 0].map(markGlyph).join('')).toBe('●◕◑◔○');
  });
});

describe('course', () => {
  const tasks = COURSE.flatMap((l) => l.steps.filter((s): s is TaskStep => s.kind === 'task').map((s) => ({ name: `${l.id}/${s.id}`, s })));
  const state = (s: TaskStep, slider = s.slider?.start ?? 0): TaskState => ({ scene: s.scene(slider), tilt: false, slider, tap: null });

  it.each(tasks)('$name is not solved before the player does anything', ({ s }) => {
    expect(s.goal(state(s))).toBe(false);
  });

  it.each(tasks.filter((t) => t.s.slider))('$name can be reached with the slider, and missed', ({ s }) => {
    const { min, max } = s.slider!;
    const hits = Array.from({ length: 101 }, (_, i) => min + ((max - min) * i) / 100).filter((v) => s.goal(state(s, v)));
    expect(hits.length).toBeGreaterThan(1);
    expect(hits.length).toBeLessThan(25);
  });

  it.each(tasks.filter((t) => t.s.drag))('$name can be reached by dragging', ({ s }) => {
    const base = state(s);
    let ok = false;
    for (let x = -3000; x <= 2400 && !ok; x += 200) {
      for (let y = -1800; y <= 2200 && !ok; y += 200) {
        // the other system stays, or comes 700 km closer when the player may drag it too
        for (const near of s.drag!.length > 1 ? [0, 700] : [0]) {
          const systems = base.scene.systems.map((q) => (q.id === s.drag![0] ? { ...q, x, y } : { ...q, y: q.y + near }));
          ok ||= s.goal({ ...base, scene: { ...base.scene, systems } });
        }
      }
    }
    expect(ok).toBe(true);
  });

  it.each(tasks.filter((t) => t.s.tap))('$name has a place to tap inside the view', ({ s }) => {
    const xs = s.view.map((p) => p[0]);
    const ys = s.view.map((p) => p[1]);
    let n = 0;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) if (s.goal({ ...state(s), tap: [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 40, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 40] })) n++;
    expect(n).toBeGreaterThan(8);
  });
});

describe('sandbox links', () => {
  it('survive a round trip', () => {
    expect(encode(decode(encode(START))!)).toBe(encode(START));
    expect(sandboxScene(decode(encode(START))!).fronts.length).toBeGreaterThan(1);
  });
  it.each(['', 'nonsense', 'L,1,2', 'L,0,0,100,600,50', 'X,0,0,990,600,50', 'L,0,0,990,600,500', 'L,NaN,0,990,600,x'])('refuse %j', (text) => {
    expect(decode(text)).toBeNull();
  });
  it('lows drift and age, highs stay', () => {
    const a = sandboxScene(START, 0).systems;
    const b = sandboxScene(START, 24).systems;
    expect(b[0].x - a[0].x).toBeGreaterThan(600);
    expect([b[1].x, b[1].y]).toEqual([a[1].x, a[1].y]);
  });
});

describe('small things', () => {
  it('turns a shaky stroke into a front that keeps its ends', () => {
    const s: Vec2[] = Array.from({ length: 60 }, (_, i) => [i * 15, Math.sin(i) * 12]);
    const f = strokeToFront(s, 'cold', 'x');
    expect(f.points[0]).toEqual(s[0]);
    expect(Math.hypot(f.points.at(-1)![0] - s[59][0], f.points.at(-1)![1] - s[59][1])).toBeLessThan(1);
  });
  it('ranks by Beaufort force', () => {
    expect(forceOf(0)).toBe(0);
    expect(forceOf(xpForForce(3))).toBe(3);
    expect(forceOf(xpForForce(3) - 1)).toBe(2);
    expect(forceOf(1e9)).toBe(12);
  });
  it('carries settings and points over from the first version', () => {
    const old = JSON.stringify({ state: { role: 'mariner', lang: 'tr', cloudBase: 'mgm', progress: { ch1: { best: 250, max: 500, plays: 2 }, ch3: { best: 500, max: 500, plays: 1 } } }, version: 1 });
    expect(migrateV1(old)).toEqual({ role: 'mariner', lang: 'tr', cloudBase: 'mgm', xp: 90 });
    expect(migrateV1(null)).toEqual({});
    expect(migrateV1('{broken')).toEqual({});
  });
  it('reads links, old ones too', () => {
    expect(parseRoute('#/mission/voyage/42')).toEqual({ page: 'mission', args: ['voyage', '42'] });
    expect(parseRoute('#/ch2')).toEqual({ page: 'course', args: ['fronts'] });
    expect(parseRoute('#/nowhere')).toEqual({ page: 'home', args: [] });
    expect(insideMap(...lonLatToMap(29, 41))).toBe(true);
  });
});
