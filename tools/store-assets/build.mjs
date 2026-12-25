// The whole set of store pictures, from the packaged extension to the sheet.
//   node build.mjs                  everything
//   node build.mjs copied,panel     only these pictures: scene, words, interface
//   node build.mjs --sheet          only the sheet that shows all of them
// The photographs of the first step stay in out/photos; `--photos` takes them again.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, DEST, OUT, serve } from './lib.mjs';
import { PHOTOS, TAKE, photos } from './photos.mjs';
import { icon } from './icon.mjs';
import { PICTURES, pictures } from './pictures.mjs';
import { trace } from './world/trace.mjs';

const args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--'))?.split(','), names = only || Object.keys(PICTURES);
const name = (a) => `${a.file}-${(a.size || [1280, 800]).join('x')}.png`;

/** Everything side by side: the five as the store shows them, then the rest. */
async function sheet(to = path.join(OUT, 'contact-sheet.png')) {
  const srv = await serve(), b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--force-color-profile=srgb'] });
  try {
    const p = await b.newPage(); await p.setViewport({ width: 2000, height: 1000 }); await p.goto(srv.url + 'stage.html');
    const pic = (file, w) => `<img style="width:${w}px;flex:none" src="data:image/png;base64,${fs.readFileSync(path.join(DEST, file), 'base64')}">`;
    const all = Object.values(PICTURES), five = all.filter((a) => /^screenshot/.test(a.file)), rest = all.filter((a) => /^spare/.test(a.file)), tiles = all.filter((a) => /^promo/.test(a.file)).reverse();
    await p.evaluate((html) => { document.body.innerHTML = html; }, `<style>html,body{height:auto;overflow:visible;background:#fff!important}main{box-sizing:content-box;padding:60px;display:grid;gap:44px;width:1880px}section{display:flex;gap:20px;flex-wrap:wrap;align-items:flex-end}img{display:block;border-radius:10px}img.i{border-radius:0}</style><main>
      <section>${five.slice(0, 2).map((a) => pic(name(a), 930)).join('')}${five.slice(2).map((a) => pic(name(a), 613)).join('')}</section>
      <section>${five.map((a) => pic(name(a), 280)).join('')}<span style="flex:1"></span>${pic('store-icon-128x128.png', 128).replace('<img', '<img class="i"')}</section>
      <section>${pic(name(tiles[0]), 1400)}${pic(name(tiles[1]), 440)}</section>
      <section>${rest.map((a) => pic(name(a), 455)).join('')}</section></main>`);
    await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await p.screenshot({ path: to, fullPage: true }); console.log('ok', path.relative(process.cwd(), to));
  } finally { await b.close(); srv.close(); }
}

if (!args.includes('--sheet')) {
  // `marked` makes private.png besides; the others are named after themselves.
  const missing = Object.keys(TAKE).filter((n) => args.includes('--photos') || !fs.existsSync(path.join(PHOTOS, n + '.png')));
  if (missing.length) await photos(missing);
  await trace(names);
  await pictures(names);
  if (!only) await icon();
}
await sheet();
process.exit(process.exitCode || 0);
