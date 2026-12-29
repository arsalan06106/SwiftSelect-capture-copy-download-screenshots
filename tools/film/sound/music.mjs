// The score. Every bar is written out here; nothing loops by itself.
// D major, 112.5 beats a minute. Theme: up a fifth, hold, a step down.
import { Bus, SR, voice, piano, modes, noise, choir, eq, chorus, drive, space, convolve, echo, mono, add, note, mtof, db, rnd, rr, reseed } from './dsp.mjs';
import { raw, X } from '../timeline.mjs';
export const BEAT = 60 / 112.5, BAR = 4 * BEAT;
/** Seconds at bar, beat (from 1) and sixteenths. */
export const at = (bar, beat = 1, six = 0) => (raw(bar) - 1) * BAR + (beat - 1) * BEAT + (six * BEAT) / 4;
const F = (n) => mtof(typeof n === 'string' ? note(n) : n);

export function score(seconds) {
  reseed(40400);
  const B = () => new Bus(seconds), bus = { drum: B(), kick: B(), bass: B(), pad: B(), keys: B(), pluck: B(), lead: B(), voice: B(), air: B() }, kicks = [];
  // — the band —
  const kick = (t, v = 1, deep = 0) => { kicks.push([t, v]); const b = bus.kick, i0 = Math.round(t * SR); let ph = 0; const f0 = 48.5, dec = 0.17 + deep * 0.12; for (let i = 0; i < 0.75 * SR && i0 + i < b.n; i++) { const tt = i / SR, f = f0 * (1 + 0.9 * Math.exp(-tt / 0.045) + 5.5 * Math.exp(-tt / 0.0075)); ph += (Math.PI * 2 * f) / SR; let x = Math.sin(ph) * Math.exp(-tt / dec) * Math.min(1, i / 28); x = Math.tanh(x * 1.7) * 0.66 * v; b.L[i0 + i] += x; b.R[i0 + i] += x; } noise(b, { t, d: 0.012, v: 0.2 * v, lo: 1800, hi: 7000, a: 0.0005, dec: 0.004, wide: 0.1 }); };
  const snare = (t, v = 1) => { modes(bus.drum, { t, f: 188, v: 0.34 * v, glide: 0.5, glideT: 0.012, parts: [[1, 1, 0.055], [1.78, 0.6, 0.035], [2.9, 0.25, 0.02]], width: 0.05 }); noise(bus.drum, { t, d: 0.2, v: 0.3 * v, lo: 900, hi: 9500, a: 0.001, dec: 0.075, wide: 0.5 }); noise(bus.drum, { t: t + 0.004, d: 0.3, v: 0.11 * v, lo: 2200, hi: 12000, a: 0.002, dec: 0.13, wide: 1 }); };
  const clap = (t, v = 1) => { for (const [o, g] of [[0, 0.7], [0.011, 0.8], [0.021, 0.62], [0.031, 1]]) noise(bus.drum, { t: t + o + rr(-0.001, 0.001), d: 0.03, v: 0.3 * v * g, lo: 850, hi: 5200, a: 0.0008, dec: o > 0.03 ? 0.09 : 0.007, pan: rr(-0.3, 0.3), wide: 0.8 }); };
  const snap = (t, v = 1, pan = 0) => { modes(bus.drum, { t, f: 1720, v: 0.2 * v, pan, parts: [[1, 1, 0.011], [1.52, 0.7, 0.008], [2.45, 0.4, 0.005]] }); noise(bus.drum, { t, d: 0.06, v: 0.2 * v, lo: 1500, hi: 6500, a: 0.0006, dec: 0.018, pan }); };
  const hat = (t, v = 1, open = 0, pan = 0.18) => { const b = bus.drum; noise(b, { t: t + rr(-0.0025, 0.0025), d: open ? 0.24 : 0.05, v: 0.12 * v, lo: 7200, hi: 15500, a: 0.0008, dec: open ? 0.13 : 0.02 + rnd() * 0.008, pan, wide: 0.5 }); modes(b, { t, f: 5230, v: 0.012 * v, pan, parts: [[1, 1, open ? 0.12 : 0.015], [1.34, 0.9, open ? 0.1 : 0.013], [1.81, 0.8, open ? 0.08 : 0.01]] }); };
  const shake = (t, v = 1, pan = -0.32) => noise(bus.drum, { t: t + rr(-0.004, 0.004), d: 0.07, v: 0.075 * v, lo: 4200, hi: 11500, a: 0.018, dec: 0.024, pan, wide: 0.4 });
  const tom = (t, n, v = 1, pan = 0) => { modes(bus.drum, { t, f: F(n), v: 0.62 * v, pan, glide: 0.42, glideT: 0.03, parts: [[1, 1, 0.24], [1.5, 0.26, 0.1], [2.2, 0.12, 0.05]], width: 0.1 }); noise(bus.drum, { t, d: 0.06, v: 0.09 * v, lo: 300, hi: 2600, a: 0.001, dec: 0.022, pan }); };
  const crash = (t, v = 1, long = 1.5) => { noise(bus.air, { t, d: long * 2.2, v: 0.2 * v, lo: 2400, hi: 15000, hi1: 6500, a: 0.002, dec: long * 0.5, wide: 1 }); modes(bus.air, { t, f: 2417, v: 0.012 * v, width: 0.9, parts: [1, 1.21, 1.47, 1.73, 2.09, 2.53, 3.11, 3.67].map((r) => [r, 1, long * rr(0.3, 0.8)]) }); };
  const swell = (t0, t1, v = 1, hi = 9000) => noise(bus.air, { t: t0, d: t1 - t0, v: 0.26 * v, lo: 240, hi: 700, lo1: 1600, hi1: hi, env: (u) => u ** 2.6 * (u > 0.995 ? 0 : 1), r: 0.004, wide: 1, curve: 1.4 });
  const sub = (n, t, d, v = 1, o = {}) => voice(bus.bass, { t, d, f: F(n), v: 0.62 * v, wave: 'sine', a: 0.008, dec: 0.5, s: 0.85, r: 0.06, drive: 0.5, cut: 900, ...o });
  const growl = (n, t, d, v = 1, o = {}) => { sub(n, t, d, v * 0.9); voice(bus.bass, { t, d, f: F(n) * 2, v: 0.3 * v, wave: 'saw', uni: 3, det: 9, wide: 0.5, a: 0.004, dec: 0.16, s: 0.45, r: 0.05, cut: 420, cenv: 3.2, cdec: 0.12, q: 1.5, drive: 1.6, ...o }); };
  const round = (n, t, d, v = 1) => { sub(n, t, d, v); voice(bus.bass, { t, d, f: F(n) * 2, v: 0.24 * v, wave: 'tri', a: 0.004, dec: 0.2, s: 0.4, r: 0.06, cut: 700, cenv: 2, cdec: 0.09, q: 1.1, drive: 0.8 }); };
  const pad = (ns, t, d, v = 1, o = {}) => ns.forEach((n, i) => voice(bus.pad, { t: t + i * 0.006, d, f: F(n), v: 0.105 * v, wave: 'saw', uni: 6, det: 13, wide: 0.95, a: 0.35, dec: 1.2, s: 0.85, r: 0.5, cut: 1500, q: 0.8, vib: 0.0015, ...o }));
  const strings = (ns, t, d, v = 1, o = {}) => ns.forEach((n, i) => voice(bus.pad, { t: t + rnd() * 0.02, d, f: F(n), v: 0.12 * v, wave: 'reed', uni: 5, det: 10, wide: 0.9, a: 0.28, dec: 1, s: 0.9, r: 0.42, cut: 3000, q: 0.7, vib: 0.0042, vibf: 5.4 + i * 0.13, noise: 0.012, pan: ns.length < 2 ? 0 : (i / (ns.length - 1) - 0.5) * 0.6, ...o }));
  const stab = (ns, t, d, v = 1, o = {}) => ns.forEach((n) => voice(bus.pluck, { t: t + rnd() * 0.004, d, f: F(n), v: 0.13 * v, wave: 'saw', uni: 5, det: 15, wide: 0.9, a: 0.003, dec: 0.16, s: 0.25, r: 0.12, cut: 1100, cenv: 4.4, cdec: 0.14, q: 0.9, ...o }));
  const pl = (n, t, v = 1, pan = 0, o = {}) => voice(bus.pluck, { t: t + rr(-0.003, 0.003), d: 0.09, f: F(n), v: 0.27 * v * rr(0.88, 1.08), wave: 'pulse', uni: 2, det: 7, wide: 0.5, a: 0.002, dec: 0.13, s: 0, r: 0.14, cut: 1500, cenv: 3.6, cdec: 0.07, q: 1.2, pan, ...o });
  const marimba = (n, t, v = 1, pan = 0) => modes(bus.pluck, { t: t + rr(-0.002, 0.002), f: F(n), v: 0.27 * v * rr(0.9, 1.06), pan, parts: [[1, 1, 0.3], [3.93, 0.32, 0.07], [9.2, 0.12, 0.025]], width: 0.12 });
  const glass = (n, t, v = 1, pan = 0, long = 1) => modes(bus.pluck, { t, f: F(n), v: 0.17 * v, pan, a: 0.0015, parts: [[1, 1, 1.1 * long], [2.01, 0.3, 0.7 * long], [2.76, 0.32, 0.42 * long], [5.4, 0.16, 0.18 * long], [8.9, 0.06, 0.07]], width: 0.4 });
  const key = (n, t, v = 0.6, d = 4, o = {}) => piano(bus.keys, { t: t + rr(-0.004, 0.004), f: F(n), v: 0.5 * v, d, ...o });
  const lead = (n, t, d, v = 1, o = {}) => { voice(bus.lead, { t, d, f: F(n), v: 0.23 * v, wave: 'saw', uni: 5, det: 11, wide: 0.7, a: 0.012, dec: 0.5, s: 0.75, r: 0.18, cut: 3600, cenv: 0.7, cdec: 0.25, q: 0.9, vib: 0.005, ...o }); voice(bus.lead, { t, d, f: F(n) * 2, v: 0.06 * v, wave: 'tri', a: 0.02, s: 0.8, r: 0.2, vib: 0.005, cut: 9000 }); };
  const oo = (ns, t, d, v = 1, vowel = 'ah', o = {}) => ns.forEach((n, i) => choir(bus.voice, { t, d, f: F(n), v: 0.17 * v, vowel, pan: ns.length < 2 ? 0 : (i / (ns.length - 1) - 0.5) * 0.7, ...o }));

  // — harmony —
  const CH = { // bass, then a voicing that moves as little as it can
    G: ['G1', 'D4', 'F#4', 'A4', 'B4'], DF: ['F#1', 'D4', 'E4', 'A4', 'D5'], Em: ['E1', 'D4', 'G4', 'B4', 'F#4'], Asus: ['A1', 'D4', 'E4', 'A4', 'B4'], A: ['A1', 'C#4', 'E4', 'A4', 'B4'], Bm: ['B1', 'D4', 'F#4', 'A4', 'C#5'], Fm: ['F#1', 'C#4', 'E4', 'A4', 'C#5'], D: ['D2', 'D4', 'F#4', 'A4', 'E5'], AC: ['C#2', 'C#4', 'E4', 'A4', 'E5'], Fsus: ['F#1', 'B3', 'C#4', 'F#4', 'A4'], F7: ['F#1', 'A#3', 'C#4', 'E4', 'F#4'], Gm: ['G1', 'D4', 'F4', 'A#3', 'A4'],
  };
  const root = (c) => CH[c][0], up = (c) => CH[c].slice(1);
  const VERSE = ['G', 'DF', 'Em', 'Asus', 'Bm', 'Fm', 'G', 'Asus'];
  // The theme, eight bars: [bar, beat, sixteenth, note, beats]
  const THEME = [[0, 1, 0, 'D5', 1.5], [0, 2, 2, 'A5', 2.5], [1, 1, 0, 'G5', 2], [1, 3, 0, 'F#5', 2], [2, 1, 0, 'E5', 1.5], [2, 2, 2, 'B5', 2.5], [3, 1, 0, 'D5', 2], [3, 3, 0, 'C#5', 2], [4, 1, 0, 'F#5', 1.5], [4, 2, 2, 'C#6', 2.5], [5, 1, 0, 'B5', 2], [5, 3, 0, 'A5', 2], [6, 1, 0, 'D5', 1.5], [6, 2, 2, 'A5', 1.5], [6, 4, 0, 'B5', 1], [7, 1, 0, 'A5', 1], [7, 2, 0, 'G5', 1], [7, 3, 0, 'F#5', 1], [7, 4, 0, 'E5', 1]];
  const theme = (bar, play, from = 0, to = 8, oct = 0) => { for (const [b, bt, sx, n, len] of THEME) if (b >= from && b < to) play(note(n) + oct * 12, at(bar + b - from, bt, sx), len * BEAT); };
  /** The bars of a section: chord, number in the section, bar. `more` holds the chords of bars put in after one. */
  const bars = (first, list, more = {}) => list.flatMap((c, k) => [[c, k, first + k], ...(more[first + k] ?? []).map((c2, j) => [c2, k, X(first + k, j + 1)])]);
  /** Bars that lie side by side now, whatever they were called: chord, number, bar. */
  const run = (first, list) => list.map((c, k) => [c, k, 1000 + raw(first) + k]);
  const swing = 0.012; const S16 = (bar, i) => at(bar) + (i * BEAT) / 4 + (i % 2 ? swing : 0);
  // drum patterns, one bar each: digits are strength
  const PAT = (bar, p, f) => { const s = p.replace(/\s/g, ''); for (let i = 0; i < s.length; i++) if (s[i] !== '.') f(S16(bar, i * (16 / s.length)), s[i] === 'x' ? 1 : +s[i] / 9, i); };

  // 1-3  What this is. The theme says it, with the lights on.
  kick(at(1), 0.8, 1); crash(at(1), 0.35, 3); sub('G1', at(1), BAR * 0.96, 0.6, { a: 0.02, r: 0.3 }); sub('F#1', at(2), BAR * 0.96, 0.6, { a: 0.05, r: 0.3 }); sub('E1', at(3), BAR * 0.48, 0.6, { a: 0.05, r: 0.2 }); sub('A1', at(3, 3), BAR * 0.48, 0.6, { a: 0.05, r: 0.2 });
  for (const [c, b, q, n] of [['G', 1, 1, 4], ['DF', 2, 1, 4], ['Em', 3, 1, 2], ['Asus', 3, 3, 2]]) { const A = up(c).map(note).sort((x, y) => x - y); pad(A, at(b, q), n * BEAT, 0.62, { a: 0.06, cut: 1700, r: 0.5 }); strings(A.slice(0, 3), at(b, q), n * BEAT, 0.5, { a: 0.2, r: 0.6, cut: 2200 }); oo(A.slice(1, 3), at(b, q), n * BEAT, 0.42, 'ah', { a: 0.3, r: 0.6 }); key(note(root(c)) + 12, at(b, q), 0.55, 5, { soft: 0.6 }); }
  theme(1, (n, t, d) => { key(n, t, 0.74, d + 2, { soft: 0.4 }); glass(n, t, 0.3, 0.3, 1.4); }, 0, 2); for (const [n, q, x] of [['E5', 1, 0], ['B5', 2, 0], ['D5', 3, 0], ['C#5', 4, 0]]) key(n, at(3, q, x), 0.7, 3, { soft: 0.4 });
  for (let i = 0; i < 8; i++) shake(at(3) + (i * BEAT) / 2, 0.4 + i * 0.07); swell(at(3), at(5) - 0.02, 0.7);
  // 5-10  What it does: light on its feet, a thing every other beat; then the first click.
  crash(at(5), 0.5); ['Bm', 'Fm', 'G', 'Asus', 'Bm', 'G'].forEach((c, k) => { const b = 5 + k, ns = up(c), A = ns.map(note).sort((x, y) => x - y), low = k > 3 ? 0.7 : 1; pad(ns, at(b), BAR, 0.55 * low, { a: 0.05, cut: 1300 }); strings(A.slice(0, 3), at(b), BAR, 0.4 * low, { a: 0.1, cut: 2000 });
    for (let i = 0; i < 16; i++) { if ('x.xx.xx.x.xx.xx.'[i] === 'x') pl(A[(i * 3 + k) % 4] + 12, S16(b, i), (i % 4 ? 0.42 : 0.62) * low, Math.sin(i * 1.9) * 0.6, { cut: 1300 + k * 120 }); shake(S16(b, i), (i % 4 === 2 ? 0.9 : 0.45) * low); }
    for (const [i, l, v, o] of [[0, 1.5, 1, 0], [3, 1, 0.7, 0], [6, 1, 0.75, 12], [8, 1.5, 0.9, 0], [11, 1, 0.65, 0], [14, 1.2, 0.75, 7]]) round(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v * 0.85 * low);
    PAT(b, k < 4 ? '9... ..6. 8... ....' : '8... .... .... ....', (t, v) => kick(t, v * 0.9)); PAT(b, '.... 7... .... 7...', (t, v) => { snap(t, v * low); if (k < 4) clap(t, v * 0.5); }); PAT(b, '..6. ..6. ..6. ..6.', (t, v) => hat(t, v * 0.7 * low)); });
  theme(5, (n, t, d) => { marimba(n, t, 0.85, 0.2); key(n, t, 0.45, d + 1, { soft: 0.4 }); }, 4, 8); swell(at(8), at(9) - 0.02, 0.4);

  // 11-13  Press … hold …
  key('D3', at(11), 0.5, 5, { soft: 0.85 }); key('A3', at(11, 2), 0.36, 5, { soft: 0.85 }); key('F#4', at(11, 3), 0.42, 5, { soft: 0.85 }); key('E4', at(11, 4), 0.36, 4, { soft: 0.85 });
  pad(['D3', 'A3', 'E4'], at(11), BAR, 0.42, { a: 1, cut: 800 });
  key('D4', at(12), 0.72, 5, { soft: 0.65 }); key('A4', at(12, 2, 2), 0.7, 5, { soft: 0.6 }); glass('D6', at(12), 0.6, -0.4, 1.6); glass('A6', at(12, 2, 2), 0.6, 0.4, 1.6);
  voice(bus.bass, { t: at(12), d: 2 * BAR - 0.12, f: F('A1'), v: 0.5, wave: 'sine', a: 1.2, s: 1, r: 0.05, cut: 600, drive: 0.8, trem: 0.2 });
  strings(['D3', 'E3', 'A3', 'D4'], at(12), 2 * BAR - 0.1, 0.7, { a: 1.5, r: 0.04, sweep: (t, u) => 350 + 5200 * u * u }); strings(['G4', 'A4', 'D5'], at(13), BAR - 0.1, 0.66, { a: 1.4, r: 0.04, sweep: (t, u) => 500 + 7000 * u * u });
  pad(['A3', 'D4', 'G4'], at(12), 2 * BAR - 0.1, 0.55, { a: 2, r: 0.04, sweep: (t, u) => 300 + 5600 * u ** 3 }); oo(['G4', 'A4', 'D5'], at(13), BAR - 0.1, 0.8, 'ah', { a: 1.4, r: 0.05 });
  for (let i = 0; i < 32; i++) { const n = ['D5', 'G5', 'A5', 'D6', 'A5', 'G5'][i % 6]; pl(n, S16(12, i), 0.1 + (i / 32) * 0.42, Math.sin(i * 2.4) * 0.7, { cut: 500 + i * 95 }); }
  PAT(12, '6... .... 6... ....', (t, v) => kick(t, v)); PAT(13, '7... 7... 7.7. ....', (t, v) => kick(t, v)); for (let i = 0; i < 12; i++) snare(at(13, 2) + (i * BEAT) / 4, 0.12 + i * 0.03);
  swell(at(12, 3), at(14) - 0.09, 1.15, 12000);

  // 14-18  … let go. The theme, whole.
  const full = (bar, c, o = {}) => { // one bar of the big band
    const e = o.e ?? 1, ns = up(c); pad(ns, at(bar), BAR, 0.95 * e, { a: 0.02, cut: 2600, r: 0.25 }); pad([note(ns[0]) - 12, note(ns[2]) - 12], at(bar), BAR, 0.7 * e, { a: 0.03, cut: 1200 });
    PAT(bar, '9..7 ..8. .7.. 8...', (t, v) => stab(ns.map((n) => note(n) + 12), t, 0.12, v * 0.85 * e));
    for (const [i, l, v] of [[0, 2.6, 1], [3, 1.6, 0.8], [6, 1.7, 0.9], [10, 1.6, 0.85], [12, 1.6, 0.9], [14, 1.6, 0.8]]) (o.dirty ? growl : round)(note(root(c)) + (i === 14 ? 12 : 0), S16(bar, i), (l * BEAT) / 4, v * 0.92);
    PAT(bar, '9... 9... 9... 9...', (t, v) => kick(t, v)); PAT(bar, '.... 9... .... 9...', (t, v) => { clap(t, v); snare(t, v * 0.55); });
    PAT(bar, '..8. ..8. ..8. ..8.', (t, v) => hat(t, v, 1)); PAT(bar, '6353 6354 6353 6365', (t, v) => hat(t, v * 0.6)); PAT(bar, '5372 5372 5372 5374', (t, v) => shake(t, v));
  };
  crash(at(14), 1.1, 2.4); kick(at(14), 1, 1); sub('G1', at(14), BAR * 0.9, 0.35);
  ['G', 'DF', 'Asus'].forEach((c, i) => full(14 + i, c, { e: i < 2 ? 1 : 0.92 })); { const sing = (n, t, d) => { lead(n, t, d * 0.94, 1); key(n, t, 0.5, d + 1, { soft: 0.3 }); }; theme(14, sing, 0, 2); theme(16, sing, 3, 4); }
  oo(['A4', 'B4', 'D5'], at(14), BAR, 0.65); oo(['A4', 'D5', 'E5'], at(15), BAR, 0.65); oo(['A4', 'D5', 'E5'], at(16), BAR, 0.75);
  for (const [i, n] of ['A5', 'E5', 'C#5', 'A4'].entries()) glass(n, at(16, 4, i), 0.6, 0.5 - i * 0.3); tom(at(16, 4), 'A2', 0.7, -0.4); tom(at(16, 4, 1), 'A2', 0.5, -0.2); tom(at(16, 4, 2), 'E2', 0.7, 0.2); tom(at(16, 4, 3), 'D2', 0.8, 0.4);

  // 19-26  Precise: tight and dry, everything short. 27-30 Several: the same, with company.
  bars(19, ['Bm', 'Em', 'G', 'Asus', 'Bm', 'Em', 'G', 'A', 'Bm', 'G', 'Em', 'Asus'], { 19: ['Bm'], 22: ['A'], 30: ['Bm', 'Asus'] }).filter(([, , b]) => b !== 26).forEach(([c, k, b]) => { const ns = up(c), more = k >= 8;
    for (const [i, l, v, o] of [[0, 1.5, 1, 0], [3, 1, 0.75, 0], [6, 1, 0.8, 12], [8, 1.5, 0.9, 0], [11, 1, 0.7, 0], [13, 1, 0.75, 7], [14, 1.2, 0.8, 12]]) round(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v * 0.95);
    PAT(b, k % 4 === 3 ? '9... ..7. .... 7.6.' : '9... .... ..8. ....', (t, v) => kick(t, v * 0.95)); PAT(b, '.... 9... .... 9...', (t, v) => { snap(t, v, -0.12); snap(t + 0.011, v * 0.5, 0.2); if (more || k > 3) clap(t, v * 0.5); }); PAT(b, '7.4. 7.45 7.4. 7.64', (t, v) => hat(t, v * 0.72)); if (k > 1) PAT(b, '.3.6 .3.6 .3.6 .4.7', (t, v) => shake(t, v));
    const A = ns.map(note).sort((a, b) => a - b); PAT(b, '9.5. .7.. 8..5 .6..', (t, v, i) => pl(A[(i * 5 + k) % 4] + 12, t, v * 0.72, i % 3 ? 0.35 : -0.35)); PAT(b, '..6. .... ..7. ....', (t, v) => stab(ns, t, 0.06, v * 0.7, { dec: 0.07, s: 0, cut: 900 }));
    if (k > 3) pad(ns, at(b), BAR, 0.38, { a: 0.1, cut: 900 });
    if (more) { [0, 1, 2, 3].forEach((q) => { marimba(A[q] + 12, at(b, 1 + q), 0.8, -0.5 + q * 0.33); marimba(A[(q + 2) % 4] + 12, at(b, 1 + q, 2), 0.55, 0.5 - q * 0.33); }); } });
  glass('F#6', at(23), 0.5, 0.5); glass('D6', at(25), 0.5, -0.5); for (const [i, b] of [[0, 27.5], [1, 28.0], [2, 28.5]]) { const t = at(b); marimba(['F#5', 'A5', 'D6'][i], t, 1.1, i * 0.5 - 0.5); glass(['F#6', 'A6', 'D7'][i], t, 0.5, i * 0.5 - 0.5); }
  strings(['D4', 'G4', 'B4'], at(29), BAR, 0.5, { a: 0.7 }); strings(['D4', 'E4', 'A4', 'D5'], at(30), BAR, 0.62, { a: 0.5, r: 0.7 }); swell(at(30), at(31) - 0.02, 0.8); for (let i = 0; i < 4; i++) tom(at(30, 3, i * 2), ['A2', 'E2', 'D2', 'A1'][i], 0.6 + i * 0.1, 0.4 - i * 0.25);

  // 31-40  The whole page: half the pace, twice the width; the bass walks all the way down.
  const DOWN = [['D', 'D2'], ['D', 'D2'], ['AC', 'C#2'], ['Bm', 'B1'], ['Fm', 'A1'], ['G', 'G1'], ['DF', 'F#1'], ['Em', 'E1'], ['Asus', 'A1'], ['D', 'D1']];
  crash(at(31), 0.8, 3); bars(31, DOWN, { 32: [['G', 'D2'], ['Asus', 'D2']], 40: [['G', 'G1'], ['Asus', 'A1']] }).forEach(([[c, r], k, b]) => { const ns = up(c), g = k < 2 ? 0.75 : k === 9 ? 0.85 : 1;
    sub(r, at(b), BAR * 0.97, 0.78 * g, { a: 0.04, r: 0.2 }); voice(bus.bass, { t: at(b), d: BAR * 0.95, f: F(r) * 2, v: 0.17 * g, wave: 'saw', uni: 4, det: 10, wide: 0.6, a: 0.08, s: 0.8, r: 0.3, cut: 340, q: 0.8, drive: 0.6 });
    pad(ns, at(b), BAR, 0.85 * g, { a: 0.25, cut: 1500 + k * 60, r: 0.7 }); strings(ns.map((n) => note(n) - (k > 5 ? 12 : 0)), at(b), BAR, 0.75 * g, { a: 0.3, r: 0.6, cut: 2600 }); oo(ns.slice(1), at(b), BAR * 0.98, 0.95 * g, k % 2 ? 'oh' : 'ah', { a: 0.45, r: 0.8 });
    kick(at(b), 0.95, 1); if (k > 1 && k < 9) { kick(at(b, 2, 2), 0.55, 1); tom(at(b, 4), 'D2', 0.5, -0.4); tom(at(b, 4, 2), 'A2', 0.4, 0.4); } if (k > 1 && k < 9) { snare(at(b, 3), 0.62); clap(at(b, 3), 0.6); }
    if (k > 0) { const A = ns.map(note).sort((x, y) => x - y); for (let i = 0; i < 16; i += k < 2 ? 4 : 2) { const oc = 24 - Math.floor((k / 9) * 2) * 12; glass(A[(i / 2 + k) % 4] + oc, S16(b, i), (i % 8 ? 0.35 : 0.55), Math.sin(i + k) * 0.8, 1.2); } if (k > 2 && k < 9) PAT(b, '4.2. 4.2. 4.2. 4.24', (t, v) => hat(t, v * 0.7)); } });
  for (const [b, n, l] of [[33, 'E5', 1.5], [33.375, 'A5', 2.5], [34, 'F#5', 1.5], [34.375, 'B5', 2.5], [35, 'C#6', 2], [35.5, 'A5', 2], [36, 'B5', 1.5], [36.375, 'D6', 2.5], [37, 'A5', 2], [37.5, 'F#5', 2], [38, 'G5', 1.5], [38.375, 'B5', 2.5]]) { strings([n], at(b), l * BEAT * 1.02, 1.15, { a: 0.09, cut: 4200, r: 0.3 }); key(note(n) - 12, at(b), 0.5, l * BEAT + 2, { soft: 0.5 }); }
  strings(['A5'], at(39), 2 * BEAT, 1, { a: 0.1 }); strings(['G5'], at(39, 3), 2 * BEAT, 1, { a: 0.1 }); strings(['F#5'], at(40), BAR * 1.05, 1, { a: 0.1, r: 1 }); crash(at(33), 0.6, 2.5); crash(at(40), 0.5, 3);

  // 41-46  Past the edge: the groove comes back sideways.
  bars(41, ['Bm', 'G', 'D', 'Em', 'G', 'Asus'], { 42: ['A'], 44: ['Bm', 'G', 'A'], 46: ['Em', 'A'] }).forEach(([c, k, b]) => { const ns = up(c), A = ns.map(note).sort((x, y) => x - y); PAT(b, '9... 9... 9... 9...', (t, v) => kick(t, v * 0.95)); PAT(b, '.... 8... .... 8...', (t, v) => { clap(t, v * 0.9); snap(t, v * 0.6); }); PAT(b, '..8. ..8. ..8. ..86', (t, v) => hat(t, v * 0.9, 1)); PAT(b, '5353 5353 5353 5364', (t, v) => shake(t, v));
    for (const [i, l, v, o] of [[0, 1.6, 1, 0], [2, 1, 0.6, 12], [5, 1.4, 0.8, 0], [8, 1.6, 0.9, 0], [10, 1, 0.6, 12], [13, 1.4, 0.8, 7]]) growl(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v * 0.82); pad(ns, at(b), BAR, 0.7, { a: 0.03, cut: 1700 });
    for (let i = 0; i < 16; i++) if ('x.xx.x.xx.xx.x.x'[i] === 'x') pl(A[(i * 3 + k) % 4] + 12, S16(b, i), i % 4 ? 0.55 : 0.8, k < 3 ? -0.8 + (i / 15) * 1.6 : 0.8 - (i / 15) * 1.6, { cut: 1300 + k * 160 }); });
  for (const [b, n, l] of [[41, 'F#5', 1.5], [41.375, 'A5', 2.5], [42, 'B5', 3], [42.75, 'A5', 1], [X(42), 'A5', 3], [X(42) + 0.75, 'G5', 1], [X(44), 'F#5', 1.5], [X(44) + 0.375, 'D6', 2.5], [43, 'F#5', 3], [44, 'E5', 1.5], [44.375, 'B5', 2.5], [45, 'A5', 2], [45.5, 'G5', 2], [46, 'E5', 3]]) lead(n, at(b), l * BEAT * 0.9, 0.62, { cut: 2600 }); crash(at(41), 0.7); tom(at(46, 4), 'A2', 0.6, -0.3); tom(at(46, 4, 2), 'E2', 0.7, 0.3);

  // 47-54  The words: small hammers, like keys.
  bars(47, ['Em', 'A', 'D', 'Bm', 'Em', 'A', 'DF', 'G']).forEach(([c, k, b]) => { const ns = up(c), A = ns.map(note).sort((x, y) => x - y), seq = [0, 2, 1, 3, 2, 0, 3, 1];
    for (let i = 0; i < 16; i++) { const v = [0.9, 0.3, 0.55, 0.4, 0.7, 0.3, 0.6, 0.45][i % 8]; marimba(A[seq[(i + k * 3) % 8]] + 12, S16(b, i), v * 0.82, Math.sin(i * 1.3 + k) * 0.55); if (i % 4 === 2) pl(A[seq[i % 8]] + 24, S16(b, i), 0.3, 0.4, { cut: 2000 }); }
    round(root(c), at(b), BEAT * 1.3, 0.85); round(root(c), at(b, 2, 2), BEAT * 0.4, 0.6); round(note(root(c)) + 7, at(b, 3, 2), BEAT * 0.5, 0.65); round(note(root(c)) + 12, at(b, 4, 2), BEAT * 0.3, 0.55);
    PAT(b, k < 2 ? '8... .... .... ....' : '8... ..5. .7.. ....', (t, v) => kick(t, v * 0.9)); PAT(b, '.... 8... .... 8...', (t, v) => snap(t, v, 0.1)); PAT(b, '4.6. 4.6. 4.6. 4.65', (t, v) => shake(t, v)); pad(ns, at(b), BAR, 0.44, { a: 0.3, cut: 950 }); if (k > 3) strings(ns.slice(0, 3), at(b), BAR, 0.38, { a: 0.4 }); });
  for (const [b, n, l] of [[49, 'A4', 1], [49.25, 'D5', 1], [49.5, 'F#5', 2], [50, 'E5', 1.5], [50.375, 'D5', 2.5], [53, 'A5', 2], [53.5, 'G5', 2], [54, 'F#5', 2], [54.5, 'E5', 1]]) key(n, at(b), 0.6, l * BEAT + 1.5, { soft: 0.45 });
  swell(at(54), at(55) - 0.02, 0.6, 5000);

  // 55-68  The clipboard: deep, round, wet.
  const CL = 1000 + raw(55); run(55, ['Bm', 'Bm', 'G', 'G', 'Em', 'Em', 'A', 'D', 'D', 'A', 'A', 'Bm', 'Bm', 'G', 'G', 'DF', 'G', 'Asus']).forEach(([c, k, b]) => { const ns = up(c), A = ns.map(note).sort((x, y) => x - y), deep = k > 1;
    if (deep) { PAT(b, '9... 9... 9... 9...', (t, v) => kick(t, v * 0.95, 0.5)); PAT(b, '.... 7... .... 7...', (t, v) => { clap(t, v * 0.75); snap(t, v * 0.5, 0.2); }); PAT(b, '..7. ..7. ..7. ..7.', (t, v) => hat(t, v * 0.8, 1)); PAT(b, '3.52 3.52 3.52 3.54', (t, v) => shake(t, v)); } else kick(at(b), 0.8, 1);
    for (const [i, l, v, o] of deep ? [[2, 1.6, 0.9, 0], [6, 1.6, 0.85, 0], [9, 1, 0.6, 12], [10, 1.6, 0.9, 0], [14, 1.6, 0.85, k % 2 ? 7 : 0]] : [[0, 14, 0.8, 0]]) round(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v);
    pad(ns, at(b), BAR, 0.72, { a: 0.12, cut: 1000 + 260 * Math.sin((k / 18) * Math.PI) }); PAT(b, k % 2 ? '..7. .5.. 7... .5..' : '9..6 ..7. ...6 ..5.', (t, v, i) => { for (const q of [0, 1, 2]) glass(A[(q + (i > 7 ? 1 : 0)) % 4] + 12, t, v * 0.42, q * 0.4 - 0.4, 0.55); });
    PAT(b, '.4.. 5.3. .4.. 6..3', (t, v, i) => modes(bus.pluck, { t, f: F(A[(i + k) % 4] + 12), v: 0.13 * v * 2, glide: -0.35, glideT: 0.02, parts: [[1, 1, 0.09]], pan: Math.sin(i * 2.1 + k) * 0.8 })); });
  theme(CL + 7, (n, t, d) => lead(n - 12, t, d * 0.92, 0.68, { wave: 'organ', cut: 2200, bend: -0.6, bendt: 0.04, det: 6 }), 0, 8); oo(['F#4', 'A4', 'D5'], at(CL + 11), 4 * BAR, 0.42, 'oo', { a: 1.5 }); crash(at(CL + 2), 0.5); crash(at(CL + 7), 0.6); crash(at(CL + 11), 0.4); swell(at(CL + 6), at(CL + 7) - 0.02, 0.7);
  oo(['D4', 'E4', 'A4'], at(CL + 17), BAR, 0.6, 'oo', { r: 1.4 });

  // 69-78  Yours. A piano, and the room it stands in.
  const YOURS = ['G', 'DF', 'Em', 'Asus', 'Bm', 'Fm', 'G', 'Asus', 'Bm', 'G', 'D', 'D'];
  run(69, YOURS).forEach(([c, k, b]) => { const ns = up(c).map(note).sort((x, y) => x - y); key(note(root(c)) + 12, at(b), 0.52, 5, { soft: 0.8 }); if (k < 11) { key(ns[0] - (k % 2 ? 0 : 12), at(b, 2), 0.32, 4, { soft: 0.9 }); key(ns[1], at(b, 3), 0.36, 4, { soft: 0.9 }); key(ns[2] - 12, at(b, 4), 0.3, 4, { soft: 0.9 }); }
    sub(root(c), at(b), BAR * 0.96, 0.42, { a: 0.3, r: 0.4 }); strings(ns.slice(0, 3), at(b), BAR, 0.4 + (k > 3 ? 0.12 : 0), { a: 0.7, r: 0.8, cut: 1300 }); if (k > 3) oo([ns[1], ns[2]], at(b), BAR, 0.38, 'oo', { a: 0.8, r: 0.9 }); });
  theme(1000 + raw(69), (n, t, d) => key(n, t, 0.62, d + 2.2, { soft: 0.6 }), 0, 8); key('D5', at(77), 0.55, 5, { soft: 0.7 }); key('A5', at(77, 2, 2), 0.45, 5, { soft: 0.7 }); glass('D6', at(77), 0.4, 0.4, 2);
  for (const [i, t] of [1, 2, 3, 4].map((q) => at(X(72), q)).entries()) glass(['B5', 'C#6', 'D6', 'F#6'][i], t, 0.4, i * 0.4 - 0.6, 1.4);
  PAT(75, '4... .... 4... ....', (t, v) => kick(t, v, 1)); PAT(76, '5... .... 5... 5...', (t, v) => kick(t, v, 1)); swell(at(77, 3), at(79) - 0.02, 0.95); for (let i = 0; i < 8; i++) snap(at(78, 3) + (i * BEAT) / 4, 0.25 + i * 0.07, i % 2 ? 0.3 : -0.3); strings(['A4', 'D5', 'E5'], at(78), BAR * 0.97, 0.5, { a: 1.4, r: 0.05 });

  // 79-90  The Studio: a toy box, full, on its toes.
  run(79, ['D', 'A', 'Bm', 'G', 'A', 'D', 'Bm', 'G', 'D', 'A', 'Em', 'A', 'D', 'Bm', 'G', 'DF', 'Em', 'Asus', 'G', 'Bm', 'Em', 'Bm', 'A']).forEach(([c, k, b]) => { const ns = up(c), A = ns.map(note).sort((x, y) => x - y);
    PAT(b, '9... ..8. .7.. 8...', (t, v) => kick(t, v)); PAT(b, k % 4 === 3 ? '.... 9... .... 9.67' : '.... 9... .... 9...', (t, v) => { clap(t, v); snare(t, v * 0.4); snap(t, v * 0.5, -0.3); }); PAT(b, '7.5. 7.58 7.5. 7.58', (t, v, i) => hat(t, v * 0.8, i % 8 === 7)); PAT(b, '.5.6 .5.6 .5.6 .5.7', (t, v) => shake(t, v));
    for (const [i, l, v, o] of [[0, 1.2, 1, 0], [3, 0.8, 0.7, 12], [4, 0.8, 0.7, 0], [6, 1.2, 0.9, 0], [9, 1, 0.8, 7], [11, 0.8, 0.7, 12], [12, 1.2, 0.9, 0], [15, 0.7, 0.6, 12]]) growl(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v * 0.8, { dec: 0.09, s: 0.2 });
    PAT(b, '8.6. .8.. 8.6. .7..', (t, v) => stab(ns.map((n) => note(n) + 12), t, 0.07, v * 0.72, { dec: 0.09, s: 0.05 })); for (let i = 0; i < 16; i++) if ('x..x..x.x.x..x.x'[i] === 'x') marimba(A[(i * 3 + k * 2) % 4] + 12, S16(b, i), i % 4 ? 0.6 : 0.85, Math.sin(i * 2 + k) * 0.6); pad(ns, at(b), BAR, 0.42, { a: 0.05, cut: 1500 }); });
  for (const [b, n, l] of [[79, 'F#5', .75], [79.1875, 'A5', .75], [79.375, 'D6', 1], [79.75, 'A5', .8], [X(79), 'E5', .75], [X(79) + 0.1875, 'A5', .75], [X(79) + 0.375, 'C#6', 1.5], [80, 'B5', .75], [80.1875, 'A5', .75], [80.375, 'F#5', 1.5], [81, 'G5', .75], [81.1875, 'B5', .75], [81.375, 'D6', 1], [81.75, 'B5', .8], [82, 'A5', 1], [82.375, 'E5', 1.4], [83, 'F#5', .75], [83.1875, 'A5', .75], [83.375, 'D6', 1], [83.75, 'E6', .8], [84, 'D6', .75], [84.1875, 'B5', .75], [84.375, 'A5', 1.5], ...[['G5', 'B5', 'D6'], ['F#5', 'A5', 'D6'], ['E5', 'A5', 'C#6']].flatMap((r, j) => [[X(84, j + 1), r[0], .75], [X(84, j + 1) + 0.1875, r[1], .75], [X(84, j + 1) + 0.375, r[2], 1.5]]), [85, 'G5', .75], [85.1875, 'B5', .75], [85.375, 'E6', 1.4], [86, 'C#6', .8], [86.25, 'B5', .8], [86.5, 'A5', 1.6]]) voice(bus.lead, { t: at(b), d: l * BEAT * 0.8, f: F(n), v: 0.25, wave: 'square', uni: 2, det: 6, wide: 0.4, a: 0.006, dec: 0.14, s: 0.5, r: 0.09, cut: 2600, cenv: 1, cdec: 0.08, vib: 0.006, vibin: 0.12, bend: -1.2, bendt: 0.016 });
  theme(X(87), (n, t, d) => { lead(n, t, d * 0.9, 0.85); marimba(n, t, 0.8, 0.2); }, 0, 4); crash(at(79), 0.9); crash(at(X(87)), 0.7);
  for (let i = 0; i < 6; i++) tom(at(X(90, 3), 3) + (i * BEAT) / 3, ['D3', 'A2', 'A2', 'E2', 'E2', 'D2'][i], 0.6 + i * 0.06, 0.5 - i * 0.2);

  // 91-94  Three, two, one.
  for (const [b, c, r] of [[91, 'Bm', 'B1'], [X(91), 'G', 'G1'], [X(91, 2), 'Em', 'E1']]) { growl(r, at(b), BAR * 0.9, 0.7, { cut: 240, dec: 1, s: 0.8 }); pad(up(c), at(b), BAR, 0.6, { a: 0.1, cut: 900 }); PAT(b, '9... .... .... ....', (t, v) => kick(t, v, 1)); PAT(b, '..5. ..5. ..5. ..5.', (t, v) => hat(t, v)); PAT(b, '.... 6... .... 6...', (t, v) => snap(t, v)); }
  crash(at(91), 0.6); pad(up('G'), at(92), 0.5 * BAR, 0.5, { a: 0.1, cut: 1100 });
  for (const [k, b] of [[0, at(92, 3)], [1, at(93)], [2, at(93, 3)]]) { kick(b, 1, 1); tom(b, 'A1', 0.9); strings(['A3', 'D4', 'E4', 'G4'].map((n) => note(n) + k * 2 - (k ? 0 : 0)), b, 2 * BEAT, 0.6 + k * 0.12, { a: 0.02, cut: 2000 + k * 1200, r: 0.05 }); glass(['A5', 'B5', 'C#6'][k], b, 0.9, 0, 1.5); for (let i = 0; i < 8; i++) snare(b + (i * BEAT) / 4, 0.12 + k * 0.1 + i * 0.012); }
  for (let i = 0; i < 48; i++) pl(['A4', 'D5', 'E5', 'A5'][i % 4], at(92, 3) + (i * BEAT) / 8, 0.14 + (i / 48) * 0.5, Math.sin(i) * 0.8, { cut: 600 + i * 90, d: 0.04 }); voice(bus.lead, { t: at(92, 3), d: 6 * BEAT - 0.06, f: F('A3'), v: 0.16, wave: 'saw', uni: 7, det: 22, wide: 1, a: 2.4, s: 1, r: 0.03, bend: -12, bendt: 1.7, sweep: (t, u) => 400 + 9000 * u ** 2 }); swell(at(92, 3), at(94) - 0.05, 1.3, 13000);

  // 94-102  Rolling. The second time it lets go, it is louder.
  crash(at(94), 1.2, 2.6); kick(at(94), 1, 1); ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em', 'Asus', 'A'].forEach((c, i) => { full(94 + i, c, { dirty: true, e: i < 4 ? 1.02 : 0.8 }); if (i < 4) PAT(94 + i, '.... ..7. .... .7.8', (t, v) => snare(t, v * 0.35)); });
  for (const [b, n, l] of [[94, 'F#5', 1.5], [94.375, 'B5', 2.5], [95, 'A5', 1.5], [95.375, 'B5', 1], [95.625, 'D6', 1.5], [96, 'C#6', 1], [96.25, 'A5', 1], [96.5, 'F#5', 2], [97, 'E5', 1.5], [97.375, 'A5', 2.5], [98, 'F#5', 1.5], [98.375, 'B5', 2.5], [99, 'A5', 2], [99.5, 'G5', 2], [100, 'B5', 1.5], [100.375, 'G5', 2.5], [101, 'D5', 2], [101.5, 'E5', 2], [102, 'C#5', 1.5], [102.375, 'E5', 2.4]]) { lead(n, at(b), l * BEAT * 0.92, b < 98 ? 1.05 : 0.75); if (b < 98) lead(note(n) - 12, at(b), l * BEAT * 0.92, 0.5); }
  full(X(102), 'A', { dirty: true, e: 0.75 }); oo(['F#4', 'B4', 'D5'], at(94), 2 * BAR, 0.6); oo(['F#4', 'A4', 'C#5'], at(96), 2 * BAR, 0.6); swell(at(102), at(103) - 0.02, 0.7);

  // 103-114  Kept: the theme, and somebody answering it.
  bars(103, ['G', 'DF', 'Em', 'A', 'Bm', 'Fm', 'G', 'Asus', 'Bm', 'G', 'Em', 'A'], { 107: ['G', 'A'], 110: ['Asus'], 111: ['Bm'] }).forEach(([c, k, b]) => { const ns = up(c), A = ns.map(note).sort((x, y) => x - y); PAT(b, '9... ..7. 8... ....', (t, v) => kick(t, v * 0.95)); PAT(b, '.... 8... .... 8...', (t, v) => { snare(t, v * 0.55); clap(t, v * 0.6); }); PAT(b, '5.7. 5.7. 5.7. 5.75', (t, v) => hat(t, v * 0.7)); PAT(b, '4263 4263 4263 4265', (t, v) => shake(t, v));
    for (const [i, l, v, o] of [[0, 3, 1, 0], [6, 1.4, 0.8, 0], [8, 3, 0.9, 0], [14, 1.4, 0.75, 7]]) round(note(root(c)) + o, S16(b, i), (l * BEAT) / 4, v * 0.95); pad(ns, at(b), BAR, 0.75, { a: 0.08, cut: 1700 }); strings(ns.slice(0, 3), at(b), BAR, 0.45, { a: 0.2 });
    for (let i = 0; i < 16; i += 2) glass(A[[0, 2, 1, 3, 2, 3, 1, 2][i / 2]] + 12, S16(b, i), i % 4 ? 0.3 : 0.42, Math.sin(i + k) * 0.7, 0.7); });
  theme(103, (n, t, d) => { lead(n - 12, t, d * 0.95, 0.75, { cut: 2400 }); key(n, t, 0.5, d + 1, { soft: 0.4 }); }, 0, 8);
  for (const [b, n] of [[103.625, 'D6'], [103.75, 'B5'], [104.625, 'A5'], [104.75, 'D6'], [105.625, 'G5'], [105.75, 'B5'], [106.625, 'E6'], [106.75, 'C#6'], [107.625, 'F#6'], [107.75, 'D6'], [108.625, 'E6'], [108.75, 'C#6'], [109.625, 'D6'], [109.75, 'G6'], [110.5, 'E6'], [110.75, 'D6']]) { marimba(n, at(b), 0.9, 0.5); glass(n, at(b), 0.4, 0.5); }
  for (const [b, n, l] of [[111, 'F#5', 1.5], [111.375, 'D6', 2.5], [112, 'B5', 2], [112.5, 'A5', 2], [113, 'G5', 1.5], [113.375, 'B5', 2.5], [114, 'A5', 2], [114.5, 'C#6', 2]]) lead(n, at(b), l * BEAT * 0.93, 0.72, { cut: 3000 }); crash(at(103), 0.7); crash(at(111), 0.5);

  // 115-124  All of it. The bass holds one note while everything else climbs.
  ['D', 'G', 'D', 'G', 'Bm', 'A', 'G', 'A', 'Bm', 'Asus'].forEach((c, k) => { if (k < 2) return; /* the shortcuts are gone, and their two bars with them */ const b = 115 + k, ns = up(c), A = ns.map(note).sort((x, y) => x - y), g = 0.55 + k * 0.06;
    for (let i = 0; i < 8; i++) growl(k < 8 ? 'A1' : 'A1', at(b, 1, i * 2), BEAT * 0.38, (i % 2 ? 0.62 : 0.85) * (0.75 + k * 0.03), { cut: 260 + k * 60 }); if (k < 8) PAT(b, '9... 9... 9... 9...', (t, v) => kick(t, v)); else if (k === 8) PAT(b, '9.9. 9.9. 9.9. 9.9.', (t, v) => kick(t, v * 0.9)); 
    if (k < 6) PAT(b, '.... 8... .... 8...', (t, v) => clap(t, v)); else for (let i = 0; i < 16; i++) snare(S16(b, i), (k < 8 ? (i % 2 ? 0.2 : 0.38) : 0.3 + (i / 16) * 0.3) + (k - 6) * 0.06); if (k === 9) for (let i = 0; i < 24; i++) snare(at(b) + (i * BEAT) / 8, 0.3 + i * 0.014);
    PAT(b, '6464 6464 6464 6464', (t, v) => hat(t, v * (0.5 + k * 0.05))); pad(ns.concat(note(ns[2]) + 12), at(b), BAR, g * 1.1, { a: 0.03, cut: 1100 + k * 420 }); strings(A.map((n) => n + (k > 4 ? 12 : 0)), at(b), BAR, g, { a: 0.05, cut: 2600 + k * 300 }); if (k > 3) oo(A.slice(1), at(b), BAR, g * 0.9, 'ah', { a: 0.2, r: 0.2 });
    for (let i = 0; i < 16; i++) pl(A[(i + k) % 4] + 12 + (i % 8 > 3 ? 12 : 0), S16(b, i), 0.35 + k * 0.045, Math.sin(i * 1.7) * 0.8, { cut: 1000 + k * 300 }); });
  for (const [b, n, l] of [[117, 'D5', 1.5], [117.375, 'A5', 2.5], [118, 'B5', 2], [118.5, 'A5', 2], [119, 'F#5', 1.5], [119.375, 'C#6', 2.5], [120, 'B5', 2], [120.5, 'A5', 2], [121, 'B5', 1.5], [121.375, 'D6', 2.5], [122, 'C#6', 2], [122.5, 'E6', 2], [123, 'D6', 2], [123.5, 'F#6', 2], [124, 'E6', 3.7]]) { lead(n, at(b), l * BEAT * 0.95, 0.8 + (b - 115) * 0.025); if (b >= 119) lead(note(n) - 12, at(b), l * BEAT * 0.95, 0.5); }
  crash(at(117), 0.7); crash(at(119), 0.7); crash(at(121), 0.6); crash(at(123), 0.8); swell(at(123), at(125) - 0.05, 1.35, 13000);

  // 125-136  Let go. The theme by itself; it asks once more, and falls.
  crash(at(125), 0.75, 4); kick(at(125), 0.9, 1); sub('D1', at(125), BAR * 2, 0.8, { r: 1.4, dec: 1.6, s: 0.4 }); key('D3', at(125), 0.7, 7, { soft: 0.6 }); key('A3', at(125), 0.55, 7, { soft: 0.6 }); key('F#4', at(125), 0.6, 7, { soft: 0.6 }); oo(['A3', 'D4', 'F#4', 'A4'], at(125), 1.8 * BAR, 0.7, 'ah', { a: 0.05, r: 1.6 });
  const END = [['G', 127], ['DF', 128], ['Em', 129], ['Asus', 130], ['Bm', 131]]; for (const [c, b] of END) { const A = up(c).map(note).sort((x, y) => x - y); key(note(root(c)) + 12, at(b), 0.5, 6, { soft: 0.7 }); key(A[0], at(b, 2), 0.32, 5, { soft: 0.8 }); key(A[1], at(b, 3), 0.36, 5, { soft: 0.8 }); key(A[2], at(b, 4), 0.3, 5, { soft: 0.8 }); strings(A.slice(0, 3), at(b), BAR, 0.5, { a: 0.6, r: 0.8, cut: 1700 }); sub(root(c), at(b), BAR, 0.46, { a: 0.2, r: 0.4 }); oo(A.slice(1, 3), at(b), BAR, 0.4, 'oo', { a: 0.7, r: 0.8 }); }
  theme(127, (n, t, d) => key(n, t, 0.68, d + 2.5, { soft: 0.5 }), 0, 4); key('F#5', at(131), 0.66, 4, { soft: 0.5 }); key('C#6', at(131, 2, 2), 0.7, 5, { soft: 0.5 });
  // the last hold: G over A and D, two bars long …
  strings(['A2', 'D3', 'A3', 'D4'], at(132), 2 * BAR - 0.16, 0.7, { a: 1.6, r: 0.07, sweep: (t, u) => 500 + 4200 * u * u }); strings(['G4', 'A4', 'D5', 'G5'], at(132), 2 * BAR - 0.16, 0.62, { a: 2.2, r: 0.07, sweep: (t, u) => 500 + 6000 * u * u }); oo(['G4', 'A4', 'D5'], at(132), 2 * BAR - 0.16, 0.85, 'ah', { a: 2, r: 0.08 }); sub('A1', at(132), 2 * BAR - 0.18, 0.62, { a: 1, r: 0.05, s: 1 });
  key('D4', at(132), 0.7, 6, { soft: 0.6 }); key('A4', at(132, 2, 2), 0.7, 6, { soft: 0.6 }); key('G5', at(133), 0.78, 6, { soft: 0.5 }); swell(at(133), at(134) - 0.1, 0.8, 9000);
  // … and home.
  const Z = at(134); crash(Z, 0.7, 4.5); kick(Z, 0.95, 1); sub('D1', Z, 2.2 * BAR, 0.95, { r: 2, dec: 2.2, s: 0.35 }); for (const [n, v] of [['D2', 0.8], ['A2', 0.6], ['D3', 0.6], ['F#3', 0.5], ['A3', 0.5], ['D4', 0.6], ['F#5', 0.85]]) key(n, Z, v, 9, { soft: 0.45 });
  pad(['D3', 'A3', 'D4', 'F#4', 'A4', 'E5'], Z, 1.6 * BAR, 0.95, { a: 0.03, cut: 2400, r: 2.2 }); strings(['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'], Z, 1.7 * BAR, 0.75, { a: 0.03, r: 2.4, cut: 2600 }); oo(['A3', 'D4', 'F#4', 'A4', 'D5'], Z, 1.6 * BAR, 0.85, 'ah', { a: 0.04, r: 2.4 });
  for (const [i, n] of ['D5', 'A5', 'D6', 'F#6', 'A6', 'D7'].entries()) glass(n, Z + (i * BEAT) / 2, 0.75 - i * 0.07, i % 2 ? 0.55 : -0.55, 2.6); key('D6', at(135, 3), 0.4, 6, { soft: 0.7 }); key('A5', at(135, 1), 0.36, 6, { soft: 0.7 });
  // the card stands still, and so does the tune: once more down, and home
  for (const [c, b, r] of [[['G3', 'B3', 'D4', 'F#4'], X(135), 'G1'], [['D3', 'A3', 'D4', 'F#4'], 136, 'D1']]) { pad(c, at(b), BAR * 0.98, 0.6, { a: 0.3, cut: 1500, r: 1.2 }); strings(c, at(b), BAR, 0.45, { a: 0.4, r: 1.6, cut: 1900 }); sub(r, at(b), BAR, 0.5, { a: 0.1, r: 0.8 }); key(c[3], at(b), 0.5, 6, { soft: 0.6 }); } key('A5', at(X(135), 2, 2), 0.5, 6, { soft: 0.6 }); key('F#5', at(136, 2, 2), 0.45, 7, { soft: 0.65 }); key('D5', at(136, 4), 0.4, 7, { soft: 0.7 });
  return { bus, kicks };
}

