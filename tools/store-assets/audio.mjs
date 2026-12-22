// Music and sounds for the promo film, written as plain numbers: nothing is
// sampled, so nothing needs a licence. node audio.mjs → out/film.wav
import fs from 'node:fs';
import path from 'node:path';
import { OUT } from './lib.mjs';
import { SCENES, LENGTH, onScreen } from './timeline.mjs';

const SR = 48000, N = Math.round(LENGTH * SR), BEAT = 0.6, BAR = 2.4;
const bus = () => [new Float32Array(N), new Float32Array(N)];
const music = bus(), wet = bus(), fx = bus();
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 7; const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

function voice(out, at, len, pan, fn, send = 0) {
  const a = Math.round(at * SR), n = Math.round(len * SR), L = Math.cos((pan + 1) * Math.PI / 4), R = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = Math.max(0, -a); i < n && a + i < N; i++) {
    const v = fn(i / SR, i); out[0][a + i] += v * L; out[1][a + i] += v * R;
    if (send) { wet[0][a + i] += v * L * send; wet[1][a + i] += v * R * send; }
  }
}
const pad = (at, len, m, g) => [-0.35, 0.35].forEach((pan, k) => { const f = hz(m) * (1 + (k ? 0.0016 : -0.0016)), w = 2 * Math.PI * f;
  voice(music, at, len + 0.9, pan, (t) => g * Math.min(1, t / 0.7) * Math.min(1, Math.max(0, (len + 0.9 - t) / 0.9)) * (Math.sin(w * t) + 0.32 * Math.sin(2 * w * t) + 0.1 * Math.sin(3 * w * t)), 0.5); });
const pluck = (at, m, g, pan) => { const w = 2 * Math.PI * hz(m); voice(music, at, 1.1, pan, (t) => g * Math.min(1, t / 0.003) * Math.exp(-t * 5.5) * (Math.sin(w * t) + 0.35 * Math.exp(-t * 14) * Math.sin(3 * w * t)), 0.55); };
const bass = (at, len, m, g) => { const w = 2 * Math.PI * hz(m); voice(music, at, len, 0, (t) => g * Math.min(1, t / 0.012) * Math.min(1, (len - t) / 0.06) * Math.exp(-t * 1.3) * (Math.sin(w * t) + 0.25 * Math.sin(2 * w * t))); };
const kick = (at, g) => voice(music, at, 0.32, 0, (t) => g * Math.exp(-t * 13) * Math.sin(2 * Math.PI * (46 * t + 5.2 * (1 - Math.exp(-t * 34)))));
const hat = (at, g) => { let p = 0; voice(music, at, 0.06, 0.2, (t) => { const n = noise(), v = n - p; p = n; return g * v * Math.exp(-t * 75); }); };
const clap = (at, g) => { let l = 0; voice(music, at, 0.22, -0.1, (t) => { const n = noise(); l += 0.35 * (n - l); return g * (n - l) * Math.exp(-t * 24); }, 0.5); };

// Four warm chords, a bar each.
const CHORDS = [[38, 57, 61, 64, 66], [35, 57, 62, 64, 66], [43, 59, 62, 66, 69], [45, 57, 61, 64, 71]];
const last = SCENES.at(-1).at, first = SCENES[1].at;
for (let b = 0, at = 0; at < LENGTH; b++, at = b * BAR) {
  const end = at >= last - 0.01, [root, ...notes] = end ? CHORDS[0] : CHORDS[b % 4];
  notes.forEach((m) => pad(at, Math.min(BAR, LENGTH - at), m, 0.028));
  const full = at + 0.01 >= first - BAR / 2 && !end;
  for (let s = 0; s < 8; s++) {
    const t = at + s * BEAT / 2; if (t > LENGTH - 1.4) break;
    if (!end || s < 4) pluck(t, notes[[0, 2, 1, 3, 2, 1, 3, 2][s]] + 12, full ? 0.062 : 0.045, s % 2 ? 0.4 : -0.4);
    if (t >= first - 0.01 && t < last - 0.01) { hat(t, s % 2 ? 0.05 : 0.022); if (s % 2 === 0) kick(t, 0.3); if (s % 4 === 2) clap(t, 0.045); }
  }
  if (t0(at)) { bass(at, 1.7, root, 0.17); bass(at + 1.8, 0.55, root + (b % 2 ? 7 : 12), 0.11); }
}
function t0(at) { return at >= first - BAR / 2 - 0.01; }

