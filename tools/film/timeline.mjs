// The one clock of the film. Picture and sound both read from here, so they
// cannot drift apart. 60 pictures a second, 112.5 beats a minute: a beat is
// 32 pictures, a bar 128.
export const FPS = 60, BEAT = 32, BAR = 128, BARS = 136, TAIL = 150;
/** Bars put in later, for titles and results that need time: [before this bar, how many]; fewer than none takes bars out.
    The bars keep the numbers they had; raw() says where they lie now. From 1000 on a number is a place already. */
export const EXTRA = [[5, -1], [19, -2], [20, 1], [23, 1], [27, -1], [31, 2], [33, 2], [41, 2], [43, 1], [45, 3], [47, 2], [56, 5], [58, 1], [59, 1], [62, 1], [69, -4], [73, 1], [75, 1], [80, 1], [85, 3], [87, 2], [88, 2], [91, 3], [92, 2], [103, 1], [108, 2], [111, 1], [112, 1], [117, -2], [136, 1]];
/** Where a take stands still, so that one can look: [at its picture, for how many]. */
export const HOLDS = { panel: [[110, 128], [204, 256]], convert: [[100, 128]], pin: [[100, 128], [236, 128]], pull: [[136, 128]], private: [[200, 128]], marks: [100, 196, 292, 424, 516, 612].map((k) => [k, 64]), looks: [60, 92, 124, 156].map((k) => [k, 32]), record: [52, 84, 116, 150].map((k) => [k, 64]) };
/** From a take's own pictures to the film's, and back. */
export const later = (take, k) => (HOLDS[take] ?? []).reduce((s, [a, n]) => s + (k > a ? n : 0), k);
export const earlier = (take, u) => { for (const [a, n] of HOLDS[take] ?? []) { if (u <= a) return u; if (u < a + n) return a; u -= n; } return u; };
export const raw = (bar) => (bar >= 1000 ? bar - 1000 : EXTRA.reduce((b, [n, k]) => b + (bar >= n ? k : 0), bar));
/** The k-th bar put in after a bar. */
export const X = (bar, k = 1) => 1000 + raw(bar) + k;
/** The picture at bar, beat, and pictures after that. */
export const F = (bar, beat = 1, plus = 0) => (raw(bar) - 1) * BAR + (beat - 1) * BEAT + plus;
export const END = F(BARS + 1) + TAIL;
/** Before a feature is shown, the click that begins it: from here to the feature's own bar. */
export const LEAD = { area: F(11) - 256, several: F(27) - 256, full: F(31) - 256, chat: F(41) - 256, wide: F(44, 2, -16), words: F(47) - 256, private: F(69), looks: F(87) - 128, record: F(91) - 256, gallery: F(103) - 128, compare: F(107, 3), convert: F(111) - 128 };
/** A click on Full Page or Full Width starts at once: there the feature follows on the click. */
export const CUT = { full: LEAD.full + 172, wide: LEAD.wide + 212 };

export const CHAPTERS = [
  ['hold', 1, 'What SwiftSelect is'], ['river', 5, 'What it does'], ['letgo', 11, 'Capture an area', 'area'], ['precise', 19, 'Snap and shapes'], ['several', 27, 'Several areas in one picture', 'several'],
  ['page', 31, 'Full page', 'full'], ['edge', 41, 'A whole chat, and the full width', 'chat'], ['words', 47, 'Copy text', 'words'], ['clip', 55, 'Clipboard'], ['yours', 69, 'Hide private details'],
  ['studio', 79, 'Studio: draw, crop, dress up'], ['film', 91, 'Record the tab', 'record'], ['kept', 103, 'Gallery: search, compare, convert', 'gallery'], ['all', 115, 'Light and dark'], ['end', 125, 'Where to get it'],
].map(([id, bar, title, lead], i, all) => { const from = (c) => LEAD[c[3]] ?? F(c[1]); return { id, bar, title, from: from(all[i]), to: i + 1 < all.length ? from(all[i + 1]) : END }; });

