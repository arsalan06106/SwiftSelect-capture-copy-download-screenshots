// Films the real extension into out/film/<scene>/: the frames Chrome drew, when
// it drew them, and where the pointer was. node record.mjs area,snap,…
import { start, sleep, OUT } from './lib.mjs';
import { seedGallery } from './raw.mjs';
import fs from 'node:fs';
import path from 'node:path';

const J = 'northbound.example/journal.html', S = 'atelierform.example/shop.html', D = 'tally.example/dash.html';
const now = () => Date.now() / 1000;
const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

async function film(p, scene, act) {
  const dir = path.join(OUT, 'film', scene);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const frames = [], mouse = [], marks = {}, cdp = await p.createCDPSession();
  cdp.on('Page.screencastFrame', (e) => {
    cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
    const f = String(frames.length).padStart(4, '0') + '.jpg';
    frames.push([e.metadata.timestamp, f]); fs.writeFileSync(path.join(dir, f), Buffer.from(e.data, 'base64'));
  });
  const at = { x: 560, y: 600, down: 0, look: 'arrow' };
  const log = () => mouse.push([now(), at.x, at.y, at.down, at.look]);
  const m = {
    place: async (x, y) => { Object.assign(at, { x, y }); await p.mouse.move(x, y); log(); },
    look: (l) => { log(); at.look = l; log(); },
    to: async (x, y, ms = 700, bow = 0) => {
      const a = { ...at }, t0 = performance.now(), len = Math.hypot(x - a.x, y - a.y) || 1;
      log();
      for (let u = 0; u < 1;) {
        u = Math.min(1, (performance.now() - t0) / ms);
        const e = ease(u), b = Math.sin(Math.PI * e) * bow;
        at.x = a.x + (x - a.x) * e - ((y - a.y) / len) * b; at.y = a.y + (y - a.y) * e + ((x - a.x) / len) * b;
        await p.mouse.move(at.x, at.y); log(); await sleep(6);
      }
    },
    down: async () => { log(); at.down = 1; await p.mouse.down(); log(); },
    up: async () => { log(); at.down = 0; await p.mouse.up(); log(); },
    click: async () => { await m.down(); await sleep(70); await m.up(); },
    mark: (n) => { marks[n] = now(); },
  };
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1 });
  await sleep(250); m.mark('start');
  try { await act(m); } finally {
    await cdp.send('Page.stopScreencast');
    const t0 = marks.start, r = (t) => +(t - t0).toFixed(4);
    fs.writeFileSync(path.join(dir, 'film.json'), JSON.stringify({
      frames: frames.map(([t, f]) => [r(t), f]), mouse: mouse.map(([t, x, y, d, l]) => [r(t), +x.toFixed(1), +y.toFixed(1), d, l]),
      marks: Object.fromEntries(Object.entries(marks).map(([k, t]) => [k, r(t)])),
    }));
    const g = frames.slice(1).map((f, i) => f[0] - frames[i][0]).sort((a, b) => a - b);
    console.log(scene, frames.length, 'frames', Object.entries(marks).map(([k, t]) => `${k} ${r(t).toFixed(2)}`).join(', '), 'median gap', Math.round(g[g.length >> 1] * 1000) + 'ms');
  }
}

const rect = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const key = (p, sel) => p.evaluate((s) => { const r = document.querySelector('#qs-guide-host').shadowRoot.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, b: r.bottom }; }, sel);

