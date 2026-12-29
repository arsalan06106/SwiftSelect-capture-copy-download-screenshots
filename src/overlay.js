/**
 * What lies over the page while an area is chosen: the shadow roots
 * everything lives in, the picture of the page taken when the toolbar
 * opened, and the selection itself.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { takeSnapshot, decodeImage } from "./capture/snapshot.js";
import { pointerNow } from "./capture/pointer.js";
import { createReader, WINDOW_BUDGET } from "./capture/pageText.js";
import { openLens, closeLens } from "./magnifier.js";
import { HANDLES } from "./area.js";
import { attachTooltip, hideCustomTooltip } from "./tooltip.js";
import { jellyIn, softKeys } from "./jelly.js";
import { bead, hueOf, white } from "./icons/index.js";
import { raise } from "./top.js";
import stylesCss from "./styles.core.min.css";

/**
 * One constructed stylesheet for every shadow root. Only the rules these
 * surfaces use are bundled (scripts/build.js); the Studio brings its
 * own. They use the system font on purpose: loading a font from the
 * extension inside a page makes some sites log security errors.
 */
let sheet = null;
export function loadStyles() {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(stylesCss);
  }
  return sheet;
}

/**
 * A layer over the page: a host that never takes the pointer, a shadow root
 * the page's styles cannot reach, and one element inside it. It lies over
 * everything the page has (top.js); with `over: false` only over the page
 * itself, under our own other layers. With `shut: true` the page cannot look
 * inside either: for what shows the person.
 */
export function makeShadowOverlay(className, { show = true, over = true, shut = false } = {}) {
  const host = document.createElement("div");
  host.dataset.qsRole = className;
  host.classList.add("qs-shadow-host", `${className}-host`);
  Object.assign(host.style, { position: "fixed", inset: "0", zIndex: "2147483647", pointerEvents: "none", display: show ? "block" : "none" });
  for (const [p, v] of [["background", "transparent"], ["border", "none"], ["box-shadow", "none"]]) host.style.setProperty(p, v, "important");
  const shadow = host.attachShadow({ mode: shut ? "closed" : "open" });
  shadow.adoptedStyleSheets = [loadStyles()];
  softKeys(shadow);
  const el = document.createElement("div");
  el.className = className;
  shadow.appendChild(el);
  if (over) raise(host);
  else (document.body || document.documentElement).appendChild(host);
  return { host, el, shadow };
}

// ─── The frozen frame ────────────────────────────────────────────────
// The page is photographed the moment the toolbar opens, and areas are cut
// from that picture: a menu or tooltip that closes while the person aims is
// still in it. Scrolling or resizing makes it stale, and it is dropped.

let frozen = null; // Promise<dataUrl | null>
let picture = null; // Promise<ImageBitmap | null>: the same, decoded
let reader = null; // the words in it
let hand = null; // where the pointer was

export function releaseFreeze() {
  picture?.then((image) => image?.close?.());
  frozen = null;
  picture = null;
  reader = null;
}

/**
 * Photograph the page as it is now; nothing of ours may be on it. Or go on
 * with a picture from before: `kept` is { frame, words, pointer }, words may
 * be null.
 */
export function freeze(kept = null) {
  releaseFreeze();
  if (kept) {
    frozen = Promise.resolve(kept.frame);
    hand = kept.pointer || null;
    reader = kept.words && { words: kept.words, spent: Infinity, run() {} };
    return;
  }
  hand = pointerNow();
  frozen = takeSnapshot().catch(() => null);
  // The words are read just after, once the toolbar has been painted, a few
  // milliseconds at a time: nobody is waiting for them yet.
  const mine = createReader({ rect: { x: 0, y: 0, width: innerWidth, height: innerHeight } });
  reader = mine;
  const turn = () => {
    if (reader === mine && !mine.run(6) && mine.spent < WINDOW_BUDGET) setTimeout(turn);
  };
  requestAnimationFrame(() => setTimeout(turn));
}

/** The words that were in the window with the frozen frame, or null. */
export function getFrozenWords() {
  if (!reader) return null;
  reader.run(Math.max(0, WINDOW_BUDGET - reader.spent));
  return reader.words;
}

/** Where the pointer was in it, or null. */
export const getFrozenPointer = () => hand;

/** The frame, once it is ready; null when there is none (any more). */
export async function getFrozenFrame() {
  const mine = frozen;
  const frame = await mine;
  return frozen === mine ? frame : null;
}

/**
 * The same frame, decoded once and shared: the magnifier, the colour under
 * the pointer and the area itself all read it. releaseFreeze() closes it.
 */
export async function getFrozenImage() {
  const mine = frozen;
  if (!mine) return null;
  picture ||= mine.then((frame) => frame && decodeImage(frame)).catch(() => null);
  const image = await picture;
  return frozen === mine ? image : null;
}

// ─── Crosshair ───────────────────────────────────────────────────────

const CROSSHAIR_ID = "qs-cursor-style";

