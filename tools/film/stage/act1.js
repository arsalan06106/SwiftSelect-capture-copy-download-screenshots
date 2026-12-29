// What it is · What it does · Capture an area
import { LEAD, lead, keys, px, hex, shot, mark, F, SHOTS, view, room, page, beside, AWAY, hand, word, aim, piece, motes, mix, ramp, smooth, ease, inout, out, into, spring, lerp3, lockup, WHITE, PEARL, CORAL } from './kit.js';
import { MARK, TILE } from '../timeline.mjs';

// — 1 · what this is: the mark, the name, one line —
shot(F(1), F(5), (E, t) => {
  const gone = into(ramp(t, F(5) - 24, F(5)), 2.2), up = 0.95, sl = inout(ramp(t, MARK + 24, MARK + 66), 2.4), LK = lockup(E, 1.5, 1.62), p = spring(t - 2, 1.5, 0.45);
  E.camera({ eye: [Math.sin(t * 0.006) * 0.5, 0.1, mix(17.4, 16.4, ramp(t, 0, F(5))) * mix(1, 0.88, gone)], look: [0, 0, 0], focus: 16.4, ap: 0.12 });
  room(E, t, 'letgo', { level: mix(0.62, 1, ease(t, 0, 40)), to: 'kept', k: ease(t, F(4), F(5)) * 0.6, scale: 0.95 }); motes(E, t, 40, { at: [0, 0, 3], size: [20, 11, 14], r: 0.02, col: [1, 0.78, 0.65], k: 0.6 });
  mark(E, [mix(0, LK.mark, sl), up + 0.1 + Math.sin(t * 0.03) * 0.05, 0], 1.5 * mix(0.25, 1, p), { alpha: smooth((t + 1) / 5) * (1 - ramp(t, F(5) - 14, F(5) - 2)), toss: [MARK, F(3) - 36] });
  word(E, 'SwiftSelect', { track: -0.036, size: 1.62, pos: [LK.name, up - 0.5, 0.2], align: 'left', in: MARK + 38, step: 1.6, out: F(5) - 24, leave: 'fly' });
  word(E, 'Screenshots and screen recordings for Chrome', { size: 0.62, weight: 620, track: -0.022, pos: [0, -2.35, 0.2], in: F(2) - 14, step: 0.7, how: 'rise', out: F(5) - 28, outStep: 0.3 });
});

// — 2 · what it does: six things, each with its own picture, icon and name —
const DOES = [['region', 'Capture', 'An area or the full page'], ['text', 'Copy Text', 'Words out of any area'], ['clipboard', 'Clipboard', 'Everything you copied'], ['annotate', 'Studio', 'Draw, crop, hide details'], ['record', 'Record', 'The tab as a video'], ['gallery', 'Gallery', 'Find it by any word']];
const START = { x: 640, y: 300, z: 0, w: 1700, yaw: 4, pitch: 2, roll: 0, sx: 0, sy: 0, ap: 0.3, rack: 0 };
const PLACE = (i) => [((i % 3) - 1) * 5.05, i < 3 ? 2.42 : -1.82], OVER = { x: 640, y: 360, z: 0, w: 1290, yaw: 0, pitch: 0, roll: 0, sx: 0, sy: 0, ap: 0.2, rack: 0 };
shot(F(5), LEAD.area, (E, t) => {
  const c = START, g = inout(ramp(t, LEAD.area - 46, LEAD.area), 2.4), v = {}; for (const n in OVER) v[n] = mix(OVER[n], c[n], g); v.w *= mix(1, 0.965, ramp(t, F(5), LEAD.area)); aim(E, v, t, { seed: 1, wob: 0.6 });
  room(E, t, 'kept', { to: 'letgo', k: mix(0.4, 0, ease(t, F(5), F(5) + 50)) + g, level: 0.95 }); motes(E, t, 26, { at: [0, 0, 4], size: [18, 10, 8], col: [0.7, 0.85, 1], k: 0.5 });
  const order = [1, 2, 3, 4, 5, 0]; for (const i of order) { const u = t - TILE(i) + 4; if (u < 0) continue; const first = i === 0, p = spring(u, 1.7, 0.55), a = smooth(u / 6) * (first ? 1 : 1 - ease(t, LEAD.area - 46, LEAD.area - 22)), [x, y] = PLACE(i), G = first ? g : 0, said = 1 - ease(t, LEAD.area - 50, LEAD.area - 34), now = Math.exp(-Math.max(0, u - 4) / 30);
    const pos = lerp3([x, y + Math.sin(t * 0.02 + i) * 0.03, 2.4 * (1 - p)], [0, 0, 0], G), o = { w: mix(4.3, 16, G) * mix(0.6, 1, p), h: mix(2.42, 9, G) * mix(0.6, 1, p), pos, rot: [(1 - p) * -26, (1 - p) * ((i % 3) - 1) * -30, 0], radius: mix(0.2, 0.28, G), thick: mix(0.14, 0.2, G), bevel: mix(0.06, 0.08, G), shadow: 0.55, spread: mix(1.4, 2.6, G), glow: 0.12 + 0.3 * now, gain: 0.96 };
    E.slab({ ...o, src: `/cards/does${i}.jpg`, tint: first ? CORAL : [0.3, 0.5, 1], alpha: a }); if (G > 0.02) page(E, 'go-area', { ...o, alpha: smooth(G * 1.6) });
    if (said > 0.01) { const [sign, name, what] = DOES[i], X = x - 2.1, Y = y - 1.82, hop = spring(u - 6, 2.4, 0.42); E.sprite({ src: `/mark/i-${sign}.png`, pos: [X + 0.4, Y, 0.1], h: 0.8 * mix(0.4, 1, hop), alpha: a * said }); word(E, name, { size: 0.5, weight: 740, track: -0.035, align: 'left', pos: [X + 0.98, Y + 0.05, 0.1], in: TILE(i) + 6, step: 0.7, how: 'rise', alpha: said }); word(E, what, { size: 0.315, weight: 580, track: -0.014, align: 'left', pos: [X + 0.98, Y - 0.35, 0.1], in: TILE(i) + 12, step: 0.4, how: 'rise', alpha: said }); } }
});

