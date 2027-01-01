/**
 * What can stand on the capture toolbar, and which of it does. A key that is
 * not on the bar waits in the panel's Capture tab, so nothing is ever lost.
 *
 *   text     its name, on the first keys and on its tile in the panel
 *   says     the line under that name there
 *   mode     it stays lit while it is what the pointer is for; `now` is what
 *            the tile says then
 */
export const BAR_KEYS = Object.freeze([
  { id: "capture-visible", icon: "visible", text: "Visible", name: "Visible Area", says: "What you see now", hint: "Copies and saves what the window shows now." },
  { id: "capture-full", icon: "full", text: "Page", name: "Full Page", says: "Top to bottom", hint: "The whole page, top to bottom, as one picture." },
  { id: "capture-text", icon: "words", text: "Text", name: "Copy Text", mode: "text", says: "Drag over words", now: "Drag over it", hint: "Drag over any text on the page, or take the whole article." },
  { id: "annotate", icon: "annotate", text: "Annotate", says: "In the Studio", hint: "This page as a picture, with arrows, steps, blur and text to put on it. With Shift held: empty, for a picture of your own." },
  { id: "draw", icon: "brush", text: "Draw", name: "Draw on the Page", says: "On the page", hint: "Right on the live page, for a call or a lesson. It still scrolls and works." },
  { id: "convert", icon: "convert", text: "Converter", name: "Batch Converter", says: "Images, video to MP3", hint: "Opens in a new tab: convert, resize and compress images, or take the sound out of a video.", soon: true },
  { id: "gallery", icon: "gallery", text: "Gallery", says: "Recent captures", hint: "Recent captures, ready to drag into the page or copy.", soon: true },
  { id: "several", icon: "several", text: "Several Areas", mode: "several", says: "In one picture", now: "Drag the first", hint: "Drag one area after another. They become one picture." },
  { id: "panel", icon: "panel", text: "Whole Panel", mode: "panel", says: "Of a long chat", now: "Now click on it", hint: "All of a chat, a table or a code box, also what is scrolled out of view." },
  { id: "last", icon: "repeat", text: "Repeat Last", says: "The same spot", hint: "The last area once more, in the same spot." },
  { id: "horizontal", icon: "across", text: "Full Width", says: "Past the edge", hint: "The whole width of a page that goes past the edge." },
  { id: "timer", icon: "timer", text: "Delay", says: "For menus", hint: "Three seconds to open a menu or a tooltip first." },
  { id: "images", icon: "addImage", text: "Images", name: "Images on This Page", says: "Find and save", hint: "Every image on this page, in the panel below: pick some, save them or take a ZIP.", soon: true },
  { id: "videos", icon: "video", text: "Videos", name: "Videos on This Page", says: "Find and save", hint: "Every video on this page, in the panel below: choose the quality, or save only its sound.", soon: true },
  { id: "gifs", icon: "gif", text: "GIFs", name: "GIFs on This Page", says: "Find and save", hint: "Every GIF and loop on this page, in the panel below: save one or all.", soon: true },
  { id: "side", icon: "sidePanel", text: "Side Panel", says: "Beside the page", hint: "SwiftSelect beside the page: Gallery, clipboard, images and all settings.", soon: true },
  { id: "record", icon: "record", text: "Record", says: "The tab or an area", hint: "A video of this tab, or of an area in it." },
]);

/** What is done with the page in front of you: taken, marked up, its media saved. Drawing, the Converter and the Gallery are a press away in the panel. */
export const DEFAULT_BAR = Object.freeze(["capture-visible", "capture-full", "capture-text", "annotate", "images", "videos", "record"]);
/** Bars ready made, for what somebody mostly does (arrange.js). */
export const SETS = Object.freeze([
  { id: "all", name: "All-round", says: "A bit of everything.", bar: DEFAULT_BAR },
  { id: "read", name: "Reading", says: "Text first, then pages and long chats.", bar: ["capture-visible", "capture-text", "capture-full", "panel", "annotate"] },
  { id: "design", name: "Design", says: "The page's images and videos, the Studio and the Converter.", bar: ["capture-visible", "capture-full", "images", "videos", "annotate", "convert"] },
  { id: "teach", name: "Teaching", says: "Mark up, draw on the live page and record it.", bar: ["capture-visible", "annotate", "draw", "record", "timer"] },
]);
/** More words than this never stand on the bar at once, whatever it is used for; the others say theirs when the pointer rests on them. */
export const NAMED = 2;
/** How it stood before that. Whoever has one of these never arranged it. */
const OLD_BARS = ["capture-visible,capture-full,capture-text,annotate,draw,record", "capture-visible,capture-text,capture-full,annotate,record", "capture-visible,capture-text,capture-full,annotate,convert,gallery", "capture-visible,capture-text,capture-full,convert,gallery"];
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
