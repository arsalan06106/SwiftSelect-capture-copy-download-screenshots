// Puts the store pictures together: the traced scene (out/plates), the words,
// and on top the packaged extension itself, live, so its glass bends and
// blurs what really lies behind it. The camera is a Chrome window, no more.
//   node pictures.mjs [names]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DEST, MOUSE, OUT, sleep } from './lib.mjs';
import { drag, start, until } from '../tests/kit.mjs';
import { pinArea } from '../tests/cases/pin.mjs';
import { askedHow } from '../tests/cases/record.mjs';
import { ROOT, stage } from '../tests/cases/studio.mjs';
import { bead } from '../../src/icons/index.js';
import { seedTrip } from './photos.mjs';

const SCALE = 3.2; // screen pixels a css pixel; made smaller by 2 at the end
/** The words: always the same measure, only their place changes. */
const words = (h, s, place, k = 1) => `<div class="words" style="position:absolute;${place};color:#fff;font-family:Inter"><h1 style="font-size:${66 * k}px;line-height:.95;letter-spacing:-.054em;font-weight:760;margin:0 0 0 -3px;color:#fff">${h}</h1>${s ? `<p style="font-size:19px;line-height:1.35;letter-spacing:-.02em;font-weight:600;margin:15px 0 0;color:#fff">${s}</p>` : ''}</div>`;

const HEAD = 'left:45px;top:42px', LOW = 'left:45px;bottom:40px';

/** The name, with the logo before it where the scene does not show it large. */
const NAME = (place, size, logo) => `<div class="words" style="position:absolute;${place};color:#fff;font:740 ${size}px/1 Inter;letter-spacing:-.045em">${logo ? `<img src="/design/logo/swiftselect-1024.png" style="height:${size * 1.62}px;margin:0 -${size * .1}px 0 -${size * .226}px">` : ''}<span>SwiftSelect</span></div>`;

