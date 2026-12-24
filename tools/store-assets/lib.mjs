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
export const SITES = ['lab.example', 'strict.example', 'northbound.example', 'atelierform.example', 'tally.example', 'saltmarsh.example'];
// strict.example forbids what a careful site forbids: pictures, connections
// and frames from anywhere, being framed, and the clipboard.
const STRICT = {
  'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  'permissions-policy': 'clipboard-read=(), clipboard-write=(), picture-in-picture=()',
};
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };

function resolve(url) {
  const u = decodeURIComponent(url.split('?')[0]);
  if (u.startsWith('/fonts/')) return path.join(EXT, u);
  if (u.startsWith('/img/')) return path.join(HERE, '../store-assets-v2/images', PHOTOS[u.slice(5)] || '-');
  const own = path.join(HERE, 'site', u);
  return fs.existsSync(own) ? own : path.join(HERE, '../tests/site', u); // the test pages
}

export async function serve() {
  const srv = http.createServer((q, r) => {
    const f = resolve(q.url);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', ...(q.headers.host?.startsWith('strict.') && STRICT) });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((res) => srv.listen(0, res));
  return { url: `http://localhost:${srv.address().port}/`, close: () => srv.close() };
}

/** Chrome with the extension, plus the helpers every capture script needs. */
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
  const downloads = fs.mkdtempSync(path.join(OUT, 'dl-'));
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