/** The pointer over the page: a crosshair, or what a grip asks for. */
export function setCrosshairCursor(cursor = "crosshair") {
  let style = document.getElementById(CROSSHAIR_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = CROSSHAIR_ID;
    (document.head || document.documentElement).appendChild(style);
  }
  const css = `html, html * { cursor: ${cursor} !important; }`;
  if (style.textContent !== css) style.textContent = css;
}

export function removeCrosshairCursor() {
  document.getElementById(CROSSHAIR_ID)?.remove();
}

// ─── The selection ───────────────────────────────────────────────────

export let overlayHost = null;
export let overlay = null;
export let hudEl = null;
export let box = null;
let purposeEl = null;
let keysEl = null;
let marks = [];
let curtain = null;
let blurs = []; // the four panes round the selection: top, right, bottom, left
let frame = 0;
let next = null;

export function openOverlay({ kept = null } = {}) {
  if (overlayHost?.isConnected) return;
  ({ host: overlayHost, el: overlay } = makeShadowOverlay("qs-ovl"));
  freeze(kept);
  const part = (className) => {
    const el = document.createElement("div");
    el.className = className;
    el.style.display = "none";
    overlay.appendChild(el);
    return el;
  };
  curtain = part("qs-curtain");
  blurs = Array.from({ length: 4 }, () => part("qs-snap-blur-panel"));
  for (const el of [curtain, ...blurs]) el.style.zIndex = "2";
  box = part("qs-box");
  box.innerHTML = HANDLES.map((id) => `<i class="qs-grip" data-grip="${id}"></i>`).join("");
  hudEl = part("qs-hud");
  purposeEl = part("qs-hud qs-hud-purpose");
  keysEl = part("qs-hud qs-hud-keys");
  keysEl.dataset.qsRole = "qs-keys";
  keysEl.setAttribute("role", "toolbar");
  keysEl.setAttribute("aria-label", "Selection");
  for (const el of [hudEl, purposeEl, keysEl]) applyElementTheme(el, currentUserTheme);
  openLens(overlay);
}

export function closeOverlay({ keepFrame = false } = {}) {
  cancelAnimationFrame(frame);
  frame = 0;
  closeLens();
  overlayHost?.remove();
  overlayHost = overlay = box = hudEl = purposeEl = keysEl = curtain = null;
  blurs = [];
  marks = [];
  if (!keepFrame) releaseFreeze();
}

/**
 * What a drag is for, when it is not for a picture: a small label that goes
 * along with the pointer until the drag begins. Empty text takes it away.
 */
export function showPurpose(text, at) {
  if (!purposeEl) return;
  purposeEl.textContent = text;
  // Chosen on the toolbar, the pointer is still on it: it waits for the page.
  const away = !text || !(at.x || at.y) || !!document.elementFromPoint(at.x, at.y)?.matches('[data-qs-role="qs-guide"]');
  purposeEl.style.display = "none";
  if (!away) movePurpose(at);
}

/** Out of the way while the pointer is on our own controls. */
export function hidePurpose() {
  if (purposeEl) purposeEl.style.display = "none";
}

export function movePurpose({ x, y }) {
  if (!purposeEl?.textContent) return;
  purposeEl.style.display = "block";
  const width = purposeEl.offsetWidth;
  const left = x + 18 + width > innerWidth - 8 ? x - 18 - width : x + 18;
  const top = Math.min(y + 18, innerHeight - 40);
  purposeEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  applyElementTheme(purposeEl, currentUserTheme, { left, top, width, height: 26 });
}

/** Show the handles, for a selection that is being adjusted. */
export function setAdjusting(on) {
  overlay?.classList.toggle("qs-adjusting", on);
}

/**
 * Keys that go with the selection, in one small glass bar.
 *   keys   [{ label, icon, small, hint, main, onClick, onHover }]; a small
 *          one shows its icon alone, and its label as a tooltip
 *   note   a few words in front of them
 *   by     the area they belong to: under it, else over it, else inside its
 *          foot; "inside" always puts them there. Without an area they sit
 *          at the foot of the window.
 */
