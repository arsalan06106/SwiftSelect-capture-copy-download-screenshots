// Precise · Several · The whole page · Past the edge
import { LEAD, CUT, lead, shot, F, SHOTS, px, keys, aim, room, page, beside, AWAY, hand, word, line, view, piece, motes, mix, clamp, ramp, smooth, ease, inout, out, into, spring, hex, lerp3, wobble, WHITE, PEARL, NIGHT, CORAL, TEAL } from './kit.js';
const at = SHOTS;
/** What was captured leaves the page, turns, and is thrown to a side. */
const thrown = (E, t, from, src, r, { to = [13, 5, 9], up = 2.6, spin = [10, 24, 8], glow = 0.2, tint = CORAL, hold = 30 } = {}) => { const u = t - from; if (u < 0 || u > hold + 44) return; const k = spring(u, 1.7, 0.55), g = into(ramp(u, hold, hold + 38), 2.1), p = lerp3(lerp3([r.c[0], r.c[1], 0.12], [r.c[0], r.c[1] + 0.25, up], k), to, g); E.slab({ src, uv: r.uv, w: r.w, h: r.h, pos: p, rot: [spin[0] * -0.6 * k - spin[0] * g * 2, spin[1] * 0.4 * k + spin[1] * g * 2, spin[2] * -0.3 * k - spin[2] * g * 2], thick: 0.24, bevel: 0.09, radius: mix(0.05, 0.26, clamp(k)), tint, shadow: 0.62 * clamp(k) * (1 - g), spread: 1.6, sy: 0.8, glow, alpha: smooth(u / 3) }); };

// — 4 · it snaps to what you point at —
const camSnap = view([[F(19) - 30, { x: 640, y: 360, w: 1560, yaw: 10, pitch: 4, ap: 0.4 }], [F(19) + 34, { x: 500, y: 350, w: 1400, yaw: 8, pitch: 3 }], [F(19, 4), { x: 300, y: 330, w: 1040, yaw: 9 }], [F(20), { x: 520, w: 980, yaw: 3 }], [F(20, 2), { x: 760, y: 325, w: 940, yaw: -5 }], [F(20, 3), { x: 900, y: 320, w: 900, yaw: -8 }], [F(20, 4), { x: 850, w: 780, yaw: -4 }], [F(21), { x: 800, y: 320, w: 700, yaw: 0, pitch: 3 }], [F(21, 2), { x: 790, y: 340, w: 980, yaw: 5 }], [F(21, 4), { x: 860, y: 340, w: 1260, yaw: 9, pitch: 4 }]], 34);
shot(F(19), F(21, 4), (E, t) => {
  const c = camSnap(t), i = 1 - out(ramp(t, F(19), F(19) + 22), 2.6); c.x -= i * AWAY; aim(E, c, t, { seed: 2 }); room(E, t, 'precise'); if (i > 0.01) beside(E, 'area', -1); const P = page(E, 'snap'); hand(E, t, P, { at: at.snap, size: 1.15 });
  thrown(E, t, F(21) + 8, P.k.src, piece(655, 146, 920, 466), { to: [9, 9, 9], hold: 26 });
  motes(E, t, 20, { at: [0, 0, 4], size: [18, 10, 8], col: [1, 0.7, 0.7], k: 0.5 });
});
const camPanel = view([[F(21, 4) - 30, { x: 700, y: 330, w: 1500, yaw: -20, pitch: 8, ap: 0.4 }], [F(22), { x: 1010, y: 230, w: 900, yaw: -9, pitch: 4 }], [F(22, 2), { x: 990, y: 330, w: 800, yaw: -4, pitch: 2 }], [F(22, 4), { x: 1010, y: 300, w: 520, yaw: 3 }], [F(23, 1, 8), { x: 1050, y: 306, w: 440, yaw: 6 }], [F(23, 2, 8), { x: 1090, y: 312, w: 430, yaw: 8 }], [F(23, 3), { x: 1130, y: 370, w: 480, yaw: 4 }], [F(23, 4), { x: 1130, y: 400, w: 700, yaw: -2 }], [LEAD.several, { x: 900, y: 360, w: 1400, yaw: -8 }]], 34);
shot(F(21, 4), LEAD.several, (E, t) => { const c = camPanel(t), w = into(ramp(t, LEAD.several - 18, LEAD.several), 2.4); c.x += w * AWAY; aim(E, c, t, { seed: 3 }); room(E, t, 'precise', { speed: 1.2, to: 'several', k: ease(t, LEAD.several - 60, LEAD.several) }); if (w > 0) beside(E, 'several', 1); const P = page(E, 'panel'); hand(E, t, P, { at: at.panel, size: 1.1 }); });

