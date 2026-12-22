// Renders the promo film. node film.mjs            → the 1920x1080 mp4
//                         node film.mjs 5.2 12 …   → stills in out/still-*.png
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { CHROME, DEST, EXT, OUT } from './lib.mjs';
import { LENGTH } from './timeline.mjs';

const FPS = 60, WORKERS = 5, TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(EXT, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const stage = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, pipe: true, args: ['--force-color-profile=srgb', '--hide-scrollbars'], defaultViewport: { width: 1920, height: 1080 } });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('page error', e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/tools/store-assets/film.html`); await p.waitForFunction('window.ready', { timeout: 15000 });
  return { b, p };
};
const stills = process.argv.slice(2).map(Number);
if (stills.length) {
  const { b, p } = await stage();
  for (const t of stills) { await p.evaluate((t) => seek(t), t); await p.screenshot({ path: path.join(OUT, `still-${t.toFixed(2)}.png`) }); }
  await b.close();
} else {
  const total = Math.round(LENGTH * FPS), dir = path.join(OUT, 'parts'), t0 = Date.now();
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await Promise.all([...Array(WORKERS).keys()].map(async (w) => {
    const from = Math.round((total * w) / WORKERS), to = Math.round((total * (w + 1)) / WORKERS), { b, p } = await stage();
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', FPS, '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-threads', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', path.join(dir, `${w}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r) => ff.on('close', r));
    for (let i = from; i < to; i++) {
      await p.evaluate((t) => seek(t), i / FPS);
      const img = await p.screenshot({ type: 'jpeg', quality: 96, optimizeForSpeed: true });
      if (!ff.stdin.write(img)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end(); await done; await b.close();
  }));
  fs.writeFileSync(path.join(dir, 'list.txt'), [...Array(WORKERS).keys()].map((w) => `file '${w}.mp4'`).join('\n'));
  fs.mkdirSync(DEST, { recursive: true });
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-i', path.join(dir, 'list.txt'), '-i', path.join(OUT, 'film.wav'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(LENGTH), path.join(DEST, 'swiftselect-3-promo-1920x1080.mp4')]);
  console.log('rendered', total, 'frames in', Math.round((Date.now() - t0) / 1000) + 's');
}
srv.close();
