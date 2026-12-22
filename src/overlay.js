/**
 * What lies over the page while an area is chosen: the shadow roots
 * everything lives in, the picture of the page taken when the toolbar
 * opened, the selection itself and the shutter flash.
 */
import { applyElementTheme, currentUserTheme, isPageDark } from "./theme.js";
import { takeSnapshot } from "./capture/snapshot.js";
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
 * the page's styles cannot reach, and one element inside it.
 */
export function makeShadowOverlay(className, { show = true } = {}) {
  const host = document.createElement("div");
  host.dataset.qsRole = className;
  host.classList.add("qs-shadow-host", `${className}-host`);
  Object.assign(host.style, { position: "fixed", inset: "0", zIndex: "2147483647", pointerEvents: "none", display: show ? "block" : "none" });
  for (const [p, v] of [["background", "transparent"], ["border", "none"], ["box-shadow", "none"]]) host.style.setProperty(p, v, "important");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [loadStyles()];
  const el = document.createElement("div");
  el.className = className;
  shadow.appendChild(el);
  (document.body || document.documentElement).appendChild(host);
  return { host, el, shadow };
}

// ─── The frozen frame ────────────────────────────────────────────────
// The page is photographed the moment the toolbar opens, and areas are cut
// from that picture: a menu or tooltip that closes while the person aims is
// still in it. Scrolling or resizing makes it stale, and it is dropped.

let frozen = null; // Promise<dataUrl | null>

export function releaseFreeze() {
  frozen = null;
}

/** The frame, once it is ready; null when there is none (any more). */
export async function getFrozenFrame() {
  const mine = frozen;
  const frame = await mine;
  return frozen === mine ? frame : null;
}

// ─── Crosshair ───────────────────────────────────────────────────────

const CROSSHAIR_ID = "qs-cursor-style";

export function setCrosshairCursor() {
  if (document.getElementById(CROSSHAIR_ID)) return;
  const style = document.createElement("style");
  style.id = CROSSHAIR_ID;
  style.textContent = "html, html * { cursor: crosshair !important; }";
  (document.head || document.documentElement).appendChild(style);
}

export function removeCrosshairCursor() {
  document.getElementById(CROSSHAIR_ID)?.remove();
}

// ─── The selection ───────────────────────────────────────────────────

export let overlayHost = null;
export let overlay = null;
export let hudEl = null;
export let box = null;
let curtain = null;
let blurs = []; // the four panes round the selection: top, right, bottom, left
let frame = 0;
let next = null;

export function openOverlay() {
  if (overlayHost?.isConnected) return;
  ({ host: overlayHost, el: overlay } = makeShadowOverlay("qs-ovl"));
  frozen = takeSnapshot().catch(() => null);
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
  hudEl = part("qs-hud");
  applyElementTheme(hudEl, currentUserTheme);
}

export function closeOverlay({ keepFrame = false } = {}) {
  cancelAnimationFrame(frame);
  frame = 0;
  overlayHost?.remove();
  overlayHost = overlay = box = hudEl = curtain = null;
  blurs = [];
  if (!keepFrame) releaseFreeze();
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
  const text = `${w} × ${h}${w === h ? " · 1:1" : ""}${window.SwiftSelect.events.isSpacePressed ? " · Move" : ""}`;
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

// ─── Shutter flash ───────────────────────────────────────────────────

let flashHost = null;

export function removeFlash() {
  flashHost?.remove();
  flashHost = null;
}

export function triggerFlash(rect = null) {
  removeFlash();
  const { host, el } = makeShadowOverlay("qs-flash");
  flashHost = host;
  if (!isPageDark()) el.classList.add("qs-flash-inverse");
  el.style.position = "fixed";
  if (rect) {
    Object.assign(el.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, overflow: "hidden" });
    el.style.setProperty("border-radius", "8px", "important");
  } else {
    el.classList.add("qs-flash-fullscreen");
    el.style.inset = "0";
    el.style.setProperty("border-radius", "0", "important");
  }
  setTimeout(() => {
    if (flashHost === host) removeFlash();
  }, 380);
}
