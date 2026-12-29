// Drives the packaged extension (dist/unpacked) in its own headless Chrome and
// serves the made-up demo sites. Nothing here touches your own browser.
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const EXT = fileURLToPath(new URL('../../', import.meta.url));
export const PACKED = process.env.PACKED || path.join(EXT, 'dist/unpacked');
export const OUT = path.join(HERE, 'out');
export const DEST = process.env.ASSETS_DIR || path.join(EXT, 'Chrome Web Store assets/v4');
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PHOTOS = {
  'fjord.jpg': 'editorial_nordic_fjord_1795345825548.jpg',
  'pavilion.jpg': 'editorial_arch_pavilion_1795345826546.jpg',
  'ceramics.jpg': 'editorial_ceramic_studio_1795345827182.jpg',
};
// Made-up addresses on the reserved .example domain, answered locally.
export const SITES = ['lab.example', 'strict.example', 'northbound.example', 'atelierform.example', 'tally.example', 'saltmarsh.example', 'papertrail.example'];
// strict.example forbids what a careful site forbids: pictures, connections
// and frames from anywhere, being framed, and the clipboard.
const STRICT = {
  'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  'permissions-policy': 'clipboard-read=(), clipboard-write=(), picture-in-picture=()',
};
const TYPES = { '.mp4': 'video/mp4', '.m3u8': 'application/vnd.apple.mpegurl', '.mpd': 'application/dash+xml', '.ts': 'video/mp2t', '.m4s': 'video/iso.segment', '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.mjs': 'text/javascript' };

function resolve(url) {
  const u = decodeURIComponent(url.split('?')[0]).replace(/\.enc$/, '.mp4'); // as a chat fetches it: by its address, no video
  if (/^\/(fonts|icons|design)\//.test(u)) return path.join(EXT, u);
  if (/^\/(out|world|templates)\//.test(u)) return path.join(HERE, u); // what the store pictures are made of
  if (u.startsWith('/img/')) return path.join(HERE, '../store-assets-v2/images', PHOTOS[u.slice(5)] || '-');
  const own = path.join(HERE, 'site', u);
  return fs.existsSync(own) ? own : path.join(HERE, '../tests/site', u); // the test pages
}

export async function serve() {
  let liveSince = 0;
  const srv = http.createServer((q, r) => {
    // Only for its own pages, as some picture hosts are.
    // A live list: a piece more every second, and no end.
    if (q.url.startsWith('/video/live.m3u8')) {
      liveSince ||= Date.now();
      const many = Math.min(4, 1 + Math.floor((Date.now() - liveSince) / 1000));
      return r.writeHead(200, { 'content-type': TYPES['.m3u8'], 'cache-control': 'no-store' }).end(`#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-MAP:URI="sep/init_hi.mp4"\n${Array.from({ length: many }, (_, i) => `#EXTINF:2.0,\nsep/shi_${i}.m4s\n`).join('')}`);
    }
    if (q.url.includes('guarded=1') && !/^http:\/\/lab\.example\//.test(q.headers.referer || '')) return r.writeHead(403).end();
    const f = resolve(q.url);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    const { size } = fs.statSync(f);
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '') || [];
    const part = from !== undefined && { start: +from, end: Math.min(size - 1, to ? +to : size) };
    r.writeHead(part ? 206 : 200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': part ? part.end - part.start + 1 : size, ...(part && { 'content-range': `bytes ${part.start}-${part.end}/${size}` }), ...(q.headers.host?.startsWith('strict.') && STRICT) });
    fs.createReadStream(f, part || {}).pipe(r);
  });
  await new Promise((res) => srv.listen(0, res));
  return { url: `http://localhost:${srv.address().port}/`, close: () => srv.close() };
}

/** Chrome with the extension, plus the helpers every capture script needs. */
/** For `args`: the camera has a mouse, so what shows only under a pointer does. */
export const MOUSE = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';
export async function start({ w = 1120, h = 660, dpr = 2, args = [], packed = PACKED, profile, sound = false } = {}) {
  const srv = await serve();
  const at = '127.0.0.1:' + new URL(srv.url).port;
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: !process.env.SHOW, pipe: true, dumpio: !!process.env.DUMPIO, enableExtensions: [packed], userDataDir: profile, ignoreDefaultArgs: sound ? ['--mute-audio'] : [],
    args: ['--no-first-run', '--hide-scrollbars', '--enable-unsafe-extension-debugging', '--force-color-profile=srgb', `--window-size=${w},${h + 90}`,
      '--host-resolver-rules=' + SITES.map((d) => `MAP ${d}:80 ${at}`).join(','),
      '--unsafely-treat-insecure-origin-as-secure=' + SITES.map((d) => 'http://' + d).join(','), ...args],
    defaultViewport: { width: w, height: h, deviceScaleFactor: dpr },
  });
  fs.mkdirSync(OUT, { recursive: true });
  const downloads = fs.mkdtempSync(path.join(OUT, 'dl-'));
  process.once('exit', () => fs.rmSync(downloads, { recursive: true, force: true })); // stopped early, it leaves nothing either
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  const worker = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const id = new URL(worker.url()).host;
  // An extension page to give orders from. Never offscreen.html: a second copy
  // would answer the messages meant for the real one.
  const ctl = await browser.newPage();
  await ctl.goto(`chrome-extension://${id}/popup.html?view=restricted`);
  for (let i = 0; i < 40 && !(await ctl.evaluate(() => chrome.storage.local.get('settingsSchema'))).settingsSchema; i++) await sleep(50);

  const open = async (url) => {
    const p = await browser.newPage();
    await p.goto(url.includes('://') ? url : 'http://' + url, { waitUntil: 'networkidle0' });
    await p.bringToFront();
    await sleep(250);
    return p;
  };
  return {
    browser, id, ctl, downloads, open,
    page: (name) => open(`chrome-extension://${id}/${name}`),
    set: (patch) => ctl.evaluate((s) => chrome.storage.local.set(s), patch),
    /** A real click on the toolbar icon: Chrome then lets the tab be recorded. */
    icon: async (p) => {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const tab = targetInfos.find((t) => t.url === p.url());
      await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
    },
    /** Starts a capture on the demo page, as the toolbar icon would. */
    run: (part, mode) => ctl.evaluate(async (part, mode) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url.includes(part));
      await chrome.tabs.update(tab.id, { active: true });
      let alive = false;
      try { alive = !!(await chrome.tabs.sendMessage(tab.id, { type: 'ss-ping' }))?.pong; } catch {}
      if (!alive) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['contentScript.js'] });
      return chrome.tabs.sendMessage(tab.id, { type: 'ss-run', mode });
    }, part, mode),
    /** Clicks a button of the capture toolbar or its panel. */
    /** Press a key of the toolbar, or of another of our layers by its role. */
    tap: (p, sel, role = 'qs-guide') => p.evaluate((sel, role) => (role === 'qs-guide' ? document.querySelector('#qs-guide-host') : document.querySelector(`[data-qs-role="${role}"]`)).shadowRoot.querySelector(sel).click(), sel, role),
    seed: (shots) => ctl.evaluate(async (shots) => {
      const st = await import('/src/storage.js').catch(() => import('/storage.js'));
      for (const s of shots) {
        const blob = await (await fetch('data:image/jpeg;base64,' + s.b)).blob();
        const bm = await createImageBitmap(blob);
        await st.addCapture({ blob, title: s.title, url: s.url, type: s.type, width: bm.width, height: bm.height, createdAt: Date.now() - s.ago * 60000 });
      }
    }, shots),
    close: async () => { await browser.close(); srv.close(); fs.rmSync(downloads, { recursive: true, force: true }); },
  };
}