// — 5 · three places, one picture —
const camSev = view([[F(27) - 30, { x: 620, y: 370, w: 1420, yaw: 5, pitch: 2, ap: 0.4 }], [F(27, 3), { x: 590, y: 370, w: 1360, yaw: 4 }], [F(28), { x: 640, y: 370, w: 1350, yaw: 0 }], [F(28, 3), { x: 690, y: 370, w: 1360, yaw: -4 }], [F(29) - 8, { x: 660, y: 370, w: 1400, yaw: -4, pitch: 3 }], [F(29, 2), { x: 640, y: 330, w: 1480, yaw: 0, pitch: 7 }], [F(29, 4), { x: 640, y: 360, w: 1500, yaw: 7, pitch: 2 }], [LEAD.full, { x: 640, y: 360, w: 1390, yaw: 13, pitch: 0 }]], 34);
const TRI = [piece(96, 147, 411, 324), piece(493, 147, 808, 323), piece(890, 147, 1210, 338)];
shot(F(27), LEAD.full, (E, t) => {
  const c = camSev(t), i = 0, l = into(ramp(t, LEAD.full - 20, LEAD.full), 2.2); c.x -= i * AWAY; c.w *= mix(1, 0.88, l); aim(E, c, t, { seed: 5 }); room(E, t, 'several', { to: 'page', k: ease(t, F(30, 2), LEAD.full) * 0.9 });
  const land = F(29, 3), u = t - land, back = ease(t, F(29) + 10, land + 10), P = page(E, 'several', { pos: [0, back * -1, back * -7], rot: [back * -8, 0, 0], gain: mix(0.94, 0.35, back), glow: 0.18 * (1 - back), alpha: 1 - ease(t, land + 20, land + 60) }); if (i > 0.01) beside(E, 'panel', -1); if (t < F(29, 1, 14)) hand(E, t, P, { at: at.several, size: 1.1, alpha: 1 - ramp(t, F(29) + 4, F(29) + 14) });
  if (t > F(29) + 8) { const X = -3.75, Wd = 4.05, H = 2.27, gap = 0.17, whole = spring(t - land - 6, 2, 0.5), z = 2 + l * 1.5; // they meet as they do in the picture that was copied: under one another
    const slip = E.stacks.sev; void slip; E.slab({ src: '/shots/several.png', w: Wd + 0.32, h: 3 * H + 2 * gap + 0.34, pos: [X, 0, z - 0.16], rot: [0, 0, 0], tint: CORAL, thick: 0.3, bevel: 0.1, radius: 0.24, shadow: 0.7, alpha: smooth((t - land - 10) / 6), glow: 0.24, gain: 0.96 });
    TRI.forEach((r, n) => { const a = t - (F(29) + 10 + n * 6), k = inout(ramp(a, 0, 50), 2.5), p = lerp3([r.c[0], r.c[1], 0.1], [X, (1 - n) * (H + gap), z], k), arc = Math.sin(k * Math.PI), al = smooth(a / 4) * (1 - ease(t, land + 16, land + 24)); if (al > 0) E.slab({ src: P.k.src, uv: r.uv, w: mix(r.w, Wd, k), h: mix(r.h, H, k), pos: [p[0], p[1] + arc * (1 - n) * 0.8, p[2] + arc * 2.4], rot: [arc * -16, arc * (n - 1) * -30, arc * (n - 1) * 12], tint: CORAL, thick: 0.22, bevel: 0.08, radius: 0.16, shadow: 0.5 * arc, spread: 1.4, alpha: al }); }); void whole; void u; }
  word(E, 'One picture.', { size: 1.42, pos: [-0.75, -0.42, 1.6], align: 'left', in: F(29, 3) + 8, out: LEAD.full - 14, leave: 'fly' }); motes(E, t, 24, { at: [0, 0, 4], size: [18, 10, 8], col: [1, 0.8, 0.5], k: 0.55 });
});

