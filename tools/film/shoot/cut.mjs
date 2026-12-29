// Cuts what the shoot left into pieces the graphics chip can hold:
// strips of the long captures, small cards of every page, pictures of the recording.
//   node shoot/cut.mjs
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const OUT = fileURLToPath(new URL('../out/', import.meta.url)), ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] }), nn = (i) => String(i).padStart(2, '0');
for (const d of ['strips', 'cards']) fs.mkdirSync(OUT + d, { recursive: true });
const older = (to, from) => !fs.existsSync(to) || fs.statSync(to).mtimeMs < fs.statSync(from).mtimeMs, J = ['-frames:v', '1', '-q:v', '2', '-pix_fmt', 'yuvj444p'];
const full = OUT + 'shots/full.png', wide = OUT + 'shots/wide.png', chat = OUT + 'shots/chat.png';
if (older(OUT + 'strips/mid.jpg', full)) { for (let i = 0; i < 15; i++) ff('-i', full, '-filter_complex', `crop=3840:2048:0:${i * 2048},split[a][b];[b]scale=1920:1024:flags=lanczos[h]`, '-map', '[a]', ...J, `${OUT}strips/full-${nn(i)}.jpg`, '-map', '[h]', ...J, `${OUT}strips/half-${nn(i)}.jpg`); ff('-i', full, '-vf', 'scale=1024:8192:flags=area', ...J, OUT + 'strips/mid.jpg'); }
if (older(OUT + 'strips/wide.jpg', wide)) ff('-i', wide, '-vf', 'scale=9400:-2:flags=lanczos', ...J, OUT + 'strips/wide.jpg');
if (older(OUT + 'strips/chat.jpg', chat)) ff('-i', chat, ...J, OUT + 'strips/chat.jpg');
const strip = (n) => ['takes/', 'rehearsal/'].map((d) => OUT + d + n).find((f) => fs.existsSync(f + '.json')) + '.h264', shot = (n, f, w, h, to) => { if (older(to, strip(n))) ff('-r', '60', '-i', strip(n), '-vf', `select=eq(n\\,${f}),scale=${w}:${h}:flags=lanczos`, ...J, to); };
'area@110 chat@20 several@20 wide@5 words@200 pull@10 full@4 snap@300 live@60 cells@150 read@110 lens@460 live@170 compare@10 area@560 full@20 live@120 private@20 pull@400 live@235 marks@720 looks@250 wall@4 chat@300'.split(' ').forEach((c, i) => { const [n, f] = c.split('@'); shot(n, f, 1280, 720, `${OUT}cards/${nn(i)}.jpg`); });
[['ff3d55', 'ff7a5c'], ['ffa800', 'ffd23c'], ['5b48ff', 'a05cff']].forEach(([a, b], i) => fs.existsSync(`${OUT}cards/color${i}.jpg`) || ff('-f', 'lavfi', '-i', `gradients=s=512x512:c0=0x${a}:c1=0x${b}:x0=80:y0=440:x1=430:y1=60:d=1`, ...J, `${OUT}cards/color${i}.jpg`));
[['area', 330], ['words', 120], ['shelf', 150], ['marks', 700], ['record', 130], ['wall', 60]].forEach(([n, f], i) => shot(n, f, 1280, 720, `${OUT}cards/does${i}.jpg`)); // the six things it does, for the opening
shot('private', 384, 1280, 720, OUT + 'cards/private.jpg');
// what Chrome hangs under the pointer while a picture is dragged; it is drawn by the system, so no take has it
if (older(OUT + 'cards/drag.jpg', strip('pull'))) ff('-r', '60', '-i', strip('pull'), '-vf', 'select=eq(n\\,400),crop=948:468:2802:768', ...J, OUT + 'cards/drag.jpg');
[50, 104, 130, 175, 200, 240, 270, 300].forEach((f, i) => shot('live', f, 1024, 576, `${OUT}cards/reel${i}.jpg`));
console.log('cut', fs.readdirSync(OUT + 'strips').length, 'strips and', fs.readdirSync(OUT + 'cards').length, 'cards');
