// A small studio: wavetables, filters, halls, a mixing desk. No samples, no libraries.
import fs from 'node:fs';
export const SR = 48000, TAU = Math.PI * 2;
let seed = 1234567;
/** The same dice every time, so the same film comes out twice. */
export const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const reseed = (n) => { seed = n; };
export const rr = (a, b) => a + (b - a) * rnd();
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const N = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const note = (s) => { const [, n, o] = /^([A-G]#?)(-?\d)$/.exec(s); return N[n] + (+o + 1) * 12; };
export const db = (x) => 10 ** (x / 20);
export class Bus { constructor(sec) { this.n = Math.ceil(sec * SR); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); } }
export const bus = (sec) => new Bus(sec);
export const add = (to, from, g = 1, gR = g) => { for (let i = 0, n = Math.min(to.n, from.n); i < n; i++) { to.L[i] += from.L[i] * g; to.R[i] += from.R[i] * gR; } return to; };

// — band-limited wavetables: one table per octave, so nothing folds back —
const SIZE = 2048;
function tables(harm) {
  const out = [];
  for (let max = 1024; max >= 1; max >>= 1) {
    const t = new Float32Array(SIZE + 1);
    for (let h = 1; h <= max; h++) { const [a, ph] = harm(h); if (!a) continue; const fade = h > max * 0.7 ? 0.5 + 0.5 * Math.cos((Math.PI * (h - max * 0.7)) / (max * 0.3 + 1)) : 1; const w = (TAU * h) / SIZE; for (let i = 0; i < SIZE; i++) t[i] += a * fade * Math.sin(w * i + ph); }
    t[SIZE] = t[0]; out.push(t);
  }
  let p = 0; for (const v of out[0]) p = Math.max(p, Math.abs(v)); for (const t of out) for (let i = 0; i <= SIZE; i++) t[i] /= p; return out;
}
export const WAVES = {
  sine: tables((h) => [h === 1 ? 1 : 0, 0]),
  saw: tables((h) => [1 / h, 0]),
  square: tables((h) => [h % 2 ? 1 / h : 0, 0]),
  tri: tables((h) => [h % 2 ? (h % 4 === 1 ? 1 : -1) / (h * h) : 0, 0]),
  pulse: tables((h) => [Math.sin(Math.PI * h * 0.22) / h, 0]),
  soft: tables((h) => [1 / h ** 1.7, h * 0.4]),
  organ: tables((h) => [{ 1: 1, 2: 0.55, 3: 0.32, 4: 0.18, 6: 0.09, 8: 0.05 }[h] || 0, h]),
  reed: tables((h) => [(h % 2 ? 1 : 0.42) / h ** 1.15 * Math.exp(-(((h - 6) / 9) ** 2) * 0.4), h * h * 0.31]),
};
const table = (w, f) => w[Math.min(w.length - 1, Math.max(0, Math.ceil(Math.log2((1024 * f) / (SR * 0.45)))))];

/** Attack, decay, sustain, release: curves, not lines. Returns level at time t. */
export const adsr = (t, a, d, s, r, len) => { let v = t < a ? 1 - (1 - t / a) ** 2 : s + (1 - s) * Math.exp(-(t - a) / Math.max(1e-4, d)); if (t > len) v *= Math.exp(-(t - len) / Math.max(1e-4, r)) ; return v; };

/** One note of the big synthesiser. */
export function voice(b, o) {
  const { t, d = 1, f, v = 0.5, wave = 'saw', uni = 1, det = 0, wide = 0.8, a = 0.005, dec = 0.3, s = 0.7, r = 0.2, cut = 18000, cenv = 0, cdec = 0.3, ca = 0.002, q = 0.7, mode = 'lp', pan = 0, vib = 0, vibf = 5.2, vibin = 0.35, bend = 0, bendt = 0.05, drive = 0, sub = 0, noise = 0, track = 0.35, sweep = null, fm = 0, trem = 0 } = o;
  const w = WAVES[wave], ws = WAVES.sine[0], i0 = Math.round(t * SR), n = Math.min(b.n - i0, Math.round((d + r * 6) * SR)); if (n <= 0 || i0 < 0) return;
  const os = [...Array(uni)].map((_, k) => { const x = uni > 1 ? (k / (uni - 1)) * 2 - 1 : 0, p = pan + x * wide * (k % 2 ? 1 : -1) * (uni > 1 ? 1 : 0); const an = ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4; return { r: 2 ** ((x * det + rr(-0.6, 0.6) * (uni > 1 ? 1 : 0)) / 1200), ph: rnd() * SIZE, l: Math.cos(an), rr: Math.sin(an), dr: rnd() * 10 }; });
  const g = v / Math.sqrt(uni); let l1 = 0, l2 = 0, r1 = 0, r2 = 0, G = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0, sp = 0, inc = f, tb = table(w, f), vph = rnd() * 6, fp = 0;
  const dv = drive ? 1 / Math.tanh(1 + drive) : 0, L = b.L, R = b.R, kt = (f / 261.6) ** track;
  let env = 0, envT = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR;
    if (!(i & 15)) {
      envT = adsr(tt, a, dec, s, r, d); if (tt > d && envT < 1e-4) break;
      const vb = vib ? 1 + vib * Math.min(1, Math.max(0, (tt - vibin) / 0.4)) * Math.sin(vph + TAU * vibf * tt) : 1;
      inc = f * vb * (bend ? 2 ** ((bend * Math.exp(-tt / bendt)) / 12) : 1);
      const ce = tt < ca ? tt / ca : Math.exp(-(tt - ca) / cdec), c = (sweep ? sweep(tt, tt / d) : cut * (1 + cenv * ce)) * (sweep ? 1 : kt);
      G = Math.tan(Math.PI * Math.min(0.46, Math.max(20, c) / SR)); a1 = 1 / (1 + G * (G + k)); a2 = G * a1; a3 = G * a2;
      if (trem) envT *= 1 - trem * (0.5 + 0.5 * Math.sin(TAU * 4.1 * tt + vph));
    }
    env += (envT - env) * 0.12;
    let x = 0, y = 0;
    for (const u of os) { u.ph += (inc * u.r * SIZE) / SR; while (u.ph >= SIZE) u.ph -= SIZE; const j = u.ph | 0, z = tb[j] + (tb[j + 1] - tb[j]) * (u.ph - j); x += z * u.l; y += z * u.rr; }
    if (noise) { const z = (rnd() * 2 - 1) * noise; x += z; y += z * 0.6 + (rnd() * 2 - 1) * noise * 0.4; }
    let h = x - l2, v1 = a1 * l1 + a2 * h, v2 = l2 + a2 * l1 + a3 * h; l1 = 2 * v1 - l1; l2 = 2 * v2 - l2; x = mode === 'lp' ? v2 : mode === 'bp' ? v1 * k : x - k * v1 - v2;
    h = y - r2; v1 = a1 * r1 + a2 * h; v2 = r2 + a2 * r1 + a3 * h; r1 = 2 * v1 - r1; r2 = 2 * v2 - r2; y = mode === 'lp' ? v2 : mode === 'bp' ? v1 * k : y - k * v1 - v2;
    if (sub) { sp += (inc * 0.5 * SIZE) / SR; while (sp >= SIZE) sp -= SIZE; const z = ws[sp | 0] * sub; x += z; y += z; }
    if (drive) { x = Math.tanh(x * (1 + drive)) * dv; y = Math.tanh(y * (1 + drive)) * dv; }
    L[i0 + i] += x * env * g; R[i0 + i] += y * env * g;
  }
}
/** Struck, ringing things: each partial its own pitch, strength and patience. */
export function modes(b, { t, f, v = 0.5, parts, pan = 0, width = 0.3, a = 0.0006, glide = 0, glideT = 0.03, len = 6 }) {
  const i0 = Math.round(t * SR);
  for (const [ratio, amp, dec, det = 0] of parts) {
    const fr = f * ratio * (1 + det); if (fr > SR * 0.45) continue;
    const n = Math.min(b.n - i0, Math.round(Math.min(len, dec * 7) * SR)); if (n <= 0) continue;
    const p = Math.max(-1, Math.min(1, pan + rr(-width, width))), an = ((p + 1) * Math.PI) / 4, gl = Math.cos(an) * amp * v, gr = Math.sin(an) * amp * v, k = Math.exp(-1 / (dec * SR));
    let e = 1, ph = rnd() * 0.4, w = (TAU * fr) / SR;
    if (!glide) { let re = Math.cos(ph), im = Math.sin(ph); const c = Math.cos(w), s = Math.sin(w), na = Math.max(1, a * SR); for (let i = 0; i < n; i++) { const q = im * e * (i < na ? i / na : 1); b.L[i0 + i] += q * gl; b.R[i0 + i] += q * gr; const x = re * c - im * s; im = re * s + im * c; re = x; e *= k; } }
    else { const na = Math.max(1, a * SR), gk = Math.exp(-1 / (glideT * SR)); let ge = glide; for (let i = 0; i < n; i++) { ph += w * (1 + ge); ge *= gk; const q = Math.sin(ph) * e * (i < na ? i / na : 1); b.L[i0 + i] += q * gl; b.R[i0 + i] += q * gr; e *= k; } }
  }
}
/** A felt piano: three strings a key, stiff wire, a soft hammer, wood. */
export function piano(b, { t, f, v = 0.5, d = 4, pan = 0, soft = 0.6, key = 1 }) {
  const parts = [], B = 0.00018 * (f / 220) ** 1.6, bright = (0.55 + v * 1.1) * (1.25 - soft * 0.75), T = 5.2 * (220 / f) ** 0.62, np = Math.min(28, Math.floor(9000 / f));
  for (let n = 1; n <= np; n++) {
    const ratio = n * Math.sqrt(1 + B * n * n), amp = (Math.abs(Math.sin((Math.PI * n) / 7.8)) + 0.05) * n ** -(1.05 + 0.9 * soft) * Math.exp(-(n * f) / (2600 * bright)) * 1.7, dec = T / (1 + 0.32 * n + (n * f) / 5200);
    for (const [det, share] of [[-0.00022, 0.36], [0.00003, 0.4], [0.00027, 0.34]]) { parts.push([ratio, amp * share * 0.72, Math.min(d, dec * 0.32), det]); parts.push([ratio, amp * share * 0.3, Math.min(d * 1.3, dec), det * 1.4]); }
  }
  modes(b, { t, f, v, parts, pan: pan + (Math.log2(f / 294)) * 0.16, width: 0.16, a: 0.002 + soft * 0.004, len: 9 });
  if (key) noise(b, { t: t - 0.004, d: 0.05, v: v * 0.16 * key, lo: 90, hi: 700 - soft * 200, a: 0.002, dec: 0.018, pan });
}
/** Noise through a moving window. */
export function noise(b, { t, d = 0.3, v = 0.5, lo = 200, hi = 8000, lo1 = lo, hi1 = hi, a = 0.005, dec = 0.1, s = 0, r = 0.03, pan = 0, pan1 = pan, wide = 0.7, curve = 1, env = null, flutter = 0, q = 0.72 }) {
  const i0 = Math.round(t * SR), n = Math.min(b.n - Math.max(0, i0), Math.round((d + r * 5) * SR)); let st = [0, 0, 0, 0, 0, 0, 0, 0], G = 0, H = 0, k = 1 / q, e = 0, A1 = 0, A2 = 0, A3 = 0, B1 = 0, B2 = 0, B3 = 0, gl = 0, gr = 0;
  const svf = (x, j, c1, c2, c3) => { const h = x - st[j + 1], v1 = c1 * st[j] + c2 * h, v2 = st[j + 1] + c2 * st[j] + c3 * h; st[j] = 2 * v1 - st[j]; st[j + 1] = 2 * v2 - st[j + 1]; return [v1, v2]; };
  let fl = 1, flT = 1;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, u = Math.min(1, tt / d);
    if (!(i & 15)) {
      const uu = u ** curve; G = Math.tan(Math.PI * Math.min(0.46, (lo * (lo1 / lo) ** uu) / SR)); H = Math.tan(Math.PI * Math.min(0.46, (hi * (hi1 / hi) ** uu) / SR));
      A1 = 1 / (1 + G * (G + k)); A2 = G * A1; A3 = G * A2; B1 = 1 / (1 + H * (H + k)); B2 = H * B1; B3 = H * B2;
      e = env ? env(u, tt) : adsr(tt, a, dec, s, r, d); const p = pan + (pan1 - pan) * u, an = ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4; gl = Math.cos(an) * 1.41; gr = Math.sin(an) * 1.41;
      if (flutter && rnd() < 0.03) flT = 1 - flutter * rnd(); fl += (flT - fl) * 0.2;
    }
    if (i0 + i < 0) continue;
    const m = rnd() * 2 - 1, sd = rnd() * 2 - 1; let x = m * (1 - wide * 0.5) + sd * wide * 0.6, y = m * (1 - wide * 0.5) - sd * wide * 0.6;
    let [p1, p2] = svf(x, 0, A1, A2, A3); x = x - k * p1 - p2; [, x] = svf(x, 2, B1, B2, B3);
    [p1, p2] = svf(y, 4, A1, A2, A3); y = y - k * p1 - p2; [, y] = svf(y, 6, B1, B2, B3);
    const g = v * e * fl; b.L[i0 + i] += x * g * gl; b.R[i0 + i] += y * g * gr;
  }
}
/** Voices without words: many throats, one vowel. */
export function choir(b, { t, d, f, v = 0.4, vowel = 'ah', a = 0.5, r = 0.7, pan = 0 }) {
  const F = { ah: [[720, 90, 1], [1160, 110, 0.55], [2600, 170, 0.22], [3300, 250, 0.12]], oo: [[330, 70, 1], [760, 90, 0.28], [2400, 170, 0.05], [3000, 250, 0.03]], oh: [[480, 80, 1], [880, 95, 0.5], [2500, 170, 0.1], [3100, 250, 0.06]] }[vowel];
  const tmp = new Bus(d + r * 5 + 0.1); for (let k = 0; k < 4; k++) voice(tmp, { t: 0.002 + rnd() * 0.03, d, f: f * 2 ** (rr(-9, 9) / 1200), v: 0.5, wave: 'soft', uni: 2, det: 7, wide: 0.9, a: a * rr(0.8, 1.2), dec: 1, s: 0.95, r, cut: 9000, vib: 0.0055, vibf: rr(4.6, 5.9), vibin: rr(0.2, 0.7), pan: rr(-0.7, 0.7), noise: 0.035 });
  const i0 = Math.round(t * SR), an = ((pan + 1) * Math.PI) / 4, gl = Math.cos(an) * 1.41 * v, gr = Math.sin(an) * 1.41 * v;
  for (const [src, dst, g0] of [[tmp.L, b.L, gl], [tmp.R, b.R, gr]]) for (const [fc, bw, g] of F) { const G = Math.tan((Math.PI * fc) / SR), k = bw / fc, a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2; let s1 = 0, s2 = 0; for (let i = 0, n = Math.min(tmp.n, b.n - i0); i < n; i++) { const h = src[i] - s2, v1 = a1 * s1 + a2 * h, v2 = s2 + a2 * s1 + a3 * h; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; dst[i0 + i] += v1 * k * g * g0 * 2.4; } }
}