lead('several', LEAD.several, F(27), camSev, 'several', { prev: 'panel' });

// — 6 · the whole page: from the stars to the sea floor —
const camFull = view([[CUT.full - 60, { x: 640, y: 360, w: 1500, yaw: 1, pitch: 1, ap: 0.42 }], [F(31, 3), { w: 1460, yaw: -2 }], [F(33) - 260, { y: 480, w: 1340, yaw: 2 }], [F(33) - 100, { y: 480, w: 1320, yaw: 3 }], [F(33) - 40, { x: 640, y: 360, w: 1240, yaw: 0, pitch: 0, roll: 0, sy: 0, ap: 0.32, exact: 1 }], [F(33) - 10, { exact: 1 }]], 30);
shot(CUT.full, F(33) - 20, (E, t) => { aim(E, camFull(t), t, { seed: 6, wob: 1 - ease(t, F(33) - 100, F(33) - 40) }); room(E, t, 'page', { stars: 1 }); page(E, 'full'); });
lead('full', LEAD.full, CUT.full, camFull, 'page');
const LONG = 128, S0 = F(33) - 20, way = keys([[S0, { x: 0 }], [F(33) + 30, { x: 2 }], [F(37), { x: 56.5 }], [F(39, 3), { x: 117 }], [LEAD.chat, { x: 122 }]], 46), tilt = keys([[S0, { x: 0, y: 0, w: 16.3, roll: 0 }], [F(33) + 44, { x: 20, y: 0.3, w: 15.4, roll: -0.6 }], [F(34, 3), { x: 25, y: -1, w: 14.4, roll: 1.4 }], [F(35, 3), { x: 21, y: 1, w: 14.8, roll: -1.4 }], [F(36, 3), { x: 26, y: 0.5, w: 14.2, roll: 1 }], [F(37, 1, 20), { x: 18, y: 0, w: 15, roll: 0 }], [F(38, 1), { x: 24, y: 1, w: 14.4, roll: -1.4 }], [F(39), { x: 25, y: -0.9, w: 14.4, roll: 1.4 }], [F(39, 3), { x: 18, y: 0, w: 15, roll: 0 }]], 48);
const FOG = [[0, '#0a0420'], [18, '#0c1a4a'], [30, '#1a4fae'], [44, '#6aa6e8'], [56, '#e8b48e'], [63, '#6fd2dc'], [72, '#0f7fae'], [92, '#07356f'], [108, '#031c33'], [128, '#02100f']].map(([s, c]) => [s, hex(c)]), fogAt = (s) => { for (let i = 1; i < FOG.length; i++) if (s < FOG[i][0]) return lerp3(FOG[i - 1][1], FOG[i][1], smooth((s - FOG[i - 1][0]) / (FOG[i][0] - FOG[i - 1][0]))); return FOG.at(-1)[1]; };
const strip = (i, k) => `/strips/${k}-${String(i).padStart(2, '0')}.jpg`;
shot(F(33) - 20, LEAD.chat, (E, t) => {
  const s = way(t).x, v = tilt(t), pull = inout(ramp(t, F(39, 4), F(40) + 16), 3), a = (v.x * (1 - pull) * Math.PI) / 180, d = v.w * Math.pow(150 / v.w, pull), c = 4.5 + s, mid = mix(-c, -LONG / 2, pull), w = wobble(t), ex = v.y * (1 - pull), sway = 0.012 * d * ease(t, S0, S0 + 40) * (1 - pull);
  const look = [ex * 0.35, mid - Math.tan(a) * d * 0.72, 0], eye = [ex + w[0] * sway, mid + w[1] * sway, d]; E.camera({ eye, look, roll: v.roll * (1 - pull) + 90 * pull, focus: Math.hypot(eye[1] - look[1], d) * 0.92, ap: 0.1 * (1 - pull) });
  const fog = fogAt(c + 12), deep = smooth((c - 60) / 6); room(E, t, 'page', { to: 'yours', k: smooth((c - 30) / 60) * (1 - pull), level: 0.9, stars: mix(1, 0, smooth((c - 10) / 20)) + pull * 0.8 });
  E.ribbon({ pos: [0, 0, 0], long: LONG, pieces: pull > 0.04 ? ['/strips/mid.jpg'] : [...Array(15)].map((_, i) => strip(i, i * 8.533 > c + 13 || i * 8.533 + 8.5 < c - 6 ? 'half' : 'full')), roll: Math.min(LONG + 1, c + 26 + 90 * pull), r0: 1.1, grow: 0.05, wind: 11, see: pull > 0.04 ? null : [c - 10, c + 44], at: c, fog: 0.0011 * (1 - pull) * ease(t, S0 + 10, S0 + 70), fogCol: fog, gloss: 0.8 });
  // through the surface: the water throws a few drops at the lens
  const sp = t - F(37); if (sp > -10 && sp < 74) { const B = []; for (let i = 0; i < 8; i++) { const an = i * 2.4 + 0.4, q = out(Math.max(0, sp + 6) / 60, 2), g = Math.max(0, sp) / 60; B.push([ex * 0.5 + Math.cos(an) * (0.6 + 4.6 * q), mid - 6.4 + Math.sin(an) * (0.4 + 2.9 * q) - g * g * 2.4 + q * 1.8, 2.2 + (i % 4) * 0.8 * q, (0.5 - 0.035 * i) * (1 - 0.35 * g) * smooth((sp + 10) / 12)]); } E.drop({ balls: B, melt: 0.5 * (1 - ramp(sp, 0, 30)) + 0.05, tint: [0.4, 0.95, 1], stain: 0.3, alpha: 1 - ramp(sp, 50, 74), wobble: 1 }); }
  if (pull > 0.6) { line(E, 'One page.', { x: -0.62, y: 0.42, size: 0.115, in: F(40) + 14, out: LEAD.chat - 12 }); line(E, 'One picture.', { x: 0.62, y: 0.42, size: 0.115, in: F(40, 2) + 14, out: LEAD.chat - 8 }); }
});

