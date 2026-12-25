// The store icon: the logo as it is, 96 px of art with 16 px of clear air
// around it, as the store asks. node icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, DEST, serve } from './lib.mjs';

export async function icon(to = DEST) {
  const srv = await serve(), b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--force-color-profile=srgb'] });
  try {
    const p = await b.newPage(); await p.setViewport({ width: 128, height: 128 }); await p.goto(srv.url + 'stage.html');
    const png = await p.evaluate(async () => {
      const i = new Image(); i.src = '/design/logo/swiftselect-2048.png'; await i.decode();
      // Where the art begins and ends in the file.
      const c = new OffscreenCanvas(512, 512), g = c.getContext('2d'); g.drawImage(i, 0, 0, 512, 512); const d = g.getImageData(0, 0, 512, 512).data; let l = 512, t = 512, r = 0, u = 0;
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) if (d[(y * 512 + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); u = Math.max(u, y + 1); }
      const k = i.naturalWidth / 512, w = (r - l) * k, h = (u - t) * k, s = 96 / Math.max(w, h), W = w * s, H = h * s;
      // Halved step by step: small and still sharp.
      let from = i, sx = l * k, sy = t * k, sw = w, sh = h;
      while (sw / 2 > W * 1.01) { const n = new OffscreenCanvas(Math.round(sw / 2), Math.round(sh / 2)), q = n.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(from, sx, sy, sw, sh, 0, 0, n.width, n.height); from = n; sx = sy = 0; sw = n.width; sh = n.height; }
      const o = new OffscreenCanvas(128, 128), q = o.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(from, sx, sy, sw, sh, 64 - W / 2, 64 - H / 2, W, H);
      const a = new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer()); let out = ''; for (const v of a) out += String.fromCharCode(v); return btoa(out);
    });
    fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'store-icon-128x128.png'), Buffer.from(png, 'base64')); console.log('ok store-icon-128x128.png');
  } finally { await b.close(); srv.close(); }
}
if (process.argv[1].endsWith('icon.mjs')) { await icon(process.env.TO || DEST); process.exit(0); }
