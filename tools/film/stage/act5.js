// Kept · All of it · Let go
import { MARK, CARD, STORE, GITHUB, PRESS } from '../timeline.mjs';
import { LEAD, CUT, lead, shot, mark, tag, later, F, END, SHOTS, px, keys, aim, room, page, beside, AWAY, hand, word, line, view, piece, motes, mix, clamp, ramp, smooth, ease, inout, out, into, spring, hex, lerp3, wobble, lockup, WHITE, PEARL, NIGHT, CORAL, TEAL } from './kit.js';
const at = SHOTS, rnd = (i, n) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };

// — 13 · everything is kept, and found again —
const GRID = [...Array(6)].map((_, i) => [470 + (i % 3) * 322, 334 + Math.floor(i / 3) * 226]), KEPT = [0, 6, 2, 3, 4, 1];
const camWall = view([[F(103) - 30, { x: 660, y: 360, w: 1600, yaw: 6, pitch: 3, ap: 0.44 }], [F(103, 3), { x: 720, y: 360, w: 1300, yaw: 8, pitch: 5 }], [F(104, 2), { x: 780, y: 380, w: 1180, yaw: -4, pitch: 3 }], [F(105) - 64, { x: 700, y: 300, w: 1150, yaw: -8 }], [F(105) - 40, { x: 640, y: 260, w: 1100, yaw: -6 }]], 36);
shot(F(103), F(105) - 60, (E, t) => {
  aim(E, camWall(t), t, { seed: 30 }); room(E, t, 'kept'); page(E, 'wall', { tint: [0.3, 0.5, 1] });
  GRID.forEach(([x, y], i) => { const a = F(103) + i * 7, k = inout(ramp(t, a, a + 48), 2.6), al = 1 - ease(t, a + 46, a + 56); if (al <= 0 || k <= 0) return; const p = lerp3([(i % 3 - 1) * 9 + 3, 5 - i * 1.4, 13], px(x, y, 0.2), k), s = mix(2.2, 1, k); E.slab({ src: E.stacks.cards, layer: KEPT[i], w: 3.6 * s, h: 2.03 * s, pos: p, rot: [(1 - k) * 40, (1 - k) * (i % 3 - 1) * -60, (1 - k) * 30 * (i % 2 ? 1 : -1)], tint: CORAL, thick: 0.14, radius: 0.18, shadow: 0.5, spread: 1.2, alpha: al }); });
  motes(E, t, 26, { at: [0, 0, 5], size: [18, 10, 8], col: [0.65, 0.82, 1], k: 0.6 });
});
lead('gallery', LEAD.gallery, F(103), camWall, 'kept', { soft: false });
const N_ = (k) => at.find + k, camFind = view([[N_(0) - 20, { x: 640, y: 260, w: 1100, yaw: -6, pitch: 3, ap: 0.42 }], [N_(58), { x: 470, y: 110, w: 620, yaw: 3 }], [N_(100), { x: 480, y: 120, w: 560, yaw: 6 }], [N_(130), { x: 640, y: 320, w: 1050, yaw: 2 }], [N_(196), { x: 560, y: 320, w: 880, yaw: -4 }], [N_(228), { x: 560, y: 340, w: 1060, yaw: -2 }], [N_(320), { x: 420, y: 400, w: 620, yaw: 5 }], [F(107, 3) + 8, { x: 400, y: 410, w: 540, yaw: 8 }]], 28);
shot(F(105) - 60, F(107, 3), (E, t) => { const c = camFind(t), w = into(ramp(t, F(107, 3) - 14, F(107, 3)), 2.3); c.x += w * AWAY; aim(E, c, t, { seed: 30 }); room(E, t, 'kept'); if (w > 0) beside(E, 'compare', 1); const P = page(E, 'find', { tint: [0.3, 0.5, 1] }); hand(E, t, P, { at: at.find, size: 1.05 }); });
const C_ = (k) => at.compare + k, camComp = view([[F(108) - 64, { x: 640, y: 370, w: 1400, yaw: -4, pitch: 2, ap: 0.42 }], [C_(24), { x: 640, y: 380, w: 1060, yaw: -4, pitch: 2 }], [C_(90), { x: 600, y: 390, w: 960, yaw: 4 }], [C_(180), { x: 690, y: 390, w: 940, yaw: -3 }], [C_(256), { x: 680, y: 380, w: 1000, yaw: 2 }], [C_(292), { x: 520, y: 320, w: 760, yaw: 6 }], [C_(330), { x: 660, y: 330, w: 760, yaw: 0 }], [C_(370), { x: 640, y: 340, w: 860, yaw: -6 }]], 30);
shot(F(108) - 64, LEAD.convert, (E, t) => { const c = camComp(t), i = 0, w = into(ramp(t, LEAD.convert - 14, LEAD.convert), 2.3); c.x += w * AWAY - i * AWAY; aim(E, c, t, { seed: 31 }); room(E, t, 'kept'); if (i > 0.01) beside(E, 'find', -1); if (w > 0) beside(E, 'convert', 1); const P = page(E, 'compare', { tint: [0.3, 0.5, 1] }); hand(E, t, P, { at: at.compare, size: 1.1, alpha: 1 - ramp(t, C_(268), C_(284)) }); });
lead('compare', LEAD.compare, F(108) - 64, camComp, 'kept', { prev: 'find', tint: [0.3, 0.5, 1] });
const V_ = (k) => at.convert + later('convert', k), camConv = view([[F(111) - 10, { x: 640, y: 370, w: 1440, yaw: 4, pitch: 2, ap: 0.42 }], [V_(30), { x: 900, y: 200, w: 900, yaw: 4, pitch: 2 }], [V_(80), { x: 640, y: 380, w: 900, yaw: -3 }], [V_(170), { x: 520, y: 390, w: 780, yaw: -7 }], [V_(210), { x: 600, y: 390, w: 1000, yaw: 0 }], [V_(300), { x: 620, y: 352, w: 1120, yaw: 5 }], [V_(420), { x: 670, y: 348, w: 1060, yaw: -4 }], [V_(500), { x: 640, y: 380, w: 1200, yaw: -8, pitch: 5 }]], 32);
shot(F(111), F(115), (E, t) => { const c = camConv(t), i = 0, l = into(ramp(t, F(115) - 26, F(115)), 2.1); c.x -= i * AWAY; c.w *= mix(1, 1.12, l); aim(E, c, t, { seed: 32 }); if (i > 0.01) beside(E, 'compare', -1); room(E, t, 'kept', { to: 'all', k: ease(t, F(114), F(115)) }); // the number the converter gives, as large as it was and as small as it is now
  const N = ease(t, F(112) - 16, F(112) + 4) - ease(t, F(113) - 26, F(113) - 2), small = F(112, 3); const P = page(E, 'convert', { tint: [0.3, 0.5, 1], alpha: (1 - smooth(l * 1.3)) * (1 - 0.5 * N), pos: [0, 0, -9 * N], rot: [0, -12 * N, 0], gain: mix(0.94, 0.24, N) }); if (t < V_(474)) hand(E, t, P, { at: at.convert, size: 1.05, alpha: 1 - smooth(N * 3) });
  if (N > 0) { const q = t < small ? 0 : spring(t - small, 1.9, 0.36), o = { size: mix(0.4, 0.2, q), y: mix(-0.13, -0.06, q), out: F(113) - 22, leave: 'fly', step: 1.2, depth: 12 }; line(E, t < small ? '5.0 MB' : '2.6 MB', { ...o, ...(t < small ? { in: F(112) - 4, how: 'hit', out: 1e9 } : {}) }); line(E, 'six pictures', { size: 0.075, y: mix(-0.36, -0.24, q), in: F(112) + 10, out: F(113) - 26, step: 0.8, depth: 12, leave: 'fly' }); } });

