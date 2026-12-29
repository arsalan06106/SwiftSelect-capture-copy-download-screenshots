// The camera: the packaged extension in a real Chrome of its own, filmed one
// picture at a time under a held clock. Every shot is written as an H.264
// strip plus a track of the pointer, the keys and the moments that matter.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const FILM = fileURLToPath(new URL('../', import.meta.url));
export const ROOT = path.join(FILM, '../../');
export const OUT = path.join(FILM, 'out');
export const PACKED = path.join(OUT, 'unpacked');
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const FPS = 60;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const GPU = ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'];
const require = createRequire(path.join(ROOT, 'tools/store-assets/lib.mjs'));
export const puppeteer = require('puppeteer-core').default || require('puppeteer-core');
const CLOCK = fs.readFileSync(path.join(FILM, 'shoot/clock.js'), 'utf8');

/** A copy of the package to film: the same code, with our clock in front of the two scripts that run on pages. */
export function prepare(from = path.join(ROOT, 'dist/unpacked')) {
  fs.rmSync(PACKED, { recursive: true, force: true });
  fs.cpSync(from, PACKED, { recursive: true });
  for (const f of ['contentScript.js', 'clipPage.js']) {
    const at = path.join(PACKED, f);
    fs.writeFileSync(at, `${CLOCK};installClock();\n${fs.readFileSync(at, 'utf8')}`);
  }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.json': 'application/json', '.svg': 'image/svg+xml', '.wav': 'audio/wav' };
/** Any made-up address on .example is answered from site/<first name>.html. */
export async function serve() {
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), host = (q.headers.host || '').split('.')[0];
    let f = u.startsWith('/fonts/') ? path.join(ROOT, u) : u.startsWith('/art/') ? path.join(OUT, u) : u === '/' ? path.join(FILM, 'site', host + '.html') : path.join(FILM, 'site', u);
    if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  return { port: srv.address().port, close: () => srv.close() };
}

export async function chrome({ w = 1280, h = 720, dpr = 3, args = [], sound = false } = {}) {
  const srv = await serve();
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: !process.env.SHOW, pipe: true, enableExtensions: [PACKED], protocolTimeout: 120000, ignoreDefaultArgs: sound ? ['--mute-audio'] : [],
    args: ['--no-first-run', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4', '--hide-scrollbars', '--enable-unsafe-extension-debugging', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text', `--window-size=${w},${h + 90}`, `--force-device-scale-factor=${dpr}`, // a real dense screen: with a pretended one, long captures came out with every second tile small
     
      `--host-resolver-rules=MAP *.example:80 127.0.0.1:${srv.port}`, '--unsafely-treat-insecure-origin-as-secure=http://*.example', ...GPU, ...args],
    defaultViewport: { width: w, height: h, deviceScaleFactor: dpr },
  });
  const downloads = fs.mkdtempSync(path.join(OUT, 'dl-'));
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  const worker = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const id = new URL(worker.url()).host;
  const ctl = await browser.newPage();
  await ctl.goto(`chrome-extension://${id}/popup.html?view=restricted`);
  for (let i = 0; i < 60 && !(await ctl.evaluate(() => chrome.storage.local.get('settingsSchema'))).settingsSchema; i++) await sleep(50);
  const own = (p, role, fn, ...a) => p.evaluate((role, src, a) => { const root = document.querySelector(`[data-qs-role="${role}"]`)?.shadowRoot; return root ? new Function(`return (${src})`)()(root, ...a) : null; }, role, fn.toString(), a);

  const open = async (url, { clock = true, vw = w, vh = h, scale = dpr, dark = false } = {}) => {
    const p = await browser.newPage();
    p.on('pageerror', (e) => console.log('  page:', String(e.message).slice(0, 160)));
    await p.setViewport({ width: vw, height: vh, deviceScaleFactor: scale });
    if (dark) await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    if (clock) await p.evaluateOnNewDocument(`${CLOCK};installClock();`);
    await p.goto(url.includes('://') ? url : `http://${url}/`, { waitUntil: 'networkidle0' });
    await p.bringToFront();
    await sleep(200);
    return p;
  };
  return {
    browser, id, ctl, downloads, own, open, cdp,
    page: (name, o) => open(`chrome-extension://${id}/${name}`, o),
    set: (patch) => ctl.evaluate((s) => chrome.storage.local.set(s), patch),
    icon: async (p) => {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      await cdp.send('Extensions.triggerAction', { id, targetId: targetInfos.find((t) => t.url === p.url()).targetId });
    },
    run: (p, mode) => ctl.evaluate(async (url, mode) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      await chrome.tabs.update(tab.id, { active: true });
      let alive = false;
      try { alive = !!(await chrome.tabs.sendMessage(tab.id, { type: 'ss-ping' }))?.pong; } catch {}
      if (!alive) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['contentScript.js'] });
      return chrome.tabs.sendMessage(tab.id, { type: 'ss-run', mode });
    }, p.url(), mode),
    close: async () => { await browser.close(); srv.close(); fs.rmSync(downloads, { recursive: true, force: true }); },
  };
}

