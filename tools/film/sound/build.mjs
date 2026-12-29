// node sound/build.mjs [--quick]   → out/sound/{music,effects,master}.wav
// Music and effects are kept apart, so a voice can be laid over them later.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import { score, mix, at } from './music.mjs'; import { effects } from './effects.mjs'; import { Bus, SR, add, glue, limit, eq, db, wav } from './dsp.mjs';
import { END, FPS, SHOTS, cues, CHAPTERS } from '../timeline.mjs'; import { loud, bands, together } from './ear.mjs';
const OUT = fileURLToPath(new URL('../out/', import.meta.url)), DIR = OUT + 'sound/', T = END / FPS; fs.mkdirSync(DIR, { recursive: true });
const src = (f) => fs.statSync(fileURLToPath(new URL(f, import.meta.url))).mtimeMs, cache = DIR + 'music.f32';
const save = (b, f) => { const x = new Float32Array(b.n * 2); x.set(b.L); x.set(b.R, b.n); fs.writeFileSync(f, Buffer.from(x.buffer)); };
const load = (f) => { const b = new Bus(T), r = fs.readFileSync(f), x = new Float32Array(r.buffer, r.byteOffset, r.length / 4); b.L.set(x.subarray(0, b.n)); b.R.set(x.subarray(b.n, b.n * 2)); return b; };
let music; if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > Math.max(src('music.mjs'), src('dsp.mjs'))) music = load(cache); else { const { bus, kicks } = score(T); music = mix(bus, kicks, T); save(music, cache); }
const marks = {}; for (const k of Object.keys(SHOTS)) for (const d of ['rehearsal/', 'takes/']) if (fs.existsSync(OUT + d + k + '.json')) marks[k] = JSON.parse(fs.readFileSync(OUT + d + k + '.json')); // the real takes where they are, the rehearsal where not yet
const list = cues(marks), fx = effects(list, T); fs.writeFileSync(DIR + 'cues.json', JSON.stringify(list));
// the music steps back a little when something in the picture speaks
{ let e = 0; const ka = Math.exp(-1 / (0.004 * SR)), kr = Math.exp(-1 / (0.16 * SR)); for (let i = 0; i < music.n; i++) { const x = Math.max(Math.abs(fx.L[i]), Math.abs(fx.R[i])); e = x > e ? x + (e - x) * ka : x + (e - x) * kr; const g = 1 - 0.3 * Math.min(1, e / 0.35); music.L[i] *= g; music.R[i] *= g; } }
// an ending: the last seconds go to nothing, not to a cut
for (const b of [music, fx]) for (let i = 0, n = b.n, k = Math.round(1.6 * SR); i < k; i++) { const g = Math.cos((Math.PI / 2) * (i / k)) ** 2; b.L[n - k + i] *= g; b.R[n - k + i] *= g; }
const FX = +(process.env.FX || 1.5), sum = new Bus(T); add(sum, music); add(sum, fx, FX);
eq(sum, 'hp', 24); const g1 = glue(sum, { th: -9, ratio: 1.7, at: 0.025, rel: 0.2 });
import { spawnSync } from 'node:child_process';
const ebu = (f) => { const t = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.split('Summary:').pop(); const n = (re) => +re.exec(t)[1]; return { I: n(/I:\s+(-?[\d.]+)/), LRA: n(/LRA:\s+(-?[\d.]+)/), TP: n(/Peak:\s+(-?[\d.]+)/) }; };
let gain = 1, r, m, low; for (let pass = 0; pass < 4; pass++) {
  m = new Bus(T); const knee = 0.82; for (const [x, y] of [[sum.L, m.L], [sum.R, m.R]]) for (let i = 0; i < x.length; i++) { const v = x[i] * gain, a = Math.abs(v); y[i] = a > knee ? Math.sign(v) * (knee + (1.25 - knee) * Math.tanh((a - knee) / (1.25 - knee))) : v; }
  low = limit(m, db(-1.3)); wav(DIR + 'master.wav', m); r = ebu(DIR + 'master.wav'); if (Math.abs(r.I + 14) < 0.12) break; gain *= db(-14 - r.I);
}
for (const [n, b, g] of [['music', music, gain], ['effects', fx, gain * FX]]) { const c = new Bus(T); add(c, b, g); limit(c, db(-1.3)); wav(DIR + n + '.wav', c); }
const sp = CHAPTERS.map((c) => [c.from / FPS, c.to / FPS]), a = loud(m, sp), b = loud(music, sp).map((x) => x + 20 * Math.log10(gain)), c = loud(fx, sp).map((x) => x + 20 * Math.log10(gain * FX));
console.log(`loudness ${r.I} LUFS, range ${r.LRA} LU, true peak ${r.TP} dB · glue ${(20 * Math.log10(1 - g1)).toFixed(1)} dB, limiter at most ${(20 * Math.log10(low)).toFixed(1)} dB · ${list.length} sounds`);
console.log('chapter    all  music   fx |  20  60 120 250 500  1k  2k  4k  8k | L~R'); CHAPTERS.forEach((k, i) => console.log(k.id.padEnd(8), a[i].toFixed(1).padStart(6), b[i].toFixed(1).padStart(6), c[i].toFixed(1).padStart(6), '|', bands(m, ...sp[i]).map((x) => x.toFixed(0).padStart(4)).join(''), '|', together(m, ...sp[i])));
