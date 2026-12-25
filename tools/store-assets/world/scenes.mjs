// The world of the store pictures. One idea: two panes, as in the logo. A page
// lies below, with teal edges; the piece lifted off it floats above, coral.
// One warm lamp from the upper left, a rose one from the right, a cyan rim.
// The floor walks through the logo's colours from picture to picture.
const D = Math.PI / 180;
/** Turned round z, then x, then y, in degrees: the pane's own three axes. */
export const turn = ([x, y, z]) => {
  const [a, b, c] = [x * D, y * D, z * D];
  const rx = ([p, q, r]) => [p, q * Math.cos(a) - r * Math.sin(a), q * Math.sin(a) + r * Math.cos(a)];
  const ry = ([p, q, r]) => [p * Math.cos(b) + r * Math.sin(b), q, -p * Math.sin(b) + r * Math.cos(b)];
  const rz = ([p, q, r]) => [p * Math.cos(c) - q * Math.sin(c), p * Math.sin(c) + q * Math.cos(c), r];
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => ry(rx(rz(v))));
};
export const PAGE = { tint: '#19d8c0', round: 0.4, margin: 0.11, thick: 0.16, bevel: 0.05, depth: 0.9, neon: 0.55 };
export const PIECE = { tint: '#ff3546', round: 0.36, margin: 0.11, thick: 0.3, bevel: 0.075, depth: 0.9, neon: 0.6 };
/** A place on a pane: css pixels of its picture (of `view`), `lift` above it. */
export const on = (pane, [w, h], [x, y], lift = 0) => {
  const R = turn(pane.turn), W = pane.size[0] - 2 * pane.margin, k = W / w, l = [(x - w / 2) * k, (h / 2 - y) * k, lift];
  return pane.at.map((v, i) => v + R[0][i] * l[0] + R[1][i] * l[1] + R[2][i] * l[2]);
};
/** A piece cut out of a pane's picture, as large as it is there times `grow`,
 *  `shift` moves it over the floor, to the right and to the front. */
export const cut = (pane, view, [l, t, r, b], { lift = 1.4, grow = 1, tilt = [0, 0, 0], shift = [0, 0], ...rest }) => ({
  ...PIECE, size: [((r - l) * (pane.size[0] - 2 * pane.margin)) / view[0] * grow + 2 * PIECE.margin], at: on(pane, view, [(l + r) / 2, (t + b) / 2], lift).map((v, i) => v + [shift[0], 0, shift[1]][i]), turn: pane.turn.map((v, i) => v + tilt[i]), ...rest,
});
/** The three lamps. `warm` is the large one: from the right, out of the way of
 *  every reflection, so the pictures stay clear and shadows fall to the left. */
const lamps = (warm = [1.05, 1, -0.28], power = 17) => [
  { from: warm, size: [0.36, 0.28], power, colour: '#fff3ea', soft: 0.08 },
  { from: [1, 0.42, 0.35], size: [0.14, 0.9], power: 5, colour: '#ffc9ee', soft: 0.06 },
  { from: [-1, 0.32, 0.35], size: [0.1, 0.9], power: 5, colour: '#8ff6ff', soft: 0.05 },
];
const P = '/out/photos/';
/** One stretch of the floor's walk through the colours: left, middle, right. */
const world = (left, middle, right, sky, more = {}) => ({
  sky: { top: sky[0], middle: sky[1], low: sky[2], power: 0.55 }, lamps: lamps(), disperse: 0.03,
  floor: { colour: middle, gloss: 0.35, rough: 0.2, fade: 40, pools: [{ at: [-6.4, 0], size: [4, 9], colour: left }, { at: [6.6, -1.5], size: [4.6, 9], colour: right }] }, ...more,
});
const V = [1120, 700];

