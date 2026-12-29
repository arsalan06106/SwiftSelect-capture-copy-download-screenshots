// Every shot of the real extension, played by a hand that keeps time: one beat
// is 32 pictures. node shoot/takes.mjs [name …]   DPR=1 for a quick rehearsal
import fs from 'node:fs';
import path from 'node:path';
import { chrome, roll, prepare, sleep, hand, OUT, PACKED } from './rig.mjs';

export const B = 32;
const DPR = +(process.env.DPR || 3), DIR = path.join(OUT, DPR === 3 ? 'takes' : 'rehearsal'), SHOTS = path.join(OUT, 'shots');
const until = async (what, test, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await test().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(what + ' never came'); await sleep(40); } };
const rect = (p, sel) => p.evaluate((s) => { const r = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).find((r) => r.width && r.height); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
/** The middle of something inside one of the extension's layers. */
const spot = (b, p, role, sel, text) => until(`${role} ${sel} ${text || ''}`, () => b.own(p, role, (root, sel, text) => { const el = [...root.querySelectorAll(sel)].find((e) => (!text || (e.getAttribute('aria-label') || e.textContent || '').trim().startsWith(text)) && e.getClientRects().length); if (!el) return null; const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel, text));
const toolbar = (b, p) => until('the toolbar', () => b.own(p, 'qs-guide', (root) => !!root.querySelector('.qs-guide-btn')));
const status = (b, p, re) => async () => { const t = await b.own(p, 'qs-status', (root) => (root.host.style.display === 'none' ? '' : root.querySelector('.qs-status-text')?.textContent || '')); return !!t && re.test(t); };
/** What the extension saved, kept as a picture for the cutting room. */
async function keep(b, name, re = /\.(png|jpg)$/) {
  const f = await until('the file ' + name, async () => fs.readdirSync(b.downloads).find((n) => re.test(n) && !n.startsWith('.') && !n.endsWith('.crdownload')), 60000);
  let size = -1; for (;;) { const s = fs.statSync(path.join(b.downloads, f)).size; if (s && s === size) break; size = s; await sleep(150); }
  fs.mkdirSync(SHOTS, { recursive: true });
  const to = path.join(SHOTS, name + path.extname(f)); fs.copyFileSync(path.join(b.downloads, f), to); fs.rmSync(path.join(b.downloads, f));
  console.log('  kept', path.basename(to), (size / 1e6).toFixed(1) + ' MB');
}
const start = async (b, url, mode, o = {}) => { const p = await b.open(url, o); await b.run(p, mode); await toolbar(b, p); await sleep(900); return p; };
/** The extension is on the page before the camera rolls, so that its messages keep the film's time too. */
const ready = (b, p) => b.ctl.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['contentScript.js'] }); }, p.url());
const film = (b, p, name, o) => roll(b, p, name, { dir: DIR, ...o });

/** How a feature is begun: from the toolbar, or from the panel behind it. The hand goes there, waits so that one can read, clicks,
    and ends where the next take begins. 186 pictures. */
async function lead(b, p, name, key, { end, panel = false, from = [640, 430], leaves = false } = {}) {
  const cam = await film(b, p, name, { at: from });
  if (panel) {
    await cam.go(await spot(b, p, 'qs-guide', '[data-action=expand]'), 32, { arc: 0.08 }); await cam.wait(6); cam.mark('open'); await cam.press(5); await cam.wait(28);
    await cam.go(await spot(b, p, 'qs-guide', key), 26, { arc: 0.06 }); await cam.to(132); cam.mark('click'); await cam.press(5);
  } else { await cam.go(await spot(b, p, 'qs-guide', key), 40, { arc: 0.08 }); await cam.to(94); cam.mark('click'); if (leaves) { await cam.down(); await cam.wait(6); return cam.cut(); } await cam.press(5); }
  if (end) { await cam.wait(14); await cam.go(end, 30, { arc: 0.08 }); }
  await cam.to(186); await cam.cut();
}
const base = { userTheme: 'light', uiColour: 'dynamic', outputFormat: 'png', outputDestination: 'both', saveToGallery: true, magnifier: 'off', adjustFirst: false, areaShape: 'free', clipShelf: false, clipAll: false, clipAsked: true, clipReadAsked: true, toolbarShortcuts: true };

const ROOT = '#swiftselect-annotate-root';
/** The Studio is open and its picture lies still: where it is, and how large. */
async function studio(p) {
  await until('the Studio', () => p.evaluate((r) => !!document.querySelector(`${r} canvas`) && !document.querySelector(r).classList.contains('qs-preparing'), ROOT)); await sleep(1600);
  return p.evaluate((root) => { const [{ c, r }] = [...document.querySelectorAll(`${root} canvas`)].map((c) => ({ c, r: c.getBoundingClientRect() })).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height); return { x: r.x, y: r.y, k: r.width / innerWidth, w: r.width, h: r.height }; }, ROOT);
}

/** One capture without a camera, as quick as it goes. */
async function take(b, p, mode) {
  const n = () => b.ctl.evaluate(async () => (await (await import('/src/storage.js')).listCaptures()).length), was = await n();
  await b.run(p, mode); await until('a capture', async () => (await n()) > was, 240000); await sleep(700);
}
/** The Gallery as it stands after this film: every page in it, really captured. */
async function fill(b, only) {
  await b.set({ outputDestination: 'none', saveToGallery: true });
  const list = [['cells', 'visible'], ['pulse', 'visible'], ['tally', 'visible'], ['order', 'visible'], ['moodboard', 'visible'], ['huddle', 'visible'], ['almanac', 'visible'], ['harbour', 'horizontal'], ['atelier', 'visible'], ['descent', 'full'], ['northbound', 'visible']];
  for (const [site, mode] of only ? only.map((s) => [s, 'visible']) : list) { const p = await b.open(site.split('-')[0] + '.example', { clock: false }); await take(b, p, mode); await p.close(); }
}

