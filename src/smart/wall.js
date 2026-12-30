/**
 * A wall of pictures that keeps still. What was laid once stays in its column:
 * when more is found, or one turns out to be taller, nothing is built anew and
 * nothing changes sides. New ones go where there is most room, one that goes lets
 * the ones below it close up.
 *
 *   createWall(list) → { show(all, { wide, as, tail }), clear() }
 *     all    [{ id, el, tall }]  in their order; `tall` for a width of 1
 *     as     what it shows: with another one it is laid from the start
 *     tail   elements after the wall
 */
import { make } from "../sideParts.js";
import { reducedMotion } from "../jelly.js";
import { flip } from "../motion.js";

const ASKEW = 3.2; // so much longer one column may be before all is laid anew

/** Which column each goes to: { id → column }, those it had where they can stay. */
export function placesFor(all, wide, had = new Map()) {
  const lay = (kept) => {
    const high = Array(wide).fill(0);
    const at = new Map();
    for (const { id, tall } of all) if (kept.get(id) < wide) (high[kept.get(id)] += tall), at.set(id, kept.get(id));
    for (const { id, tall } of all) {
      if (at.has(id)) continue;
      const to = high.indexOf(Math.min(...high));
      high[to] += tall;
      at.set(id, to);
    }
    return { at, askew: Math.max(...high) - Math.min(...high) };
  };
  const { at, askew } = lay(had);
  return askew > ASKEW && had.size ? lay(new Map()).at : at;
}

/** Make the children of `box` these, touching none that is right already. */
export function settleIn(box, want) {
  const stay = new Set(want);
  for (const el of [...box.children]) if (!stay.has(el)) el.remove();
  want.forEach((el, i) => box.children[i] !== el && box.insertBefore(el, box.children[i] || null));
}

export function createWall(list) {
  let places = new Map();
  let was = "";
  let part = null;
  const clear = () => {
    places = new Map();
    was = "";
    part = null;
  };
  function show(all, { wide, as = "", tail = [] }) {
    const now = `${wide} ${as}`;
    if (now !== was || !part?.isConnected) {
      if (now !== was) places = new Map();
      was = now;
      part = make("section", "sg-day");
      part.append(make("div", "sg-columns"));
      part.lastElementChild.append(...Array.from({ length: wide }, () => make("div", "sg-column")));
      list.replaceChildren(part, ...tail);
    }
    places = placesFor(all, wide, places);
    const columns = [...part.lastElementChild.children];
    const put = () => {
      columns.forEach((column, i) => settleIn(column, all.filter((one) => places.get(one.id) === i).map((one) => one.el)));
      for (const { el, tall } of all) {
        const high = tall.toFixed(3);
        if (el.style.getPropertyValue("--tall") !== high) el.style.setProperty("--tall", high);
      }
      settleIn(list, [part, ...tail]);
    };
    // Those that are seen glide to where they belong now; mostly none has to.
    const seen = reducedMotion() || !list.offsetParent ? [] : all.map((one) => one.el).filter((el) => el.isConnected && el.getBoundingClientRect().top < innerHeight && el.getBoundingClientRect().bottom > 0);
    if (seen.length) flip(seen, put, { duration: 480 });
    else put();
  }
  return { show, clear };
}