/** Roll: from here on the page only moves when a picture is taken. */
export async function roll(b, p, name, { dir = path.join(OUT, 'takes'), crf = 12, clip, scale = 1, w, h, dpr, at = [640, 360], still = false, quality = 97 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await p.createCDPSession(), worlds = new Map();
  cdp.on('Runtime.executionContextCreated', ({ context: c }) => { if (c.auxData?.type === 'isolated' && c.origin.startsWith('chrome-extension')) worlds.set(c.id, c); });
  cdp.on('Runtime.executionContextDestroyed', ({ executionContextId }) => worlds.delete(executionContextId));
  await cdp.send('Runtime.enable'); await cdp.send('Animation.enable');
  const everywhere = async (expr) => {
    await cdp.send('Runtime.evaluate', { expression: expr });
    for (const id of worlds.keys()) await cdp.send('Runtime.evaluate', { expression: expr, contextId: id }).catch(() => worlds.delete(id));
  };
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await everywhere('globalThis.__clock&&__clock.hold()');
  const file = path.join(dir, name + '.h264');
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-g', '12', '-keyint_min', '12', '-sc_threshold', '0', '-bf', '0', '-tune', 'zerolatency', '-threads', '4', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-aud', '1', '-f', 'h264', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r) => ff.on('close', r));
  const log = { name, fps: FPS, track: [], marks: {}, keys: [] };
  let i = 0, pos = [...at], down = false, cursor = 'default', shoot = !still;
  const vp = p.viewport();
  log.w = clip?.width || vp.width; log.h = clip?.height || vp.height; log.dpr = vp.deviceScaleFactor;
  let DT = 1000 / FPS;
  const cam = {
    p, log, cdp, get i() { return i; }, get pos() { return pos; },
    mark: (k, v = i) => { log.marks[k] = v; },
    /** One picture. `next` may move the pointer first. */
    frame: async (next) => {
      if (next) { pos = next; await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: next[0], y: next[1], button: down ? 'left' : 'none', buttons: down ? 1 : 0, modifiers: cam.mods }); }
      await cdp.send('Runtime.evaluate', { expression: `globalThis.__clock&&__clock.step(${DT},true)` });
      for (const id of worlds.keys()) await cdp.send('Runtime.evaluate', { expression: `globalThis.__clock&&__clock.step(${DT},false)`, contextId: id }).catch(() => worlds.delete(id));
      if (cam.settle) await sleep(cam.settle);
      if (shoot) {
        const { data } = await p._client().send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true, captureBeyondViewport: false, ...(clip && { clip: { ...clip, scale } }) });
        if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
        cursor = (await cdp.send('Runtime.evaluate', { expression: `(()=>{let e=document.elementFromPoint(${pos[0]},${pos[1]});for(let n=0;e&&e.shadowRoot&&n<6;n++){const d=e.shadowRoot.elementFromPoint(${pos[0]},${pos[1]});if(!d||d===e)break;e=d}return e?getComputedStyle(e).cursor:''})()`, returnByValue: true }).catch(() => ({ result: {} }))).result.value || '';
        log.track.push([+pos[0].toFixed(2), +pos[1].toFixed(2), down ? 1 : 0, cursor.startsWith('url') ? 'own' : cursor]);
        i++;
      }
    },
    mods: 0, settle: 0,
    /** Hold until picture k: how a hand arrives on the beat. */
    to: async (k) => { if (i > k) console.log(`  ${name}: late, ${i} for ${k}`); while (i < k) await cam.frame(); },
    /** Time in the page against time in the film: 60/64 lets one second last two beats. */
    pace: (r) => { DT = (1000 / FPS) * r; },
    wait: async (n) => { for (let k = 0; k < n; k++) await cam.frame(); },
    /** Until something is true, filming on; gives up after `max` pictures. */
    until: async (test, max = 600) => { for (let k = 0; k < max; k++) { if (await test()) return k; await cam.frame(); } throw new Error(`${name}: waited ${max} pictures in vain`); },
    down: async () => { down = true; await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos[0], y: pos[1], button: 'left', buttons: 1, clickCount: cam.count || 1, modifiers: cam.mods }); },
    up: async () => { down = false; await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos[0], y: pos[1], button: 'left', buttons: 0, clickCount: cam.count || 1, modifiers: cam.mods }); },
    press: async (hold = 5) => { await cam.down(); await cam.wait(hold); await cam.up(); },
    /** A hand on a mouse: a slight arc, a rush, a settling at the end. */
    go: async (to, n, { arc = 0.05, over = 0, ease = hand } = {}) => {
      const from = [...pos], dx = to[0] - from[0], dy = to[1] - from[1];
      for (let k = 1; k <= n; k++) {
        const u = ease(k / n), a = Math.sin(Math.PI * Math.min(1, u)) * arc, o = over * Math.sin(Math.PI * k / n) * (k / n) ** 6;
        await cam.frame([from[0] + dx * (u + o) - dy * a, from[1] + dy * (u + o) + dx * a]);
      }
    },
    key: async (key, n = 0) => { log.keys.push([i, key]); await p.keyboard.press(key); if (n) await cam.wait(n); },
    hold: async (key) => { log.keys.push([i, key, 1]); cam.mods |= { Alt: 1, Control: 2, Meta: 4, Shift: 8 }[key] || 0; await p.keyboard.down(key); },
    letgo: async (key) => { log.keys.push([i, key, 0]); cam.mods &= ~({ Alt: 1, Control: 2, Meta: 4, Shift: 8 }[key] || 0); await p.keyboard.up(key); },
    type: async (text, each = 5) => { for (const c of text) { log.keys.push([i, c]); await p.keyboard.type(c); await cam.wait(each + ((i * 7) % 3) - 1); } },
    /** Film on or off: what happens while it is off takes the page's time, not the film's. */
    shoot: (on) => { shoot = on; },
    free: async () => { await everywhere('globalThis.__clock&&__clock.free()'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }); },
    hold_: async () => { await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 }); await everywhere('globalThis.__clock&&__clock.hold()'); },
    cut: async () => {
      ff.stdin.end(); await done;
      log.frames = i; index(file, log);
      fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(log));
      await cdp.detach().catch(() => {});
      return log;
    },
  };
  return cam;
}
/** Fitts would nod: quick off the mark, long in the braking. */
export const hand = (t) => { const a = 1 - (1 - t) ** 3.4, b = t * t * (3 - 2 * t); return a * 0.62 + b * 0.38; };
/** Where each picture begins in the strip, so the cutting room can pull any of them. */
function index(file, log) {
  const buf = fs.readFileSync(file), at = [];
  for (let i = 0; i + 5 < buf.length; i++) if (buf[i] === 0 && buf[i + 1] === 0 && buf[i + 2] === 1 && (buf[i + 3] & 31) === 9) { at.push(buf[i - 1] === 0 ? i - 1 : i); i += 4; }
  log.at = at; log.bytes = buf.length;
  if (at.length !== log.frames) console.log(`  ${log.name}: ${at.length} pictures in the strip, ${log.frames} taken`);
}
