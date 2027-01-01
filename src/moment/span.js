/**
 * A moment of a video, as numbers: `from` and `to` in its seconds, and what of
 * the whole is laid out on the line under it.
 *
 *   momentAt(now, whole)            → { from, to }: what has just been seen
 *   viewOf(moment, whole)           → { start, wide }: the seconds on the line, with room on both sides
 *   pull(moment, side, at, whole)   → the moment with one end, or "both", somewhere else
 *   timeOf(seconds)                 → "1:05.3"
 */
export const LAST = 10; // seconds back from the press
export const SHORTEST = 0.5;
export const LONGEST = 300;
export const GIF_LONGEST = 30; // as in record/video.js
const ROOM = 30; // seconds on the line
const TAIL = 0.15; // the very end is left out: there a player goes on to its next video

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const last = (whole) => Math.max(SHORTEST, whole - TAIL);

export function momentAt(now, whole) {
  const to = clamp(now, Math.min(LAST, last(whole)), last(whole)); // pressed right at the start: the first seconds
  return { from: Math.max(0, to - LAST), to };
}

export function viewOf({ from, to }, whole) {
  const wide = Math.min(whole, Math.max(ROOM, (to - from) * 1.5));
  return { wide, start: clamp((from + to) / 2 - wide / 2, 0, whole - wide) };
}

export function pull({ from, to }, side, at, whole) {
  if (side === "from") return { from: clamp(at, Math.max(0, to - LONGEST), to - SHORTEST), to };
  if (side === "to") return { from, to: clamp(at, from + SHORTEST, Math.min(last(whole), from + LONGEST)) };
  const start = clamp(at, 0, last(whole) - (to - from));
  return { from: start, to: start + to - from };
}

export function timeOf(seconds) {
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const s = Math.floor(tenths / 10);
  const two = (n) => String(n).padStart(2, "0");
  const clock = s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return `${clock}.${tenths % 10}`;
}
