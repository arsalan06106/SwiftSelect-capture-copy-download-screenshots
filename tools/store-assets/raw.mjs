// Photographs the real extension at 2x into out/. node raw.mjs [area,full,…]
import { start, sleep, OUT } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync(OUT, { recursive: true });
const steps = (process.argv[2] || 'area,full,snap,studio,panel,settings,gallery,converter,popup').split(',');
const J = 'northbound.example/journal.html', S = 'atelierform.example/shop.html', D = 'tally.example/dash.html', R = 'saltmarsh.example/recipe.html';
const file = (n) => path.join(OUT, n);
const rect = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);

async function drag(p, a, b, release = true) {
  await p.mouse.move(...a); await p.mouse.down();
  await p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 });
  await p.mouse.move(...b, { steps: 8 });
  if (release) await p.mouse.up();
}

export async function seedGallery(b) {
  const shots = [];
  const add = async (p, type, title, ago, clip, full) => shots.push({
    b: await p.screenshot({ encoding: 'base64', type: 'jpeg', quality: 90, ...(clip ? { clip, captureBeyondViewport: true } : full ? { fullPage: true } : { captureBeyondViewport: false }) }), type, title, url: p.url(), ago,
  });
  const clip = async (p, s, pad = 0) => { const r = await rect(p, s); const y = await p.evaluate(() => scrollY); return { x: r.l - pad, y: r.t + y - pad, width: r.w + pad * 2, height: r.h + pad * 2 }; };
  let p = await b.open(J);
  await add(p, 'fullpage', 'Seven valleys, one slow train north · Northbound', 4, undefined, true);
  await add(p, 'region', 'Lofoten at first light · Northbound', 11, await clip(p, '#hero'));
  await add(p, 'visible', 'Issue 14, autumn routes · Northbound', 95);
  await add(p, 'region', 'A house on still water · Northbound', 38, await clip(p, '.wide'));
  await p.close();
  p = await b.open(S);
  await add(p, 'annotated', 'Autumn stoneware · Atelier Form', 52);
  await add(p, 'region', 'Plinth set of three · Atelier Form', 19, await clip(p, '.c img'));
  await p.close();
  p = await b.open(D);
  await add(p, 'visible', 'Revenue overview · Tally', 27);
  await add(p, 'region', 'Revenue by month · Tally', 74, await clip(p, '.panel'));
  await p.close();
  p = await b.open(R);
  await add(p, 'visible', 'Roast squash with brown butter · Saltmarsh Kitchen', 130);
  await p.close();
  await b.seed(shots.sort((x, y) => y.ago - x.ago));
}

