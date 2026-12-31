/** Where on a film or a picture there is room for something of ours. */
import { alphaOf } from "../tone.js";

/**
 * Where a site has its own things on a video: Facebook its sound at the top
 * left, others a title or a menu. Also those that only show under the pointer.
 */
export const CONTROLS = 'button, input, select, a[href], summary, [role="button"], [role="slider"], [role="menuitem"], [role="link"], [aria-haspopup]';
const MENUS = '[role="menu"], [role="listbox"], [role="dialog"], [role="tooltip"], [popover], dialog';
export const EDGE = 10;
/** In full screen the edge of the film is that of the screen: it keeps clear of it. */
export const edgeOf = (width, full) => (full ? Math.round(Math.max(24, Math.min(48, width * 0.022))) : EDGE);

const covers = (r, box) => r.width > box.width * 0.6 && r.height > box.height * 0.4;
const meets = (r, a) => r.right > a.left - 5 && r.left < a.right + 5 && r.bottom > a.top - 5 && r.top < a.bottom + 5;

/** The site's keys around the film, in the box that shows it. */
function takenOn(v, box, own) {
  let around = v;
  for (let i = 0; i < 9; i++) {
    const up = around.parentElement || around.getRootNode()?.host;
    if (!up || up === document.body || up === document.documentElement) break;
    const r = up.getBoundingClientRect();
    around = up;
    if (r.width > box.width * 1.6 || r.height > box.height * 1.9) break;
  }
  if (around === v) return [];
  const taken = [];
  for (const el of [...around.querySelectorAll(CONTROLS)].slice(0, 400)) {
    if (el === v || el.contains(v) || own?.contains(el)) continue;
    const r = el.getBoundingClientRect();
    // A key as large as the film is the film itself, pressed to play.
    if (r.width < 6 || r.height < 6 || covers(r, box)) continue;
    if (meets(r, box)) taken.push(r);
  }
  return taken;
}
/**
 * Is something drawn over the film at this place: a word, a sign, a face, or a
 * menu of the page, wherever in the page that belongs? `loose`: what covers
 * the whole film does not count.
 */
export function isTaken(v, box, at, loose = false) {
  const root = v.getRootNode();
  const roots = root === document ? [document] : [root, document];
  for (const x of [at.left + 4, (at.left + at.right) / 2, at.right - 4]) {
    for (const y of [at.top + 4, at.bottom - 4]) {
      for (const from of roots) {
        for (const el of from.elementsFromPoint?.(x, y) || []) {
          if (el === v || el.contains(v) || el.shadowRoot?.contains(v)) break;
          if (el.dataset?.qsRole) continue;
          const large = covers(el.getBoundingClientRect(), box);
          if (large && loose) continue;
          if (el.matches(MENUS)) return true;
          if (!large && (el.matches(CONTROLS) || el.matches("svg, img") || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))) return true;
          if (el.localName !== "video" && alphaOf(getComputedStyle(el).backgroundColor) > 0.5) return true;
        }
      }
    }
  }
  return false;
}
/**
 * A corner that is free: [on the right, how far down]. The one it has now
 * (`now`) is kept while it is; otherwise the nearest to it, or the first.
 * `right`: those on the right come first.
 */
export function freeCorner(v, box, { width, height }, own, { now = null, edge = EDGE, right = false } = {}) {
  const taken = takenOn(v, box, own);
  const placeOf = ([onRight, down]) => {
    const left = onRight ? box.right - edge - width : box.left + edge;
    return { left, top: box.top + down, right: left + width, bottom: box.top + down + height };
  };
  const spots = [0, 48, 94, 140].map((more) => edge + more).filter((down) => down + height < box.height * 0.72).flatMap((down) => [[right, down], [!right, down]]);
  if (now) spots.sort((a, b) => far(a, now) - far(b, now));
  const free = (loose) => (spot) => {
    const at = placeOf(spot);
    return !taken.some((r) => meets(r, at)) && !isTaken(v, box, at, loose);
  };
  return spots.find(free(false)) || spots.find(free(true)) || [right, Math.min(58, box.height / 3)];
}
const far = (a, b) => Math.abs(a[1] - b[1]) + (a[0] === b[0] ? 0 : 1000);