// Sounds that belong to what is on screen.
const shutter = (at, g = 1) => { for (const [d, v] of [[0, 1], [0.062, 0.7]]) { let l = 0; voice(fx, at + d, 0.05, 0, (t) => { const n = noise(); l += 0.55 * (n - l); return g * v * 0.3 * l * Math.exp(-t * 120) + g * v * 0.1 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t * 170); }, 0.15); } };
const chime = (at) => [[0, 78], [0.085, 85]].forEach(([d, m]) => voice(fx, at + d, 0.8, d ? 0.2 : -0.2, (t) => 0.075 * Math.min(1, t / 0.004) * Math.exp(-t * 6) * Math.sin(2 * Math.PI * hz(m) * t), 0.6));
const tick = (at, g = 1, f = 2100) => voice(fx, at, 0.03, 0, (t) => g * 0.07 * Math.exp(-t * 210) * (Math.sin(2 * Math.PI * f * t) + 0.5 * noise()));
const sweep = (at) => { let l = 0, h = 0; voice(fx, at - 0.32, 0.8, 0, (t) => { const u = t / 0.8, c = 0.03 + 0.2 * Math.sin(Math.PI * u) ** 2; l += c * (noise() - l); h += 0.02 * (l - h); return 0.11 * (l - h) * Math.sin(Math.PI * u) ** 2; }, 0.3); };

SCENES.slice(1).forEach((s) => sweep(s.at));
tick(0.35); shutter(1.6); chime(1.68);
for (const s of SCENES) {
  const f = path.join(OUT, 'film', s.id, 'film.json'); if (!fs.existsSync(f)) continue;
  const { marks: m, mouse } = JSON.parse(fs.readFileSync(f)), at = (t) => onScreen(s, t);
  if (['area', 'snap'].includes(s.id)) { shutter(at(m.release) + 0.08); chime(at(m.release) + 0.42); }
  if (s.id === 'full') { shutter(at(m.press) + 0.05, 0.7); chime(at(m.release) + 0.1); }
  if (s.id === 'panel') { chime(at(m.release) + 0.12); }
  if (s.id === 'studio') for (let i = 0; i < 16; i++) tick(at(m.text) + i * 0.041, 0.6, 1700 + (i % 3) * 180);
  if (s.id === 'gallery') for (let i = 0; i < 10; i++) tick(at(m.type) + 0.05 + i * 0.075, 0.6, 1700 + (i % 3) * 180);
  if (['snap'].includes(s.id)) for (const k of ['one', 'three']) tick(at(m[k]) - 0.12, 0.9, 1250);
  mouse.forEach((x, i) => { if (x[3] && !mouse[i - 1]?.[3] && s.id !== 'snap') tick(at(x[0]), 0.7); });
}

// A small room, then the mix.
function room([l, r]) {
  const comb = (x, d, g) => { const y = new Float32Array(N); let lp = 0; for (let i = 0; i < N; i++) { const p = i >= d ? y[i - d] : 0; lp += 0.45 * (p - lp); y[i] = x[i] + g * lp; } return y; };
  const pass = (x, d) => { const y = new Float32Array(N); for (let i = 0; i < N; i++) y[i] = -0.6 * x[i] + (i >= d ? x[i - d] + 0.6 * y[i - d] : 0); return y; };
  return [[l, 0], [r, 31]].map(([x, o]) => { const y = new Float32Array(N); for (const d of [1687, 1933, 2239, 2473]) comb(x, d + o, 0.84).forEach((v, i) => { y[i] += v * 0.25; }); return pass(pass(y, 556 + o), 241 + o); });
}
const rv = room(wet), pcm = Buffer.alloc(N * 4); let peak = 0;
const mix = [0, 1].map((c) => Float32Array.from({ length: N }, (_, i) => { const t = i / SR, fade = Math.min(1, t / 0.15) * Math.min(1, (LENGTH - t) / 1.6); const v = Math.tanh((music[c][i] + rv[c][i] * 0.55 + fx[c][i]) * 1.5) * fade; peak = Math.max(peak, Math.abs(v)); return v; }));
for (let i = 0; i < N; i++) for (const c of [0, 1]) pcm.writeInt16LE(Math.round(mix[c][i] / peak * 0.89 * 32767), i * 4 + c * 2);
const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(path.join(OUT, 'film.wav'), Buffer.concat([h, pcm]));
console.log('sound', LENGTH + 's');
