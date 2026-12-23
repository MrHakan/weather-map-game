// Browser flows against the production build (dist/), served under the Pages base path.
// Usage: npm run build && node tests/browser.mjs [name ...]     (names pick single flows)
// Local: BROWSER_EXECUTABLE_PATH=<chrome> to use an installed browser. Screenshots go to SHOT_DIR (default test-results/).
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { serveDist } from './serve.mjs';

const SHOTS = process.env.SHOT_DIR || fileURLToPath(new URL('../test-results/', import.meta.url));
const SCALE = Number(process.env.BROWSER_TIMEOUT_SCALE || (process.env.CI ? 4 : 1));
const T = (ms) => ms * SCALE;
const WORKERS = Number(process.env.BROWSER_WORKERS || 4);

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

// Fake live data: a 25 x 17 grid with one deep low that moves one column east every 12 hours.
const [NX, NY] = [25, 17];
const LOW = [8, 6];
function fakeOpenMeteo(time) {
  const t0 = Date.parse(`${time}Z`);
  const at = (i, j, h) => 1016 - 28 * Math.exp(-((i - LOW[0] - h / 12) ** 2 + (j - LOW[1]) ** 2) / 6) + 10 * Math.exp(-((i - 18) ** 2 + (j - 12) ** 2) / 12);
  const hours = Array.from({ length: 9 }, (_, k) => k * 6);
  return Array.from({ length: NX * NY }, (_, k) => {
    const [i, j] = [k % NX, Math.floor(k / NX)];
    return {
      current: { time, pressure_msl: at(i, j, 0), temperature_2m: 8, dew_point_2m: 3, wind_speed_10m: 15, wind_direction_10m: 250 },
      hourly: { time: hours.map((h) => new Date(t0 + h * 3600_000).toISOString().slice(0, 16)), pressure_msl: hours.map((h) => at(i, j, h)) },
    };
  });
}
const FAKE_METAR = {
  stations: [{ id: 'EGLL', name: 'London', lat: 51.48, lon: -0.45, time: 0, t: 9, td: 6, wdir: 230, wspd: 14, p: 1002, raw: 'METAR EGLL 111550Z 23014KT 9999 -RA BKN012 09/06 Q1002' }],
};
async function mockLive(page, hoursOld, status = 200) {
  const time = `${new Date(Date.now() - hoursOld * 3600_000).toISOString().slice(0, 13)}:00`;
  await page.unrouteAll();
  await page.route('https://api.open-meteo.com/**', (r) => (status === 200 ? r.fulfill({ json: fakeOpenMeteo(time) }) : r.fulfill({ status, json: { error: true } })));
  await page.route('https://weather-map-metar.mrhakan.workers.dev/**', (r) => r.fulfill({ json: FAKE_METAR }));
}

const ready = (page) => page.locator('[data-testid=chart] .chart-base[data-ready]').waitFor({ timeout: T(8000), state: 'attached' });
const points = async (page, id = 'verdict') => Number(await page.getByTestId(id).getAttribute('data-points'));
/** No text key may ever reach the screen. */
const noKeys = async (page, where) => {
  const text = await page.evaluate(() => document.body.innerText);
  const bad = text.match(/\b(?:q|course|voyage|flight|forecast|live|sandbox|skills|stages|fronts|wx|settings|key|home|common|mission|daily|practice)\.[a-zA-Z_]+[a-zA-Z_.]*\b|\{\{\w+\}\}/);
  assert(!bad, `raw text key on ${where}: ${bad?.[0]}`);
};
async function drag(page, id, dx, dy) {
  const b = await page.getByTestId(id).boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}
/** Answer whatever question is on screen; right for choices, any answer for the rest. */
async function answer(page) {
  const ask = page.getByTestId('ask');
  const type = await ask.getAttribute('data-type');
  if (type !== 'choice') await page.waitForTimeout(T(800)); // let the camera settle on the new chart
  if (type === 'choice') {
    const right = await ask.getAttribute('data-answer');
    await page.getByTestId(`choice-${right}`).click();
    assert((await points(page)) === 100, `right choice ${right} scores full marks`);
  } else if (type === 'draw') {
    const b = await page.getByTestId('chart').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.36, b.y + b.height * 0.55, { steps: 8 });
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.7, { steps: 8 });
    await page.mouse.up();
    await page.getByTestId('check').click();
  } else if (type === 'arrow') {
    const b = await page.getByTestId('dial').boundingBox();
    await page.mouse.click(b.x + b.width / 2 + 40, b.y + b.height / 2 - 10);
    await page.getByTestId('check').click();
  } else {
    const b = await page.getByTestId('chart').boundingBox();
    await page.mouse.click(b.x + b.width * 0.25, b.y + b.height * 0.4);
    await page.getByTestId('check').click();
  }
  const p = await points(page);
  assert(p >= 0 && p <= 100, `points ${p}`);
  await page.getByTestId('next').click();
  return type;
}