/** Free graphics memory of an AMD chip that shares it with the desktop; others are not asked. */
async function room() {
  for (const card of fs.existsSync('/sys/class/drm') ? fs.readdirSync('/sys/class/drm').filter((n) => /^card\d+$/.test(n)) : []) {
    const read = (n) => { try { return +fs.readFileSync(`/sys/class/drm/${card}/device/mem_info_gtt_${n}`, 'utf8'); } catch { return NaN; } };
    const free = read('total') - read('used'); if (free >= 0) return free;
  }
  return Infinity;
}
let held = false;
process.once('exit', () => gpuDone());
/** Gives the graphics chip back to whoever waits for it. */
export function gpuDone() { if (held) fs.rmSync(process.env.GPU_LOCK, { recursive: true, force: true }); held = false; }
/** A Chrome that draws with the graphics chip, for the glass and the landscapes.
 *  One heavy job at a time: GPU_LOCK names a folder that says the chip is taken.
 *  GPU_ARGS with swiftshader draws on the processor instead and waits for nobody. */
export async function gpuChrome() {
  const args = (process.env.GPU_ARGS || '--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist').split(' '), chip = !/swiftshader/.test(process.env.GPU_ARGS || '');
  const lock = chip && process.env.GPU_LOCK, alive = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  const free = () => fs.rmSync(lock, { recursive: true, force: true });
  for (let said = false; lock; await sleep(2000)) {
    try { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'pid'), `${process.pid} store pictures`); held = true; break; } catch {
      const by = parseInt(fs.existsSync(path.join(lock, 'pid')) ? fs.readFileSync(path.join(lock, 'pid'), 'utf8') : '');
      if (by && !alive(by)) free(); else if (!said) { said = true; console.log('the graphics chip is taken, waiting'); }
    }
  }
  for (let said = false; chip && (await room()) < 5e8; await sleep(5000)) if (!said) { said = true; console.log('the graphics memory is full, waiting for half a gigabyte'); }
  return puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 3.6e6, args });
}
