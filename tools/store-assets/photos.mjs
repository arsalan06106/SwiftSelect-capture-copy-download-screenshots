// Photographs of the packaged extension at work on the made-up pages, at 3x,
// into out/photos/. They become the panes of the store pictures (world/scenes.mjs).
//   node photos.mjs [page,long,marked,…]
import fs from 'node:fs';
import path from 'node:path';
import { MOUSE, OUT, sleep } from './lib.mjs';
import { drag, start, until } from '../tests/kit.mjs';
import { askedHow, record } from '../tests/cases/record.mjs';
import { ROOT, stage, tool } from '../tests/cases/studio.mjs';

export const PHOTOS = path.join(OUT, 'photos');
fs.mkdirSync(PHOTOS, { recursive: true });
const put = (name, bytes) => fs.writeFileSync(path.join(PHOTOS, name), bytes);
const box = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const ROUTE = 'northbound.example/route.html', BOOKING = 'northbound.example/booking.html', PLAN = 'papertrail.example/plan.html';

/** A Gallery with the captures of someone planning a trip. */
export async function seedTrip(b) {
  const shots = [];
  const add = async (p, type, title, ago, sel, full) => {
    const r = sel && (await box(p, sel));
    const y = await p.evaluate(() => scrollY);
    shots.push({ type, title, url: p.url(), ago, b: await p.screenshot({ encoding: 'base64', type: 'jpeg', quality: 90, ...(r ? { clip: { x: r.l, y: r.t + y, width: r.w, height: r.h }, captureBeyondViewport: true } : full ? { fullPage: true } : { captureBeyondViewport: false }) }) });
  };
  let p = await b.open(ROUTE);
  await add(p, 'region', 'The morning train · Northbound', 3, '#hero');
  await add(p, 'fullpage', 'Seven valleys, one slow train north · Northbound', 6, null, true);
  await add(p, 'region', 'Lake Orrin · Northbound', 21, '.stop:nth-child(3) img');
  await add(p, 'region', 'Day five, look up · Northbound', 34, '.night');
  await add(p, 'region', 'Skerry Sound · Northbound', 48, '.stop:nth-child(1) img');
  await add(p, 'region', 'The end of the line · Northbound', 66, '.end img');
  await p.close();
  p = await b.open(BOOKING); await add(p, 'visible', 'Your seat is booked · Northbound', 12); await p.close();
  p = await b.open('atelierform.example/shop.html'); await add(p, 'region', 'Plinth set of three · Atelier Form', 88, '.c img'); await p.close();
  p = await b.open('tally.example/dash.html'); await add(p, 'visible', 'Revenue overview · Tally', 97); await p.close();
  await b.seed(shots.sort((x, y) => y.ago - x.ago));
}