async function phonePages({ browser, url, shotOf, watch }, pages) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'tr-TR', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  watch(page);
  await mockLive(page, 0);
  for (const [name, hash] of pages) {
    await page.goto(`${url}#/${hash}`);
    await page.waitForTimeout(T(900));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over <= 1, `${name} is ${over}px too wide`);
    await noKeys(page, `phone ${name}`);
    await shotOf(page, `phone-${name}`);
    if (name === 'home') {
      const ring = await page.getByTestId('go-course').boundingBox();
      const title = await page.locator('.home-title').boundingBox();
      assert(ring.y >= title.y + title.height - 2, `menu clears the title (${ring.y} < ${title.y + title.height})`);
    }
    if (hash.startsWith('mission')) {
      const go = await page.getByTestId('go').boundingBox();
      assert(go && go.y + go.height <= page.viewportSize().height + 1, `${name}: the main action is in reach`);
    }
  }
  await ctx.close();
}

const flows = {
  async home({ page, url, shot, notFound }) {
    await page.goto(url);
    await page.getByTestId('go-course').waitFor({ timeout: T(8000) });
    assert(await page.getByTestId('disclaimer').isVisible(), 'disclaimer');
    for (const p of ['course', 'practice', 'mission', 'daily', 'live', 'sandbox']) assert(await page.getByTestId(`go-${p}`).isVisible(), `menu ${p}`);
    await page.getByTestId('role-mariner').click();
    await page.waitForTimeout(1200);
    assert(notFound.length === 0, `404s: ${notFound.join(', ')}`);
    await shot('home');
    await noKeys(page, 'home');
  },

  async settings({ page, url, shot }) {
    await page.goto(url);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('role-mariner').last().click();
    await page.getByTestId('lang-tr').last().click();
    await page.getByTestId('theme-night').click();
    await page.getByTestId('cb-mgm').click();
    await noKeys(page, 'settings');
    await page.reload();
    assert((await page.locator('html').getAttribute('lang')) === 'tr', 'language kept');
    assert((await page.title()) === 'Hava Haritası Oyunu', 'Turkish title');
    assert((await page.evaluate(() => document.documentElement.style.colorScheme)) === 'dark', 'night colours kept');
    await page.getByTestId('open-settings').click();
    assert((await page.getByTestId('cb-mgm').getAttribute('aria-checked')) === 'true', 'cloud rule kept');
    await page.keyboard.press('Escape');
    await page.getByTestId('open-key').click();
    await page.getByTestId('calc').waitFor();
    assert(/\d/.test(await page.getByTestId('calc').textContent()), 'cloud base calculator');
    await noKeys(page, 'legend');
    await shot('legend-night-tr');
  },

  async migrate({ page, url }) {
    await page.addInitScript(() => {
      if (!localStorage.getItem('weather-map-game:v2')) localStorage.setItem('weather-map-game:v1', JSON.stringify({ state: { role: 'pilot', lang: 'tr', cloudBase: null, progress: { ch3: { best: 500, max: 500, plays: 1 } } }, version: 1 }));
    });
    await page.goto(url);
    await page.getByTestId('rank').waitFor();
    assert((await page.getByTestId('rank').getAttribute('data-xp')) === '60', 'points carried over');
    assert((await page.getByTestId('role-pilot').getAttribute('aria-checked')) === 'true', 'role carried over');
  },

  async lessonPressure({ page, url, shot }) {
    await page.goto(`${url}#/course`);
    await page.getByTestId('lesson-pressure').click();
    await noKeys(page, 'lesson intro');
    await page.getByTestId('start-lesson').click();
    await ready(page);
    await page.waitForTimeout(T(900));
    // aim for the ring round Iceland
    const ring = await page.locator('.goal-ring').boundingBox();
    const low = await page.getByTestId('drag-L1').boundingBox();
    const before = await page.locator('.chart-base').getAttribute('data-isobars');
    assert(Number(before) >= 8, `isobars ${before}`);
    await drag(page, 'drag-L1', ring.x + ring.width / 2 - low.x - low.width / 2, ring.y + ring.height / 2 - low.y - low.height / 2);
    await page.getByTestId('task-done').waitFor({ timeout: T(3000) });
    await page.getByTestId('next').click();
    await page.getByTestId('task-tilt').click();
    await page.getByTestId('sheet3d').waitFor({ timeout: T(5000) });
    await page.waitForTimeout(T(1500));
    const painted = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=sheet3d]');
      const g = c.getContext('webgl2');
      const px = new Uint8Array(4);
      g.readPixels(Math.floor(c.width * 0.35), Math.floor(c.height / 2), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      return px[0] + px[1] + px[2] > 60 && px[3] === 255;
    });
    assert(painted, 'the bent sheet is drawn');
    await shot('sheet-3d');
    await page.getByTestId('next').click();
    // squeeze: bring the low down to the ship
    await page.waitForTimeout(T(900));
    for (let i = 0; i < 12 && !(await page.getByTestId('task-done').count()); i++) {
      await drag(page, i % 2 ? 'drag-H1' : 'drag-L1', i % 2 ? -14 : 0, i % 2 ? -34 : 26);
      await page.waitForTimeout(60);
    }
    await page.getByTestId('task-done').waitFor({ timeout: T(2000) });
    await shot('squeeze');
    await page.getByTestId('next').click();
    await answer(page);
    await answer(page);
    assert(/100 \/ 100/.test(await page.getByTestId('lesson-score').textContent()), 'lesson score');
    await page.getByTestId('back').click();
    await page.getByTestId('lesson-fronts').waitFor();
  },

  async lessonSliders({ page, url, shot }) {
    await page.goto(`${url}#/course/cyclone`);
    await page.getByTestId('start-lesson').click();
    await ready(page);
    await page.getByTestId('task-slider').fill('0.4');
    assert((await page.getByTestId('task-done').count()) === 0, 'not done too early');
    await page.getByTestId('task-slider').fill('0.75');
    await page.getByTestId('task-done').waitFor({ timeout: T(2000) });
    await page.goto(`${url}#/course/fronts`);
    await page.getByTestId('start-lesson').click();
    await ready(page);
    for (let h = 0; h <= 48 && !(await page.getByTestId('task-done').count()); h++) await page.getByTestId('task-slider').fill(String(h));
    await page.getByTestId('task-done').waitFor({ timeout: T(2000) });
    await page.waitForTimeout(300);
    await shot('front-passage');
    await page.getByTestId('next').click();
    for (let i = 0; i < 4; i++) await answer(page);
    await page.getByTestId('lesson-score').waitFor();
  },

  async lessonTaps({ page, url }) {
    for (const id of ['stations', 'wind']) {
      await page.goto(`${url}#/course/${id}`);
      await noKeys(page, id);
      await page.getByTestId('start-lesson').click();
      if (id === 'wind') {
        await ready(page);
        await page.waitForTimeout(T(900));
        for (let i = 0; i < 16 && !(await page.getByTestId('task-done').count()); i++) await drag(page, 'drag-L1', i < 7 ? 50 : 0, i < 7 ? 0 : 40);
        await page.getByTestId('task-done').waitFor({ timeout: T(2000) });
        await page.getByTestId('next').click();
      }
      for (let i = 0; i < (id === 'wind' ? 4 : 5); i++) await answer(page);
      await page.getByTestId('lesson-score').waitFor();
    }
  },

  async practice({ page, url, shot }) {
    await page.goto(`${url}#/practice`);
    await page.getByTestId('start-mixed').click();
    for (let i = 0; i < 8; i++) {
      await ready(page);
      await noKeys(page, `question ${i}`);
      await answer(page);
    }
    await page.getByTestId('round-score').waitFor();
    assert(Number(await page.getByTestId('rank').getAttribute('data-xp')) > 0, 'practice earns points');
    await shot('round');
    await page.getByTestId('again').click();
    await page.getByTestId('ask').waitFor();
  },

  async keyboard({ page, url }) {
    await page.goto(`${url}#/practice`);
    await page.getByTestId('skill-pressure').click();
    await ready(page);
    const right = await page.getByTestId('ask').getAttribute('data-answer');
    const ids = await page.locator('.choice').evaluateAll((b) => b.map((x) => x.dataset.testid));
    await page.keyboard.press(String(ids.indexOf(`choice-${right}`) + 1));
    assert((await points(page)) === 100, 'number keys answer');
    await page.keyboard.press('Enter');
    await page.locator('[data-testid=progress]', { hasText: '2' }).waitFor({ timeout: T(2000) });
    await page.getByTestId('back').click();
    await page.getByTestId('go-practice').click();
    await page.getByTestId('skill-wind').click();
    await page.getByTestId('dial').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    assert((await page.getByTestId('dial').getAttribute('aria-valuenow')) === '30', 'arrow keys turn the dial');
  },

  async drawing({ page, url, shot }) {
    await page.goto(`${url}#/practice`);
    await page.getByTestId('skill-draw').click();
    await ready(page);
    await page.waitForTimeout(T(1100));
    assert(await page.getByTestId('check').isDisabled(), 'nothing to check yet');
    const b = await page.getByTestId('chart').boundingBox();
    await page.mouse.move(b.x + 300, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 340, b.y + 400, { steps: 10 });
    await page.mouse.move(b.x + 250, b.y + 600, { steps: 10 });
    await page.mouse.up();
    assert((await page.locator('.pencil-line').count()) === 1, 'the stroke stays on the chart');
    await page.getByTestId('check').click();
    await page.waitForTimeout(400);
    await shot('drawn-front');
  },

  async daily({ page, url, shot }) {
    await page.goto(`${url}#/daily`);
    await page.getByTestId('start-daily').click();
    for (let i = 0; i < 5; i++) {
      await ready(page);
      await answer(page);
    }
    await page.getByTestId('daily-score').waitFor();
    await shot('daily');
    await page.reload();
    await page.getByTestId('daily-score').waitFor();
    assert((await page.getByTestId('start-daily').count()) === 0, 'one try a day');
  },

  async voyage({ page, url, shot }) {
    await page.goto(`${url}#/mission`);
    await page.getByTestId('seed').fill('3');
    await page.getByTestId('mission-voyage').click();
    await page.waitForURL(/#\/mission\/voyage\/3$/);
    await ready(page);
    await noKeys(page, 'voyage');
    const run = async () => {
      await page.getByTestId('go').click();
      await page.getByTestId('skip').click();
      const r = page.getByTestId('result');
      await r.waitFor({ timeout: T(4000) });
      return Number(await r.getAttribute('data-score'));
    };
    const now = await run();
    await page.getByTestId('replan').click();
    await page.getByTestId('chart-time').fill('24');
    await page.waitForTimeout(500);
    await shot('voyage-plan');
    // leaving later has to be able to beat leaving at once
    let best = now;
    for (const h of ['18', '30', '42']) {
      await page.getByTestId('depart').fill(h);
      best = Math.max(best, await run());
      if (h !== '42') await page.getByTestId('replan').click();
    }
    assert(best > now + 100, `waiting pays: ${now} -> ${best}`);
    await shot('voyage-result');
    await page.getByTestId('replan').click();
    const c = await page.getByTestId('route').boundingBox();
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2 + 60);
    await page.getByTestId('wp-0').waitFor();
    await page.getByTestId('wp-0').focus();
    const p0 = await page.getByTestId('wp-0').getAttribute('transform');
    await page.keyboard.press('ArrowUp');
    assert(p0 !== (await page.getByTestId('wp-0').getAttribute('transform')), 'arrow keys move a waypoint');
  },

  async flight({ page, url, shot }) {
    await page.goto(`${url}#/mission/flight/5`);
    await ready(page);
    await page.waitForTimeout(T(900));
    await noKeys(page, 'flight');
    await page.getByTestId('go').click();
    await page.getByTestId('skip').click();
    await page.getByTestId('cb-hit').waitFor({ timeout: T(3000) });
    await shot('flight-storm');
    await page.getByTestId('replan').click();
    // a waypoint in the wider gap next to the storm on the straight line
    const gap = await page.evaluate(() => {
      const cb = [...document.querySelectorAll('.cb')].map((g) => {
        const [x, y] = g.getAttribute('transform').match(/-?[\d.]+/g).map(Number);
        return { x, y, r: Number(g.dataset.r) };
      });
      const a = cb[0];
      const near = cb.slice(1).map((c) => ({ c, d: Math.hypot(c.x - a.x, c.y - a.y), free: Math.hypot(c.x - a.x, c.y - a.y) - c.r - a.r })).sort((p, q) => p.d - q.d).slice(0, 2).sort((p, q) => q.free - p.free)[0]; // its two neighbours
      const d = Math.hypot(near.c.x - a.x, near.c.y - a.y);
      const k = (a.r + near.free / 2) / d;
      return { x: a.x + (near.c.x - a.x) * k, y: a.y + (near.c.y - a.y) * k };
    });
    const b = await page.getByTestId('chart').boundingBox();
    await page.mouse.click(b.x + gap.x, b.y + gap.y);
    await page.getByTestId('wp-0').waitFor();
    await page.getByTestId('alt').fill('10000');
    await page.getByTestId('go').click();
    await page.getByTestId('skip').click();
    await page.getByTestId('result').waitFor({ timeout: T(3000) });
    const s = Number(await page.getByTestId('result').getAttribute('data-score'));
    assert(s > 200, `through the gap: ${s}`);
    await shot('flight-gap');
  },

  async forecast({ page, url, shot }) {
    await page.goto(`${url}#/mission/forecast/2`);
    await ready(page);
    assert(await page.getByTestId('go').isDisabled(), 'needs a complete forecast');
    for (let i = 0; i < 3; i++) {
      await page.getByTestId(`sky-${i}-rain`).click();
      await page.getByTestId(`wind-${i}-SW`).click();
      await page.getByTestId(`temp-${i}-same`).click();
    }
    await page.getByTestId('go').click();
    await page.getByTestId('result').waitFor({ timeout: T(12000) });
    const s = Number(await page.getByTestId('result').getAttribute('data-score'));
    assert(s > 0 && s <= 1000, `score ${s}`);
    await noKeys(page, 'forecast');
    await shot('forecast');
  },

  async live({ page, url, shot }) {
    await mockLive(page, 3);
    await page.goto(`${url}#/live`);
    await page.getByTestId('live-time').waitFor({ timeout: T(8000) });
    assert(await page.getByTestId('stale').isVisible(), 'warns about 3 h old data');
    await page.waitForTimeout(T(1100));
    // the one station: London
    const spot = await page.evaluate(() => {
      const r = document.querySelector('[data-testid=chart]').getBoundingClientRect();
      const k = Math.min(7200 / r.width, 4800 / r.height);
      return { x: r.width / 2 + -377 / k, y: r.height / 2 - 183 / k };
    });
    await page.mouse.click(spot.x, spot.y);
    assert(/EGLL 111550Z/.test(await page.getByTestId('metar').textContent()), 'METAR text');
    await shot('live');
    await page.getByTestId('live-slider').fill('24');
    assert(/\+24/.test(await page.getByTestId('live-time').textContent()), 'forecast hour');
    await page.getByTestId('mode-draw').click();
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(420, 520, { steps: 12 });
    await page.mouse.up();
    assert(await page.getByTestId('flip').isEnabled(), 'own front drawn');
    await page.getByTestId('mode-hunt').click();
    const low = await page.evaluate(([i, j]) => {
      const r = document.querySelector('[data-testid=chart]').getBoundingClientRect();
      const k = Math.min(7200 / r.width, 4800 / r.height);
      return { x: r.width / 2 + (-3600 + i * 300) / k, y: r.height / 2 - (2400 - j * 300) / k };
    }, LOW);
    await page.mouse.click(low.x, low.y);
    await page.getByTestId('check').click();
    assert((await points(page)) >= 95, 'found the low');
    await mockLive(page, 0);
    await page.getByTestId('refresh').click();
    await page.getByTestId('stale').waitFor({ state: 'detached', timeout: T(4000) });
    await noKeys(page, 'live');
  },

  async liveDown({ page, url, allowErrors }) {
    allowErrors();
    await mockLive(page, 0, 429);
    await page.goto(`${url}#/live`);
    await page.getByTestId('live-error').waitFor({ timeout: T(8000) });
    await mockLive(page, 0);
    await page.getByTestId('live-error').getByRole('button').click();
    await page.getByTestId('live-time').waitFor({ timeout: T(8000) });
  },

  async sandbox({ page, url, shot, context }) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${url}#/sandbox`);
    await ready(page);
    await page.waitForTimeout(T(800));
    const n0 = Number(await page.locator('.chart-base').getAttribute('data-isobars'));
    await page.getByTestId('add-low').click();
    await page.getByTestId('depth').fill('960');
    await page.getByTestId('fronts').check();
    await page.waitForTimeout(400);
    assert(Number(await page.locator('.chart-base').getAttribute('data-isobars')) > n0, 'more isobars');
    const p0 = await page.getByTestId('item-c').getAttribute('transform');
    await page.getByTestId('time').fill('24');
    assert(p0 !== (await page.getByTestId('item-c').getAttribute('transform')), 'the low drifts');
    const box = await page.getByTestId('chart').boundingBox();
    await page.mouse.click(box.x + 480, box.y + 640);
    assert(/hPa/.test(await page.getByTestId('probe').textContent()), 'station readout');
    await shot('sandbox');
    await page.getByTestId('share').click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert(/#\/sandbox\/L/.test(decodeURIComponent(link)), `link ${link}`);
    const other = await context.newPage();
    await other.goto(link);
    await other.getByTestId('item-c').waitFor({ timeout: T(6000) });
    await noKeys(page, 'sandbox');
  },

  async oldLinks({ page, url }) {
    await page.goto(`${url}#/ch1`);
    await page.getByTestId('start-lesson').waitFor({ timeout: T(6000) });
    await page.goto(`${url}#/ch5x`);
    await page.getByTestId('go-course').waitFor({ timeout: T(6000) });
  },

  async offline({ page, url, context }) {
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForFunction(async () => (await caches.keys()).length > 0 && (await (await caches.open((await caches.keys())[0])).keys()).length > 15, null, { timeout: T(8000) });
    await page.reload();
    await context.setOffline(true);
    await page.goto(`${url}#/practice`);
    await page.reload();
    await page.getByTestId('start-mixed').click({ timeout: T(8000) });
    await ready(page);
    await page.getByTestId('ask').waitFor();
  },

  phoneMenus: (x) => phonePages(x, [['home', ''], ['course', 'course'], ['daily', 'daily'], ['live', 'live']]),
  phonePlay: (x) => phonePages(x, [['voyage', 'mission/voyage/12'], ['flight', 'mission/flight/8'], ['forecast', 'mission/forecast/6'], ['sandbox', 'sandbox']]),

  async reducedMotion({ browser, url, watch }) {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    watch(page);
    await page.goto(`${url}#/course/pressure`);
    await page.getByTestId('start-lesson').click();
    await ready(page);
    assert((await page.locator('.fax').count()) === 0, 'no reveal effect');
    await ctx.close();
  },
};