export const PICTURES = {
  copied: {
    file: 'screenshot-1-copied', shows: 'qs-status', words: words('Let go.<br>It’s copied.', 'Any area, the window,<br>or just the words.', 'left:45px;top:98px'),
    live: [
      /** The toolbar as someone arranged it, with eight keys. */
      async (b, p) => {
        await b.set({ barKeys: ['capture-visible', 'capture-text', 'capture-full', 'several', 'panel', 'timer', 'record', 'annotate'] });
        await b.run('stage', 'region'); await b.toolbar(p); await sleep(1200); await p.mouse.move(20, 480); await sleep(600);
        await place(p, 'qs-guide', { left: 47, top: 20 });
      },
      /** The piece itself is copied from the stage, so the message is about it. */
      async (b, p) => {
        await b.set({ outputDestination: 'clipboard' }); await message(b, p, /Copied/);
        await place(p, 'qs-status', { left: 45, bottom: 30 }); await hold(p);
      },
    ],
  },
  whole: {
    file: 'screenshot-2-full-page', shows: 'qs-status', words: words('The whole page.<br>Or only parts.', 'Long chats and wide tables too.', HEAD),
    live: [(b, p) => areas(b, p, { left: 30, bottom: 26 }),
    /** A real full page capture, caught on its way. */
    async (b, p) => {
      await b.set({ outputDestination: 'download' });
      await p.evaluate(() => { document.documentElement.style.height = 'auto'; document.documentElement.style.overflow = 'auto'; document.body.style.cssText += ';height:4500px;overflow:visible;background-attachment:fixed;background-size:100vw 100vh'; });
      await b.run('stage', 'full');
      await b.status(p, /Part 6/, 45000);
      await place(p, 'qs-status', { right: 30, bottom: 128 });
    }],
  },
  studio: {
    file: 'screenshot-3-studio', words: words('Point it out.<br>Hide the rest.', 'Arrows, steps, blur, crop, backdrops.', 'left:45px;bottom:24px', 0.84), site: 'northbound.example/booking.html', view: [920, 575],
    async live(b, p, plate, html) {
      await b.run('booking', 'annotate'); await stage(p);
      await p.click(`${ROOT} [data-act="hide-private"]`); await sleep(1200);
      await p.addStyleTag({ content: `${ROOT} .qs-wing-left, ${ROOT} .qs-zoom, ${ROOT} .qs-stage-bg { display: none !important } ${ROOT} #qs-annotate-viewport { opacity: 0 !important } ${ROOT} .plate { position: absolute; inset: 0; z-index: -1; background: url(${plate}) center/100% 100% }` });
      await p.evaluate(async (root, plate, html) => {
        const i = new Image(); i.src = plate; await i.decode();
        document.querySelector(root).insertAdjacentHTML('afterbegin', `<div class="plate">${html}</div>`);
      }, ROOT, plate, html);
      await sleep(600);
    },
  },
  record: {
    file: 'screenshot-4-record', shows: 'qs-record', words: words('Record it.<br>Talk along.', 'Cut the ends off.<br>Save it as a GIF.', HEAD), dark: true,
    async live(b, p) {
      await b.ctl.createCDPSession().then((c) => c.send('Browser.setPermission', { origin: `chrome-extension://${b.id}`, permission: { name: 'microphone' }, setting: 'granted' }));
      await b.set({ recordVoice: true, recordSound: true, recordClicks: true });
      await askedHow(b, p); await sleep(900); await p.mouse.move(5, 300); await sleep(300);
      await place(p, 'qs-record', { left: 26, bottom: 26 });
    },
  },
  clipboard: {
    file: 'screenshot-5-clipboard', words: words('Keep it all.<br>Right at hand.', 'Clipboard, gallery, pins, collections.', HEAD), view: [920, 575],
    before: (b) => seedTrip(b).then(() => clips(b)),
    async live(b, p) { await sleep(700); await b.run('stage', 'clipboard'); await sleep(1700); await p.mouse.move(760, 230, { steps: 4 }); await sleep(900); },
  },

  // ── Spares ──────────────────────────────────────────────────────────────
  several: {
    file: 'spare-several-areas', words: words('Several areas.<br>One picture.', '', HEAD),
    live: (b, p) => areas(b, p),
  },
  panel: {
    file: 'spare-panel', words: words('One panel.<br>Every tool.', '', HEAD), view: [1120, 700],
    async live(b, p) {
      await b.run('stage', 'region'); await b.toolbar(p); await b.tap(p, '[data-action=expand]'); await sleep(1300);
      await p.mouse.move(20, 660); await sleep(500);
    },
  },
  words: {
    file: 'spare-copy-text', shows: 'qs-status', words: words('Copy the words,<br>not the picture.', '', HEAD),
    /** The words of the article are really copied, then the scene comes in. */
    async live(b, p) {
      await act(p, 'body{background:#fff!important}', '<h1 style="position:absolute;left:100px;top:180px;white-space:nowrap;margin:0;font:700 28px/1.3 Inter">Seven valleys, one slow train north</h1>');
      await b.run('stage', 'text'); await b.toolbar(p); await sleep(500);
      await drag(p, [80, 100], [660, 330], { steps: 8 }); await b.status(p, /Copied/); await hold(p); await exit(p); await sleep(700);
      await place(p, 'qs-status', { left: 45, bottom: 36 }); await hold(p);
    },
  },
  found: {
    file: 'spare-gallery', words: words('Find it<br>by any word.', '', HEAD), dark: true,
  },
  compare: { file: 'spare-compare', words: words('See exactly<br>what changed.', '', HEAD) },
  convert: { file: 'spare-converter', words: words('Convert a whole<br>batch at once.', '', HEAD) },
  pin: {
    file: 'spare-pin', shows: 'qs-pin', words: words('Pin it.<br>Keep it in sight.', '', HEAD),
    async live(b, p) {
      await act(p, 'body{background:url(/out/photos/piece.png) 330px 170px/400px 250px no-repeat #fff!important}');
      await b.set({ outputDestination: 'clipboard' });
      await pinArea(b, p, { l: 330, t: 170, r: 730, b: 420 });
      // The clipboard's handle at the edge belongs to another picture.
      await p.addStyleTag({ content: '[data-qs-role=qs-clips]{visibility:hidden!important}' });
      await exit(p);
      const at = await place(p, 'qs-pin', { right: 45, bottom: 50 }); await p.mouse.move((at.l + at.r) / 2 + 25, (at.t + at.b) / 2 + 30); await sleep(900);
    },
  },
  stays: {
    file: 'spare-private', shows: 'qs-status', words: words('Nothing leaves<br>your device.', '', HEAD), dark: true,
    /** The capture stays here: the message that says so. */
    async live(b, p) {
      await b.set({ outputDestination: 'none', saveToGallery: true }); await message(b, p, /Saved|gallery/i);
      await place(p, 'qs-status', { right: 45, bottom: 36 }); await hold(p);
    },
  },

  // ── Tiles ───────────────────────────────────────────────────────────────
  /** What it does, in words and with the extension's own icons; the logo as it is. */
  mark: { file: 'promo-tile-small', size: [440, 280], view: [440, 280], words: `<link rel="stylesheet" href="/design/tokens.css"><link rel="stylesheet" href="/design/glass.css"><link rel="stylesheet" href="/design/icons.css">${NAME('left:27px;top:24px;display:flex;align-items:center;gap:6px', 19, true)}
    <h1 style="position:absolute;left:26px;top:70px;margin:0;color:#fff;font:760 40px/.98 Inter;letter-spacing:-.05em">Capture, copy,<br>record web pages.</h1>
    <div style="position:absolute;left:26px;right:26px;bottom:24px;display:flex;justify-content:space-between">${[['region', 'Area'], ['full', 'Full page'], ['words', 'Text'], ['record', 'Video'], ['annotate', 'Mark up'], ['clipboard', 'Clipboard']].map(([i, t]) => `<span style="width:58px;display:grid;justify-items:center;gap:7px;color:#fff;font:640 12px/1 Inter;letter-spacing:-.02em;white-space:nowrap;--bead:46px">${bead(i)}${t}</span>`).join('')}</div>` },
  marquee: {
    file: 'promo-tile-marquee', shows: 'qs-status', size: [1400, 560], view: [875, 350],
    words: words('Let go.<br>It’s copied.', 'Any area, the whole page,<br>or just the words.', 'left:42px;top:30px') + NAME('left:42px;bottom:36px;display:flex;align-items:center;gap:9px', 25, true),
    async live(b, p) { await b.set({ outputDestination: 'clipboard' }); await message(b, p, /Copied/, [180, 6]); await place(p, 'qs-status', { right: 37, bottom: 30, scale: 0.875 }); await hold(p); },
  },
};

