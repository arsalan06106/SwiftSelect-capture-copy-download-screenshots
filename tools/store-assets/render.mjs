// Composes the photographs in out/ into the store screenshots and promo tiles. node render.mjs [name]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { CHROME, DEST } from './lib.mjs';
const JOBS = {
  area: 'screenshot-1-area', full: 'screenshot-2-full-page', hide: 'screenshot-3-hide-private', find: 'screenshot-4-find', record: 'screenshot-5-record',
  studio: 'spare-studio', words: 'spare-copy-text', compare: 'spare-compare', gallery: 'spare-gallery', panel: 'spare-panel', clipboard: 'spare-clipboard', snap: 'spare-snap', converter: 'spare-converter',
};
fs.mkdirSync(DEST, { recursive: true });
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--force-color-profile=srgb', '--allow-file-access-from-files'] });
for (const [k, name] of Object.entries(JOBS)) {
  if (process.argv[2] && process.argv[2] !== k) continue;
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 800 });
  await p.goto(new URL(`templates/compose.html#${k}`, import.meta.url).href, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(DEST, `${name}-1280x800.png`) });
  await p.close();
}
for (const [k, w, h] of [['small', 440, 280], ['marquee', 1400, 560]]) {
  if (process.argv[2] && process.argv[2] !== k) continue;
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h });
  await p.goto(new URL(`templates/promo.html#${k}`, import.meta.url).href, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(DEST, `promo-tile-${k}-${w}x${h}.png`) });
}
await b.close();