// — 3 · one area: press, drag, let go —
const AR = piece(545, 133, 1184, 548), a0 = SHOTS.area, camA = view([[F(11) - 60, { x: 640, y: 360, w: 1560, yaw: -8, pitch: 3, ap: 0.4 }], [F(12), { x: 640, y: 350, w: 1440, yaw: -5, pitch: 2 }], [F(14) - 6, { x: 680, y: 350, w: 1180, yaw: 1 }], [F(14, 3), { x: 640, y: 480, w: 1240, yaw: 2, pitch: 0 }], [F(15, 4), { x: 640, y: 480, w: 1240, yaw: -1 }], [F(16, 3), { x: 640, y: 380, w: 1500, yaw: -5, pitch: 2 }], [F(19), { x: 660, y: 370, w: 1500, yaw: -7 }]], 44);
shot(F(11), F(19), (E, t) => {
  const hit = t > F(14) ? Math.exp(-(t - F(14)) / 14) * smooth((t - F(14)) / 3) : 0, w = into(ramp(t, F(19) - 18, F(19)), 2.4), c = camA(t); c.w *= 1 - 0.03 * hit; c.x += w * AWAY; aim(E, c, t); room(E, t, 'letgo', { to: 'precise', k: ease(t, F(16), F(19)), level: mix(0.82, 1.06, ease(t, F(14) - 1, F(14) + 12)) + 0.3 * hit, scale: 0.95 });
  const P = page(E, 'area'); hand(E, t, P, { at: a0, size: 1.1 }); motes(E, t, 26, { at: [0, 0, 4], size: [18, 10, 10], r: 0.02, col: [1, 0.7, 0.5], k: 0.55 }); if (w > 0) beside(E, 'snap', 1);
  // what was captured comes off the page, and is taken along
  const u = t - F(16) - 8; if (u > 0) { const k = spring(u, 1.3, 0.6), g = into(ramp(t, F(19) - 44, F(19) - 6), 2.1); E.slab({ src: P.k.src, uv: AR.uv, w: AR.w, h: AR.h, pos: lerp3(lerp3([AR.c[0], AR.c[1], 0.12], [AR.c[0] - 0.2, AR.c[1] + 0.2, 2.4], k), [13, 6, 9], g), rot: [k * -6 - g * 20, k * 9 + g * 40, k * -2 - g * 16], thick: 0.26, bevel: 0.1, radius: mix(0.05, 0.34, Math.min(1, Math.max(0, k))), tint: CORAL, shadow: 0.7 * Math.min(1, k) * (1 - g), spread: 2.4, sy: 1.1, glow: 0.2, alpha: smooth(u / 3) }); }
});
// before it: the icon in the browser's bar, the click, and the toolbar that comes
const BAR_ = keys([[LEAD.area - 10, START], [LEAD.area + 120, { x: 660, y: 300, w: 1680, yaw: 2 }], [F(11), { yaw: -2 }]], 24);
lead('area', LEAD.area, F(11), camA, 'letgo', { from: BAR_, soft: false, over: (E, t, P) => { const u = t - LEAD.area, q = spring(u - 4, 1.8, 0.55), al = smooth((u - 4) / 8) * (1 - ease(t, F(11) - 60, F(11) - 30)), hit = t > SHOTS['go-area'] + 84 ? Math.exp(-(t - SHOTS['go-area'] - 84) / 8) : 0; if (al <= 0) return;
  E.slab({ pos: px(1036, -64, 0.2), w: 3.55 * mix(0.6, 1, q), h: 0.98, radius: 0.49, clear: 1, plain: 1, frost: 0.72, milk: 0.76, bevel: 0.19, thick: 0.16, tint: [1.05, 1.03, 1.08], edge: 0.7, shadow: 0.4, spread: 0.8, alpha: al, gloss: 1.1 });
  E.sprite({ src: '/mark/toss00.png', pos: px(1132, -65, 0.36), h: 1.02 * (1 - 0.14 * hit) * mix(0.5, 1, q), alpha: al }); word(E, 'SwiftSelect', { size: 0.42, weight: 700, track: -0.03, align: 'left', pos: px(912, -53, 0.36), alpha: al, ink: hex('#17132e', 1), ink2: hex('#17132e', 1) }); } });
