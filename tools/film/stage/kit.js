// What every scene of the film is made with: shots on the timeline, a camera
// with weight, the rooms and their colours, the hand, and the two kinds of type.
import { mix, clamp, ramp, smooth, ease, inout, out, into, spring, hex, lerp3, wobble, turn } from './engine.js';
import { F, BEAT, BAR, END, SHOTS, LEAD, CUT, later, earlier } from '../timeline.mjs';
export { LEAD, CUT, later, earlier, mix, clamp, ramp, smooth, ease, inout, out, into, spring, hex, lerp3, wobble, turn, F, BEAT, BAR, END, SHOTS };
export const shots = [], shot = (from, to, fn) => shots.push({ from, to, fn });
/** A place on a page, in the page's own pixels, in the room. */
export const px = (x, y, z = 0) => [(x - 640) / 80, (360 - y) / 80, z];
const REST = { x: 640, y: 360, z: 0, w: 1280, yaw: 0, pitch: 0, roll: 0, sx: 0, sy: 0, ap: 0.32, rack: 0 }, TH = Math.tan((15 * Math.PI) / 180), D = Math.PI / 180;
/** Keys of a move, joined by straight lines and then softened, as a heavy
    camera on a head would do it: nothing starts or stops at once. */
export const keys = (list, soft = 40, how = (v) => v) => { const K = []; let last = { ...REST }; for (const [f, v] of list) { last = { ...last, ...v }; K.push([f, v.exact ? last : how(last)]); } const names = Object.keys(REST), at = (t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t <= K[i][0]) { const [a, p] = K[i - 1], [b, q] = K[i], k = (t - a) / (b - a || 1), r = {}; for (const n of names) r[n] = n === 'w' ? Math.exp(mix(Math.log(p.w), Math.log(q.w), k)) : mix(p[n], q[n], k); return r; } return K.at(-1)[1]; }; const N = 17, W = []; let sum = 0; for (let i = 0; i < N; i++) { const u = (i / (N - 1)) * 2 - 1, w = 0.5 + 0.5 * Math.cos(Math.PI * u); W.push([u * soft, w]); sum += w; } return (t) => { const r = {}; for (const n of names) r[n] = 0; for (const [d, w] of W) { if (!w) continue; const v = at(t + d); for (const n of names) r[n] += ((n === 'w' ? Math.log(v.w) : v[n]) * w) / sum; } r.w = Math.exp(r.w); return r; }; };
/** The same for a page of the extension, but calm: it stays far enough away to see where one is,
    hardly turns, keeps to the page, and leaves room below it for the label. */
const LOW = 0.15, calm = (v) => { const w = 1530 * (v.w / 1440) ** (v.w > 1440 ? 0.4 : 0.15), full = (w * 9) / 16, room_ = full * (1 - LOW), half = w / 2, keep = (c, size, most) => (size >= most ? most / 2 : clamp(c, size / 2 - 24, most - size / 2 + 24)); return { ...v, w, x: keep(v.x, w, 1280), y: keep(v.y, room_, 720) + (full - room_) / 2, yaw: v.yaw * 0.42, pitch: v.pitch * 0.45, roll: v.roll * 0.3, sx: 0, sy: 0, half }; };
export const view = (list, soft = 40) => keys(list, soft * 1.25, calm);
/** Point the camera at a place on the page: w page pixels fill the picture's width. */
export const aim = (E, v, t, { wob = 1, seed = 0 } = {}) => { const d = v.w / 80 / (2 * TH * (16 / 9)), a = v.yaw * D, b = v.pitch * D, dir = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], R = [Math.cos(a), 0, -Math.sin(a)], U = [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)], hh = d * TH, look = px(v.x, v.y, v.z).map((p, i) => p - R[i] * v.sx * hh - U[i] * v.sy * hh), w = wobble(t, seed), q = 0.006 * d * wob; E.camera({ look, eye: look.map((p, i) => p + dir[i] * d + (R[i] * w[0] + U[i] * w[1]) * q), roll: v.roll + w[2] * 0.12 * wob, focus: d + v.rack, ap: v.ap * 0.16 }); E.wide = v.w; return v; };

