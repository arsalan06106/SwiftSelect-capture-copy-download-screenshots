// The whole film with one command:  node tools/film/build.mjs
// Each step is skipped when what it makes is newer than what it is made from,
// so after a change only what the change touches is made again.
//   node build.mjs            everything      node build.mjs draw      only from the pictures on
//   SIZE=1280x720 MOST=4 node build.mjs draw       a quicker, smaller cut
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process';
import { END, CHAPTERS, F, SHOTS } from './timeline.mjs';
const HERE = fileURLToPath(new URL('.', import.meta.url)), OUT = HERE + 'out/', DONE = path.join(HERE, '../../Chrome Web Store assets/v4/video/'); process.chdir(HERE); fs.mkdirSync(OUT, { recursive: true });
const run = (cmd, args, env = {}) => { console.log('·', cmd, args.join(' ').slice(0, 140)); const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } }); if (r.status) { console.error('stopped at', args[0]); process.exit(1); } }, node = (...a) => run('node', a);
const time = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0), newest = (...fsn) => Math.max(...fsn.flatMap((f) => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).map((x) => time(path.join(f, x))) : [time(f)])));
const only = process.argv[2], want = (s) => !only || only === s || (only === 'draw' && ['draw', 'sound', 'join'].includes(s));
// 1 · the pictures on the made-up pages, 2 · the real extension, filmed on them, 3 · cut into pieces
if (want('shoot')) { const art = 'aurora bottle bowl cup dunes dusk fjord lamp still stool vase dive0 dive9 silk0 silk3'.split(' ').filter((n) => !fs.existsSync(`${OUT}art/${n}.jpg`)); if (art.length) node('shoot/paint.mjs'); const todo = Object.keys(SHOTS).filter((n) => !fs.existsSync(`${OUT}takes/${n}.json`)), names = [...new Set(todo.map((n) => ({ cells: 'words', read: 'words', pin: 'glass', pull: 'glass' })[n] || n))]; if (names.length) run('node', ['shoot/takes.mjs', ...names], { HANDS: process.env.HANDS || '2' }); node('shoot/cut.mjs'); if (!fs.existsSync(OUT + 'web/23.jpg')) node('shoot/web.mjs'); }
// 4 · music and effects
if (want('sound') && time(OUT + 'sound/master.wav') < newest(...fs.readdirSync('sound').filter((f) => !/^(pack|sync)/.test(f)).map((f) => 'sound/' + f), 'timeline.mjs', OUT + 'takes')) run('node', ['--max-old-space-size=7000', 'sound/build.mjs']);
// 5 · the pictures, a chapter at a time
const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number), dir = `${OUT}parts-${H}/`; fs.mkdirSync(dir, { recursive: true });
const parts = CHAPTERS.map((c, i) => ({ ...c, file: `${dir}${String(i + 1).padStart(2, '0')}-${c.id}.mp4` })), acts = { hold: 1, river: 1, letgo: 1, precise: 2, several: 2, page: 2, edge: 2, words: 3, clip: 3, yours: 4, studio: 4, film: 4, kept: 5, all: 5, end: 5 };
if (want('draw')) for (const p of parts) if (time(p.file) < newest('stage/engine.js', 'stage/shaders.js', 'stage/kit.js', `stage/act${acts[p.id]}.js`, 'stage/labels.js', 'timeline.mjs')) run('node', ['stage/render.mjs', 'film', String(p.from), String(p.to), p.file], { SIZE: `${W}x${H}`, CRF: process.env.CRF || '13', PRESET: process.env.PRESET || 'medium', MOST: process.env.MOST || '16', LEAST: process.env.LEAST || '6' });
// 6 · picture and sound together
if (want('join')) { if (time(OUT + 'sound/master.m4a') < Math.max(time(OUT + 'sound/master.wav'), time(HERE + 'sound/pack.mjs'))) node('sound/pack.mjs'); fs.writeFileSync(dir + 'list.txt', parts.map((p) => `file '${path.basename(p.file)}'`).join('\n')); run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', dir + 'list.txt', '-i', OUT + 'sound/master.m4a', '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', '-video_track_timescale', '60000', '-t', String(END / 60), `${OUT}film-${H}.mp4`]); }
if (want('masters') && H === 1080) run('node', ['masters.mjs'], { SIZE: '2560x1440', LEAST: '8' });