const SHOTS = {
  async area(b) {
    const p = await b.open(J); await b.run('journal', 'region'); await sleep(1300);
    const r = await rect(p, '#hero');
    await drag(p, [r.l - 12, r.t + 34], [r.r + 12, r.b + 12], false); await sleep(500);
    await p.screenshot({ path: file('area.png') });
    await p.mouse.up(); await sleep(1500);
    await p.screenshot({ path: file('area-done.png') });
  },
  async full(b) {
    await b.set({ outputDestination: 'download' });
    const p = await b.open(J); await b.run('journal', 'full');
    await p.waitForFunction(() => /Part [34]/.test(document.querySelector('[data-qs-role=qs-status]')?.shadowRoot.textContent || ''), { polling: 30, timeout: 15000 });
    await p.screenshot({ path: file('full.png') });
    let f; for (let i = 0; i < 200 && !(f = fs.readdirSync(b.downloads).find((n) => /\.(jpg|png)$/.test(n))); i++) await sleep(100);
    await sleep(300); fs.copyFileSync(path.join(b.downloads, f), file('full-result.jpg')); // what SwiftSelect saved
    await sleep(500); await p.screenshot({ path: file('full-done.png') });
  },
  async snap(b) {
    const p = await b.open(S); await b.run('shop', 'region'); await sleep(1300);
    const r = await rect(p, '#snap');
    await p.keyboard.down('Control'); await p.mouse.move(r.l + r.w * 0.4, r.b - 30); await p.mouse.move(r.l + r.w * 0.6, r.b - 8, { steps: 6 }); await sleep(700);
    await p.screenshot({ path: file('snap.png') }); await p.keyboard.up('Control');
  },
  async studio(b) {
    const p = await b.open(J);
    const T = { k: await rect(p, '.k'), btn: await rect(p, '.btn.p'), me: await rect(p, '.me'), hero: await rect(p, '#hero') };
    await b.run('journal', 'annotate'); await p.waitForSelector('#swiftselect-annotate-root canvas', { timeout: 12000 }); await sleep(1500);
    const { cv, iw } = await p.evaluate(() => ({ iw: innerWidth, cv: [...document.querySelectorAll('#swiftselect-annotate-root canvas')].map((c) => c.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })).sort((a, b) => b.w * b.h - a.w * a.h)[0] }));
    const k = cv.w / iw, P = (x, y) => [cv.x + x * k, cv.y + y * k];
    const tool = async (t) => { await p.click(`#swiftselect-annotate-root [data-tool="${t}"]`); await sleep(180); };
    const mark = async (t, a, c) => { await tool(t); await drag(p, P(...a), P(...c)); await sleep(220); };
    const { k: K, btn, me, hero } = T, cx = hero.l + hero.w * 0.685, cy = hero.t + hero.h * 0.55;
    await mark('blur', [me.l - 6, me.t - 5], [me.r + 6, me.b + 5]);
    await mark('rect', [btn.l - 9, btn.t - 9], [btn.r + 9, btn.b + 9]);
    await mark('ellipse', [cx - 62, cy - 52], [cx + 62, cy + 52]);
    await mark('arrow', [btn.r + 88, btn.b + 58], [btn.r + 16, btn.b + 12]);
    await tool('counter');
    for (const pt of [[btn.l - 9, btn.t - 9], [cx + 48, cy - 44]]) { await p.mouse.click(...P(...pt)); await sleep(200); }
    await tool('text'); await p.mouse.click(...P(btn.r + 100, btn.b + 46)); await sleep(300);
    await p.keyboard.type('Make this bigger'); await sleep(300);
    await tool('select'); await p.mouse.click(8, 420); await sleep(700);
    await p.screenshot({ path: file('studio.png') });
  },
  async panel(b) {
    const p = await b.open(D); await b.run('dash', 'region'); await sleep(1200);
    await b.tap(p, '[data-action=gallery]'); await p.mouse.move(120, 600); await sleep(1800);
    await p.screenshot({ path: file('panel.png') });
  },
  async settings(b) {
    const p = await b.open(D); await b.run('dash', 'region'); await sleep(1200);
    await b.tap(p, '[data-action=settings]'); await p.mouse.move(120, 600); await sleep(1300);
    await p.screenshot({ path: file('settings.png') });
  },
  async gallery(b) {
    for (const theme of ['dark', 'light']) {
      await b.set({ userTheme: theme });
      const p = await b.page('gallery.html'); await p.setViewport({ width: 1240, height: 720, deviceScaleFactor: 2 }); await sleep(1800);
      await p.screenshot({ path: file(`gallery-${theme}.png`) }); await p.close();
    }
  },
  async converter(b) {
    const p = await b.page('gallery.html#convert'); await p.setViewport({ width: 1240, height: 720, deviceScaleFactor: 2 }); await sleep(900);
    const input = await p.$('input[type=file][multiple]');
    const dir = fs.mkdtempSync(path.join(OUT, 'in-')), src = new URL('../store-assets-v2/images/', import.meta.url);
    const files = [['fjord', 'lofoten-first-light'], ['pavilion', 'house-on-still-water'], ['ceramic', 'plinth-set-of-three']].map(([k, n]) => {
      const to = path.join(dir, n + '.jpg'); fs.copyFileSync(new URL(fs.readdirSync(src).find((f) => f.includes(k)), src), to); return to;
    });
    await input.uploadFile(...files); await sleep(1500);
    await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'WebP')?.click()); await sleep(3500);
    await p.screenshot({ path: file('converter.png') }); fs.rmSync(dir, { recursive: true });
  },
  async popup(b) {
    const t = await b.open(J), p = await b.browser.newPage();
    await p.evaluateOnNewDocument(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async () => (await q({})).filter((x) => x.url.includes('journal')); });
    await p.setViewport({ width: 380, height: 640, deviceScaleFactor: 2 }); await p.goto(`chrome-extension://${b.id}/popup.html`); await sleep(1200);
    const h = await p.evaluate(() => Math.ceil(Math.max(...[...document.body.children].map((e) => e.getBoundingClientRect().bottom))));
    await p.screenshot({ path: file('popup.png'), clip: { x: 0, y: 0, width: 380, height: Math.min(h, 640) } }); await t.close();
  },
};

if (process.argv[1].endsWith('raw.mjs')) {
  // Two browsers, half the shots each.
  const half = (n) => steps.filter((_, i) => i % 2 === n);
  await Promise.all([half(0), half(1)].filter((x) => x.length).map(async (list) => {
    const b = await start();
    await b.set({ userTheme: 'light', uiColour: 'calm', outputFormat: 'jpg', outputDestination: 'clipboard' });
    if (list.some((s) => ['panel', 'gallery', 'popup', 'settings'].includes(s))) await seedGallery(b);
    await b.set({ saveToGallery: false });
    for (const s of list) {
      try { await SHOTS[s](b); console.log('ok', s); } catch (e) { console.log('FAILED', s, e.message); process.exitCode = 1; }
      await b.set({ userTheme: 'light', outputDestination: 'clipboard' });
    }
    await b.close();
  }));
}