lead('convert', LEAD.convert, F(111), camConv, 'kept', { prev: 'compare', tint: [0.3, 0.5, 1] });

// — 14 · all of it: light and dark, everything at once —
const camNight = view([[F(117) - 30, { x: 760, y: 380, w: 2100, yaw: -20, pitch: 8, ap: 0.42 }], [F(117, 2), { x: 960, y: 300, w: 1000, yaw: -6, pitch: 3 }], [F(118), { x: 990, y: 310, w: 900, yaw: 3 }], [F(119), { x: 960, y: 330, w: 940, yaw: 8 }]], 34);
const dusk = (t) => { const n = (k) => ease(t, at.night + k + 2, at.night + k + 18); return n(32) - n(96) + n(160); };
shot(F(117), F(119), (E, t) => { aim(E, camNight(t), t, { seed: 33 }); const d = dusk(t); room(E, t, 'all', { to: 'yours', k: d, level: mix(1.15, 0.8, d) }); const P = page(E, 'night', { gain: mix(0.94, 0.8, d), glow: mix(0.22, 0.1, d) }); hand(E, t, P, { at: at.night, size: 1.1 }); });
const camDark = view([[F(119) - 20, { x: 860, y: 380, w: 1180, yaw: 18, pitch: 6, ap: 0.44 }], [F(120), { x: 740, y: 350, w: 980, yaw: 4, pitch: 2 }]], 30);
shot(F(119), F(120), (E, t) => { aim(E, camDark(t), t, { seed: 33 }); room(E, t, 'yours', { to: 'all', k: ease(t, F(119, 3), F(120)) }); const P = page(E, 'dark', { tint: [0.6, 0.4, 1] }); hand(E, t, P, { at: at.dark, size: 1.05 }); });
// every picture of the film flies in, on the sixteenths, and then they are one
const FLY = []; for (let k = F(120); k < F(122); k += 16) FLY.push(k); for (let k = F(122); k < F(124); k += 8) FLY.push(k);
const DO = ['Capture.', 'Copy.', 'Mark.', 'Hide.', 'Record.', 'Find.', 'Compare.', 'Convert.'];
shot(F(120), F(125), (E, t) => {
  const u = t - F(120), g = into(ramp(t, F(124), F(125) - 14), 2.2), wh = ease(t, F(124, 3), F(125)); E.camera({ eye: [Math.sin(u * 0.007) * 1.8, 0.4, mix(17, 27, inout(ramp(u, 0, 512), 1.5))], look: [0, 0, 0], roll: u * 0.02 + g * 24, focus: mix(17, 26.5, inout(ramp(u, 0, 512), 1.5)), ap: 0.36 }); room(E, t, 'all', { to: 'pearl', k: wh, speed: 2.4, turn: 0.35 + u * 0.0012 }); motes(E, t, 50, { at: [0, 0, 4], size: [26, 14, 14], r: 0.028, col: [1, 0.8, 0.85], k: 0.8 * (1 - wh), speed: 3 });
  const L = FLY.map((f, i) => { const v = t - f + 9; if (v < 0) return null; const n = i + 12, r = 1.22 * Math.sqrt(n), a = n * 2.39996 + u * 0.0022 + g * 5, k = out(v / 26, 3.2), hit = spring(v - 8, 3, 0.4), R = r * (1 - g); return { z: -i * 0.03 + (1 - k) * 12, d: () => E.slab({ src: E.stacks.cards, layer: (i * 5 + 1) % 24, w: 3.5 * mix(1, 0.1, g), h: 1.97 * mix(1, 0.1, g), pos: [Math.cos(a) * R * 1.55 * mix(2.4, 1, k), Math.sin(a) * R * 0.92 * mix(2.4, 1, k), -Math.abs(r) * 0.1 - i * 0.03 + (1 - k) * 12 + 1.2 * (1 - clamp(hit)) + g * 3], rot: [Math.sin(a) * -10 + (1 - k) * 60, Math.cos(a) * 12 + (1 - k) * 50, (rnd(i, 7.7) - 0.5) * 10 + (1 - k) * 40 + g * 200], tint: i % 2 ? CORAL : TEAL, thick: 0.14, bevel: 0.06, radius: 0.18, shadow: 0.5, spread: 1, sy: 0.4, alpha: smooth(v / 4) * (1 - smooth((g - 0.86) / 0.14)) }) }; }).filter(Boolean).sort((a, b) => a.z - b.z); for (const x of L) x.d();
  DO.forEach((s, i) => line(E, s, { size: i < 6 ? 0.225 : 0.185, y: i < 6 ? -0.075 : -0.062, in: F(120) + i * 64 - 4, out: F(120) + i * 64 + 50, step: 1, how: 'hit', leave: 'fly', depth: E.cam.focus * 0.96 }));
  if (g > 0.4) E.drop({ balls: [[0, 0, 3 * g, 1.5 * spring((g - 0.4) * 100, 1.6, 0.4) * 0.8]], tint: [1, 0.7, 0.75], stain: 0.4, wobble: 1.2, alpha: smooth((g - 0.4) * 6) });
});