export function showKeys(keys, { note = "", by = null, inside = false } = {}) {
  if (!keysEl) return;
  const now = JSON.stringify([note, keys.map((k) => [k.label, k.hint])]);
  const fresh = keysEl.style.display === "none";
  if (keysEl.dataset.shows !== now) {
    keysEl.dataset.shows = now;
    keysEl.replaceChildren();
    if (note) keysEl.appendChild(document.createElement("span")).textContent = note;
    for (const key of keys) {
      const btn = keysEl.appendChild(document.createElement("button"));
      btn.type = "button";
      if (key.icon) btn.innerHTML = key.main ? white(key.icon) : bead(key.icon);
      btn.setAttribute("aria-label", key.label);
      if (key.small) attachTooltip(btn, key.label, "", key.tip || "", 450);
      else btn.append(key.label);
      if (key.main) {
        btn.className = "is-main ss-tinted";
        const hue = hueOf(key.icon || "region");
        btn.dataset.hue = hue === "blue" ? "iris" : key.icon === "record" ? "red" : hue; // the colour of a main key
      }
      if (key.hint) btn.appendChild(document.createElement("kbd")).textContent = key.hint;
    }
  }
  [...keysEl.querySelectorAll("button")].forEach((btn, i) => {
    btn.onclick = keys[i].onClick;
    btn.onpointerenter = keys[i].onHover || null;
  });
  keysEl.style.display = "flex";
  const width = keysEl.offsetWidth;
  const height = keysEl.offsetHeight;
  let left = (innerWidth - width) / 2;
  let top = innerHeight - height - 28;
  if (by) {
    left = by.left + (by.width - width) / 2;
    const under = by.top + by.height + 12;
    const over = by.top - height - 44; // the size label sits just above
    const within = by.top + by.height - height - 14;
    top = inside ? within : under + height + 8 <= innerHeight ? under : over >= 8 ? over : within;
  }
  left = Math.round(Math.max(8, Math.min(innerWidth - width - 8, left)));
  top = Math.round(Math.max(8, Math.min(innerHeight - height - 8, top)));
  keysEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  applyElementTheme(keysEl, currentUserTheme, { left, top, width, height });
  if (fresh) jellyIn(keysEl, { from: "0.6 0.5" });
}

export function hideKeys() {
  if (!keysEl || keysEl.style.display === "none") return;
  keysEl.style.display = "none";
  hideCustomTooltip();
}

export const onKeysNow = () => !!keysEl?.matches(":hover");

/**
 * The areas chosen so far, each with its number; an empty list clears them.
 * One that is `held` shows its handles and a key that takes it away; one
 * that is `pulled` makes room for the selection drawn in its place.
 */
export function markAreas(areas) {
  if (!overlay) return void (marks = []);
  while (marks.length > areas.length) marks.pop().remove();
  areas.forEach(({ number, left, top, width, height, held = false, pulled = false, onRemove }, i) => {
    const fresh = !marks[i];
    const el = (marks[i] ||= makeMark());
    el.dataset.number = number;
    el.classList.toggle("is-held", held);
    place(el, left, top, width, height);
    if (pulled) el.style.display = "none";
    const key = el.querySelector("button");
    key.setAttribute("aria-label", `Remove area ${number}`);
    key.onclick = onRemove;
    if (fresh) jellyIn(el.querySelector(".qs-area-inner"), { from: "0.94 0.94" });
  });
}

function makeMark() {
  const el = document.createElement("div");
  el.className = "qs-area-mark";
  el.innerHTML = `<div class="qs-area-inner"></div><button type="button" class="qs-area-x" data-qs-role="qs-keys">${white("close")}</button>${HANDLES.map((id) => `<i class="qs-grip" data-grip="${id}"></i>`).join("")}`;
  overlay.insertBefore(el, box);
  return el;
}

export function hideSelection() {
  cancelAnimationFrame(frame);
  frame = 0;
  for (const el of [box, hudEl, curtain, ...blurs]) if (el) el.style.display = "none";
}

export function setSelecting(on) {
  overlay?.classList.toggle("qs-selecting", on);
  if (!on) hideSelection();
}

function place(el, x, y, width, height) {
  el.style.display = "block";
  el.style.width = `${Math.max(0, width)}px`;
  el.style.height = `${Math.max(0, height)}px`;
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function draw() {
  frame = 0;
  const r = next;
  if (!r || !overlay) return;
  if (r.width <= 2 && r.height <= 2) return hideSelection();
  const { left, top, width, height } = r;
  const right = left + width;
  const bottom = top + height;
  const vw = window.innerWidth;

  place(box, left, top, width, height);
  place(curtain, left - 4000, top - 4000, width, height);
  place(blurs[0], 0, 0, vw, top);
  place(blurs[1], right, top, vw - right, height);
  place(blurs[2], 0, bottom, vw, window.innerHeight - bottom);
  place(blurs[3], 0, top, left, height);

  // The size label counts the pixels the file will have.
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  const { isSpacePressed, purpose, shapeName } = window.SwiftSelect.events;
  const shape = shapeName();
  const size = purpose === "text" ? "Copy text" : `${w} × ${h}${shape ? ` · ${shape}` : w === h ? " · 1:1" : ""}`;
  const text = `${size}${isSpacePressed ? " · Move" : ""}`;
  if (hudEl.textContent !== text) hudEl.textContent = text;
  const hud = { left, top: top - 36 < 10 ? bottom + 10 : top - 36, width: 90, height: 26 };
  hudEl.style.display = "block";
  hudEl.style.transform = `translate3d(${hud.left}px, ${hud.top}px, 0)`;
  applyElementTheme(hudEl, currentUserTheme, hud);
}

/** Show the selection at `rect`; at most one drawing per frame. */
export function updateSelection(rect) {
  next = rect;
  frame ||= requestAnimationFrame(draw);
}
