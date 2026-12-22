// The YouTube thumbnail, from the same photographs. node thumb.mjs
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { CHROME, DEST } from './lib.mjs';
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--force-color-profile=srgb', '--allow-file-access-from-files'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
await p.goto(new URL('templates/promo.html#thumb', import.meta.url).href, { waitUntil: 'networkidle0' });
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: path.join(DEST, 'youtube-thumbnail-1280x720.png') });
await b.close();
