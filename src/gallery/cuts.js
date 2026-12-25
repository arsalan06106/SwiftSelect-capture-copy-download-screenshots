/**
 * What is cut out of a recording, as numbers.
 *
 * Nothing is taken away while it is worked on: `from` and `to` are the ends
 * that are kept, and `gaps` [[a, b], …] what is left out between them, in the
 * seconds of the whole recording. So every cut can be stretched, brought
 * back, or undone, and the picture under the pointer is always the same one.
 */

/** No part that is kept is shorter: a blink nobody meant. */
export const SHORTEST = 0.3;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Gaps in order, those that touch made one, and only what lies between the ends. */
export function tidy({ from, to, gaps }) {
  const out = [];
  for (const [a, b] of gaps.map(([x, y]) => [Math.min(x, y), Math.max(x, y)]).sort((x, y) => x[0] - y[0])) {
    if (b <= from || a >= to || b - a < 0.05) continue;
    const last = out.at(-1);
    if (last && a - last[1] < SHORTEST) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  // A gap at an end is that end.
  if (out[0] && out[0][0] - from < SHORTEST) from = out.shift()[1];
  if (out.at(-1) && to - out.at(-1)[1] < SHORTEST) to = out.pop()[0];
  return { from, to, gaps: out };
}

/** What stays, in order: [[from, to], …] */
export function partsOf({ from, to, gaps }) {
  const parts = [];
  let at = from;
  for (const [a, b] of gaps) {
    if (a > at) parts.push([at, a]);
    at = Math.max(at, b);
  }
  if (to > at) parts.push([at, to]);
  return parts;
}
export const lengthOf = (parts) => parts.reduce((sum, [a, b]) => sum + b - a, 0);

/** A moment of the whole recording as one of what stays, and the other way round. */
export function toKept(parts, at) {
  let sum = 0;
  for (const [a, b] of parts) {
    if (at < b) return sum + Math.max(0, at - a);
    sum += b - a;
  }
  return sum;
}
export function toWhole(parts, at) {
  for (const [a, b] of parts) {
    if (at < b - a) return a + at;
    at -= b - a;
  }
  return parts.at(-1)?.[1] ?? 0;
}

/** Playing there: where to go on instead, or null when it may simply play. */
export const jumpFrom = (parts, at) => {
  if (parts.some(([a, b]) => at >= a - 0.01 && at < b - 0.015)) return null;
  return parts.find(([a]) => a > at)?.[0] ?? Infinity;
};

/** A new gap at a moment: long enough to be seen and taken hold of. */
export function cutAt({ from, to, gaps }, at, length = clamp((to - from) * 0.08, 0.5, 4)) {
  const [a, b] = partsOf({ from, to, gaps }).find(([x, y]) => at >= x - 0.01 && at <= y + 0.01) || [];
  if (a === undefined) return null;
  const size = Math.min(length, (b - a) * 0.6);
  if (size < 0.1) return null;
  const start = clamp(at, a + (at - a < SHORTEST ? 0 : SHORTEST), b - size);
  return [start, start + size];
}

/**
 * Where nobody says anything: `levels` is how loud it is, `rate` of them a
 * second. What counts as quiet depends on the room it was recorded in. A
 * breath stays at both sides, so that words are not clipped.
 */
export function quietIn(levels, rate, { least = 0.9, breath = 0.22 } = {}) {
  if (!levels.length) return [];
  const sorted = Float32Array.from(levels).sort();
  const at = (part) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];
  const loud = at(0.95);
  if (loud < 0.004) return []; // all of it is quiet: there is no talking in it
  const limit = clamp(at(0.15) * 2.4, loud * 0.05, loud * 0.16);
  const out = [];
  let since = -1;
  for (let i = 0; i <= levels.length; i++) {
    if (i < levels.length && levels[i] <= limit) {
      if (since < 0) since = i;
      continue;
    }
    if (since >= 0) {
      const a = since === 0 ? 0 : since / rate + breath;
      const b = i === levels.length ? i / rate : i / rate - breath;
      if (i / rate - since / rate >= least && b - a > 0.3) out.push([a, b]);
    }
    since = -1;
  }
  return out;
}