// — 15 · three true things, and where to get it —
const SAY = [['No account.', F(125, 2), F(127) - 12], ['No uploads.', F(127), F(128, 3) - 12], ['Free.', F(128, 3), F(130) - 16]];
const pearl = (E, t, x) => { room(E, t, 'pearl', { speed: 0.5, scale: 0.75, fold: 0.7, level: x ?? 1 }); E.lamps({ A: [0.5, 0.42, 0.4], B: [0.5, 0.2, 0.45], C: [0.2, 0.45, 0.55], F: [0.3, 0.28, 0.34] }); };
// Everything that was gathered in one comes out of it again, each picture in a drop of its own.
const GEMS = [['fjord', [0.75, 0.6, 1]], ['lamp', [1, 0.8, 0.45]], ['silk3', [0.9, 0.45, 0.9]], ['bottle', [0.4, 0.95, 0.85]], ['aurora', [0.3, 0.9, 0.7]], ['cup', [1, 0.6, 0.65]], ['dusk', [1, 0.55, 0.4]], ['bowl', [0.55, 0.65, 1]]];
const SEAT = [[-6.25, 2.35, -1.1, 1.3], [-2.3, 3.4, -2.4, 1.0], [2.2, 3.3, -2.8, 0.95], [6.2, 2.25, -1, 1.35], [6.35, -2.35, -0.5, 1.45], [2.5, -3.3, -2.2, 1.05], [-2.0, -3.4, -1.9, 1.0], [-6.2, -2.35, -0.9, 1.3]];
const gems = (E, t) => { const u = t - F(125), back = inout(ramp(t, F(130) - 40, F(130) + 30), 2.2), all = t < F(125) ? 0 : Math.exp(-(t - F(125)) / 34); if (back >= 1) return;
  const L = GEMS.map(([src, tint], i) => { const v = u - i * 2.5; if (v < 0) return null; const born = spring(v, 0.85, 0.58), P = SEAT[i], x = mix(0, P[0] * mix(1, 2.1, back), born) + Math.sin(t * 0.013 + i * 1.7) * 0.22, y = mix(0, P[1] * mix(1, 2.2, back), born) + Math.sin(t * 0.017 + i * 2.3) * 0.24, z = mix(2.5, P[2], born);
    return { z, d: () => E.drop({ balls: [[x, y, z, Math.max(0.02, P[3] * mix(0.35, 1, clamp(born)))]], src: `/art/${src}.jpg`, show: 0.94, tint, stain: 0.35, wobble: 0.35 + all * 1.2, alpha: smooth(v / 5) * (1 - ramp(back, 0.55, 1)) }) }; });
  L.filter(Boolean).sort((a, b) => a.z - b.z).forEach((o) => o.d()); };
