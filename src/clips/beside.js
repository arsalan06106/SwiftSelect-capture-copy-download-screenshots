/**
 * What others have put at a side of the window: the tabs and round keys of
 * other extensions, a chat bubble, a feedback handle. The clipboard lies over
 * all of them, and just for that reason it does not lie on any of them.
 *
 * Only small things that stay where they are while the page scrolls count. The
 * page's own columns and bars do not: there is nowhere to go beside them.
 */
import { freeSpot } from "./rules.js";

const STEP = 9; // px between two looks along the side
const DEEP = [5, 24]; // how far from the side it looks
const isSmall = (r) => r.width < Math.min(innerWidth * 0.4, 420) && r.height < innerHeight * 0.4;

/** The element at a point as it is drawn, inside other people's shadow roots, too. */
function deepest(el, x, y) {
  for (let i = 0; i < 6; i++) {
    let root = null;
    try {
      root = el.shadowRoot || globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el);
    } catch {}
    const inner = root?.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}

/** The small thing it belongs to that keeps its place, as a rectangle, or null. */
function keeperOf(el) {
  let best = null;
  for (let at = el; at && at !== document.documentElement; at = at.parentElement || at.getRootNode().host) {
    const { position } = getComputedStyle(at);
    const box = at.getBoundingClientRect();
    if (box.width && box.height && !isSmall(box)) {
      // Its frame is as large as the window and lets presses through: what
      // counts is the small part of it that was met.
      return position === "fixed" && best && getComputedStyle(at).pointerEvents === "none" ? best : null;
    }
    if (box.width && box.height) best = box;
    if (position === "fixed") return best;
  }
  return null;
}

/**
 * Where along `side` there is room for something `tall`, as near to `y` as can
 * be: its middle in px, or null when it is fine where it is.
 */
export function takenAlong(side, y, tall, own) {
  const taken = [];
  const depth = DEEP.map((d) => (side === "left" ? d : (document.documentElement.clientWidth || innerWidth) - d));
  for (let at = 12; at < innerHeight - 8; at += STEP) {
    for (const x of depth) {
      for (const hit of document.elementsFromPoint(x, at)) {
        if (hit === own || own.contains(hit) || hit.dataset?.qsRole) continue;
        if (hit === document.documentElement || hit === document.body) break;
        const box = keeperOf(deepest(hit, x, at));
        if (box) taken.push([box.top, box.bottom]);
        break; // only what is on top is seen
      }
    }
  }
  if (!taken.length) return null;
  taken.sort((a, b) => a[0] - b[0]);
  const ranges = [];
  for (const [from, to] of taken) {
    if (ranges.length && from <= ranges.at(-1)[1] + 2) ranges.at(-1)[1] = Math.max(ranges.at(-1)[1], to);
    else ranges.push([from, to]);
  }
  const free = freeSpot(y, ranges, tall, { from: 4, to: innerHeight - 4, air: 6 });
  return Math.abs(free - y) < 1 ? null : free;
}