// — rooms: shadow, body, light, shine · how bright —
export const TONES = {
  hold: ['#0a0410', '#3a1420', '#8a3528', '#ffb489', 0.6], river: ['#06102a', '#12386e', '#3f8fd6', '#d6ecff', 0.75], letgo: ['#6a1550', '#e6406a', '#ff7f70', '#ffe6c4', 1.12],
  precise: ['#6a1650', '#e0487f', '#ff9f80', '#fff0d8', 1.08], several: ['#8a2430', '#f0703f', '#ffbd62', '#fff3d0', 1.0], page: ['#120a30', '#33208a', '#6a45d0', '#cdbcff', 0.85],
  edge: ['#2c1a80', '#6a42ee', '#c07cff', '#efe2ff', 1.0], words: ['#8a3c0c', '#e8891c', '#ffcf62', '#fff6d6', 1.0], clip: ['#065a66', '#10aaa8', '#5fedcc', '#e2fff4', 1.0], yours: ['#081438', '#1a358c', '#4a78e0', '#c9d8ff', 0.75],
  studio: ['#6a1078', '#dc38a8', '#ff86bc', '#ffe3f0', 1.05], film: ['#5a0a1c', '#c81c34', '#ff5f42', '#ffd9c0', 1.0], kept: ['#12267e', '#3368ea', '#6fc4ff', '#e4f3ff', 1.0], all: ['#3a1470', '#8c46e2', '#ff7f96', '#ffe9d0', 1.05], pearl: ['#a596ff', '#ffa6d0', '#b8ecff', '#fffaf4', 1.6],
};
for (const k in TONES) TONES[k] = [...TONES[k].slice(0, 4).map((c) => hex(c)), TONES[k][4]];
/** The room: one tone, or on its way from one to another. */
export const room = (E, t, a, { to, k = 0, level = 1, scale = 1, fold = 1, speed = 1, turn: tn = 0.35, shift = [0, 0], stars = 0 } = {}) => { const A = TONES[a], B = TONES[to || a], c = [0, 1, 2, 3].map((i) => lerp3(A[i], B[i], k)); const e = E.cam.eye; E.room({ c, flow: (t / 60) * speed + 11, fold, scale, level: mix(A[4], B[4], k) * level, turn: tn, stars, shift: [shift[0] + e[0] * 0.012, shift[1] + e[1] * 0.012] }); };

// — the page and the hand —
export const page = (E, name, o = {}) => { const k = E.take(name, o.at ?? SHOTS[name], { freeze: o.freeze }), s = E.slab({ src: k.src, thick: 0.2, bevel: 0.08, shadow: 0.62, spread: 2.6, glow: 0.18, ...o }); return { k, s }; };
/** The page that waits beside this one, so that a fast pan is never empty. */
export const beside = (E, name, side, o = {}) => page(E, name, { pos: [side * 20.5, 0, 0], glow: 0, shadow: 0.3, ...o });
export const AWAY = 820; // half the way from one page to the next, in page pixels
const downs = new Map(), presses = (log) => { if (!downs.has(log)) downs.set(log, log.track.map((p, i) => p[2] && !log.track[i - 1]?.[2] ? i : -1).filter((i) => i >= 0)); return downs.get(log); };
/** The pointer of a take, with a ring of light where it presses. */
export const hand = (E, t, { k, s }, { at, size = 1, lift = 0.16, alpha = 1, ring = 1, gone = [] } = {}) => { const u = clamp(earlier(k.log.name, t - at), 0, k.log.frames - 1); if (k.cursor === 'none') return; const z = Math.pow((E.wide ?? 1280) / 1280, 0.62) * 0.86 * size; for (const [a, b] of gone) if (u >= a && u < b) return; if (ring) for (const d of presses(k.log)) { const v = u - d; if (v < 0 || v > 30) continue; const p = k.log.track[d], r = z * (0.22 + 1.05 * out(v / 30, 3)); E.frame({ w: r * 2, h: r * 2, radius: r, pos: E.on(s, p[0], p[1], 0.05), R: s.R, line: 0.018 * z, glow: 0.5, pad: 0.5 * z, alpha: (1 - smooth(v / 30)) * alpha, col: hex('#ffffff'), col2: hex('#ff9d8f') }); }
  E.hand({ pos: E.on(s, k.x, k.y, lift), size: z, press: k.press, alpha, kind: k.cursor === 'own' ? 'cross' : 'arrow' }); };

