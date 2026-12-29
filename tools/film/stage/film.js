// The film. Which scenes are on at a picture, and nothing else.
import { shots, F } from './kit.js'; import './act1.js'; import './act2.js'; import './act3.js'; import './act4.js'; import './act5.js'; import { labels } from './labels.js';
const CARDS = [...Array(24)].map((_, i) => `/cards/${String(i).padStart(2, '0')}.jpg`), REEL = [...Array(8)].map((_, i) => `/cards/reel${i}.jpg`);
/** The chip is small: each set of small pictures is there only in the chapters that show it. */
const SETS = [['reel', REEL, F(96, 2), F(98)], ['cards', CARDS, F(103), F(125)]];
export async function prepare(E, f) { for (const [n, urls, a, b] of SETS) if (f >= a && f < b) await E.stack(n, urls, 1024, 576); else E.unstack(n); }
export function scene(E, t) { for (const s of shots) if (E.t0 >= s.from && E.t0 < s.to) s.fn(E, t); labels(E, t); }
/** Every picture belongs to one scene, or to two while they meet. Says where it does not. */
export const holes = (end) => { const L = shots.filter((s) => s.from < end).sort((a, b) => a.from - b.from), bad = []; let to = 0; for (const s of L) { if (s.from > to) bad.push([to, s.from]); to = Math.max(to, s.to); } if (to < end) bad.push([to, end]); return bad; };
