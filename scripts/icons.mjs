// Draws the app icons and the share picture with the game itself.
// Run: npm run build && node scripts/icons.mjs   (BROWSER_EXECUTABLE_PATH=… for a local Chrome)
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serveDist } from '../tests/serve.mjs';

const out = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('favicon.svg', out), 'utf8');
const site = await serveDist();
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined });
const page = await browser.newPage();
for (const [name, size, pad, round] of [['icon-192.png', 192, 0, true], ['icon-512.png', 512, 0, true], ['icon-maskable-512.png', 512, 0.12, false]]) {
  await page.setViewportSize({ width: size, height: size });
  const art = round ? svg : svg.replace('rx="15" ', '');
  await page.setContent(`<style>*{margin:0}body{background:${round ? 'transparent' : '#e4eef1'};display:grid;place-items:center;height:100vh}svg{width:${100 - pad * 200}%;display:block}</style>${art}`);
  await writeFile(new URL(name, out), await page.screenshot({ omitBackground: round }));
}
await page.setViewportSize({ width: 1200, height: 630 });
await page.goto(site.url);
await page.evaluate(() => localStorage.setItem('weather-map-game:v2', JSON.stringify({ state: { lang: 'tr', theme: 'day', motion: 'on' }, version: 2 })));
await page.reload();
await page.waitForTimeout(2600);
await page.addStyleTag({ content: '.bar,.home-prefs,.disclaimer{display:none!important}' });
await writeFile(new URL('share.png', out), await page.screenshot());
await browser.close();
site.close();
