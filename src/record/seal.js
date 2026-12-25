/**
 * The mark on the lower rim of the dock (capture/dock.js): dot, dot, a longer
 * one, dot, dot. People need not see it. The recorder knows it when it sees
 * it, and that is how it tells
 *
 *   - which picture still has the dock in it and which has not any more: a
 *     message comes sooner or later than the picture it is about;
 *   - where a page lies in a film of the whole screen. No page knows that by
 *     itself, and on some systems not even Chrome does.
 */

/** Ground and dot in turn, in pixels of the page. The first and the last may run into what is beside them. */
export const RUNS = [6, 4, 4, 4, 4, 16, 4, 4, 4, 4, 6];
export const SEAL = { width: RUNS.reduce((a, b) => a + b), height: 5 };
/** [ground, dot] while it is looked for in a whole screen: on either side of the middle. */
export const INKS = { light: ["#e9ecf6", "#666c86"], dark: ["#2b2d3d", "#a4a7ba"] };
/** The same once its place is known: a trace in the glass, whatever that is over. */
export const FAINT = { light: ["transparent", "rgb(40 50 110 / 0.07)"], dark: ["transparent", "rgb(255 255 255 / 0.075)"] };
/** Between the darkest light one and the lightest dark one. */
const APART = 24;
const FAINTLY = 5;

const INNER = RUNS.slice(1, -1);
const LENGTH = INNER.reduce((a, b) => a + b);
/** The middle of each run. */
const MIDDLES = RUNS.map((run, i) => RUNS.slice(0, i).reduce((a, b) => a + b, 0) + run / 2);

/** Its dots, for the page. */
export const sealDots = () => RUNS.map((run, i) => (i % 2 ? `<b style="left:${MIDDLES[i] - run / 2}px;width:${run}px"></b>` : "")).join("");

const bright = (data, i) => data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;

/** Is it in a row of pixels that begins at `from`, `k` of them to a pixel of the page? */
function isAt(data, from, k, end) {
  const least = [255, 255]; // of the ground, of the dots
  const most = [0, 0];
  for (let i = 0; i < MIDDLES.length; i++) {
    const at = from + Math.floor(MIDDLES[i] * k) * 4;
    if (at < 0 || at + 2 >= end) return false;
    const now = bright(data, at);
    least[i % 2] = Math.min(least[i % 2], now);
    most[i % 2] = Math.max(most[i % 2], now);
  }
  return least[1] - most[0] > APART || least[0] - most[1] > APART;
}

/** Is it in this picture of its own place, SEAL.width × SEAL.height? */
export function hasSeal(data) {
  const row = Math.floor(SEAL.height / 2) * SEAL.width;
  const all = MIDDLES.map((at) => bright(data, (row + Math.floor(at)) * 4));
  // Each dot against the ground on both sides of it: the page may shine through.
  const off = all.flatMap((v, i) => (i % 2 ? [v - (all[i - 1] + all[i + 1]) / 2] : []));
  return Math.min(...off) > FAINTLY || Math.max(...off) < -FAINTLY;
}

/** Halfway between ground and dot, so that a blurred edge falls to either side alike. */
const HALVES = Object.values(INKS).map((pair) => pair.reduce((sum, ink) => sum + bright([1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)), 0) / 2, 0));

/** Looks for it in a whole picture: { x, y, k } of its corner, `k` pixels to one of the page. */
export function findSeal(data, width, height) {
  for (const half of HALVES) {
    const hit = findAt(data, width, height, half);
    if (hit) return hit;
  }
  return null;
}
function findAt(data, width, height, half) {
  const runs = new Int32Array(RUNS.length);
  for (let y = 1; y < height; y += 2) {
    const row = y * width * 4;
    let dark = false;
    let since = 0;
    let count = 0;
    for (let x = 0; x <= width; x++) {
      const now = x < width && bright(data, row + x * 4) < half;
      if (now === dark && x < width) continue;
      runs.copyWithin(0, 1);
      runs[runs.length - 1] = x - since;
      count++;
      if (count >= RUNS.length && fits(runs)) {
        const hit = place(data, width, height, x - runs[runs.length - 1], y, runs);
        if (hit) return hit;
      }
      since = x;
      dark = now;
    }
  }
  return null;
}

/** Do the runs of a row have its lengths, at any scale? */
function fits(runs) {
  let long = 0;
  for (let i = 1; i <= INNER.length; i++) long += runs[i];
  const k = long / LENGTH;
  if (k < 0.45 || k > 8) return false;
  const off = Math.max(1.1, k * 0.9);
  if (runs[0] < RUNS[0] * k - off || runs[RUNS.length - 1] < RUNS[RUNS.length - 1] * k - off) return false;
  for (let i = 0; i < INNER.length; i++) if (Math.abs(runs[i + 1] - INNER[i] * k) > off) return false;
  return true;
}

/** It has its lengths in row `y`, and its last run begins at `last`: has it its height as well? */
function place(data, width, height, last, y, runs) {
  let long = 0;
  for (let i = 1; i <= INNER.length; i++) long += runs[i];
  const k = long / LENGTH;
  const left = last - long - RUNS[0] * k;
  if (left < -1) return null;
  const from = Math.max(0, Math.round(left));
  const inRow = (line) => line >= 0 && line < height && isAt(data, (line * width + from) * 4, k, (line + 1) * width * 4);
  if (!inRow(y)) return null;
  let top = y;
  let bottom = y;
  while (inRow(top - 1) && y - top < 60) top--;
  while (inRow(bottom + 1) && bottom - y < 60) bottom++;
  if (Math.abs(bottom - top + 1 - SEAL.height * k) > Math.max(1.6, k)) return null;
  return { x: left, y: (top + bottom + 1) / 2 - (SEAL.height * k) / 2, k };
}

/**
 * Where the page lies, from where its strip was found and where the page has
 * it. The strip is short, so a page's size measured by it is a little off;
 * `scales` are those that can be, and the one it is close to is meant.
 */
export function mapFrom(at, seal, scales = []) {
  const near = scales.map((k) => ({ k, off: Math.abs(k / at.k - 1) })).sort((a, b) => a.off - b.off)[0];
  const k = near?.off < 0.035 ? near.k : at.k;
  // From its middle: there an error in its length is none in its place.
  const middle = { x: at.x + (SEAL.width * at.k) / 2, y: at.y + (SEAL.height * at.k) / 2 };
  const x = middle.x - (seal.x + SEAL.width / 2) * k;
  const y = middle.y - (seal.y + SEAL.height / 2) * k;
  const whole = Math.abs(k - Math.round(k)) < 0.002;
  return whole ? { k: Math.round(k), x: Math.round(x), y: Math.round(y) } : { k, x, y };
}