const SCENES = {
  async area(b) {
    const p = await b.open(J), r = await rect(p, '#hero');
    await film(p, 'area', async (m) => {
      await m.place(330, 470); await b.run('journal', 'region'); m.look('cross'); await sleep(700);
      await m.to(r.l - 12, r.t + 34, 750, 40); await sleep(120); m.mark('press'); await m.down();
      await m.to(r.r + 12, r.b - 14, 1150, -26); await sleep(220); m.mark('release'); await m.up(); m.look('arrow'); await sleep(2600);
    });
  },
  async snap(b) {
    const p = await b.open(S), c = await p.$$eval('.c', (e) => e.map((x) => { const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, b: r.bottom }; }));
    await b.run('shop', 'region'); await sleep(1300);
    await film(p, 'snap', async (m) => {
      m.look('cross'); await m.place(150, 90); await p.keyboard.down('Control'); m.mark('ctrl');
      await m.to(c[0].x - 30, c[0].b - 24, 600, 20); m.mark('one'); await sleep(420);
      await m.to(c[2].x, c[2].b - 24, 900, -30); m.mark('three'); await sleep(380);
      await m.to(c[1].x + 20, c[1].b - 24, 560, 14); await sleep(420); m.mark('release'); await m.click(); await p.keyboard.up('Control'); m.look('arrow'); await sleep(2300);
    });
  },
  async full(b) {
    await b.set({ outputDestination: 'download', captureSpeed: 'fast' });
    const p = await b.open(J); await b.run('journal', 'region'); await sleep(1300);
    const k = await key(p, '[data-action=capture-full]');
    await film(p, 'full', async (m) => {
      await m.place(430, 330); await m.to(k.x, k.y, 800, -30); await sleep(160); m.mark('press'); await m.click(); m.look('none');
      for (let i = 0; i < 150 && !fs.readdirSync(b.downloads).some((n) => /\.jpg$/.test(n)); i++) await sleep(60);
      m.mark('release'); await sleep(2300);
    });
    fs.copyFileSync(path.join(b.downloads, fs.readdirSync(b.downloads).find((n) => /\.jpg$/.test(n))), path.join(OUT, 'film/full/result.jpg'));
  },
  async studio(b) {
    const p = await b.open(J), T = { btn: await rect(p, '.btn.p'), me: await rect(p, '.me'), hero: await rect(p, '#hero') };
    await b.run('journal', 'region'); await sleep(1300);
    const k = await key(p, '[data-action=annotate]');
    await film(p, 'studio', async (m) => {
      await m.place(520, 320); await m.to(k.x, k.y, 650, -20); m.mark('press'); await m.click(); m.look('none');
      await p.waitForSelector('#swiftselect-annotate-root canvas'); await sleep(1500); m.mark('open'); m.look('arrow');
      const { cv, iw } = await p.evaluate(() => ({ iw: innerWidth, cv: [...document.querySelectorAll('#swiftselect-annotate-root canvas')].map((c) => c.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width })).sort((a, b) => b.w - a.w)[0] }));
      const s = cv.w / iw, P = (x, y) => [cv.x + x * s, cv.y + y * s];
      const tool = async (t, ms = 420) => { const r = await rect(p, `#swiftselect-annotate-root [data-tool="${t}"]`); m.look('arrow'); await m.to(r.x, r.y, ms, 16); await m.click(); await sleep(90); };
      const draw = async (t, a, c, ms) => { await tool(t); m.look('cross'); await m.to(...P(...a), 430, 16); m.mark(t); await m.down(); await m.to(...P(...c), ms); await m.up(); await sleep(130); };
      const { btn, me, hero } = T, cx = hero.l + hero.w * 0.685, cy = hero.t + hero.h * 0.55;
      await draw('rect', [btn.l - 9, btn.t - 9], [btn.r + 9, btn.b + 9], 420);
      await draw('arrow', [btn.r + 88, btn.b + 40], [btn.r + 16, btn.b + 8], 360);
      await tool('text'); m.look('cross'); await m.to(...P(btn.r + 98, btn.b + 26), 380); await m.click(); m.look('none'); await sleep(160); m.mark('text');
      await p.keyboard.type('Make this bigger', { delay: 38 }); await sleep(200);
      await draw('ellipse', [cx - 62, cy - 52], [cx + 62, cy + 52], 420);
      await draw('blur', [me.l - 6, me.t - 5], [me.r + 6, me.b + 5], 420);
      m.mark('done'); await sleep(1200);
    });
  },
  async panel(b) {
    await seedGallery(b); const p = await b.open(D); await b.run('dash', 'region'); await sleep(1300);
    const k = await key(p, '[data-action=gallery]');
    await film(p, 'panel', async (m) => {
      await m.place(520, 420); await m.to(k.x, k.y, 650, -20); m.mark('press'); await m.click(); await sleep(420);
      const c = await p.evaluate(() => { const g = document.querySelector('#qs-guide-host').shadowRoot, r = [...g.querySelectorAll('img')].filter((i) => i.getBoundingClientRect().width > 50)[1].getBoundingClientRect(); return { x: r.x + r.width * 0.62, y: r.y + r.height * 0.45 }; });
      await m.to(c.x, c.y, 650, 24); await sleep(450); m.mark('release'); await m.click(); await sleep(2300);
    });
  },
  async gallery(b) {
    await seedGallery(b); await b.set({ userTheme: 'dark' });
    const p = await b.page('gallery.html'); await sleep(1500);
    await film(p, 'gallery', async (m) => {
      await m.place(760, 520); await m.to(700, 330, 600, 20);
      const f = await p.$('input[type=search], input[placeholder^="Search"]'), q = await f.boundingBox();
      await sleep(250); await m.to(q.x + 90, q.y + q.height / 2, 600, -20); await m.click(); m.look('none'); m.mark('type');
      await p.keyboard.type('northbound', { delay: 60 }); await sleep(1700); m.mark('done'); await sleep(900);
    });
  },
};

for (const s of (process.argv[2] || Object.keys(SCENES).join(',')).split(',')) {
  const big = s === 'gallery';
  const b = await start({ w: big ? 1400 : 1120, h: big ? 700 : 560, dpr: 0, args: [`--force-device-scale-factor=${{ studio: 2, panel: 2, gallery: 1.2 }[s] || 1.5}`, '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'] });
  await b.set({ userTheme: 'light', uiColour: 'calm', outputFormat: 'jpg', outputDestination: 'clipboard' });
  try { await SCENES[s](b); } catch (e) { console.log('FAILED', s, e.message); process.exitCode = 1; }
  await b.close();
}