const endEye = (t) => [Math.sin((t - F(125)) * 0.004) * 0.6, 0.15, mix(17.2, 15.8, ramp(t, F(125), END))];
shot(F(125), F(130), (E, t) => {
  E.camera({ eye: endEye(t), look: [0, 0, 0], focus: 15.6, ap: 0.32 }); pearl(E, t); gems(E, t);
  SAY.forEach(([s, a, b]) => word(E, s, { size: s === 'Free.' ? 3 : 2.1, pos: [0, s === 'Free.' ? -1.05 : -0.74, 0], in: a, out: b, step: 2.2, ink: hex('#3a2a66', 1), ink2: hex('#a83c78', 1), leave: 'drop' }));
});
// The card that stays: the mark, the name, what it is, where it is, where its code is.
shot(F(130), END, (E, t) => {
  const p = spring(t - CARD + 6, 1.5, 0.45), sl = inout(ramp(t, CARD + 26, CARD + 68), 2.4), LK = lockup(E, 0.95, 1.35), Y = 2.5; E.camera({ eye: endEye(t), look: [0, 0, 0], focus: 15.6, ap: 0.12 }); pearl(E, t); gems(E, t); E.post({ fade: 1 - ease(t, END - 50, END - 4) });
  if (t > CARD - 8) mark(E, [mix(0, LK.mark, sl), Y + 0.08 + Math.sin(t * 0.03) * 0.04, 0], 0.95 * Math.max(0.05, mix(0.2, 1, p)), { alpha: smooth((t - CARD + 8) / 6), toss: [CARD, STORE - 36, PRESS + 10] });
  word(E, 'SwiftSelect', { track: -0.036, size: 1.35, pos: [LK.name, Y - 0.42, 0.2], align: 'left', in: CARD + 42, step: 1.6, ink: hex('#2b2150', 1), ink2: hex('#4a3380', 1) });
  word(E, 'Screenshots and screen recordings for Chrome', { size: 0.52, weight: 620, track: -0.022, pos: [0, 0.32, 0.2], in: F(131, 3), step: 0.7, how: 'rise', ink: hex('#3f3170', 1), ink2: hex('#55418c', 1) });
  tag(E, t, 'puzzle', 'Get it free on the Chrome Web Store', 'Search for “SwiftSelect”, then click Add to Chrome', { in: STORE, out: 1e9, at: [0, -0.3], k: 1.34, seed: 5, press: smooth((t - PRESS + 5) / 5) * (1 - smooth((t - PRESS - 4) / 10)) });
  tag(E, t, 'code', 'Code and help on GitHub', 'github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots', { in: GITHUB, out: 1e9, at: [0, -0.7], k: 1.04, seed: 9 });
  const come = inout(ramp(t, PRESS - 60, PRESS - 8), 2.2), away = inout(ramp(t, PRESS + 26, PRESS + 90), 2.2), hx = mix(mix(8.6, 3.9, come), 8.8, away), hy = mix(mix(-4.4, -1.62, come), -4.2, away) + Math.sin(come * Math.PI) * 0.5; if (t > PRESS - 60 && away < 1) { const v = t - PRESS; if (v > 0 && v < 30) { const r = 0.2 + out(v / 30, 3); E.frame({ w: r * 2, h: r * 2, radius: r, pos: [3.9, -1.62, 0.9], line: 0.018, glow: 0.5, pad: 0.5, alpha: 1 - smooth(v / 30), col: hex('#ffffff'), col2: hex('#ff9d8f') }); } E.hand({ pos: [hx, hy, 0.9], size: 1.02, press: smooth((t - PRESS + 5) / 5) * (1 - smooth((t - PRESS - 4) / 8)), alpha: 1 }); }
});