const page = { ...PAGE, picture: 0, size: [6.3], at: [2.25, 0.4, 1.15], turn: [-90, 0, 11] };
const long = { ...PAGE, picture: 0, size: [3.4], at: [2.75, 0.4, 0.1], turn: [-90, 0, -34], round: 0.32 };
const parts = { ...PAGE, picture: 1, crop: [0, 0.02, 1, 0.62], size: [4.5], at: [-2.2, 0.4, 1.62], turn: [-90, 0, 8] };
const ticket = { ...PAGE, picture: 0, crop: [0.522, 0.252, 0.958, 0.826], size: [4.4], at: [2.95, 0.9, 0.6], turn: [-84, 0, -7] };
const plan = { ...PAGE, picture: 0, size: [7.0], at: [-1.35, 0.4, 2.35], turn: [-90, 0, 9] };
const gallery = { ...PAGE, picture: 0, size: [7.2], at: [1.0, 0.4, 1.6], turn: [-90, 0, 9] };

const stops = { ...PAGE, picture: 0, size: [8.0], at: [0.9, 0.4, 1.55], turn: [-90, 0, 9] };
const read = { ...PAGE, picture: 0, size: [7.2], at: [1.0, 0.4, 1.5], turn: [-90, 0, 11] };
// The two captures alone: the bar above them carries dates, and those age.
const both = { ...PAGE, picture: 0, crop: [137 / 1240, 139 / 775, 1103 / 1240, 743 / 775], size: [7.8], at: [1.0, 0.4, 2.05], turn: [-90, 0, 8] };
// The converter without the list of pages at its left.
const batch = { ...PAGE, picture: 0, crop: [322 / 1240, 96 / 775, 1232 / 1240, 745 / 775], size: [7.6], at: [1.15, 0.4, 2.15], turn: [-90, 0, 9] };
const far = { ...PAGE, picture: 0, size: [6.7], at: [3.1, 0.4, 0.85], turn: [-90, 0, 13] };