// — filters over a whole bus —
export function eq(b, kind, fc, q = 0.707, gain = 0) {
  const w = (TAU * fc) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gain / 40); let B, D;
  if (kind === 'hp') { B = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; D = [1 + al, -2 * c, 1 - al]; }
  else if (kind === 'lp') { B = [(1 - c) / 2, 1 - c, (1 - c) / 2]; D = [1 + al, -2 * c, 1 - al]; }
  else if (kind === 'peak') { B = [1 + al * A, -2 * c, 1 - al * A]; D = [1 + al / A, -2 * c, 1 - al / A]; }
  else { const S = 2 * Math.sqrt(A) * al, m = kind === 'high' ? -1 : 1; B = [A * (A + 1 - m * (A - 1) * c + S), m * 2 * A * (A - 1 - m * (A + 1) * c), A * (A + 1 - m * (A - 1) * c - S)]; D = [A + 1 + m * (A - 1) * c + S, -m * 2 * (A - 1 + m * (A + 1) * c), A + 1 + m * (A - 1) * c - S]; }
  const [b0, b1, b2, a1, a2] = [B[0] / D[0], B[1] / D[0], B[2] / D[0], D[1] / D[0], D[2] / D[0]];
  for (const x of [b.L, b.R]) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } }
  return b;
}
// — transforms, for the halls —
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, ang = ((inv ? 1 : -1) * TAU) / len, C = new Float64Array(h), S = new Float64Array(h); for (let k = 0; k < h; k++) { C[k] = Math.cos(ang * k); S[k] = Math.sin(ang * k); } for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const a = i + k, c = a + h, xr = re[c] * C[k] - im[c] * S[k], xi = re[c] * S[k] + im[c] * C[k]; re[c] = re[a] - xr; im[c] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export { fft };
/** A room, a plate, a hall: dense decay, darker as it goes, different in each ear. */
export function space({ time = 2, pre = 0.02, dark = 0.55, size = 1, low = 1 }) {
  const n = Math.round((time * 1.25 + pre) * SR), out = [new Float32Array(n), new Float32Array(n)], p = Math.round(pre * SR);
  for (const [c, x] of out.entries()) {
    const bands = [[0, 250, 1.1 * low], [250, 900, 1], [900, 2600, 0.86], [2600, 6500, 0.62 * (1.4 - dark)], [6500, 14000, 0.4 * (1.3 - dark)]], tmp = new Float32Array(n);
    for (const [lo, hi, k] of bands) { let a = 0, b = 0, l1 = 0; const ca = 1 - Math.exp((-TAU * hi) / SR), cb = lo ? 1 - Math.exp((-TAU * lo) / SR) : 0, dec = Math.exp(-6.9 / (time * k * SR)); let e = 1; for (let i = p; i < n; i++) { const w = rnd() * 2 - 1; a += (w - a) * ca; l1 += (a - l1) * ca; b += (l1 - b) * cb; tmp[i] += (l1 - b) * e * (hi > 6000 ? 0.5 : 1) * (1 - Math.exp(-(i - p) / (0.012 * size * SR))); e *= dec; } }
    for (let j = 0; j < 14; j++) { const i = p + Math.round((0.004 + rnd() * 0.055 * size) * SR); if (i < n) tmp[i] += (rnd() < 0.5 ? -1 : 1) * 1.5 * Math.exp((-3 * j) / 14); }
    let en = 0; for (const v of tmp) en += v * v; const g = 1 / Math.sqrt(en); for (let i = 0; i < n; i++) x[i] = tmp[i] * g; void c;
  }
  return out;
}
export function convolve(b, ir) {
  const M = 1 << 19, step = M - ir[0].length + 1, out = new Bus(b.n / SR);
  for (const [x, h, y] of [[b.L, ir[0], out.L], [b.R, ir[1], out.R]]) {
    const hr = new Float64Array(M), hi = new Float64Array(M); hr.set(h); fft(hr, hi);
    for (let s = 0; s < x.length; s += step) { let loud = 0; const seg = x.subarray(s, Math.min(x.length, s + step)); for (let i = 0; i < seg.length; i += 7) loud = Math.max(loud, Math.abs(seg[i])); if (loud < 1e-6) continue; const re = new Float64Array(M), im = new Float64Array(M); re.set(seg); fft(re, im); for (let i = 0; i < M; i++) { const a = re[i] * hr[i] - im[i] * hi[i]; im[i] = re[i] * hi[i] + im[i] * hr[i]; re[i] = a; } fft(re, im, true); for (let i = 0; i < M && s + i < y.length; i++) y[s + i] += re[i]; }
  }
  return out;
}
/** Echo from side to side, losing its edge each time. */
export function echo(b, { time, fb = 0.4, lp = 3500, hp = 250 }) {
  const out = new Bus(b.n / SR), n = Math.round(time * SR), A = new Float32Array(n), B = new Float32Array(n); let p = 0, a = 0, c = 0, ah = 0, ch = 0; const k = 1 - Math.exp((-TAU * lp) / SR), kh = 1 - Math.exp((-TAU * hp) / SR);
  for (let i = 0; i < b.n; i++) { const l = A[p], r = B[p]; out.L[i] = l; out.R[i] = r; a += (r - a) * k; c += (l - c) * k; ah += (a - ah) * kh; ch += (c - ch) * kh; A[p] = (b.L[i] + b.R[i]) * 0.5 + (a - ah) * fb; B[p] = (c - ch) * fb + l * 0.0; B[p] += l * (1 - fb) * 0.55; if (++p === n) p = 0; }
  return out;
}
/** Slow swirl for pads. */
export function chorus(b, { depth = 0.0035, rate = 0.35, mix = 0.5 }) {
  const D = Math.round(0.03 * SR), mk = () => new Float32Array(D), l = mk(), r = mk(); let p = 0;
  for (let i = 0; i < b.n; i++) { l[p] = b.L[i]; r[p] = b.R[i]; const tt = i / SR, tap = (x, ph) => { let q = p - (0.009 + depth * (0.5 + 0.5 * Math.sin(TAU * rate * tt + ph))) * SR; while (q < 0) q += D; const j = q | 0, f = q - j; return x[j % D] * (1 - f) + x[(j + 1) % D] * f; }; b.L[i] = b.L[i] * (1 - mix * 0.4) + tap(l, 0) * mix * 0.7 - tap(r, 2.1) * mix * 0.25; b.R[i] = b.R[i] * (1 - mix * 0.4) + tap(r, 1.6) * mix * 0.7 - tap(l, 3.9) * mix * 0.25; if (++p === D) p = 0; }
  return b;
}
/** Everything under this frequency in the middle. */
export function mono(b, fc = 120) { let s = 0, s2 = 0; const k = 1 - Math.exp((-TAU * fc) / SR); for (let i = 0; i < b.n; i++) { const m = (b.L[i] + b.R[i]) / 2; let d = (b.L[i] - b.R[i]) / 2; s += (d - s) * k; s2 += (s - s2) * k; d -= s2; b.L[i] = m + d; b.R[i] = m - d; } return b; }
export function drive(b, g, mix = 1) { const n = 1 / Math.tanh(g); for (const x of [b.L, b.R]) for (let i = 0; i < x.length; i++) x[i] += (Math.tanh(x[i] * g) * n / (1 + (g - 1) * 0.35) - x[i]) * mix; return b; }
/** Glue: a slow hand on the fader. */
export function glue(b, { th = -18, ratio = 2, at = 0.03, rel = 0.18, makeup = 0 }) { let e = 0; const ka = Math.exp(-1 / (at * SR)), kr = Math.exp(-1 / (rel * SR)), T = db(th), m = db(makeup); let worst = 0; for (let i = 0; i < b.n; i++) { const x = Math.max(Math.abs(b.L[i]), Math.abs(b.R[i])); e = x > e ? x + (e - x) * ka : x + (e - x) * kr; const g = (e > T ? (e / T) ** (1 / ratio - 1) : 1) * m; if (g < 1) worst = Math.max(worst, 1 - g); b.L[i] *= g; b.R[i] *= g; } return worst; }
/** The last gate: looks ahead, sees between the samples, lets nothing over the line. */
export function limit(b, ceil = db(-1.2), ahead = 0.004, rel = 0.12) {
  const n = b.n, W = Math.round(ahead * SR), need = new Float32Array(n).fill(1), T = [];
  for (let p = 1; p < 4; p++) { const h = []; for (let k = -7; k <= 8; k++) { const x = k - p / 4, w = 0.5 + 0.5 * Math.cos((Math.PI * x) / 8.5); h.push(Math.abs(x) < 1e-9 ? 1 : (Math.sin(Math.PI * x) / (Math.PI * x)) * w); } T.push(h); }
  for (const x of [b.L, b.R]) for (let i = 0; i < n; i++) { let m = Math.abs(x[i]); if (m > ceil * 0.6 || Math.abs(x[i + 1] || 0) > ceil * 0.6) for (const h of T) { let s = 0; for (let k = 0; k < 16; k++) s += (x[i + k - 7] || 0) * h[k]; m = Math.max(m, Math.abs(s)); } if (m > ceil) need[i] = Math.min(need[i], ceil / m); }
  // the smallest gain in the window ahead, then smoothed
  const dq = new Int32Array(n), low = new Float32Array(n); let h = 0, t = 0; for (let i = 0; i < n + W; i++) { if (i < n) { while (t > h && need[dq[t - 1]] >= need[i]) t--; dq[t++] = i; } const o = i - W; if (o >= 0 && o < n) { while (dq[h] < o) h++; low[o] = need[dq[h]]; } }
  let g = 1, sum = 0, worst = 1; const kr = Math.exp(-1 / (rel * SR)), box = new Float32Array(W).fill(1); sum = W; let q = 0;
  for (let i = 0; i < n; i++) { g = low[i] < g ? low[i] : low[i] + (g - low[i]) * kr; sum += g - box[q]; box[q] = g; if (++q === W) q = 0; const k = Math.min(sum / W, 1); worst = Math.min(worst, k); b.L[i] *= k; b.R[i] *= k; }
  return worst;
}
/** 24-bit, stereo. */
export function wav(file, b) {
  const n = b.n, buf = Buffer.alloc(44 + n * 6); buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 6, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 6, 28); buf.writeUInt16LE(6, 32); buf.writeUInt16LE(24, 34); buf.write('data', 36); buf.writeUInt32LE(n * 6, 40);
  for (let i = 0, o = 44; i < n; i++) for (const x of [b.L[i], b.R[i]]) { const v = Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607 + (rnd() - rnd()) * 0.5))); buf[o++] = v & 255; buf[o++] = (v >> 8) & 255; buf[o++] = (v >> 16) & 255; }
  fs.writeFileSync(file, buf);
}