export const TAKES = {
  /** — how each feature is begun — */
  async 'go-area'(b) { // the icon sits above the page, in the browser's own bar; there the film draws it
    const p = await b.open('northbound.example'); await sleep(600); await ready(b, p); await sleep(300);
    const cam = await film(b, p, 'go-area', { at: [700, 430] }); await cam.go([1132, -64], 48, { arc: 0.08 }); await cam.to(84); cam.mark('click'); for (let i = 0; i < 6; i++) { await cam.frame(); cam.log.track.at(-1)[2] = 1; }
    b.run(p, 'region').catch(() => {}); await cam.wait(50); await cam.go([430, 640], 40, { arc: 0.1 }); await cam.to(200); await cam.cut();
  },
  async 'go-several'(b) { const p = await b.open('northbound.example'); await p.evaluate(() => scrollTo(0, 612)); await b.run(p, 'region'); await toolbar(b, p); await sleep(900); await lead(b, p, 'go-several', '[data-mode=several]', { panel: true, end: [640, 640] }); },
  async 'go-full'(b) { const p = await start(b, 'descent.example', 'region'); await lead(b, p, 'go-full', 'button[aria-label^="Full Page"]'); },
  async 'go-chat'(b) { const p = await start(b, 'huddle.example', 'region'); await lead(b, p, 'go-chat', '[data-mode=panel]', { panel: true, end: [1100, 560] }); },
  async 'go-wide'(b) { const p = await start(b, 'harbour.example', 'region'); await lead(b, p, 'go-wide', '[data-mode=horizontal]', { panel: true }); },
  async 'go-words'(b) { const p = await start(b, 'almanac.example', 'region'); await lead(b, p, 'go-words', '[data-mode=text]', { end: [500, 640] }); },
  async 'go-studio'(b) { const p = await start(b, 'order.example', 'region'); await lead(b, p, 'go-studio', 'button[aria-label^=Annotate]', { end: [820, 560] }); },
  async 'go-looks'(b) {
    const p = await b.open('atelier.example'); await b.run(p, 'annotate'); await studio(p); const d = await rect(p, `${ROOT} [data-wing-right=frame]`), cam = await film(b, p, 'go-looks', { at: [820, 500] });
    await cam.go([d.x, d.y], 34, { arc: 0.08 }); await cam.to(52); cam.mark('click'); await cam.press(5); await cam.to(128); await cam.cut();
  },
  async 'go-record'(b) { const p = await b.open('pulse.example'); await b.icon(p); await toolbar(b, p); await sleep(900); await lead(b, p, 'go-record', '[data-mode=record]', { panel: true, end: [560, 420] }); },
  async 'go-gallery'(b) { const p = await start(b, 'atelier.example', 'region'); await lead(b, p, 'go-gallery', 'button[aria-label^=Gallery]', { leaves: true }); },
  async 'go-compare'(b) {
    await b.set({ outputDestination: 'none' });
    for (const q of ['', '?after']) { const p = await b.open(`http://tally.example/${q}`, { clock: false }); await take(b, p, 'visible'); await p.close(); await sleep(400); }
    const g = await b.page('gallery.html'); await sleep(1500); const cam = await film(b, g, 'go-compare', { at: [860, 600] }); cam.settle = 10;
    const pick = (i) => g.evaluate((i) => { const c = [...document.querySelectorAll('.card')][i], r = c.getBoundingClientRect(), q = c.querySelector('.card-select').getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2, r.x + r.width / 2, r.y + 60]; }, i);
    for (const i of [0, 1]) { const q = await pick(i); await cam.go(q.slice(0, 2), 32, { arc: 0.08 }); await cam.wait(8); cam.mark('pick' + i); await cam.press(5); await cam.wait(14); }
    const c = await rect(g, '[data-bulk=compare]'); await cam.go([c.x, c.y], 34, { arc: 0.08 }); await cam.wait(16); cam.mark('click'); await cam.press(5); await cam.to(228); await cam.cut();
  },
  async 'go-convert'(b) {
    await fill(b, ['northbound', 'descent-top', 'atelier']); const g = await b.page('gallery.html'); await sleep(2200); const c = await rect(g, '[data-filter=convert]'), cam = await film(b, g, 'go-convert', { at: [640, 520] }); cam.settle = 10;
    await cam.go([c.x, c.y], 36, { arc: 0.08 }); await cam.to(60); cam.mark('click'); await cam.press(5); await cam.to(128); await cam.cut();
  },
  /** Press, hold, let go. */
  async area(b) {
    const p = await start(b, 'northbound.example', 'region'), h = await rect(p, '#hero');
    const cam = await film(b, p, 'area', { at: [430, 640] });
    const a = [h.l + 34, h.t + 36], z = [h.r - 40, h.b - 44];
    await cam.wait(B); await cam.go(a, 2 * B - 6, { arc: 0.12, over: 0.02 }); await cam.wait(B + 6);
    cam.mark('press'); await cam.down();
    await cam.go([a[0] + (z[0] - a[0]) * 0.55, a[1] + (z[1] - a[1]) * 0.42], 3 * B, { arc: 0.03 }); await cam.wait(B / 2);
    await cam.go(z, 3 * B, { arc: -0.02 }); await cam.wait(B + B / 2);
    cam.mark('release'); await cam.up();
    await cam.wait(3 * B); await cam.go([z[0] - 180, z[1] + 40], 2 * B); await cam.wait(6 * B);
    await cam.cut(); await keep(b, 'area');
  },
  /** Ctrl: whatever is under the pointer outlines itself, one a beat. */
  async snap(b) {
    const p = await start(b, 'atelier.example', 'region');
    const c = []; for (const n of [1, 2, 3, 4]) c.push(await rect(p, `#c${n} img`));
    const cam = await film(b, p, 'snap', { at: [90, 660] });
    await cam.wait(8); await cam.go([c[0].x - 30, c[0].y + 60], B - 8, { arc: 0.08 });
    cam.mark('ctrl'); await cam.hold('Control'); await cam.wait(B);
    for (const [i, dx, dy] of [[1, 10, 30], [2, -20, 50], [3, 0, 20], [2, 26, -10]]) { cam.mark('hop' + i + (cam.log.marks.hop2 !== undefined && i === 2 ? 'b' : '')); await cam.go([c[i].x + dx, c[i].y + dy], 16, { arc: i % 2 ? 0.1 : -0.1 }); await cam.wait(16); }
    await cam.wait(B); cam.mark('press'); await cam.press(6); cam.mark('release'); await cam.letgo('Control');
    await cam.wait(5 * B); await cam.cut(); await keep(b, 'snap');
  },
  /** The toolbar opens into its panel; shapes on the beat. */
  async panel(b) {
    const p = await start(b, 'atelier.example', 'region');
    const cam = await film(b, p, 'panel', { at: [760, 420] });
    await cam.go(await spot(b, p, 'qs-guide', '[data-action=expand]'), B - 8, { arc: 0.08, over: 0.01 }); await cam.wait(8);
    cam.mark('open'); await cam.press(5); await cam.wait(2 * B - 5);
    for (const s of ['1:1', '4:3', '16:9']) { await cam.go(await spot(b, p, 'qs-guide', 'button', s), 20, { arc: 0.05 }); await cam.wait(7); cam.mark(s); await cam.press(5); }
    await cam.wait(B); await cam.go(await spot(b, p, 'qs-guide', '[role=switch], .qs-pn-switch, .qs-switch', 'Magnifier').catch(() => [1180, 420]), 26); await cam.wait(6); cam.mark('lens'); await cam.press(5);
    await cam.wait(2 * B); await cam.cut();
  },
  /** Single pixels, then handles. */
  async lens(b) {
    await b.set({ magnifier: 'on' });
    const p = await start(b, 'atelier.example', 'region'), c = await rect(p, '#c4 img'), a = [c.l + 14, c.t + 70], z = [c.r - 26, c.b - 60];
    const cam = await film(b, p, 'lens', { at: [a[0] - 160, a[1] + 150] });
    await cam.go([a[0] + 6, a[1] + 5], 2 * B, { arc: 0.1 }); await cam.wait(B / 2); await cam.go(a, B, { arc: 0 }); await cam.wait(B / 2);
    cam.mark('press'); await cam.down(); await cam.go(z, 2 * B, { arc: 0.04 }); await cam.wait(B / 2);
    await cam.hold('Alt'); await cam.wait(B / 2 - 4); cam.mark('adjust'); await cam.up(); await cam.wait(4); await cam.letgo('Alt'); await cam.wait(B);
    cam.mark('pull'); await cam.down(); await cam.go([c.r - 6, c.b - 14], B, { arc: 0 }); await cam.up(); await cam.wait(B / 2);
    for (let i = 0; i < 4; i++) { cam.mark('nudge' + i); await cam.key('ArrowLeft', 8); }
    await cam.wait(B / 2); cam.mark('release'); await cam.key('Enter'); await cam.wait(4 * B); await cam.cut(); await keep(b, 'lens');
  },
  /** Three places, one picture. */
  async several(b) {
    const p = await b.open('northbound.example'); await p.evaluate(() => scrollTo(0, 612)); await b.run(p, 'several'); await toolbar(b, p); await sleep(900);
    const d = []; for (const n of [1, 2, 3]) d.push(await rect(p, `#d${n}`));
    const cam = await film(b, p, 'several', { at: [640, 640] });
    await cam.go([d[0].l + 14, d[0].t + 10], B, { arc: 0.1 });
    for (const [i, r] of d.entries()) {
      if (i) await cam.go([r.l + 14, r.t + 10], B, { arc: -0.18 });
      cam.mark('press' + i); await cam.down(); await cam.go([r.r - 14, r.b - (i ? 88 : 86)], B - 6, { arc: 0.03 }); await cam.wait(6); cam.mark('area' + i); await cam.up();
    }
    await cam.wait(2 * B); cam.mark('release'); await cam.key('Enter'); await cam.wait(4 * B); await cam.cut(); await keep(b, 'several');
  },

  /** One page, from the stars to the sea floor. */
  async full(b) {
    await b.set({ outputDestination: 'download' }); // a picture this large (118 million pixels) is a file, not something to paste
    const p = await b.open('descent.example'); await sleep(1500); await ready(b, p); await sleep(400);
    const cam = await film(b, p, 'full', { at: [640, 800] }); cam.settle = 60;
    await cam.wait(B / 2); cam.mark('press'); cam.pace(4); b.run(p, 'full').catch(() => {});
    await cam.until(status(b, p, /Putting/), 1600); cam.pace(2); await cam.until(status(b, p, /Saved|Copied/), 1600); cam.pace(1); cam.mark('release'); await cam.wait(8 * B); await cam.cut(); await keep(b, 'full');
  },
  /** A chat that scrolls inside the page, all of it. */
  async chat(b) {
    const p = await start(b, 'huddle.example', 'panel');
    const cam = await film(b, p, 'chat', { at: [1100, 560] });
    await cam.go([560, 380], B, { arc: 0.08 }); await cam.wait(2 * B); cam.mark('press'); await cam.press(6);
    await cam.until(status(b, p, /Saved|Copied/), 1200); cam.mark('release'); await cam.wait(3 * B); await cam.cut(); await keep(b, 'chat');
  },
  /** A board that runs off the side. */
  async wide(b) {
    const p = await b.open('harbour.example'); await sleep(600); await ready(b, p); await sleep(400);
    const cam = await film(b, p, 'wide', { at: [640, 700] });
    await cam.wait(B / 2); cam.mark('press'); cam.pace(2); b.run(p, 'horizontal').catch(() => {});
    await cam.until(status(b, p, /Saved|Copied/), 1200); cam.pace(1); cam.mark('release'); await cam.wait(7 * B); await cam.cut(); await keep(b, 'wide');
  },
  /** The words instead of the picture; then the table into a sheet. */
  async words(b) {
    const p = await start(b, 'almanac.example', 'text'), t = await rect(p, '#table'), w = await rect(p, '#words');
    let cam = await film(b, p, 'words', { at: [500, 640] });
    await cam.go([t.l - 12, t.b + 10], B, { arc: 0.1 }); cam.mark('press'); await cam.down(); await cam.go([t.r + 12, t.t - 12], 2 * B, { arc: 0.04 }); await cam.wait(B);
    cam.mark('release'); await cam.up(); await cam.wait(5 * B); await cam.cut();
    const s = await b.open('cells.example'); await s.bringToFront(); await sleep(300);
    cam = await film(b, s, 'cells', { at: [900, 600] });
    const cell = await rect(s, '[data-r="2"][data-c="1"]');
    await cam.go([cell.x, cell.y], B - 6, { arc: 0.1 }); await cam.press(6); await cam.wait(B);
    cam.mark('paste'); cam.log.keys.push([cam.i, 'Paste']); await s.keyboard.down('Control'); await s.keyboard.press('v', { commands: ['Paste'] }); await s.keyboard.up('Control');
    await cam.wait(4 * B); await cam.cut();
    // The text on its own, in the window where it can be worked on.
    await p.bringToFront(); await b.set({ outputDestination: 'clipboard' }); await sleep(400);
    await b.run(p, 'text'); await toolbar(b, p); await sleep(700);
    cam = await film(b, p, 'read', { at: [w.l - 14, w.t - 10] });
    cam.mark('press'); await cam.down(); await cam.go([w.r + 6, w.b + 4], 2 * B - 6, { arc: 0.03 }); await cam.wait(6); cam.mark('release'); await cam.up();
    await cam.wait(B + 8); await cam.go(await spot(b, p, 'qs-status', 'button', 'View'), B - 12, { arc: 0.08 }); await cam.wait(4); cam.mark('view'); await cam.press(5); await cam.wait(4 * B); await cam.cut();
  },
  /** Pinned, thrown to the edge, and pulled out on another site. */
  async glass(b) {
    await b.set({ clipPlace: { side: 'right', x: 1, y: 0.5 }, outputDestination: 'clipboard' });
    await b.ctl.evaluate(async () => { const st = await import('/src/clips/store.js'); await st.addText('Light is best before ten.', { host: 'huddle.example' }); await st.addText('#c2512f', { host: 'northbound.example' }); });
    const p = await start(b, 'northbound.example', 'region'), h = await rect(p, '#hero');
    await p.mouse.move(h.l + 60, h.t + 60); await p.mouse.down(); await p.mouse.move(h.l + 480, h.t + 340, { steps: 8 }); await p.mouse.up();
    await until('the message', status(b, p, /Copied/)); await sleep(1300);
    const pin = await spot(b, p, 'qs-status', 'button', 'Pin to page');
    let cam = await film(b, p, 'pin', { at: [pin[0] - 120, pin[1] - 160] });
    await cam.go(pin, B - 8, { arc: 0.12 }); await cam.wait(8); cam.mark('pin'); await cam.press(5); await cam.wait(2 * B - 5);
    const at = await spot(b, p, 'qs-pin', '.qs-pin');
    await cam.go([at[0] + 20, at[1] + 30], B - 8, { arc: 0.1 }); await cam.wait(8); cam.mark('grab'); await cam.down(); await cam.go([430, 400], B, { arc: -0.2 }); await cam.wait(B / 2); await cam.go([560, 330], B / 2, { arc: 0.3 }); await cam.wait(B / 2); cam.mark('drop'); await cam.up(); await cam.to(8 * B);
    cam.mark('grab2'); await cam.down(); await cam.wait(4); await cam.go([1277, 380], B - 8, { arc: -0.12, ease: (t) => t * t * (3 - 2 * t) }); cam.mark('throw'); await cam.up(); await cam.wait(4 * B); await cam.cut();
    await b.set({ clipShelf: true });
    const q = await b.open('moodboard.example'); await sleep(1200);
    const g = () => b.own(q, 'qs-clips', (root) => { const el = root.querySelector('.clip'), r = el.getBoundingClientRect(); return { s: el.dataset.state, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const ear = await g();
    cam = await film(b, q, 'pull', { at: [860, 560] });
    await cam.go([1274, ear.y], B - 4, { arc: -0.1 }); cam.mark('ear'); await cam.to(2 * B);
    const d = await g(); await cam.go([d.x, d.y], B / 2, { arc: 0 }); await cam.wait(B / 2); cam.mark('open'); await cam.press(5); await cam.wait(2 * B - 5);
    const row = await until('the picture', () => b.own(q, 'qs-clips', (root) => { const r = root.querySelector('.clip-row.is-picture')?.getBoundingClientRect(); return r?.width && [r.x + 60, r.y + r.height / 2]; }));
    await cam.go(row, B - 6, { arc: 0.1 }); await cam.to(7 * B); cam.mark('grab'); await cam.down(); await cam.go([row[0] - 24, row[1] + 10], 10); await cam.go([640, 330], B + 14, { arc: 0.14 }); await cam.to(9 * B); cam.mark('drop'); await cam.up(); await cam.wait(4 * B); await cam.cut();
  },
  /** The open clipboard on one more site: looked through, sorted, and a text worked on. */
  async shelf(b) {
    const art = ['bottle', 'dunes', 'fjord'].map((n) => [n, fs.readFileSync(path.join(OUT, 'art', n + '.jpg')).toString('base64')]);
    await b.ctl.evaluate(async (art) => { const st = await import('/src/clips/store.js'), text = (t, host) => st.addText(t, { host }), pic = async (i, name, host) => { const raw = Uint8Array.from(atob(art[i][1]), (c) => c.charCodeAt(0)); await st.addPicture(new Blob([raw], { type: 'image/jpeg' }), { name, host }); };
      await text('#c2512f', 'atelier.example'); await pic(1, 'Dunes', 'moodboard.example'); await text('https://harbour.example/tickets', 'harbour.example'); await text('Platform 4, last car.', 'huddle.example'); await pic(0, 'Bottle', 'atelier.example'); await text('Packing list\nWool socks\nThermos\nSmall lamp\nMap of the valley', 'northbound.example'); await pic(2, 'Fjord', 'northbound.example'); await text('Light is best before ten.', 'huddle.example'); }, art);
    await b.set({ clipShelf: true, clipPlace: { side: 'right', x: 1, y: 0.5 } });
    const p = await b.open('harbour.example'); await sleep(1500);
    const g = () => b.own(p, 'qs-clips', (root) => { const el = root.querySelector('.clip'), r = el.getBoundingClientRect(); return { s: el.dataset.state, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), tab = (n) => spot(b, p, 'qs-clips', '.clip-tabs button', n);
    const ear = await g(), cam = await film(b, p, 'shelf', { at: [900, 520] });
    await cam.go([1274, ear.y], B - 8, { arc: -0.1 }); await cam.to(B + 16); const d = await g(); await cam.go([d.x, d.y], 12, { arc: 0 }); await cam.to(2 * B); cam.mark('open'); await cam.press(5); await cam.to(5 * B);
    await cam.go(await tab('Pictures'), B - 6, { arc: 0.08 }); await cam.to(6 * B); cam.mark('pictures'); await cam.press(5); await cam.to(9 * B - B / 2);
    await cam.go(await tab('Text'), B / 2 - 2, { arc: 0.05 }); await cam.to(9 * B); cam.mark('text'); await cam.press(5); await cam.to(11 * B);
    await cam.go(await spot(b, p, 'qs-clips', '.clip-seek'), B - 6, { arc: 0.08 }); await cam.to(12 * B); cam.mark('search'); await cam.press(5); await cam.to(12 * B + 24); cam.mark('type'); await cam.type('packing', 6); cam.mark('typed'); await cam.to(15 * B);
    const row = await until('the list', () => b.own(p, 'qs-clips', (root) => { const r = [...root.querySelectorAll('.clip-row:not([hidden])')].find((e) => e.textContent.includes('Packing'))?.getBoundingClientRect(); return r?.width && [r.x + r.width / 2 - 30, r.y + r.height / 2]; }));
    await cam.go(row, B - 14, { arc: 0.08 }); await cam.wait(10); await cam.go(await spot(b, p, 'qs-clips', '.clip-row:not([hidden]) .clip-key', 'Read and edit'), B / 2, { arc: 0.05 }); await cam.to(17 * B); cam.mark('edit'); await cam.press(5); await cam.to(22 * B + 16); await cam.cut();
  },
  /** What is private is found, listed, and covered. */
  async private(b) {
    const p = await b.open('order.example'); await b.run(p, 'annotate'); await studio(p);
    const key = await rect(p, `${ROOT} [data-act="hide-private"]`);
    const cam = await film(b, p, 'private', { at: [820, 560] });
    await cam.wait(8); await cam.go([key.x, key.y], 2 * B - 16, { arc: 0.08 }); await cam.wait(8); cam.mark('press'); await cam.press(5); await cam.to(6 * B);
    const go = await until('the key', () => p.evaluate((r) => { const e = [...document.querySelectorAll(`${r} .qs-hide-foot button`)].pop(); const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2, e.textContent]; }, ROOT));
    console.log('  private key says', go[2]);
    await cam.go(go.slice(0, 2), B - 8, { arc: 0.08 }); await cam.to(7 * B); cam.mark('cover'); await cam.press(5); await cam.wait(5 * B); await cam.cut();
  },
  /** One mark on each beat. */
  async marks(b) {
    const p = await b.open('northbound.example'), K = await rect(p, '.btn.p'), H = await rect(p, 'h1'), I = await rect(p, '#hero'), L = await rect(p, '.lede');
    await b.run(p, 'annotate'); const s = await studio(p); await p.evaluate(() => {});
    const P = (x, y) => [s.x + x * s.k, s.y + y * s.k], T = async (id) => { const r = await rect(p, `${ROOT} [data-tool="${id}"]`); return [r.x, r.y]; };
    const cam = await film(b, p, 'marks', { at: [640, 420] });
    const take = async (id, n = B - 10) => { await cam.go(await T(id), n, { arc: 0.07 }); await cam.wait(5); cam.mark('tool-' + id); await cam.press(5); };
    const draw = async (id, a, z, n = B - 6) => { await take(id); await cam.go(P(...a), B - 10, { arc: -0.08 }); await cam.wait(10); cam.mark(id); await cam.down(); await cam.go(P(...z), n, { arc: 0.05 }); cam.mark(id + '!'); await cam.up(); await cam.wait(B - n); };
    await draw('rect', [K.l - 12, K.t - 11], [K.r + 12, K.b + 11]);
    await draw('arrow', [K.r + 190, K.b + 58], [K.r + 24, K.y + 6]);
    await draw('highlighter', [H.l, H.t + 88], [H.l + 330, H.t + 90]);
    await take('counter'); for (const [i, q] of [[I.l + 190, I.t + 130], [I.l + 420, I.t + 210], [I.l + 610, I.t + 150]].entries()) { await cam.go(P(...q), B - 5, { arc: 0.1 }); cam.mark('count' + i); await cam.press(5); }
    await draw('magnify', [I.l + 200, I.t + 170], [I.l + 390, I.t + 290]);
    await draw('measure', [I.l + 4, I.b + 26], [I.r - 4, I.b + 26]);
    await take('select'); await cam.go([60, 400], B, { arc: 0.1 }); await cam.press(4); await cam.wait(2 * B); await cam.cut();
  },
  /** Cut down to what matters, by its corners. */
  async crop(b) {
    const p = await b.open('northbound.example'); await b.run(p, 'annotate'); const s = await studio(p), I = await rect(p, '#hero'), m = 40 * s.k; // its frame starts 40 pixels in; 4.0.0 pushes the right edge out when the left one is pulled
    const t = await rect(p, `${ROOT} [data-tool="crop"]`), cam = await film(b, p, 'crop', { at: [t.x + 40, t.y + 120] });
    await cam.go([t.x, t.y], B - 8, { arc: 0.08 }); await cam.to(B); cam.mark('tool'); await cam.press(5);
    await cam.go([s.x + m, s.y + m], B - 9, { arc: -0.08 }); await cam.to(2 * B); cam.mark('from'); await cam.down(); await cam.go([s.x + (I.l + 20) * s.k, s.y + (I.t + 20) * s.k], B, { arc: 0.04 }); cam.mark('from!'); await cam.up();
    await cam.go([s.x + s.w - 3, s.y + s.h - m], B - 8, { arc: 0.08 }); await cam.to(4 * B); cam.mark('to'); await cam.down(); await cam.go([s.x + (I.r - 24) * s.k, s.y + (I.b - 30) * s.k], B, { arc: 0.04 }); cam.mark('to!'); await cam.up();
    await cam.to(6 * B); cam.mark('done'); await cam.key('Enter'); await cam.wait(4 * B); await cam.cut();
  },
  /** Two captures become one picture. */
  async join(b) {
    await fill(b, ['atelier', 'descent-top', 'northbound']); await b.set({ outputDestination: 'both' });
    const p = await b.open('northbound.example'); await b.run(p, 'annotate'); await studio(p);
    const add = await rect(p, `${ROOT} #qs-wing-add-btn`), cam = await film(b, p, 'join', { at: [add.x + 160, add.y + 180] }); cam.settle = 15;
    await cam.go([add.x, add.y], B - 8, { arc: 0.08 }); await cam.to(B); cam.mark('add'); await cam.press(5); await cam.wait(8);
    const from = await rect(p, `${ROOT} [data-add-source=gallery]`); await cam.go([from.x, from.y], 14, { arc: 0.05 }); await cam.to(2 * B); cam.mark('gallery'); await cam.press(5); await cam.to(3 * B);
    const c = await p.evaluate(() => [...document.querySelectorAll('.qs-gp-card')].slice(0, 3).map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    for (let i = 0; i < Math.min(2, c.length); i++) { await cam.go(c[i + (c.length > 2 ? 1 : 0)], B - 10, { arc: 0.08 }); await cam.to((4 + i) * B); cam.mark('pick' + i); await cam.press(5); }
    const ok = await rect(p, '#qs-gp-confirm'); await cam.go([ok.x, ok.y], B - 10, { arc: 0.08 }); await cam.to(6 * B); cam.mark('join'); await cam.press(5); await cam.wait(5 * B); await cam.cut();
  },
  /** The same capture, dressed: a backdrop, room, a window. */
  async looks(b) {
    const p = await b.open('atelier.example'); await b.run(p, 'annotate'); await studio(p);
    await p.click(`${ROOT} [data-wing-right=frame]`); await sleep(900);
    const all = await p.$$eval(`${ROOT} [data-template-id]`, (a) => a.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, e.textContent.trim()]; }));
    console.log('  looks', all.map((x) => x[2]).join(' | '));
    const seen = all.filter((r) => r[1] < 690), cam = await film(b, p, 'looks', { at: [seen[1][0], seen[1][1]] });
    await cam.wait(5);
    for (const i of [1, 2, 3, 4, 5]) { if (!seen[i]) break; await cam.go(seen[i].slice(0, 2), B - 10, { arc: 0.06 }); await cam.wait(5); cam.mark('look' + i); await cam.press(5); }
    await cam.wait(3 * B); await cam.cut();
  },

  /** How to film, and the count of three: a second is a second. */
  async record(b) {
    await b.set({ outputDestination: 'none', recordSound: false, recordVoice: false, recordClicks: false });
    const p = await b.open('pulse.example'); await b.icon(p); await toolbar(b, p); await b.run(p, 'record');
    await until('the question', () => b.own(p, 'qs-record', (root) => !root.host.inert && !!root.querySelector('.qs-record-go'))); await sleep(900);
    const cam = await film(b, p, 'record', { at: [560, 420] });
    await cam.go(await spot(b, p, 'qs-record', '[data-way=area]'), B - 8, { arc: 0.08 }); await cam.wait(3); cam.mark('area'); await cam.press(5);
    await cam.go(await spot(b, p, 'qs-record', '[data-way=tab]').catch(() => spot(b, p, 'qs-record', '[data-way]')), B - 8, { arc: -0.08 }); await cam.wait(3); cam.mark('tab'); await cam.press(5);
    for (const w of ['recordSound', 'recordClicks']) { await cam.go(await spot(b, p, 'qs-record', `[data-with=${w}]`), B / 2 + 4, { arc: 0.05 }); await cam.wait(7); cam.mark(w); await cam.press(5); }
    await cam.go(await spot(b, p, 'qs-record', '.qs-record-go'), B - 8, { arc: 0.06 }); await cam.to(6 * B - 8); cam.mark('go'); await cam.press(5); cam.pace(60 / 64);
    let last = ''; const say = async () => (await b.own(p, 'qs-countdown-card', (root) => root.querySelector('.qs-countdown-num')?.textContent)) || '';
    const play = await rect(p, '#play'), next = await rect(p, '#next');
    for (let k = 0; k < 420; k++) { const n = await say(); if (n !== last) { cam.mark('count' + (n || 'end')); last = n; if (!n) break; } await cam.frame(k > 60 && k <= 100 ? [560 + (play.x - 560) * hand((k - 60) / 40), 100 + (play.y - 100) * hand((k - 60) / 40)] : undefined); }
    cam.pace(1); console.log('  countdown', JSON.stringify(cam.log.marks), 'late or early by', cam.i % B); await cam.cut();
    await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: 'offscreen-record', does: 'stop' })).catch(() => {});
  },
  /** The same page while it really is being recorded. Chrome's permission for a
      recording lives a few seconds, and a filmed countdown takes a minute: so
      here the recording is started at its own pace, and filmed from then on. */
  async live(b) {
    await b.set({ outputDestination: 'none', recordSound: true, recordVoice: false, recordClicks: true });
    const p = await b.open('pulse.example'); await b.icon(p); await toolbar(b, p); await b.run(p, 'record');
    await until('the question', () => b.own(p, 'qs-record', (root) => !root.host.inert && !!root.querySelector('.qs-record-go'))); await p.keyboard.press('Enter');
    await until('the recording', async () => (await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: 'offscreen-record', does: 'state' })))?.state === 'recording', 12000); await sleep(1200);
    const play = await rect(p, '#play'), next = await rect(p, '#next'), cam = await film(b, p, 'live', { at: [play.x, play.y] });
    await cam.to(B); cam.mark('play'); await cam.press(5);
    await cam.go([next.x, next.y], B - 12, { arc: 0.1 }); for (let k = 1; k <= 4; k++) { await cam.to(B + k * 2 * B); cam.mark('next' + k); await cam.press(5); }
    await cam.wait(2 * B); await cam.cut(); await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: 'offscreen-record', does: 'stop' })).catch(() => {});
  },
  /** A real recording, made in real time, then looked at, cut and turned into a GIF. */
  async player(b) {
    await b.set({ outputDestination: 'none' });
    const rec = (does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: 'offscreen-record', does }), does);
    const p = await b.open('pulse.example', { clock: false }); await b.icon(p); await toolbar(b, p); await b.run(p, 'record');
    await until('the question', () => b.own(p, 'qs-record', (root) => !root.host.inert && !!root.querySelector('.qs-record-go'))); await p.keyboard.press('Enter');
    await until('the recording', async () => (await rec('state'))?.state === 'recording', 9000);
    await p.click('#play'); await sleep(2600); await p.click('#next'); await sleep(2400); await p.click('#next'); await sleep(2200); await p.click('#next'); await sleep(2200); await rec('stop');
    await until('it in the Gallery', () => b.ctl.evaluate(async () => (await (await import('/src/storage.js')).listCaptures()).some((r) => r.type === 'recording')), 20000);
    const g = await b.page('gallery.html'); await sleep(1500); await g.evaluate(() => document.querySelector('.card.is-film .card-thumb').click()); await sleep(3500);
    const s = await rect(g, '.film-strip');
    const cam = await film(b, g, 'player', { at: [640, 500] }); cam.settle = 30;
    const play = await rect(g, '.film-play'); await cam.go([play.x, play.y], B - 8, { arc: 0.1 }); await cam.wait(8); cam.mark('play'); await cam.press(5); await cam.wait(3 * B - 5);
    await cam.go([s.l + 1, s.y], B - 8, { arc: 0.06 }); await cam.to(5 * B); cam.mark('from'); await cam.down(); await cam.go([s.l + s.w * 0.24, s.y], B, { arc: 0 }); cam.mark('from!'); await cam.up();
    await cam.go([s.r - 1, s.y], B - 8, { arc: 0.06 }); await cam.to(7 * B); cam.mark('to'); await cam.down(); await cam.go([s.l + s.w * 0.72, s.y], B, { arc: 0 }); cam.mark('to!'); await cam.up(); await cam.to(9 * B);
    const gif = await rect(g, '.film-gif'); await cam.go([gif.x, gif.y], B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('gif'); await cam.press(5); await cam.wait(5 * B); await cam.cut();
  },
  /** Everything captured in this film, found again by a word. */
  async find(b) {
    await fill(b); const g = await b.page('gallery.html'); await sleep(2200);
    let cam = await film(b, g, 'find', { at: [700, 560] }); cam.settle = 20;
    const s = await rect(g, '.search .input'); await cam.wait(B); await cam.go([s.l + 120, s.y], B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('press'); await cam.press(5); await cam.wait(B / 2 - 5);
    cam.mark('type'); await cam.type('lamp', 9); cam.mark('typed'); await cam.to(5 * B + 16);
    const c = await rect(g, '.card .card-thumb'); await cam.go([c.x, c.y], B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('view'); await cam.press(5); await cam.wait(6 * B); await cam.cut();
  },
  /** The wall of captures, scrolled and gathered into a collection. */
  async wall(b) {
    await fill(b); const g = await b.page('gallery.html'); await sleep(2200);
    const cam = await film(b, g, 'wall', { at: [860, 420] }); cam.settle = 10;
    const el = await g.evaluate(() => { const e = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientWidth - a.clientWidth)[0] || document.scrollingElement; e.dataset.filmScroll = 1; return e.scrollHeight - e.clientHeight; });
    await cam.wait(2 * B); cam.mark('scroll');
    for (let k = 1; k <= 3 * B; k++) { const u = k / (3 * B); await g.evaluate((y) => { document.querySelector('[data-film-scroll]').scrollTop = y; }, el * u * u * (3 - 2 * u)); await cam.frame(); }
    await cam.wait(2 * B); await cam.cut();
  },
  /** Two captures of one page, and what changed between them. */
  async compare(b) {
    await b.set({ outputDestination: 'none' });
    for (const q of ['', '?after']) { const p = await b.open(`http://tally.example/${q}`, { clock: false }); await take(b, p, 'visible'); await p.close(); await sleep(400); }
    const g = await b.page('gallery.html'); await sleep(1500);
    await g.evaluate(() => [...document.querySelectorAll('.card')].slice(0, 2).forEach((c) => c.querySelector('.card-select').click())); await sleep(500);
    await g.click('[data-bulk=compare]'); await until('the changes', () => g.evaluate(() => /marked/.test(document.querySelector('.compare-says').textContent))); await sleep(1200);
    const k = await rect(g, '.compare-knob'), cam = await film(b, g, 'compare', { at: [k.x + 120, k.y + 140] }); cam.settle = 10;
    await cam.go([k.x, k.y], B - 8, { arc: 0.1 }); await cam.wait(8); cam.mark('press'); await cam.down();
    await cam.go([k.x - 330, k.y + 6], 2 * B, { arc: 0 }); await cam.go([k.x + 330, k.y - 4], 3 * B, { arc: 0 }); await cam.go([k.x + 40, k.y], 2 * B, { arc: 0 }); cam.mark('release'); await cam.up();
    await cam.wait(B); for (let i = 0; i < 3; i++) { cam.mark('next' + i); await cam.key('n', B); } await cam.wait(B); await cam.cut();
  },
  /** Many pictures into another format, before and after. */
  async convert(b) {
    const g = await b.page('gallery.html#convert'); await sleep(900); const dir = fs.mkdtempSync(path.join(OUT, 'in-'));
    const files = ['fjord first-light', 'aurora night-sky', 'dunes low-tide', 'dusk last-stop', 'still quiet-objects', 'lamp hill-lamp'].map((x) => { const [a, n] = x.split(' '), to = path.join(dir, n + '.jpg'); fs.copyFileSync(path.join(OUT, 'art', a + '.jpg'), to); return to; });
    await (await g.$('input[type=file][multiple]')).uploadFile(...files); await sleep(5000);
    const key = await until('WebP', () => g.evaluate(() => { const e = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'WebP'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    const cam = await film(b, g, 'convert', { at: [640, 560] }); cam.settle = 60;
    await cam.go(key, B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('press'); await cam.press(5); await cam.wait(4 * B);
    const c = await rect(g, '.cv-thumb'); await cam.go([c.x, c.y], B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('view'); await cam.press(5); await cam.wait(2 * B);
    const k = await rect(g, '#cv-split-knob'); await cam.go([k.x, k.y], B - 8, { arc: 0.08 }); await cam.wait(8); cam.mark('grab'); await cam.down(); await cam.go([k.x - 300, k.y], B + 16, { arc: 0 }); await cam.go([k.x + 280, k.y], 2 * B, { arc: 0 }); await cam.up(); await cam.wait(2 * B); await cam.cut();
    fs.rmSync(dir, { recursive: true, force: true });
  },
  /** Light and dark: the same glass. */
  async night(b) {
    const p = await start(b, 'atelier.example', 'region'); await b.own(p, 'qs-guide', (root) => root.querySelector('[data-action=expand]').click()); await sleep(900); await b.own(p, 'qs-guide', (root) => root.querySelector('[data-tab=settings]').click()); await sleep(1200);
    const cam = await film(b, p, 'night', { at: [700, 420] });
    for (const [i, t] of ['Dark', 'Light', 'Dark'].entries()) { await cam.go(await spot(b, p, 'qs-guide', 'button', t), B - 8, { arc: 0.06 }); await cam.wait(8); cam.mark('to' + t + i); await cam.press(5); await cam.wait(B - 5); }
    await cam.wait(2 * B); await cam.cut();
  },
  /** The Gallery at night. */
  async dark(b) {
    await b.set({ userTheme: 'dark' }); await fill(b); const g = await b.page('gallery.html', { dark: true }); await sleep(2200);
    const dark = await film(b, g, 'dark', { at: [600, 420] }); const c = await rect(g, '.card + .card .card-thumb');
    await dark.go([c.x, c.y], B, { arc: 0.08 }); await dark.wait(3 * B); await dark.cut();
  },
};

if (process.argv[1].endsWith('takes.mjs')) {
  const names = process.argv.slice(2), list = names.length ? names : Object.keys(TAKES), hands = Math.min(+(process.env.HANDS || 2), list.length);
  if (!fs.existsSync(PACKED) || process.env.FRESH) prepare();
  fs.mkdirSync(DIR, { recursive: true });
  await Promise.all([...Array(hands)].map(async () => {
    for (let n; (n = list.shift()); ) {
      const t0 = Date.now(), b = await chrome({ dpr: DPR, ...(TAKES[n].chrome || {}) });
      try {
        await b.set(base);
        // The hurrah for the very first capture belongs to one shot only.
        if (n !== 'area') await b.ctl.evaluate(async () => { const st = await import('/src/storage.js'); const c = new OffscreenCanvas(8, 8); c.getContext('2d').fillRect(0, 0, 8, 8); await st.addCapture({ blob: await c.convertToBlob(), title: 'x', type: 'region', width: 8, height: 8, createdAt: Date.now() }); await st.deleteCaptures((await st.listCaptures()).map((r) => r.id)); });
        await TAKES[n](b); console.log('ok', n, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); } catch (e) { console.log('FAILED', n, e.message.split('\n')[0]); process.exitCode = 1; }
      await b.close();
    }
  }));
}