/** take: at = the film's picture on which the take's first picture falls. */
export const SHOTS = {
  area: F(11), snap: F(21) - 224, panel: F(22) - 32, shelf: F(55) + 96, several: F(27), full: CUT.full - 16, chat: F(41, 3) - 96, wide: CUT.wide - 16,
  words: F(47), cells: F(50) - 64, read: F(52), pin: F(57), pull: F(61), private: F(73) - 352, marks: F(80) - 128, crop: F(85), looks: F(87), join: F(90) - 192,
  record: F(94) - 640, live: F(94), player: F(98), wall: F(103), find: F(105) - 64, compare: F(108), convert: F(111), night: F(117), dark: F(119),
  'go-area': LEAD.area + 56, 'go-several': LEAD.several + 70, 'go-full': LEAD.full + 70, 'go-chat': LEAD.chat + 70, 'go-wide': LEAD.wide + 70, 'go-words': LEAD.words + 70, 'go-studio': LEAD.private + 62, 'go-looks': LEAD.looks, 'go-record': LEAD.record + 70, 'go-gallery': LEAD.gallery + 24, 'go-compare': LEAD.compare + 28, 'go-convert': LEAD.convert,
};

/** The first and the last picture card: when each thing on them comes. */
export const MARK = 14, TILE = (i) => F(5) + 6 + i * 2 * BEAT, CARD = F(130) + 8, STORE = F(134), GITHUB = F(134, 4), PRESS = F(136, 1, -40);