/** Three areas drawn on the stage, and the bar that takes them. */
const areas = async (b, p, at) => {
  await b.run('stage', 'several'); await b.toolbar(p); await sleep(500);
  for (const n of [1, 2, 3]) {
    const x = 60 + n * 200, there = () => b.own(p, 'qs-ovl', (r) => +(r.textContent.match(/(\d) areas?/) || [])[1] || 0);
    while ((await there()) < n) { await drag(p, [x, 60], [x + 150, 180], { steps: 6 }); await sleep(700); }
  }
  await p.mouse.move(400, 330); await sleep(400);
  // The frames of the areas belong to the page below; here only their bar.
  await b.own(p, 'qs-ovl', (r) => r.querySelectorAll('.qs-area-mark').forEach((e) => (e.style.visibility = 'hidden'))); await sleep(300);
  if (at) await place(p, 'qs-ovl', at, '.qs-several, .qs-area-bar, .qs-ovl > :not(.qs-area-mark)');
};
/** Puts something real on the stage for a moment, to be captured from there. */
const act = async (p, css, html = '') => {
  await p.evaluate(async (css, html) => {
    const i = new Image(); i.src = '/out/photos/piece.png'; await i.decode();
    document.body.insertAdjacentHTML('beforeend', `<div class="act"><style>.words{visibility:hidden}${css}</style>${html}</div>`);
  }, css, html);
  await p.screenshot({ captureBeyondViewport: false }); await sleep(900); // it is painted for certain
};
/** Takes the piece from the stage and leaves only the message about it. */
const message = async (b, p, said, [x, y] = [180, 30]) => {
  await act(p, `body{background:url(/out/photos/piece.png) ${x}px ${y}px/540px 337.5px no-repeat #fff!important}`);
  await b.run('stage', 'region'); await b.toolbar(p); await sleep(500);
  await drag(p, [x, y], [x + 540, y + 337.5], { steps: 10 });
  await b.status(p, said); await hold(p); await exit(p); await sleep(700);
};
/** A mouse resting on a message keeps it open: on its words, not on a key. */
const hold = async (p) => {
  const [x, y] = await p.evaluate(() => { const r = document.querySelector('[data-qs-role="qs-status"]').shadowRoot.querySelector('.qs-status-text').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 4]; });
  await p.mouse.move(x, y);
};
const exit = (p) => p.evaluate(() => document.querySelector('.act').remove());