export const SCENES = {
  copied: {
    ...world('#a5123f', '#cf2145', '#ff6f55', ['#ff9a8c', '#d23c60', '#3a0a22']),
    pictures: [P + 'page.png', P + 'piece.png'],
    camera: { eye: [-0.7, 11, 7], at: [0.1, 0.8, 0.25], fov: 29 },
    panes: [page],
  },
  whole: {
    ...world('#f2545f', '#c22f86', '#6d35d0', ['#ff9ab8', '#b03aa0', '#2a0a3a']),
    pictures: [P + 'long.png', P + 'several.png'],
    camera: { eye: [0, 12.5, 5], at: [0, 0.4, 0.2], fov: 32 },
    panes: [long, parts],
  },
  studio: {
    ...world('#7a2fd0', '#5a3fd8', '#3a63ea', ['#b9a2ff', '#5a48d0', '#120a3a']),
    pictures: [P + 'private.png'],
    camera: { eye: [0.2, 11, 7], at: [0, 0.6, 0.2], fov: 29 },
    panes: [ticket],
  },
  clipboard: {
    ...world('#0a86b8', '#078a92', '#0fa06f', ['#8fe9dc', '#0c8a90', '#022a2c']),
    pictures: [P + 'kept.png'],
    camera: { eye: [-0.5, 11, 7], at: [0, 0.7, 0.3], fov: 29 },
    panes: [plan],
  },
  found: {
    ...world('#0a7fae', '#067a86', '#0f9a72', ['#7fe9dc', '#0c7a86', '#021f26']),
    pictures: [P + 'asked.png', P + 'found.png'],
    camera: { eye: [-0.4, 11, 7], at: [0, 0.7, 0.3], fov: 29 },
    panes: [gallery],
  },

  // ── Spares ──────────────────────────────────────────────────────────────
  /** Three places on the page, marked. */
  several: {
    ...world('#d92f6b', '#a92fc0', '#5d3be0', ['#ffa8d0', '#9a3ac0', '#22083a']),
    pictures: [P + 'several.png'],
    camera: { eye: [-0.4, 11, 7], at: [0, 0.8, 0.2], fov: 29 },
    panes: [stops],
  },
  /** The tab while it is filmed; the picture gives its own light. */
  record: {
    ...world('#3150e0', '#1b6fe0', '#0f9fdc', ['#a8d8ff', '#2f86dd', '#06203f']),
    pictures: [P + 'cut.png'], lamps: lamps(undefined, 9),
    camera: { eye: [0.3, 11, 7], at: [0, 0.6, 0.2], fov: 29 },
    panes: [{ ...PAGE, picture: 0, crop: [0.075, 0.225, 0.925, 0.97], size: [6.15], at: [2.1, 0.4, 0], turn: [-90, 0, -7], glow: 0.95 }],
  },
  /** A view of the sea for the glass of the panel to lie on. */
  panel: {
    ...world('#ee5f34', '#e24468', '#a544d8', ['#ffd9b8', '#f08a7a', '#4a1840']),
    pictures: ['/art/lagoon.jpg', '/art/dunes.jpg'],
    camera: { eye: [0, 11, 7], at: [0, 0.6, 0.2], fov: 29 },
    panes: [{ ...PAGE, picture: 1, size: [7.4], at: [1.7, 0.4, 1.75], turn: [-90, 0, -12] }],
  },
  /** The words, taken off the page without the picture. */
  words: {
    ...world('#e88a1a', '#f0662f', '#d93a5c', ['#ffd9a0', '#f0884a', '#4a1408']),
    pictures: [P + 'plain.png'],
    camera: { eye: [-0.6, 11, 7], at: [0, 0.8, 0.25], fov: 29 },
    panes: [read],
  },
  /** Before and after side by side, what changed is ringed. */
  compare: {
    ...world('#0f8f7a', '#1572c4', '#4a45e0', ['#9fe8f0', '#2f7ad0', '#061a40']),
    pictures: [P + 'compare.png'],
    camera: { eye: [-0.3, 11, 7], at: [0, 0.7, 0.3], fov: 29 },
    panes: [both],
  },
  /** Five pictures made smaller at once. */
  convert: {
    ...world('#07865f', '#0b8aa4', '#2f6fe8', ['#b8f5e0', '#30b0b8', '#04282a']),
    pictures: [P + 'convert.png'],
    camera: { eye: [-0.2, 11, 7], at: [0, 0.7, 0.25], fov: 29 },
    panes: [batch],
  },
  /** The work goes on below, the pinned picture stays above it (live). */
  pin: {
    ...world('#3a5df0', '#6a45ea', '#c040c8', ['#c8b8ff', '#7058d8', '#140a40']),
    pictures: [P + 'plan.png'],
    camera: { eye: [0, 11, 7], at: [0, 0.6, 0.2], fov: 29 },
    panes: [{ ...PAGE, picture: 0, size: [8.2], at: [-0.7, 0.4, 2.15], turn: [-90, 0, 7] }],
  },
  /** Everything ever captured, in a fan, and all of it here. */
  stays: {
    ...world('#141f6e', '#1b1a5c', '#4a1a7a', ['#5a6ad0', '#2a2a80', '#04041a']), lamps: lamps(undefined, 11),
    pictures: ['train', 'lagoon', 'aurora', 'dunes', 'pines', 'violet', 'dawn'].map((n) => `/art/${n}.jpg`),
    camera: { eye: [0, 7.2, 10.8], at: [0, 2.05, 0], fov: 27 },
    panes: [0, 5, 2, 1, 4, 3].map((n, i) => ({ ...PAGE, tint: ['#ff3546', '#a04cff', '#19d8c0', '#2f8cff', '#ffb020', '#ff3546'][i], picture: n, size: [3.3], round: 0.3, at: [-3.0 + i * 1.5, 1.2 + i * 0.1, 1.35 - i * 0.62], turn: [-14, -34, 0], glow: 0.9 })),
  },

  // ── Tiles ───────────────────────────────────────────────────────────────
  /** The colours alone, for the words and icons of the small tile. */
  mark: {
    view: [440, 280],
    ...world('#3a1fb8', '#4a35d8', '#1f6cf0', ['#b8b0ff', '#5a50e0', '#0c0a40']),
    camera: { eye: [0, 11, 8.4], at: [0, 1.1, 0], fov: 32 },
    panes: [],
  },
  /** The whole walk of colours, with the first picture's page. */
  marquee: {
    view: [1400, 560],
    ...world('#a5123f', '#d02f7e', '#4a3af0', ['#ffb0b0', '#c040a0', '#200838']),
    pictures: [P + 'page.png', P + 'piece.png'],
    camera: { eye: [0.2, 11, 7], at: [0, 0.8, 0.25], fov: 23 },
    panes: [far],
  },
};