/** Every sound that belongs to something seen. `m` holds the marks of each take. */
export function cues(m) {
  const out = [], on = (f, name, o = {}) => out.push([f, name, o]);
  const T = (take, mark) => { const v = m[take]?.marks[mark]; if (v === undefined) throw new Error(`${take} has no ${mark}`); return SHOTS[take] + later(take, v); };
  const X = (take, mark) => { const k = m[take].marks[mark], p = m[take].track[Math.min(k, m[take].track.length - 1)]; return (p[0] / 1280) * 1.2 - 0.6; }; // where it is, for the ears
  const tap = (take, mark, o = {}) => on(T(take, mark), 'tap', { pan: X(take, mark), ...o });
  // the click that begins a feature
  for (const n of ['area', 'several', 'full', 'chat', 'wide', 'words', 'studio', 'looks', 'record', 'gallery', 'compare', 'convert']) { const g = 'go-' + n; if (m[g].marks.open !== undefined) { tap(g, 'open'); on(T(g, 'open') + 5, 'jelly', { v: 0.6, pan: 0.5 }); } for (const k of ['pick0', 'pick1']) if (m[g].marks[k] !== undefined) { tap(g, k); on(T(g, k) + 4, 'pip', { n: k === 'pick0' ? 'A5' : 'B5', v: 0.5 }); } tap(g, 'click', { v: 1.15 }); on(T(g, 'click') + 5, 'pip', { n: 'D6', v: 0.6, pan: X(g, 'click') }); }
  on(T('go-area', 'click') + 10, 'jelly', { v: 0.8, pan: 0.4 }); on(T('go-studio', 'click') + 12, 'jelly', { v: 0.8 });
  // 1 what it is: the mark drops in, the name opens beside it
  on(6, 'glide', { d: 0.4, v: 0.5 }); on(MARK, 'jelly', { v: 0.9 }); on(MARK, 'pop', { n: 'A5', v: 0.7 }); on(F(3), 'jelly', { v: 0.4 }); on(F(3), 'pop', { n: 'D6', v: 0.3 });
  // 2 what it does: six things, one after the other
  for (let i = 0; i < 6; i++) { on(TILE(i), 'clack', { n: ['B4', 'D5', 'F#5', 'A5', 'B5', 'D6'][i], v: 0.7, pan: ((i % 3) - 1) * 0.5 }); on(TILE(i) + 3, 'jelly', { v: 0.35, pan: ((i % 3) - 1) * 0.5 }); }
  // 3 one area
  on(LEAD.area - 24, 'glide', { d: 0.8 }); tap('area', 'press'); on(T('area', 'press'), 'stretch', { to: T('area', 'release'), v: 1 }); on(T('area', 'release'), 'release', { v: 1 }); on(T('area', 'release') + 20, 'copied', { n: 'D6' }); on(F(16), 'lift', { d: 1.1, v: 0.7 });
  // 4 precise
  on(F(19), 'glide', { d: 0.7 }); ['hop1', 'hop2', 'hop3', 'hop2b'].forEach((h, i) => on(T('snap', h) + 14, 'magnet', { n: ['B5', 'D6', 'E6', 'F#6'][i], pan: [-0.3, 0.1, 0.5, 0.1][i] })); on(T('snap', 'ctrl'), 'key', {}); on(T('snap', 'ctrl') + 6, 'magnet', { n: 'A5', pan: -0.6 });
  tap('snap', 'press'); on(T('snap', 'release') + 1, 'release', { v: 0.55 }); on(T('snap', 'release') + 20, 'copied', { n: 'A5', v: 0.8 });
  tap('panel', 'open'); on(T('panel', 'open') + 5, 'jelly', { v: 1 }); for (const [i, k] of ['1:1', '4:3', '16:9'].entries()) { tap('panel', k); on(T('panel', k) + 5, 'pip', { n: ['F#5', 'A5', 'B5'][i], pan: 0.35 }); }
  // 5 several
  for (let i = 0; i < 3; i++) { tap('several', 'press' + i); on(T('several', 'press' + i), 'stretch', { to: T('several', 'area' + i), v: 0.5 }); on(T('several', 'area' + i), 'pip', { n: ['F#6', 'A6', 'D7'][i], pan: i * 0.5 - 0.5 }); } on(T('several', 'release'), 'key', { v: 1.1, big: 1 }); on(T('several', 'release') + 2, 'release', { v: 0.7 }); [0, 6, 12].forEach((d, i) => on(F(29, 3) + d, 'clack', { pan: i * 0.4 - 0.4, n: ['D5', 'F#5', 'A5'][i] }));
  // 6 the whole page
  on(T('full', 'press') + 4, 'unroll', { to: T('full', 'release'), v: 0.8 }); on(T('full', 'release'), 'copied', { n: 'D6', v: 0.8 }); on(F(33, 1, -20), 'plunge', { d: 2.2 }); on(F(37), 'splash', { v: 1 }); for (let i = 0; i < 11; i++) on(F(37, 2) + i * 34 + ((i * 13) % 17), 'bubble', { v: 0.4 + ((i * 7) % 5) * 0.08, pan: Math.sin(i * 3.1) * 0.8, n: ['D5', 'F#5', 'A4', 'E5', 'B4'][i % 5] }); on(F(40), 'gong', { n: 'D2', v: 1 });
  // 7 past the edge
  tap('chat', 'press'); on(T('chat', 'press') + 5, 'unroll', { to: T('chat', 'release'), v: 0.6 }); on(T('chat', 'release'), 'copied', { n: 'B5', v: 0.7 }); on(F(43, 1), 'glide', { d: 0.9 }); on(T('wide', 'release'), 'copied', { n: 'E6', v: 0.7 }); on(F(45, 1, -8), 'slide', { d: 3.6 });
  // 8 words
  tap('words', 'press'); on(T('words', 'press'), 'stretch', { to: T('words', 'release'), v: 0.45 }); on(T('words', 'release'), 'release', { v: 0.45 }); for (let i = 0; i < 22; i++) on(T('words', 'release') + 10 + i * 3, 'type', { v: 0.5, pan: Math.sin(i * 1.7) * 0.6 }); on(T('cells', 'paste'), 'key', { v: 1.1, big: 1 }); for (let i = 0; i < 28; i++) on(T('cells', 'paste') - 46 + Math.round(i * 1.5), 'pip', { n: ['E5', 'F#5', 'A5', 'B5', 'D6'][i % 5], v: 0.28, pan: ((i % 4) / 3) * 1.2 - 0.6 });
  tap('read', 'press'); on(T('read', 'press'), 'stretch', { to: T('read', 'release'), v: 0.4 }); on(T('read', 'release'), 'release', { v: 0.45 }); tap('read', 'view'); on(T('read', 'view') + 5, 'jelly', { v: 0.7 }); 
  // 9 the clipboard
  on(F(55, 1, -14), 'glide', { d: 0.8 }); on(T('shelf', 'open') - 22, 'bubble', { n: 'B4', v: 0.6, pan: 0.8 }); tap('shelf', 'open'); on(T('shelf', 'open') + 5, 'jelly', { v: 0.9, pan: 0.6 }); for (const [k, n] of [['pictures', 'A5'], ['text', 'B5'], ['search', 'D6']]) { tap('shelf', k); on(T('shelf', k) + 5, 'pip', { n, v: 0.6, pan: 0.5 }); } for (const [f, k] of m.shelf.keys) if (k.length === 1) on(SHOTS.shelf + f, 'key', { v: 0.8, pan: 0.4 }); on(T('shelf', 'typed') + 4, 'copied', { n: 'B5', v: 0.5 }); tap('shelf', 'edit'); on(T('shelf', 'edit') + 6, 'jelly', { v: 0.8 }); on(F(57, 1, -20), 'glide', { d: 0.7 });
  tap('pin', 'pin'); on(T('pin', 'pin') + 5, 'clack', { n: 'A5' }); on(T('pin', 'pin') + 8, 'jelly', { v: 0.6 }); tap('pin', 'grab'); on(T('pin', 'grab') + 4, 'swish', { v: 0.5, pan: 0.2, pan1: -0.4 }); on(T('pin', 'drop'), 'clack', { n: 'D5', v: 0.6 }); tap('pin', 'grab2'); on(T('pin', 'throw') - 22, 'swish', { v: 1, pan: -0.3, pan1: 0.9 }); on(T('pin', 'throw') + 5, 'gulp', { pan: 0.8, v: 1.1 });
  on(T('pull', 'ear'), 'bubble', { n: 'B4', v: 0.6, pan: 0.8 }); tap('pull', 'open'); on(T('pull', 'open') + 5, 'jelly', { v: 0.9, pan: 0.6 }); tap('pull', 'grab'); on(T('pull', 'grab') + 6, 'gulp', { pan: 0.6, v: 0.6, up: 1 }); on(T('pull', 'grab') + 12, 'swish', { v: 0.6, pan: 0.7, pan1: 0 }); on(T('pull', 'drop'), 'clack', { n: 'F#5', v: 1 }); on(T('pull', 'drop') + 4, 'copied', { n: 'F#6', v: 0.6 });
  // 10 yours
  tap('private', 'press'); on(T('private', 'press') + 5, 'jelly', { v: 0.35 }); for (let i = 0; i < 4; i++) on(T('private', 'press') + 14 + i * 8, 'pip', { n: ['F#5', 'A5', 'B5', 'D6'][i], v: 0.35, pan: 0.2 }); tap('private', 'cover'); for (let i = 0; i < 4; i++) on(T('private', 'cover') + 8 + i * 8, 'cover', { n: ['D4', 'B3', 'A3', 'F#3'][i], v: 0.9, pan: 0.25 - i * 0.05 }); on(F(75), 'lock', { v: 0.8 }); on(F(75) + 8, 'jelly', { v: 0.5 });
  // 11 the Studio
  for (const k of ['rect', 'arrow', 'highlighter', 'counter', 'magnify', 'measure', 'select']) { tap('marks', 'tool-' + k); on(T('marks', 'tool-' + k) + 5, 'pip', { n: { rect: 'F#5', arrow: 'A5', highlighter: 'D6', counter: 'B5', magnify: 'E6', measure: 'C#6', select: 'D6' }[k], v: 0.6 }); }
  on(T('marks', 'rect'), 'pen', { to: T('marks', 'rect!'), v: 0.8 }); on(T('marks', 'arrow'), 'pen', { to: T('marks', 'arrow!'), v: 0.9 }); on(T('marks', 'arrow!'), 'clack', { n: 'A5', v: 0.7 }); on(T('marks', 'highlighter'), 'pen', { to: T('marks', 'highlighter!'), v: 1, fat: 1 }); for (let i = 0; i < 3; i++) { tap('marks', 'count' + i); on(T('marks', 'count' + i) + 5, 'pop', { n: ['A5', 'B5', 'D6'][i], pan: [0, 0.3, 0.5][i] }); } on(T('marks', 'magnify'), 'stretch', { to: T('marks', 'magnify!'), v: 0.45 }); on(T('marks', 'magnify!'), 'pop', { n: 'E6' }); on(T('marks', 'measure'), 'zip', { to: T('marks', 'measure!') }); on(T('marks', 'measure!'), 'clack', { n: 'E6', v: 0.7 });
  tap('crop', 'tool'); tap('crop', 'from'); on(T('crop', 'from'), 'slide', { d: 0.5, v: 0.6 }); on(T('crop', 'from!'), 'clack', { n: 'G5', v: 0.7 }); tap('crop', 'to'); on(T('crop', 'to'), 'slide', { d: 0.5, v: 0.6 }); on(T('crop', 'to!'), 'clack', { n: 'E5', v: 0.7 }); on(T('crop', 'done'), 'key', { big: 1, v: 1.1 }); on(T('crop', 'done') + 2, 'snip', {});
  for (let i = 1; i <= 5; i++) { tap('looks', 'look' + i); on(T('looks', 'look' + i) + 5, 'pop', { n: ['D5', 'F#5', 'A5', 'B5', 'D6'][i - 1], v: 0.9 }); } for (const k of ['add', 'gallery', 'pick0', 'pick1', 'join']) { tap('join', k); on(T('join', k) + 5, k === 'join' ? 'clack' : 'pip', { n: { add: 'E5', gallery: 'G5', pick0: 'B5', pick1: 'D6', join: 'A5' }[k], v: k === 'join' ? 1.2 : 0.6 }); } on(T('join', 'join') + 10, 'jelly', { v: 0.8 });
  // 12 film it
  for (const k of ['area', 'tab', 'recordSound', 'recordClicks']) { tap('record', k); on(T('record', k) + 5, 'pip', { n: { area: 'F#5', tab: 'B5', recordSound: 'D6', recordClicks: 'F#6' }[k], v: 0.55 }); } tap('record', 'go'); for (const [i, k] of ['count3', 'count2', 'count1'].entries()) on(T('record', k), 'count', { n: ['A4', 'A4', 'A4'][i] }); on(T('record', 'countend'), 'count', { n: 'A5', last: 1 }); tap('live', 'play'); for (let i = 1; i <= 4; i++) { tap('live', 'next' + i, { v: 1.1 }); on(T('live', 'next' + i) + 5, 'pop', { n: ['B5', 'D6', 'C#6', 'F#6'][i - 1], v: 0.7 }); }
  tap('player', 'play'); tap('player', 'from'); on(T('player', 'from'), 'zip', { to: T('player', 'from!') }); on(T('player', 'from!'), 'snip', { v: 0.8 }); tap('player', 'to'); on(T('player', 'to'), 'zip', { to: T('player', 'to!'), down: 1 }); on(T('player', 'to!'), 'snip', { v: 0.8 }); tap('player', 'gif'); on(T('player', 'gif') + 5, 'pop', { n: 'E6' });
  // 13 kept
  on(T('wall', 'scroll'), 'slide', { d: 1.5, v: 0.6 }); tap('find', 'press'); for (const [f, k] of m.find.keys) if (k.length === 1) on(SHOTS.find + f, 'key', { v: 0.95 }); on(T('find', 'typed') + 4, 'copied', { n: 'B5', v: 0.6 }); tap('find', 'view'); on(T('find', 'view') + 8, 'jelly', { v: 0.6 }); on(F(107, 1), 'gong', { n: 'F#3', v: 0.5 });
  tap('compare', 'press'); on(T('compare', 'press'), 'glass', { to: T('compare', 'release') }); for (let i = 0; i < 3; i++) { on(T('compare', 'next' + i), 'key', { v: 0.8 }); on(T('compare', 'next' + i) + 3, 'pip', { n: ['A5', 'B5', 'D6'][i], v: 0.6 }); } tap('convert', 'press'); for (let i = 0; i < 6; i++) on(T('convert', 'press') + 12 + i * 8, 'pip', { n: ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6'][i], v: 0.5 }); on(F(112), 'cut', { v: 0.8 }); on(F(112, 3), 'jelly', { v: 0.9 }); on(F(112, 3), 'pop', { v: 0.8 }); on(F(112, 3) + 16, 'pip', { n: 'D6', v: 0.6 }); tap('convert', 'grab'); on(T('convert', 'grab'), 'glass', { to: T('convert', 'grab') + 112 });
  // 14 all of it
  tap('night', 'toDark0'); on(T('night', 'toDark0') + 5, 'dusk', {}); tap('night', 'toLight1'); on(T('night', 'toLight1') + 5, 'dusk', { up: 1 }); tap('night', 'toDark2'); on(T('night', 'toDark2') + 5, 'dusk', {});
  for (let k = F(120); k < F(122); k += 16) on(k, 'cut', { v: 0.5, pan: Math.sin(k) * 0.6 }); for (let k = F(122); k < F(124); k += 8) on(k, 'cut', { v: 0.5, pan: Math.sin(k) * 0.8 }); on(F(124), 'inward', { d: 2 });
  // 15 where to get it
  on(F(125), 'gong', { n: 'D2', v: 0.9 }); on(CARD, 'jelly', { v: 0.9 }); on(CARD, 'pop', { n: 'A5', v: 0.6 }); on(STORE, 'release', { v: 0.8 }); on(STORE + 4, 'jelly', { v: 0.8 }); on(STORE + 20, 'copied', { n: 'D6', v: 0.7 }); on(GITHUB, 'clack', { n: 'A5', v: 0.7 }); on(GITHUB + 3, 'jelly', { v: 0.4 }); on(PRESS, 'tap', { v: 1.1 }); on(PRESS + 6, 'jelly', { v: 0.6 }); on(PRESS + 8, 'pip', { n: 'D6', v: 0.6 });
  return out.filter(([, , o]) => o.v !== 0).sort((a, b) => a[0] - b[0]);
}
