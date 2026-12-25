/**
 * What can stand on the capture toolbar, and which of it does. A key that is
 * not on the bar waits in the panel's Capture tab, so nothing is ever lost.
 *
 *   text     its name, on the two first keys and on its tile in the panel
 *   says     the line under that name there
 *   mode     it stays lit while it is what the pointer is for; `now` is what
 *            the tile says then
 */
export const BAR_KEYS = Object.freeze([
  { id: "capture-visible", icon: "visible", text: "Visible Area", says: "What you see now", hint: "Copies and saves what the window shows now." },
  { id: "capture-text", icon: "words", text: "Copy Text", mode: "text", says: "Drag over words", now: "Drag over it", hint: "Drag over any text on the page. It is copied as you let go." },
  { id: "capture-full", icon: "full", text: "Full Page", says: "Top to bottom", hint: "The whole page, top to bottom, as one picture." },
  { id: "annotate", icon: "annotate", text: "Annotate", says: "Mark this page", hint: "Arrows, boxes, numbered steps, and blur for private text." },
  { id: "convert", icon: "convert", text: "Converter", name: "Batch Converter", says: "Opens in a tab", hint: "Opens in a new tab: drop images, convert, resize, compress.", soon: true },
  { id: "gallery", icon: "gallery", text: "Gallery", says: "Recent captures", hint: "Recent captures, ready to drag into the page or copy.", soon: true },
  { id: "several", icon: "several", text: "Several Areas", mode: "several", says: "In one picture", now: "Drag the first", hint: "Drag one area after another. They become one picture." },
  { id: "panel", icon: "panel", text: "Whole Panel", mode: "panel", says: "Long chat, code", now: "Now click on it", hint: "All of a chat, a table or a code box, also what is scrolled out of view." },
  { id: "last", icon: "repeat", text: "Repeat Last", says: "The same spot", hint: "The last area once more, in the same spot." },
  { id: "horizontal", icon: "across", text: "Full Width", says: "Past the edge", hint: "The whole width of a page that goes past the edge." },
  { id: "timer", icon: "timer", text: "Delay", says: "Time for a menu", hint: "Three seconds to open a menu or a tooltip first." },
  { id: "record", icon: "record", text: "Record", says: "The tab or an area", hint: "A video of this tab, or of an area in it." },
]);

/** What is done to the page in front of you. The Converter and the Gallery are a press away in the panel. */
export const DEFAULT_BAR = Object.freeze(["capture-visible", "capture-text", "capture-full", "annotate", "record"]);
/** How it stood before that. Whoever has one of these never arranged it. */
const OLD_BARS = ["capture-visible,capture-text,capture-full,annotate,convert,gallery", "capture-visible,capture-text,capture-full,convert,gallery"];
/** Always first on the bar. */
export const LOCKED = "capture-visible";
/** More would not be a bar any more. */
export const MOST_KEYS = 8;

/** A bar that can be shown, whatever was stored. */
export function normalizeBar(raw) {
  if (!Array.isArray(raw) || OLD_BARS.includes(String(raw))) return [...DEFAULT_BAR];
  const known = raw.filter((id, i) => id !== LOCKED && raw.indexOf(id) === i && BAR_KEYS.some((k) => k.id === id));
  return [LOCKED, ...known].slice(0, MOST_KEYS);
}

/**
 * The bar with `id` put at a place, or taken off (at < 0). The locked key
 * stays first and stays on; a full bar takes no other key in.
 */
export function moveKey(bar, id, at) {
  if (id === LOCKED) return bar;
  const rest = bar.filter((k) => k !== id);
  if (at < 0) return rest;
  if (rest.length >= MOST_KEYS) return bar;
  rest.splice(Math.max(1, Math.min(at, rest.length)), 0, id);
  return rest;
}