// — 7 · past the edge of the window —
const camChat = view([[F(41) - 30, { x: 640, y: 370, w: 1460, yaw: -4, pitch: 2, ap: 0.42 }], [F(41, 3), { x: 520, y: 380, w: 1240, yaw: -9, pitch: 3 }], [F(42, 1), { x: 420, y: 370, w: 1000, yaw: 0 }], [F(43), { x: 390, y: 370, w: 960, yaw: 9, pitch: 3 }]], 40);
shot(F(41), F(43), (E, t) => { const c = camChat(t), w = into(ramp(t, F(43) - 18, F(43)), 2.3); c.y += w * 640; aim(E, c, t, { seed: 7 }); room(E, t, 'edge'); const P = page(E, 'chat', { tint: [0.4, 0.25, 1] }); hand(E, t, P, { at: at.chat, size: 1.1 }); });
lead('chat', LEAD.chat, F(41), camChat, 'edge', { tint: [0.4, 0.25, 1] });
shot(F(43), F(44, 2) - 16, (E, t) => {
  const u = ramp(t, F(43), F(44, 2) - 16), H = 25.55, W = 8.65, i = 1 - out(ramp(t, F(43), F(43) + 26), 2.6), y = mix(H / 2 - 4.4, -H / 2 + 4.4, inout(ramp(t, F(43) - 6, F(44, 2) - 20), 1.8)), wp = into(ramp(t, F(44, 2) - 34, F(44, 2) - 16), 2.4); const v = { x: 640 + 250 - 30 * u + wp * AWAY, y: 360 - y * 80 - i * 520, w: mix(1420, 1360, u), yaw: mix(-13, -9, u), pitch: mix(-2, 4, u), ap: 0.5 }; aim(E, { z: 0, roll: 0, sx: 0, sy: 0, rack: 0, ...v }, t, { seed: 8 }); room(E, t, 'edge', { speed: 1.3 });
  E.slab({ src: '/strips/chat.jpg', w: W, h: H, pos: [-0.9, 0, 0], thick: 0.24, bevel: 0.09, radius: 0.3, tint: CORAL, shadow: 0.62, spread: 2.4, glow: 0.2, wipe: [0, -1, clamp(ramp(t, F(43) - 20, F(43, 4))), 0] });
  if (wp > 0) beside(E, 'wide', 1, { pos: [23.6, -y, 0] });
  line(E, 'Every', { x: 0.4, y: 0.1, size: 0.138, align: 'left', in: F(43) + 14, out: F(44, 2) - 32, leave: 'fly' }); line(E, 'message.', { x: 0.4, y: -0.19, size: 0.138, align: 'left', in: F(43) + 24, out: F(44, 2) - 30, leave: 'fly' }); motes(E, t, 22, { at: [2, y, 3], size: [16, 10, 6], col: [0.8, 0.7, 1], k: 0.6 });
});
const camWide = view([[CUT.wide - 40, { x: 640, y: 360, w: 1480, yaw: 1, pitch: 1, ap: 0.4 }], [CUT.wide + 140, { x: 640, y: 400, w: 1440, yaw: 4 }], [F(45) - 8, { x: 700, y: 350, w: 1240, yaw: 0, pitch: 2 }]], 34);
shot(CUT.wide, F(45) - 8, (E, t) => { aim(E, camWide(t), t, { seed: 9 }); room(E, t, 'edge', { shift: [0.4, 0] }); page(E, 'wide', { tint: [0.4, 0.25, 1] }); });
lead('wide', LEAD.wide, CUT.wide, camWide, 'edge', { prev: 'chat', tint: [0.4, 0.25, 1] });
const run = keys([[F(45) - 40, { x: 640, y: 350, w: 1240, yaw: 0, pitch: 2, ap: 0.5 }], [F(45) + 20, { x: 900, y: 400, w: 1380, yaw: -12, pitch: 1 }], [F(46, 2), { x: 3300, y: 400, w: 1380, yaw: -13, pitch: 0, roll: 0 }], [F(46, 4), { x: 4040, y: 400, w: 1440, yaw: -6, pitch: 1 }], [LEAD.words, { x: 4060, y: 400, w: 1500, yaw: -2 }]], 46);
shot(F(45) - 8, LEAD.words, (E, t) => { // the same board, all twelve months of it, and we walk along it
  const c = run(t), l = into(ramp(t, LEAD.words - 16, LEAD.words), 2.2); c.w *= mix(1, 0.88, l); aim(E, c, t, { seed: 10 }); room(E, t, 'edge', { to: 'words', k: ease(t, F(46, 2), LEAD.words), shift: [c.x * 0.0002, 0] });
  E.slab({ src: '/strips/wide.jpg', w: 58.75, h: 9, pos: [(4700 / 2 - 640) / 80, 0, 0], thick: 0.24, bevel: 0.08, tint: CORAL, shadow: 0.6, spread: 2.6, glow: 0.24 });
});