/** The desk: levels, tone, rooms, and room made for the kick. */
export function mix(bus, kicks, seconds) {
  const n = bus.bass.n, duck = new Float32Array(n); for (const [t, v] of kicks) { const i0 = Math.round(t * SR); for (let i = 0; i < 0.32 * SR && i0 + i < n; i++) { const x = i / SR, g = v * (x < 0.006 ? x / 0.006 : Math.exp(-(((x - 0.006) / 0.105) ** 1.4))); if (g > duck[i0 + i]) duck[i0 + i] = g; } }
  const pump = (b, k) => { for (let i = 0; i < n; i++) { const g = 1 - duck[i] * k; b.L[i] *= g; b.R[i] *= g; } };
  eq(bus.bass, 'hp', 30); eq(bus.bass, 'low', 60, 0.7, -2); eq(bus.bass, 'peak', 240, 0.9, -1.5); eq(bus.bass, 'peak', 900, 0.8, 5); mono(bus.bass, 180); pump(bus.bass, 0.72);
  eq(bus.kick, 'hp', 26); eq(bus.kick, 'peak', 260, 1, -3);
  eq(bus.drum, 'hp', 95);  drive(bus.drum, 1.25, 0.6);
  eq(bus.pad, 'hp', 135); eq(bus.pad, 'peak', 380, 0.8, -3); eq(bus.pad, 'high', 4500, 0.7, 4); chorus(bus.pad, { mix: 0.45 }); pump(bus.pad, 0.5);
  eq(bus.keys, 'hp', 62); eq(bus.keys, 'peak', 330, 0.9, -2); eq(bus.keys, 'high', 2600, 0.7, 4);
  eq(bus.pluck, 'hp', 190); eq(bus.pluck, 'high', 4000, 0.7, 3); eq(bus.pluck, 'peak', 700, 0.8, -3); pump(bus.pluck, 0.22);
  eq(bus.lead, 'hp', 210); eq(bus.lead, 'peak', 2900, 1.1, -1.5); eq(bus.lead, 'high', 6000, 0.7, 2); pump(bus.lead, 0.16);
  eq(bus.voice, 'hp', 200); eq(bus.voice, 'peak', 420, 0.9, -2); pump(bus.voice, 0.3); eq(bus.air, 'hp', 260); eq(bus.air, 'high', 9000, 0.7, -2);
  const LV = { kick: 0.6, bass: 0.36, drum: 2.5, pad: 1.05, keys: 1.12, pluck: 1.25, lead: 0.7, voice: 0.66, air: 1.35 };
  const out = new Bus(seconds), hall = new Bus(seconds), plate = new Bus(seconds), room = new Bus(seconds), tape = new Bus(seconds);
  for (const [k, g] of Object.entries(LV)) add(out, bus[k], g);
  for (const [k, g] of Object.entries({ pad: 0.16, keys: 0.24, pluck: 0.1, lead: 0.13, voice: 0.42, air: 0.2, drum: 0.018 })) add(hall, bus[k], g * LV[k]);
  for (const [k, g] of Object.entries({ drum: 0.1, pluck: 0.2, lead: 0.17, keys: 0.1 })) add(plate, bus[k], g * LV[k]);
  for (const [k, g] of Object.entries({ drum: 0.16, kick: 0.02, keys: 0.06, pluck: 0.06 })) add(room, bus[k], g * LV[k]);
  for (const [k, g] of Object.entries({ pluck: 0.3, lead: 0.24, keys: 0.05 })) add(tape, bus[k], g * LV[k]);
  reseed(77); const t = echo(tape, { time: BEAT * 0.75, fb: 0.42, lp: 3200, hp: 320 }); add(out, t, 0.62); add(hall, t, 0.18);
  eq(hall, 'hp', 240); eq(plate, 'hp', 320); eq(room, 'hp', 160);
  add(out, convolve(hall, space({ time: 4.2, pre: 0.034, dark: 0.7, size: 1.5, low: 0.9 })), 1.15); add(out, convolve(plate, space({ time: 1.5, pre: 0.012, dark: 0.4, size: 0.6 })), 1); add(out, convolve(room, space({ time: 0.5, pre: 0.004, dark: 0.5, size: 0.35 })), 0.9);
  eq(out, 'high', 7500, 0.7, 2); mono(out, 110);
  // a hand on the fader, chapter by chapter
  const ride = [[1, 0.4], [5, 0], [11, -1.5], [14, 0.6], [19, 1], [27, 0.4], [31, -1.6], [41, 0.6], [47, -0.6], [55, 0.4], [69, -4], [79, 0.4], [91, 0], [94, 1.6], [98, 0.4], [103, -0.4], [115, 0.4], [120, 0.8], [125, -4], [134, -1]];
  let g = 1; const k = 1 - Math.exp(-1 / (0.02 * SR)); for (let i = 0, j = 0; i < n; i++) { while (j + 1 < ride.length && i / SR >= at(ride[j + 1][0]) - 0.01) j++; g += (db(ride[j][1]) - g) * k; out.L[i] *= g; out.R[i] *= g; }
  // no side may stay the heavier one for long: over some seconds the two are brought back together
  let l = 1e-4, r = 1e-4, c = 0; const slow = 1 - Math.exp(-1 / (2.5 * SR)); const lean = new Float32Array(Math.ceil(n / 480)); for (let i = 0; i < n; i++) { l += (out.L[i] ** 2 - l) * slow; r += (out.R[i] ** 2 - r) * slow; if (i % 480 === 0) lean[i / 480] = Math.max(-2.5, Math.min(2.5, 5 * Math.log10((r + 1e-7) / (l + 1e-7)))); }
  const ahead = Math.round(1.6 * 100); for (let i = 0; i < n; i++) { const w = lean[Math.min(lean.length - 1, Math.floor(i / 480) + ahead)]; c += (w - c) * slow * 4; out.L[i] *= db(c); out.R[i] *= db(-c); }
  return out;
}
