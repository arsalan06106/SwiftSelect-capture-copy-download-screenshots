/**
 * The icons of SwiftSelect, ready to be put somewhere.
 *
 *   icon("copy")         in its own colour: on a key, in a sentence
 *   ink("copy")          in the colour of the words round it: small signs,
 *                        rows of tools, anything on a photo
 *   bead("copy")         solid white on a bead of its colour: where the icon
 *                        stands for a thing one can go to or do
 *   play(el)             moves the way it does under the pointer, once
 *
 * The drawings are in set.js; colours, coats and motion in design/icons.css.
 */
import { bodyOf, brandOf, hueOf, nameOf } from "./set.js";

export { hueOf, nameOf, has, names } from "./set.js";

let count = 0;
const mark = Math.random().toString(36).slice(2, 6);

const COATS = { ink: " is-ink", white: " is-white" }; // in full: the build keeps rules by name

/** Each drawing brings its own gradient: one borrowed from an icon that is hidden is not drawn. */
function draw(name, coat, cls) {
  const as = nameOf(name);
  const brand = brandOf(as);
  const open = `<svg class="ssi${COATS[coat] || ""}${cls ? ` ${cls}` : ""}" data-i="${as}" viewBox="0 0 24 24" aria-hidden="true"`;
  if (brand) return `${open}><path class="i1" fill="currentColor" d="${brand}"/></svg>`;
  if (coat) return `${open}${coat === "ink" ? ` data-ink="${hueOf(as)}"` : ""}>${bodyOf(as)}</svg>`;
  const id = `ssi-${mark}${(count++).toString(36)}`;
  const body = bodyOf(as)
    .replace(/class="i1( is-mid)?"/g, `class="i1$1" fill="url(#${id})"`)
    .replace(/class="i1(s|o|o2)"/g, `class="i1$1" stroke="url(#${id})"`);
  return `${open} data-hue="${hueOf(as)}"><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="6" y1="2" x2="15" y2="23"><stop class="ga"/><stop class="gb" offset="1"/></linearGradient>${body}</svg>`;
}

export const icon = (name, cls = "") => draw(name, "", cls);
export const ink = (name, cls = "") => draw(name, "ink", cls);
/** The white one by itself, for a body that is coloured already. */
export const white = (name, cls = "") => draw(name, "white", cls);
export const bead = (name, cls = "", hue = hueOf(name)) => `<i class="ssi-bead${cls ? ` ${cls}` : ""}" data-hue="${hue}" aria-hidden="true">${draw(name, "white", "")}</i>`;
/** The sign of a tab: bare where you are not; where you are, its bead swells over it. */
export const tabSign = (name) => `<i class="ss-tab-sign" aria-hidden="true">${icon(name)}${bead(name)}</i>`;

/** What stands for each kind of capture, on every surface. */
const KINDS = { visible: "visible", fullpage: "full", horizontal: "across", panel: "panel", recording: "record", text: "words", annotated: "annotate", converted: "convert", imported: "upload" };
export const kindIcon = (type) => KINDS[type] || "region";

/** The drop of glass on a picture that says what kind of capture it is. */
export const kindMark = (type, name) => `<span class="ss-kind ss-tray" role="img" aria-label="${name}">${bead(kindIcon(type))}<b>${name}</b></span>`;

/** As under the pointer, once: for what has just happened. */
export function play(el, ms = 900) {
  if (!el) return;
  el.classList.remove("is-playing");
  void el.getBoundingClientRect();
  el.classList.add("is-playing");
  setTimeout(() => el.classList.remove("is-playing"), ms);
}

/**
 * Where the hand of the speed's sign stands (--hand): up at 1×, a third of a
 * turn on at 4×. Twice as fast is as far from normal as half as fast.
 */
export const speedTurn = (speed) => Math.max(-120, Math.min(120, Math.log2(speed || 1) * 60));
export const pointAt = (el, speed) => el.style.setProperty("--hand", speedTurn(speed).toFixed(1));