const pick = process.argv.slice(2);
const names = Object.keys(flows).filter((n) => !pick.length || pick.includes(n));
await mkdir(SHOTS, { recursive: true });
const site = await serveDist();
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
  args: ['--mute-audio', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = 0;

async function runFlow(name) {
  const t0 = Date.now();
  const errors = [];
  const notFound = [];
  let ignore = false;
  const watch = (page) => {
    page.setDefaultTimeout(T(5000));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && notFound.push(`${r.status()} ${r.url()}`));
  };
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'en-GB', serviceWorkers: name === 'offline' ? 'allow' : 'block' });
  const page = await context.newPage();
  watch(page);
  const shotOf = (p, n) => p.screenshot({ path: join(SHOTS, `${n}.png`) });
  try {
    await flows[name]({ page, context, browser, url: site.url, notFound, watch, shotOf, shot: (n) => shotOf(page, n), allowErrors: () => (ignore = true) });
    if (!ignore) assert(errors.length === 0, `page errors: ${errors.slice(0, 3).join(' | ')}`);
    console.log(`ok    ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message.split('\n').slice(0, 3).join(' ')}${errors.length ? `  [${errors.slice(0, 2).join(' | ')}]` : ''}`);
    await shotOf(page, `fail-${name}`).catch(() => {});
  }
  await context.close();
}

const queue = [...names];
await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
  while (queue.length) await runFlow(queue.shift());
}));
await browser.close();
site.close();
console.log(failed ? `\n${failed} of ${names.length} failed` : `\nall ${names.length} passed`);
process.exit(failed ? 1 : 0);