/** What is on the clipboard of someone planning a trip. */
const clips = (b) => b.ctl.evaluate(async () => {
  const st = await import('/src/clips/store.js'), all = await (await import('/src/storage.js')).listCaptures();
  const picture = async (re, host) => { const r = all.find((r) => re.test(r.title)); await st.addPicture(r.blob, { width: r.width, height: r.height, scale: 1, host }); };
  await st.addText('Early train from Harrow Bay. Sit on the left.', { host: 'papertrail.example' });
  await st.addText('#d8343f', { host: 'northbound.example' });
  await picture(/morning train/, 'northbound.example');
  await chrome.storage.local.set({ clipShelf: true, clipAll: true, clipAsked: true, clipReadAsked: true, clipPlace: { side: 'right', x: 1, y: 0.5 } });
});

/** Moves a surface of the extension, as it is, to its place in the picture. */
const place = (p, role, { left, right, top, bottom, scale = 1 }, only) => p.evaluate((role, left, right, top, bottom, scale, only) => {
  const host = document.querySelector(`[data-qs-role="${role}"]`), box = () => { const all = [...(only ? host.shadowRoot.querySelectorAll(only) : host.shadowRoot.children)].filter((e) => e.offsetWidth && !/STYLE|LINK/.test(e.tagName)).map((e) => e.getBoundingClientRect()); return { l: Math.min(...all.map((r) => r.left)), t: Math.min(...all.map((r) => r.top)), r: Math.max(...all.map((r) => r.right)), b: Math.max(...all.map((r) => r.bottom)) }; };
  if (scale !== 1) host.style.setProperty('scale', scale, 'important');
  const a = box(), dx = left != null ? left - a.l : right != null ? innerWidth - right - a.r : 0, dy = top != null ? top - a.t : bottom != null ? innerHeight - bottom - a.b : 0;
  host.style.setProperty('translate', `${dx}px ${dy}px`, 'important');
  return { l: a.l + dx, t: a.t + dy, r: a.r + dx, b: a.b + dy };
}, role, left ?? null, right ?? null, top ?? null, bottom ?? null, scale, only);

/** Half the size, evenly: every pixel of the picture is four of the photograph. */
const smaller = (b, bytes, w, h) => b.ctl.evaluate(async (data, w, h) => {
  const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { alpha: false }); g.drawImage(bm, 0, 0);
  const u = g.getImageData(0, 0, w, h).data; let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s);
}, Buffer.from(bytes).toString('base64'), w, h).then((s) => png(Buffer.from(s, 'base64'), w, h));