export const TAKE = {
  /** The page while an area is drawn on it, and the piece that was copied. */
  async page(b) {
    await b.set({ outputDestination: 'download' });
    const p = await b.open(ROUTE);
    await b.run('route', 'region'); await b.toolbar(p); await sleep(900);
    const r = await box(p, '#hero');
    const a = [Math.round(r.l + 404), Math.round(r.t + 30)], c = [a[0] + 576, a[1] + 360];
    await drag(p, a, c, { release: false, steps: 12 }); await sleep(500);
    put('page.png', await p.screenshot({ captureBeyondViewport: false }));
    await p.mouse.up();
    const { bytes } = await b.saved(/\.png$/);
    put('piece.png', bytes);
    put('page.json', JSON.stringify({ area: [...a, ...c], view: [1120, 700] }));
    await p.close();
    const q = await b.open(ROUTE); put('plain.png', await q.screenshot({ captureBeyondViewport: false }));
  },
  /** The shared plan a picture is dragged into. */
  async plan(b) { const p = await b.open(PLAN); await p.setViewport({ width: 900, height: 600, deviceScaleFactor: 3.6 }); await sleep(500); put('plan.png', await p.screenshot({ captureBeyondViewport: false }));
    // The same plan with the picture dropped into it.
    await p.evaluate(async () => { const d = document.querySelector('#drop'); d.style.cssText = 'height:236px;border-radius:18px;margin:16px 0 4px;background:url(/out/photos/piece.png) 50% 82%/cover'; const i = new Image(); i.src = '/out/photos/piece.png'; await i.decode(); }); await sleep(300);
    put('planned.png', await p.screenshot({ captureBeyondViewport: false })); },
  /** A whole page in one picture, as SwiftSelect saves it. */
  async long(b) {
    await b.set({ outputDestination: 'download' });
    await b.open(ROUTE); await b.run('route', 'full');
    const { name, bytes } = await b.saved(/\.(png|jpg)$/, 40000);
    put('long' + path.extname(name), bytes);
  },
  /** The booking, marked up in the Studio and saved from there. */
  async marked(b) {
    await b.set({ outputDestination: 'download' });
    await b.ctl.evaluate(() => chrome.storage.local.set({ annotateStyle: { color: '#FF3333', ink: { lineWidth: 17, opacity: 1 } } }));
    const p = await b.open(BOOKING);
    const at = {}; for (const id of ['time', 'seat', 'mail', 'phone', 'pay']) at[id] = await box(p, '#' + id);
    await b.run('booking', 'annotate'); const s = await stage(p); const k = s.width / 1120, P = (x, y) => s.at(x * k, y * k);
    const { seat, time, mail } = at;
    await tool(p, 'ellipse'); await drag(p, P(seat.l - 13, seat.t - 10), P(seat.r + 13, seat.b + 10)); await sleep(200);
    await tool(p, 'arrow'); await drag(p, P(seat.r - 10, seat.b + 236), P(seat.r + 4, seat.b + 20)); await sleep(200);
    await drag(p, P(seat.r - 3, seat.b + 128), P(seat.r + 74, seat.b + 122)); await sleep(200);
    await tool(p, 'text'); await p.mouse.click(...P(mail.l - 92, seat.b + 236)); await sleep(300); await p.keyboard.type('On the left, please'); await sleep(300);
    await tool(p, 'select'); await p.mouse.click(8, 420); await sleep(300);
    await tool(p, 'counter'); await p.mouse.click(...P(time.l - 2, time.t - 4)); await sleep(200); await p.mouse.click(...P(seat.r + 16, seat.t - 10)); await sleep(300);
    await tool(p, 'select'); await p.mouse.click(8, 420); await sleep(300);
    await p.mouse.move(6, 420); await sleep(400);
    put('studio.png', await p.screenshot({ captureBeyondViewport: false }));
    await p.click(`${ROOT} .qs-dl-main`);
    put('marked.png', (await b.saved(/annotated/)).bytes); await sleep(300);
    await p.click(`${ROOT} [data-act="hide-private"]`); await sleep(1200); await p.mouse.move(6, 420); await sleep(500);
    put('hide.png', await p.screenshot({ captureBeyondViewport: false }));
    // The same moment without the window that lists them: the picture alone.
    await p.setViewport({ width: 1900, height: 1260, deviceScaleFactor: 2 }); await sleep(1200);
    await p.addStyleTag({ content: `${ROOT} > :not(#qs-annotate-viewport) { visibility: hidden !important }` }); await sleep(400);
    const c = await p.evaluate((r) => { const q = [...document.querySelectorAll(`${r} canvas`)].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: q.x, y: q.y, width: q.width, height: q.height }; }, ROOT);
    put('private.png', await p.screenshot({ captureBeyondViewport: false, clip: c }));
  },
  /** Three areas drawn for one picture. */
  async several(b) {
    const p = await b.open(ROUTE); await p.evaluate(() => document.querySelector('.sec').scrollIntoView({ block: 'start', behavior: 'instant' })); await sleep(300);
    await b.run('route', 'several'); await b.toolbar(p); await sleep(500);
    const at = []; for (const n of [1, 2, 3]) at.push(await box(p, `.stop:nth-child(${n}) img`));
    const there = () => b.own(p, 'qs-ovl', (r) => [...r.querySelectorAll('.qs-area-mark')].filter((e) => e.offsetWidth > 20).length);
    for (const [i, r] of at.entries()) while ((await there()) <= i) { await drag(p, [Math.round(r.l), Math.round(r.t)], [Math.round(r.r), Math.round(r.b)], { steps: 8 }); await sleep(1100); }
    await p.addStyleTag({ content: '[data-qs-role=qs-guide]{opacity:0!important}' }); await p.mouse.move(40, 660); await sleep(500);
    await b.own(p, 'qs-ovl', (r) => r.querySelectorAll('.qs-ovl > :not(.qs-area-mark)').forEach((e) => (e.style.visibility = 'hidden'))); await sleep(300); // the bar is shown live, above the scene
    put('several.png', await p.screenshot({ captureBeyondViewport: false }));
    put('several.json', JSON.stringify(at));
  },
  /** An area of the tab while it is recorded, a click ringed in red. */
  // Without the words on the picture: the live bar would cut through them.
  async film(b) {
    await b.set({ saveToGallery: true, outputDestination: 'none' });
    const p = await b.open(ROUTE); await p.evaluate(() => document.querySelector('.night').scrollIntoView({ block: 'center', behavior: 'instant' })); await p.addStyleTag({ content: '.night h2{visibility:hidden}' }); await sleep(400);
    const r = await box(p, '.night');
    await askedHow(b, p); await b.tap(p, '[data-way=area]', 'qs-record'); await p.keyboard.press('Enter');
    await drag(p, [Math.round(r.l), Math.round(r.t)], [Math.round(r.r), Math.round(r.b)]); await p.keyboard.press('Enter');
    await until('the keys', () => b.own(p, 'qs-film', (root) => !!root.querySelector('.qs-film-keys b')?.textContent), 12000);
    await p.mouse.move(820, r.t + 120); await sleep(7200); await p.mouse.down(); await sleep(300);
    put('film.png', await p.screenshot({ captureBeyondViewport: false })); put('film.json', JSON.stringify(r));
  },
  /** A recording in the Gallery, its ends pulled in: what is kept can leave as a GIF. */
  async cut(b) {
    await b.set({ saveToGallery: true, outputDestination: 'none', userTheme: 'dark' });
    const p = await b.open(ROUTE); await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await record(b, p);
    // The page is walked through, slowly, from top to bottom.
    await p.evaluate(async () => { const end = document.documentElement.scrollHeight - innerHeight, from = performance.now(); await new Promise((done) => (function go() { const t = Math.min(1, (performance.now() - from) / 9000); scrollTo({ top: end * t * 0.62, behavior: 'instant' }); t < 1 ? requestAnimationFrame(go) : done(); })()); });
    b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: 'offscreen-record', does: 'stop' }));
    await until('the recording', async () => (await b.captures()).some((r) => r.type === 'recording'), 30000);
    const g = await b.page('gallery.html'); await g.setViewport({ width: 1000, height: 660, deviceScaleFactor: 3.4 });
    await (await g.waitForSelector('.card.is-film .card-thumb')).evaluate((e) => e.click());
    await until('the strip', () => g.$$eval('.film-stills canvas', (all) => all.length === 12), 20000); await sleep(1200);
    const s = await box(g, '.film-strip'), y = s.t + 24;
    await drag(g, [s.l - 6, y], [s.l + s.w * 0.22 - 6, y], { steps: 6 }); await sleep(300);
    await drag(g, [s.r + 6, y], [s.l + s.w * 0.78 + 6, y], { steps: 6 }); await sleep(300);
    await g.mouse.move(5, 5); await sleep(1200);
    put('cut.png', await g.screenshot());
  },
  /** The Gallery as it is, everything of the trip in it. */
  async kept(b) {
    const p = await b.page('gallery.html'); await p.setViewport({ width: 960, height: 640, deviceScaleFactor: 3.5 }); await sleep(2000); await p.mouse.move(5, 5); await sleep(400);
    put('kept.png', await p.screenshot());
  },
  /** Words chosen on the page, not the picture. */
  async words(b) {
    const p = await b.open(ROUTE); await b.run('route', 'text'); await b.toolbar(p); await sleep(500);
    const r = await box(p, '.top');
    await drag(p, [Math.round(r.l) - 14, Math.round(r.t) + 6], [Math.round(r.r) + 10, Math.round(r.b) - 4], { release: false, steps: 8 }); await sleep(500);
    await p.addStyleTag({ content: '[data-qs-role=qs-guide]{opacity:0!important}' }); await sleep(300);
    put('words.png', await p.screenshot({ captureBeyondViewport: false })); put('words.json', JSON.stringify(r));
  },
  /** The booking before and after the railway changed it. */
  async compare(b) {
    const take = async (p, title, ago) => ({ type: 'visible', title, url: p.url(), ago, b: await p.screenshot({ encoding: 'base64', type: 'png', captureBeyondViewport: false }) });
    const p = await b.open(BOOKING), one = await take(p, 'Your seat is booked', 1500);
    await p.evaluate(() => { document.querySelector('#time').textContent = '08:15'; document.querySelector('#time').nextSibling.textContent = 'Platform 5'; });
    await b.seed([one, await take(p, 'Your seat, changed', 4)]);
    const g = await b.page('gallery.html'); await g.setViewport({ width: 1240, height: 775, deviceScaleFactor: 3 }); await sleep(1200);
    await g.evaluate(() => document.querySelectorAll('.card-select').forEach((x) => x.click())); await sleep(600);
    await g.click('[data-bulk=compare]'); await until('the changes', () => g.evaluate(() => /marked/.test(document.querySelector('.compare-says').textContent))); await sleep(600);
    put('compare.png', await g.screenshot());
    await g.click('[data-way=side]'); await sleep(900); put('compare-side.png', await g.screenshot());
  },
  /** Several pictures made into another kind at once. */
  async convert(b) {
    const ids = await b.ctl.evaluate(async () => (await (await import('/src/storage.js')).listCaptures()).filter((r) => /train|Orrin|five|Skerry|line/.test(r.title)).slice(0, 5).map((r) => r.id));
    const p = await b.page(`gallery.html#convert/${ids.join(',')}`); await p.setViewport({ width: 1120, height: 700, deviceScaleFactor: 3 }); await until('all of them', () => p.evaluate(() => !/Queued|Converting/.test(document.body.innerText)), 40000); await sleep(900);
    put('convert.png', await p.screenshot());
  },
  /** The Gallery in a small window, asked for a word. */
  async asked(b) {
    await b.set({ userTheme: 'dark' });
    const p = await b.page('gallery.html'); await p.setViewport({ width: 800, height: 560, deviceScaleFactor: 4 }); await sleep(1500);
    await p.addStyleTag({ content: '*{caret-color:transparent!important}' });
    await p.click('.search .input'); await p.keyboard.type('train'); await sleep(1200); await p.mouse.move(400, 180); await sleep(400);
    put('asked.png', await p.screenshot());
  },
  /** Found by a word: the capture with that word marked in it. */
  async found(b) {
    await b.set({ saveToGallery: true, outputDestination: 'none', userTheme: 'dark' });
    const from = await b.open(ROUTE); await b.run('route', 'visible');
    await until('its words', () => b.ctl.evaluate(async () => (await (await import('/src/storage.js')).countTexts()) > 0), 20000); await sleep(700); await from.close();
    await b.ctl.evaluate(() => chrome.storage.local.set({ saveToGallery: false }));
    const p = await b.page('gallery.html'); await p.setViewport({ width: 1240, height: 775, deviceScaleFactor: 3 }); await sleep(1500);
    put('gallery-dark.png', await p.screenshot());
    await p.click('.search .input'); await p.keyboard.type('train'); await sleep(1200);
    put('gallery-search.png', await p.screenshot());
    await p.click('.card .card-thumb'); await sleep(1800); await p.mouse.move(5, 5); await sleep(400);
    put('found.png', await p.screenshot());
  },
};

/** Takes the photographs: a new Chrome for each, so none knows of the other. */
export async function photos(names = Object.keys(TAKE)) {
  for (const name of names) {
    const b = await start({ w: 1120, h: 700, dpr: 3, args: ['--force-device-scale-factor=3', MOUSE] });
    try {
      await b.fresh();
      await b.set({ userTheme: 'light', uiColour: 'dynamic', saveToGallery: false, ssLook: { name: 'ocean', at: Date.now() } });
      if (['found', 'asked', 'convert', 'kept'].includes(name)) await seedTrip(b);
      await TAKE[name](b); console.log('ok', name);
    } catch (e) { console.log('FAILED', name, e.stack.split('\n').slice(0, 4).join('\n')); process.exitCode = 1; }
    await b.close();
  }
}
if (process.argv[1].endsWith('photos.mjs')) await photos(process.argv[2]?.split(','));