// — type —
export const WHITE = hex('#ffffff', 1), PEARL = hex('#ffe9e2', 1), NIGHT = hex('#17132e', 1);
/** One big word or line in the room itself. */
export const word = (E, str, o) => E.text(str, { ink: WHITE, ink2: PEARL, ...o });
/** The mark and the name beside it, balanced round the middle: where each begins. */
export const lockup = (E, s, size, { gap = 0.55, mid = 0 } = {}) => { const m = s * 1.414, w = E.measure('SwiftSelect', size, 760, -0.036), l = mid - (2 * m + gap + w) / 2; return { mark: l + m, name: l + 2 * m + gap }; };
/** A line of large type fixed to the picture. Left edge or middle, in half heights. */
export const line = (E, str, o) => E.say(str, { ink: WHITE, ink2: PEARL, size: 0.13, ...o });
/** The real mark, with the hop it makes in the extension: toss is how many pictures ago it began. */
export const mark = (E, pos, S, { toss = [], alpha = 1 } = {}) => { const u = toss.map((f) => E.t - f).find((v) => v >= 0 && v <= 66) ?? 0; E.sprite({ src: '/mark/toss' + String(Math.round(u)).padStart(2, '0') + '.png', pos, h: S * 4.7, alpha }); };
/** The click that begins a feature: the page as it stood, the hand on its way to the key, the click. Its camera ends where the feature's own begins. */
export const lead = (take, from, end, cam, tone, { prev, tint, from: own, seed = 40, soft = true, over = () => {}, yaw = 5 } = {}) => { const name = 'go-' + take; shot(from, end + (soft ? 10 : 0), (E, t) => {
  if (t >= end) { page(E, name, { ...(tint && { tint }), alpha: 1 - smooth((t - end) / 10), glow: 0, shadow: 0 }); return; }
  const k = inout(ramp(t, end - 64, end), 2.2), i = prev ? 1 - out(ramp(t, from, from + 22), 2.6) : 0, a = own ? own(t) : view([[from - 10, { x: 640, y: 360, w: 1500, yaw, pitch: 3, ap: 0.4 }], [end, { x: 660, y: 350, w: 1440, yaw: -yaw * 0.6, pitch: 1 }]], 20)(t), b = cam(t), c = {}; for (const n in b) c[n] = mix(a[n], b[n], k); c.x -= i * AWAY; if (!prev && !own) c.w *= mix(1.1, 1, out(ramp(t, from, from + 26), 2.6));
  aim(E, c, t, { seed }); room(E, t, tone); if (i > 0.01) beside(E, prev, -1); const P = page(E, name, tint ? { tint } : {}); over(E, t, P); hand(E, t, P, { at: SHOTS[name], size: 1.2 }); }); };
/** What is being shown: the feature's own icon, its name, and what it does. It begins large in the
    middle where a part begins (big: for how long), and then lies under the page until the part is over. */