/** A PNG of 24 bits, without transparency: the store takes no other. Chrome writes 32. */
function png(rgba, w, h) {
  const row = w * 3, out = Buffer.alloc((row + 1) * h), line = Buffer.alloc(row), before = Buffer.alloc(row), tries = [0, 1, 2, 3, 4].map(() => Buffer.alloc(row));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) line[x * 3 + c] = rgba[(y * w + x) * 4 + c];
    let best = 0, least = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let i = 0; i < row; i++) {
        const l = i < 3 ? 0 : line[i - 3], u = before[i], d = i < 3 ? 0 : before[i - 3], p = l + u - d, pl = Math.abs(p - l), pu = Math.abs(p - u), pd = Math.abs(p - d);
        const v = (line[i] - [0, l, u, (l + u) >> 1, pl <= pu && pl <= pd ? l : pu <= pd ? u : d][f]) & 255; tries[f][i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < least) { least = sum; best = f; }
    }
    out[y * (row + 1)] = best; tries[best].copy(out, y * (row + 1) + 1); line.copy(before);
  }
  const part = (name, data) => { const b = Buffer.concat([Buffer.from(name), data]), n = Buffer.alloc(4), k = Buffer.alloc(4); n.writeUInt32BE(data.length); k.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, k]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('sRGB', Buffer.from([0])), part('IDAT', zlib.deflateSync(out, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}

/** Is the surface there, all of it, inside the picture? A message leaves by itself. */
const seen = (p, role) => p.evaluate((role) => {
  const host = document.querySelector(`[data-qs-role="${role}"]`), all = host ? [...host.shadowRoot.children].filter((e) => e.offsetWidth && !/STYLE|LINK/.test(e.tagName)) : [];
  return all.some((e) => { const r = e.getBoundingClientRect(); return r.width > 60 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && +getComputedStyle(e).opacity > 0.99; });
}, role);

/** Several surfaces in one picture: each is photographed live over the one before. */
export async function pictures(names = Object.keys(PICTURES), to = DEST) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of names) for (let go = 1; go < 5; go++) {
    const a = PICTURES[name], [w, h] = a.size || [1280, 800], [vw, vh] = a.view || [w / 1.6, h / 1.6], dpr = (w / vw) * 2;
    const layers = [a.live].flat(), under = path.join(OUT, 'plates', `under-${name}.png`);
    let b;
    try {
      for (const [n, live] of layers.entries()) {
        const last = n === layers.length - 1;
        b = await start({ w: vw, h: vh, dpr, args: [`--force-device-scale-factor=${dpr}`, MOUSE] });
        await b.fresh();
        await b.set({ userTheme: a.dark ? 'dark' : 'light', uiColour: 'dynamic', saveToGallery: false, ssLook: { name: a.look || 'ocean', at: Date.now() } });
        await a.before?.(b);
        const p = await b.open(a.site || 'northbound.example/stage.html');
        const plate = n ? `/out/plates/under-${name}.png` : `/out/plates/${process.env.PLATE || a.plate || name}.png`;
        // The words are in the first photograph; after that only their place is kept.
        const html = n ? '<div class="words"></div>' : (a.words || '').replaceAll('class="words" style="', `class="words" style="zoom:${vw < 800 ? 1 : vw / 800};`);
        if (!a.site) await p.evaluate(async (plate, html) => {
          document.body.style.cssText = `background:url(${plate}) center/100% 100%`; document.body.insertAdjacentHTML('beforeend', html);
          const i = new Image(); i.src = plate; await i.decode(); await document.fonts.ready;
          await Promise.all([...document.images].map((x) => x.decode().catch(() => {})));
        }, plate, html);
        await live?.(b, p, plate, html);
        // Chrome frosts a glass that has just come only from its second painting on.
        if (live) { await p.screenshot({ captureBeyondViewport: false }); await p.evaluate(() => { document.documentElement.style.setProperty('--again', '1'); (document.querySelector('.plate') || document.querySelector('.words')).style.opacity = 0.9999; }); await sleep(500); }
        const shot = await p.screenshot({ captureBeyondViewport: false });
        if (last && a.shows && !(await seen(p, a.shows))) throw new Error(`${a.shows} was gone before the picture was taken`);
        if (!last) { fs.writeFileSync(under, shot); await b.close(); b = null; continue; }
        const file = path.join(to, `${a.file}-${w}x${h}.png`);
        fs.writeFileSync(file, await smaller(b, shot, w, h)); console.log('ok', path.basename(file));
      }
      break;
    } catch (e) { console.log(go < 4 ? 'again' : 'FAILED', name, e.stack.split('\n').slice(0, go < 4 ? 1 : 4).join('\n')); if (go > 3) process.exitCode = 1; } finally { await b?.close(); fs.rmSync(under, { force: true }); }
  }
}
if (process.argv[1].endsWith('pictures.mjs')) await pictures(process.argv[2]?.split(','), process.env.TO || DEST);
