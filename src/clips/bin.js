/**
 * The little trash blob. It bubbles up at the foot of the window while the
 * clipboard is carried, and beside the card while an entry is; opens its lid and reaches out when it
 * comes near; and swallows what is dropped on it or thrown at it.
 */
import { icon } from "../icons/index.js";
import { neck } from "./liquid.js";
import { make } from "./parts.js";
import { jellyIn, jellyOut, wobble } from "../jelly.js";

const SIZE = 64;
const FOOT = 26;
const REACH = 150; // from its middle: here it feels something coming
const MOUTH = 74; // …and here it has it
const NEAR = 0.62; // both are smaller beside the card: what goes past is not for it

export function createBin(root, words = "Close it") {
  const el = make("div", "clip-bin", `<svg class="clip-bin-neck" aria-hidden="true"><path/></svg><div class="clip-bin-body">${icon("trash")}</div><b class="ss-tray">${words}</b>`);
  el.hidden = true;
  const body = el.querySelector(".clip-bin-body");
  const path = el.querySelector("path");
  root.append(el);

  let on = false;
  let waiting = 0;
  let spot = null; // where it is for once: beside the card
  const middle = () => spot || ({ x: (document.documentElement.clientWidth || innerWidth) / 2, y: innerHeight - FOOT - SIZE / 2 });

  /** At the foot of the window, or `at` a place. */
  function show(after = 90, at = null) {
    if (on) return;
    on = true;
    spot = at;
    el.classList.toggle("is-beside", !!at);
    Object.assign(el.style, at ? { left: `${at.x}px`, top: `${at.y - SIZE / 2}px`, bottom: "auto" } : { left: "", top: "", bottom: "" });
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      el.hidden = false;
      for (const a of body.getAnimations()) a.cancel();
      jellyIn(body, { from: "0.2 0.3", shift: "0 70px", duration: 760 });
    }, after);
  }
  async function hide() {
    if (!on) return;
    on = false;
    clearTimeout(waiting);
    if (el.hidden) return;
    feel(null);
    await jellyOut(body, { to: "0.4 0.3", shift: "0 60px", duration: 260 });
    if (!on) el.hidden = true;
  }

  /**
   * Something is at `p` ({ x, y, r }). Returns how strongly it is drawn in,
   * from 0 to 1, or 0 where it is not felt.
   */
  function feel(p) {
    const c = middle();
    const d = p && on && !el.hidden ? Math.hypot(p.x - c.x, p.y - c.y) : Infinity;
    const reach = spot ? REACH * NEAR : REACH;
    const near = d < reach;
    if (near && !el.classList.contains("is-near")) wobble(body, { x: -0.06, y: 0.1 });
    el.classList.toggle("is-near", near);
    path.setAttribute("d", near && d > 46 ? neck({ x: 0, y: 0, r: SIZE / 2 + 4 }, { x: p.x - c.x, y: p.y - c.y, r: p.r || 20 }, { reach: 2.2, full: 0.5 }) : "");
    if (near) body.style.translate = `${((p.x - c.x) * 0.09).toFixed(1)}px ${((p.y - c.y) * 0.09).toFixed(1)}px`;
    else body.style.removeProperty("translate");
    return near ? Math.max(0, 1 - d / reach) : 0;
  }

  return {
    el,
    body,
    show,
    hide,
    feel,
    middle,
    has: (p) => on && Math.hypot(p.x - middle().x, p.y - middle().y) < MOUTH,
    /** Would something let go at `p` with `speed` px/ms fly into it? */
    catches(p, speed) {
      const c = middle();
      const v = Math.hypot(speed.x, speed.y);
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (!on || v < 0.9 || d > v * 620) return false;
      // How far beside it the way leads
      const ahead = ((c.x - p.x) * speed.x + (c.y - p.y) * speed.y) / v;
      return ahead > 0 && Math.sqrt(Math.max(0, d * d - ahead * ahead)) < 90;
    },
    gulp() {
      path.setAttribute("d", "");
      el.classList.remove("is-near");
      body.style.removeProperty("translate");
      wobble(body, { x: 0.22, y: -0.16, duration: 700 });
    },
  };
}