export const tag = (E, t, sign, name, what, { in: a, out: b, big = 0, seed = 1, at: [X0, Y0] = [0, -0.846], k: K = 1, press = 0, icon }) => {
  if (t < a || t > b + 18) return; const depth = E.cam.focus * 0.8, go = big ? 1 - inout(ramp(t, a + big, a + big + 40), 2.6) : 0, w = wobble(t * 1.2, seed), p = spring(t - a, 2.1, 0.6), q = 1 - ease(t, b, b + 14), al = smooth((t - a) / 7) * q;
  const em = 0.1, es = 0.066, H = 0.236, bead = 0.164, padL = 0.04, gap = 0.042, padR = 0.085, tw = Math.max(E.measure(name, em, 720, -0.035), E.measure(what, es, 560, -0.014)), full = padL + bead + gap + tw + padR, Wd = mix(H, full, clamp(spring(t - a - 5, 1.9, 0.66), 0, 1.15));
  const k = K * mix(1, Math.min(2.05, 2.85 / full), go) * mix(0.3, 1, p) * mix(0.86, 1, q) * (1 - 0.05 * press);
  const S = E.screen(X0 + w[0] * 0.003, mix(Y0, 0.02, go) + w[1] * 0.003 - (1 - q) * 0.05, depth), hh = S.hh * k, R = S.R, at = (x, y, z) => S.pos.map((v, i) => v + (R[i] * x + R[3 + i] * y) * hh + R[6 + i] * z * hh);
  E.slab({ R, pos: S.pos, w: Wd * hh, h: H * hh, thick: 0.04 * hh, radius: (H * hh) / 2, clear: 1, plain: 1, frost: 0.72, milk: 0.76, bevel: 0.045 * hh, tint: [1.05, 1.03, 1.08], edge: 0.7, shadow: 0.46, spread: 0.2 * hh, lie: 0, shadowAt: 0.05 * hh, sx: 0, sy: 0.05 * hh, alpha: al, gloss: 1.1 });
  const left = -Wd / 2, hop = spring(t - a - 3, 2.6, 0.42), o = { R, align: 'left', out: b, how: 'rise', alpha: q, step: 0.55 };
  E.sprite({ src: icon ?? '/mark/i-' + sign + '.png', pos: at(left + padL + bead / 2, icon ? -0.004 : 0, 0.05), h: bead * hh * (icon ? 1.42 : 1) * mix(0.5, 1, hop), alpha: al });
  const x = left + padL + bead + gap; E.text(name, { ...o, pos: at(x, 0.008, 0.05), size: em * hh, weight: 720, track: -0.035, ink: NIGHT, in: a + 8 }); E.text(what, { ...o, pos: at(x, -0.076, 0.05), size: es * hh, weight: 560, track: -0.014, ink: hex('#3d3757', 1), in: a + 13 }); };
/** A piece of a page, lifted off it. l, t, r, b in page pixels. */
export const piece = (l, tp, r, b) => ({ uv: [l / 1280, tp / 720, r / 1280, b / 720], w: (r - l) / 80, h: (b - tp) / 80, c: px((l + r) / 2, (tp + b) / 2) });
export const CORAL = [1, 0.16, 0.17], TEAL = [0.08, 0.78, 0.72];
/** Motes of light, always the same ones. */
export const motes = (E, t, n, { at = [0, 0, 0], size = [14, 8, 14], r = 0.02, col = [1, 0.75, 0.55], k = 1, speed = 1, rise = 0.12, seed = 0 } = {}) => { const L = []; for (let i = 0; i < n; i++) { const a = Math.sin((i + seed) * 91.7) * 43758.5, b = Math.sin((i + seed) * 47.3) * 24634.6, c = Math.sin((i + seed) * 17.9) * 13579.2, fa = a - Math.floor(a), fb = b - Math.floor(b), fc = c - Math.floor(c), y = (((fb + (t / 60) * rise * speed * (0.4 + fc) * 0.12) % 1) + 1) % 1; L.push([at[0] + (fa - 0.5) * size[0] + Math.sin(t * 0.008 * speed + i) * 0.3, at[1] + (y - 0.5) * size[1], at[2] + (fc - 0.5) * size[2], r * (0.5 + fa), ...col, k * (0.4 + 0.6 * fc) * smooth(y * 8) * smooth((1 - y) * 8) * (0.7 + 0.3 * Math.sin(t * 0.05 + i * 2))]); } E.dust(L); };
