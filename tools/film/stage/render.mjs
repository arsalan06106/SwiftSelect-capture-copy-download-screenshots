// The darkroom. Draws pictures on the graphics chip and hands them to ffmpeg.
//   node stage/render.mjs stills 12,340,900 [out/dir]     large single pictures
//   node stage/render.mjs sheet 0 1280 64 [out/x.jpg]     a contact sheet
//   node stage/render.mjs film 0 1280 out/x.mp4           moving pictures
// SIZE=3840x2160 · CRF · PRESET · MOST (sub-pictures) · TAKES=rehearsal
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process';
import { puppeteer, CHROME, GPU, FILM, OUT, ROOT } from '../shoot/rig.mjs'; import { takeChip } from '../shoot/chip.mjs';
const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number), TAKES = path.join(OUT, process.env.TAKES || 'takes');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
/** The chip has 2 GB for everybody, the desktop too. Wait until there is room for us. */
const free = () => { for (const c of fs.readdirSync('/sys/class/drm')) { const d = `/sys/class/drm/${c}/device/mem_info_gtt_total`; if (/^card\d+$/.test(c) && fs.existsSync(d)) { const n = (k) => +fs.readFileSync(d.replace('gtt_total', k), 'utf8') / 1048576; return n('gtt_total') - n('gtt_used'); } } return 1e4; };
/** The computer belongs to somebody. When its memory runs low we stop, and nothing of theirs is closed. */
const mem = () => { const m = Object.fromEntries([...fs.readFileSync('/proc/meminfo', 'utf8').matchAll(/^(\w+):\s+(\d+)/gm)].map((x) => [x[1], +x[2] / 1024])); return { free: m.MemAvailable, swap: m.SwapTotal - m.SwapFree, left: m.SwapFree, shared: m.Shmem }; };
const START = mem(); let count = 0; const watch = () => { if (count++ % 20) return; const m = mem(); if (process.env.TELL && count % 100 === 1) console.log(`  picture ${count - 1}: ${m.free.toFixed(0)} MB free, ${(m.swap - START.swap).toFixed(0)} MB more swapped out, ${m.shared.toFixed(0)} MB shared`); if (m.free < 1200 || m.swap - START.swap > 5000) { console.error(`stopped: the computer's memory runs low (${m.free.toFixed(0)} MB free, ${m.swap.toFixed(0)} MB swapped out)`); process.exit(3); } };
async function roomOnChip(need = +(process.env.CHIP_ROOM || 800)) { for (let told = false; free() < need; ) { if (!told) console.log(`waiting: ${free().toFixed(0)} MB free on the graphics chip, ${need} wanted`); told = true; await new Promise((r) => setTimeout(r, 5000)); } }
export async function darkroom(why = 'pictures') {
  let onFrame = async () => {}, onStill = async () => {};
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
    if (q.method === 'POST') { watch(); const parts = []; for await (const c of q) parts.push(c); const b = Buffer.concat(parts); await (p === '/frame' ? onFrame(b) : onStill(b, +u.searchParams.get('f'))); return r.writeHead(204).end(); }
    if (p === '/takes.json') { const all = {}; for (const d of [path.join(OUT, 'rehearsal'), TAKES]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) all[f.slice(0, -5)] = { ...JSON.parse(fs.readFileSync(path.join(d, f))), dir: path.basename(d) }; r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify(all)); }
    let f = p === '/' ? path.join(FILM, 'stage/stage.html') : p.startsWith('/takes/') ? [path.join(TAKES, p.slice(7)), path.join(OUT, 'rehearsal', p.slice(7))].find((x) => fs.existsSync(x.replace(/h264$/, 'json'))) : p.startsWith('/fonts/') || p.startsWith('/design/') || p.startsWith('/icons/') ? path.join(ROOT, p) : /^\/(art|shots|strips|cards|web|mark)\//.test(p) ? path.join(OUT, p) : path.join(FILM, p);
    if (!f || !fs.existsSync(f)) return r.writeHead(404).end(); const size = fs.statSync(f).size, m = /bytes=(\d+)-(\d+)/.exec(q.headers.range || ''); const h = { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' };
    if (m) { r.writeHead(206, { ...h, 'content-length': +m[2] - +m[1] + 1, 'content-range': `bytes ${m[1]}-${m[2]}/${size}` }); fs.createReadStream(f, { start: +m[1], end: +m[2] }).pipe(r); } else { r.writeHead(200, { ...h, 'content-length': size }); fs.createReadStream(f).pipe(r); }
  });
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  await roomOnChip(); const release = await takeChip(why), browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 0, args: ['--no-first-run', '--force-color-profile=srgb', '--js-flags=--max-old-space-size=3000', ...GPU], defaultViewport: { width: 400, height: 300 } });
  const page = await browser.newPage(); page.on('pageerror', (e) => console.log('page:', e.message)); page.on('console', (m) => !/GL Driver Message|ReadPixels/.test(m.text()) && console.log('  ·', m.text().slice(0, 600)));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`); await page.waitForFunction('window.setup'); await page.evaluate((w, h) => window.setup(w, h), W, H);
  return { page, frames: (fn) => { onFrame = fn; }, stills: (fn) => { onStill = fn; }, close: async () => { await browser.close(); srv.close(); release(); } };
}
/** The video ffmpeg is asked for. The colours are written down, so no player has to guess. */
export const encoder = (file, { w = W, h = H, fps = 60, crf = process.env.CRF || 16, preset = process.env.PRESET || 'medium', gop = 120, more = [] } = {}) => spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${w}x${h}`, '-r', String(fps), '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-i', '-', '-c:v', 'libx264', '-profile:v', 'high', '-preset', preset, '-crf', String(crf), '-g', String(gop), '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', ...more, file], { stdio: ['pipe', 'inherit', 'inherit'] });
const push = (ff) => (b) => new Promise((s) => (ff.stdin.write(b) ? s() : ff.stdin.once('drain', s)));
export async function film(room, from, to, file, { step = 1, opts = {}, ...enc } = {}) { const tmp = file.replace(/(\.\w+)$/, '.part$1'), ff = encoder(tmp, { fps: 60 / step, ...enc }), done = new Promise((r) => ff.on('close', r)); room.frames(push(ff)); const r = await room.page.evaluate((a, b, s, o) => window.roll(a, b, s, o), from, to, step, opts); ff.stdin.end(); if (await done) throw new Error('ffmpeg failed'); fs.renameSync(tmp, file); return r; }
if (process.argv[1].endsWith('render.mjs')) {
  const [, , what, ...a] = process.argv, room = await darkroom(what), opts = { most: +(process.env.MOST || 8), least: +(process.env.LEAST || 2), shutter: +(process.env.SHUTTER || 0.3) };
  try {
    if (what === 'film') { const [from, to, file] = [+a[0], +a[1], a[2]], [s, S] = await film(room, from, to, file, { opts, step: +(a[3] || 1) }); console.log(`${to - from} pictures, ${s.toFixed(0)} s, ${((s * 1000) / (to - from)).toFixed(0)} ms each, ${(S / (to - from)).toFixed(1)} layers`); }
    else { const list = what === 'sheet' ? [] : a[0].split(',').map(Number); if (what === 'sheet') for (let f = +a[0]; f < +a[1]; f += +a[2]) list.push(f); const dir = what === 'sheet' ? fs.mkdtempSync(path.join(OUT, 'sheet-')) : path.resolve(a[1] || OUT + '/stills'); fs.mkdirSync(dir, { recursive: true });
      const t0 = Date.now(); let last = 0; for (const [i, f] of list.entries()) { room.stills(async (b) => fs.writeFileSync(path.join(dir, what === 'sheet' ? String(i).padStart(5, '0') + '.jpg' : `${f}.jpg`), b)); last = await room.page.evaluate((f, o) => window.still(f, 'image/jpeg', o), f, opts); } console.log(list.length, 'pictures,', ((Date.now() - t0) / list.length).toFixed(0), 'ms each, last with', last, 'layers');
      if (what === 'sheet') { const cols = +(process.env.COLS || 6), file = a[3] || OUT + '/sheet.jpg', w = +(process.env.THUMB || 420); execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', dir + '/%05d.jpg', '-vf', `scale=${w}:-1,tile=${cols}x${Math.ceil(list.length / cols)}`, '-frames:v', '1', '-q:v', '3', file]); fs.rmSync(dir, { recursive: true }); console.log(file); } }
  } finally { await room.close(); }
}
