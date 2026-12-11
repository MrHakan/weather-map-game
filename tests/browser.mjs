// Browser smoke + flow test against the production build (dist/), served under the Pages base path.
// Usage: npm run build && node tests/browser.mjs
// Local: BROWSER_EXECUTABLE_PATH=<chrome> to use a cached browser. Screenshots go to SHOT_DIR (default test-results/).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const ROOT = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE = '/weather-map-game/';
const SHOTS = process.env.SHOT_DIR || fileURLToPath(new URL('../test-results/', import.meta.url));
const SCALE = Number(process.env.BROWSER_TIMEOUT_SCALE || (process.env.CI ? 4 : 1));
const T = (ms) => ms * SCALE;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error('dist/ is missing: run `npm run build` first');
  process.exit(1);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith(BASE)) {
      res.writeHead(404).end();
      return;
    }
    const raw = url.pathname.slice(BASE.length);
    let rel = raw ? normalize(raw).replace(/^(\.\.[/\\])+/, '') : '';
    if (!rel || rel === '.' || rel.endsWith('/')) rel += 'index.html';
    const body = await readFile(join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

let failures = 0;
const results = [];
async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push(`ok   ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failures++;
    results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let browser;
try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const appUrl = `${origin}${BASE}`;
  await mkdir(SHOTS, { recursive: true });

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
    args: ['--disable-audio-output', '--mute-audio', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const notFound = [];
  page.on('response', (r) => {
    if (r.status() >= 400) notFound.push(`${r.status()} ${r.url()}`);
  });

  await step('role select, disclaimer and assets load under the base path', async () => {
    await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: T(30000) });
    await page.getByTestId('role-pilot').waitFor({ timeout: T(10000) });
    assert(await page.getByTestId('disclaimer').isVisible(), 'disclaimer not visible');
    await page.screenshot({ path: join(SHOTS, '01-roles.png') });
    await page.getByTestId('role-pilot').click();
    await page.getByTestId('open-ch1').waitFor({ timeout: T(5000) });
    assert((await page.getByTestId('role-badge').textContent()) === 'Pilot', 'role badge');
    assert(notFound.length === 0, `404s: ${notFound.join(', ')}`);
    await page.screenshot({ path: join(SHOTS, '02-home.png') });
  });

  await step('settings persist after reload (role, language, cloud base rule)', async () => {
    await page.getByTestId('open-settings').click();
    await page.getByTestId('set-role-mariner').click();
    await page.getByTestId('lang-tr').click();
    await page.getByTestId('cb-mgm').click();
    await page.getByTestId('settings-close').click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('role-badge').waitFor({ timeout: T(5000) });
    assert((await page.getByTestId('role-badge').textContent()) === 'Denizci', 'role or language not kept');
    assert((await page.locator('html').getAttribute('lang')) === 'tr', 'html lang');
    await page.getByTestId('open-settings').click();
    assert((await page.getByTestId('cb-mgm').getAttribute('aria-pressed')) === 'true', 'cloud base rule not kept');
    await page.screenshot({ path: join(SHOTS, '03-settings-tr.png') });
    // back to pilot + English + role default (both rules)
    await page.getByTestId('set-role-pilot').click();
    await page.getByTestId('lang-en').click();
    await page.getByTestId('cb-default').click();
    await page.getByTestId('settings-close').click();
  });

  await step('chapter 1: isobars redraw while dragging the low', async () => {
    await page.goto(`${appUrl}#/ch1`);
    const chart = page.getByTestId('chart-lab');
    await chart.waitFor({ timeout: T(10000) });
    const n = await page.locator('[data-testid=chart-lab] path.isobar').count();
    assert(n >= 6, `only ${n} isobars`);
    const before = await page.locator('[data-testid=chart-lab] path.isobar').first().getAttribute('d');
    const low = page.locator('[data-testid=chart-lab] [data-system=L1]');
    const box = await low.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 120, { steps: 8 });
    await page.mouse.up();
    const after = await page.locator('[data-testid=chart-lab] path.isobar').first().getAttribute('d');
    assert(before !== after, 'isobars did not change');
    await page.mouse.move(box.x + 260, box.y + 200);
    const readout = await page.getByTestId('readout').textContent();
    assert(/hPa/.test(readout) && /kt/.test(readout), `readout: ${readout}`);
    await page.screenshot({ path: join(SHOTS, '04-ch1-lab.png') });
  });

  await step('chapter 1: 3D tilt renders a WebGL canvas', async () => {
    await page.getByTestId('view-3d').click();
    await page.locator('[data-testid=chart3d] canvas').waitFor({ timeout: T(20000) });
    await page.waitForTimeout(T(2500));
    const painted = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=chart3d] canvas');
      const g = c.getContext('webgl2') || c.getContext('webgl');
      if (!g) return false;
      const px = new Uint8Array(4);
      g.readPixels(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      return px[0] + px[1] + px[2] > 60;
    });
    await page.screenshot({ path: join(SHOTS, '05-ch1-3d.png') });
    assert(painted, 'centre pixel of the 3D view is empty');
    await page.getByTestId('view-2d').click();
  });

  await step('chapter 1: wind quiz plays through five rounds', async () => {
    await page.getByTestId('tab-play').click();
    for (let i = 0; i < 5; i++) {
      const probe = await page.getByTestId('probe').boundingBox();
      const cx = probe.x + probe.width / 2;
      const cy = probe.y + probe.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 80, cy - 4, { steps: 4 });
      await page.mouse.up();
      await page.getByTestId('check').click();
      const fb = page.getByTestId('ch1-feedback');
      await fb.waitFor({ timeout: T(5000) });
      if (i === 0) {
        const cls = await fb.getAttribute('class');
        assert(/grade-(perfect|good)/.test(cls), `round 1 east arrow south of the low should score well: ${cls}`);
        await page.screenshot({ path: join(SHOTS, '06-ch1-quiz.png') });
      }
      await page.getByTestId('next').click();
    }
    await page.getByTestId('ch1-done').waitFor({ timeout: T(5000) });
  });

  await step('chapter 2: fronts, station plot and both cloud-base rules', async () => {
    await page.goto(`${appUrl}#/ch2`);
    await page.getByTestId('chart-ref').waitFor({ timeout: T(10000) });
    assert((await page.locator('[data-testid=chart-ref] .front').count()) === 3, 'three fronts');
    // click the middle of the cold front line itself (the centre of its bounding box can miss a curved line)
    const mid = await page.evaluate(() => {
      const path = document.querySelector('[data-testid=chart-ref] [data-front=cold] .front-hit');
      const p = path.getPointAtLength(path.getTotalLength() / 2);
      const m = path.getScreenCTM();
      return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f };
    });
    await page.mouse.click(mid.x, mid.y);
    await page.getByTestId('front-card-cold').waitFor({ timeout: T(3000) });
    await page.locator('[data-testid=chart-ref] [data-station=S3] .station-hit').click({ force: true });
    await page.getByTestId('station-card-S3').waitFor({ timeout: T(3000) });
    const phak = await page.getByTestId('cb-phak').textContent();
    const mgm = await page.getByTestId('cb-mgm').textContent();
    assert(/2,800 ft/.test(phak) && /2,330 ft/.test(mgm), `pilot sees both rules: ${phak} / ${mgm}`);
    await page.screenshot({ path: join(SHOTS, '07-ch2-learn.png') });
    await page.getByTestId('tab-play').click();
    const answers = ['cold', 'warm', 'occluded', null, 'falls', 'stratus', 'S1'];
    for (const a of answers) {
      if (a) await page.getByTestId(`choice-${a}`).click();
      else await page.getByTestId('choice-E').or(page.getByTestId('choice-SE')).first().click();
      await page.getByTestId('ch2-feedback').waitFor({ timeout: T(3000) });
      await page.getByTestId('next').click();
    }
    await page.getByTestId('ch2-done').waitFor({ timeout: T(3000) });
    const txt = await page.getByTestId('ch2-done').textContent();
    assert(/Score (6|7)\d\d \/ 700/.test(txt), `ch2 score: ${txt}`);
  });

  await step('chapter 3: stages slider and ordering game', async () => {
    await page.goto(`${appUrl}#/ch3`);
    await page.getByTestId('stage-slider').waitFor({ timeout: T(10000) });
    await page.getByTestId('stage-slider').fill('3');
    assert((await page.getByTestId('stage-name').textContent()) === 'Occlusion', 'stage 4 name');
    await page.screenshot({ path: join(SHOTS, '08-ch3-learn.png') });
    await page.getByTestId('tab-play').click();
    await page.getByTestId('order-grid').waitFor({ timeout: T(5000) });
    for (let s = 0; s < 5; s++) await page.locator(`[data-testid=order-grid] [data-stage="${s}"]`).click();
    const txt = await page.getByTestId('ch3-done').textContent();
    assert(/5 of 5 in the right place/.test(txt), `ch3: ${txt}`);
    await page.screenshot({ path: join(SHOTS, '09-ch3-done.png') });
  });

  await step('home shows the recorded scores', async () => {
    await page.goto(appUrl);
    const t1 = await page.getByTestId('open-ch3').textContent();
    assert(/Best 500 \/ 500/.test(t1), `ch3 card: ${t1}`);
  });

  await step('no page errors', async () => {
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
  });

  await step('phone layout: no horizontal overflow on home and chapter 1', async () => {
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await phone.newPage();
    await p.goto(appUrl, { waitUntil: 'domcontentloaded' });
    await p.getByTestId('role-public').click();
    for (const hash of ['', '#/ch1', '#/ch2']) {
      await p.goto(`${appUrl}${hash}`);
      await p.waitForTimeout(T(400));
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(over <= 1, `overflow ${over}px at ${hash || 'home'}`);
    }
    await p.screenshot({ path: join(SHOTS, '10-phone-ch2.png'), fullPage: true });
    await phone.close();
  });
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
}

console.log(results.join('\n'));
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
