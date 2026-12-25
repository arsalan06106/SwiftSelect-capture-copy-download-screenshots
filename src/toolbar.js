/**
 * The capture toolbar: a glass bar with a key per capture, and the panel
 * (peek.js) that unfolds from it.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { getOutputSettingsSync, pickToolbarLook } from "./capture/utils.js";
import { warmStudio } from "./capture/annotate.js";
import { makeShadowOverlay } from "./overlay.js";
import { attachTooltip, hideCustomTooltip } from "./tooltip.js";
import { openPeek, closePeek, isPeekOpen, leaveFor } from "./peek.js";
import { bead, hueOf, ink } from "./icons/index.js";
import { run } from "./run.js";
import { staying, setStaying } from "./stay.js";
import { reducedMotion, softBody } from "./jelly.js";

export let guideHost = null;
export let guideEl = null;

// ─── Moving it ───────────────────────────────────────────────────────
// Press anywhere on the bar and move more than a few pixels to drag it; a
// press that does not move is still a click. The spot is kept as a fraction
// of the window, so it survives a resize, but only while this toolbar is
// open: each one opens at home (top right), but for a pinned one, which comes
// back to where it was. Double-click the empty glass to
// send it home.
let place = null;

function applyPlace(el) {
  if (!place) {
    el.style.removeProperty("left");
    el.style.removeProperty("top");
    el.style.removeProperty("right");
    return;
  }
  // Its own size, not what it is stretched to while it is carried
  const w = el.offsetWidth || 400;
  const h = el.offsetHeight || 64;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, place.x * window.innerWidth));
  const top = Math.max(8, Math.min(window.innerHeight - h - 8, place.y * window.innerHeight));
  el.style.setProperty("left", `${Math.round(left)}px`, "important");
  el.style.setProperty("top", `${Math.round(top)}px`, "important");
  el.style.setProperty("right", "auto", "important");
}

function makeDraggable(el) {
  let drag = null;
  let suppressClick = false;
  const body = softBody(el);
  const stop = (e) => {
    e.stopPropagation();
    e.preventDefault();
  };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    // Captures in the open drawer are dragged into the page, not the bar.
    if (e.target.closest(".qs-peek-drawer")) return;
    suppressClick = false;
    const r = el.getBoundingClientRect();
    drag = { sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height, id: e.pointerId, active: false };
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      drag.active = true;
      try {
        el.setPointerCapture(drag.id);
      } catch {}
      el.classList.add("qs-dragging");
      hideCustomTooltip();
    }
    stop(e);
    const left = Math.max(8, Math.min(window.innerWidth - drag.w - 8, e.clientX - drag.ox));
    const top = Math.max(8, Math.min(window.innerHeight - drag.h - 8, e.clientY - drag.oy));
    // It bulges against the window's edge as it gets there.
    if (left !== drag.left && (left === 8 || left === window.innerWidth - drag.w - 8) && drag.left !== undefined) body.bump(1, 0);
    if (top !== drag.top && (top === 8 || top === window.innerHeight - drag.h - 8) && drag.top !== undefined) body.bump(0, 1);
    Object.assign(drag, { left, top });
    body.move(left, top, e.timeStamp);
    place = { x: left / window.innerWidth, y: top / window.innerHeight };
    applyPlace(el);
  });
  const end = (e) => {
    if (!drag) return;
    const wasDragging = drag.active;
    drag = null;
    el.classList.remove("qs-dragging");
    if (!wasDragging) return;
    body.rest();
    suppressClick = true;
    stop(e);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  // The click that ends a drag is not a button press.
  el.addEventListener(
    "click",
    (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  el.addEventListener("dblclick", (e) => {
    if (e.target.closest("button, .qs-peek-drawer")) return;
    place = null;
    applyPlace(el);
  });
  requestAnimationFrame(() => applyPlace(el));
}

// ─── The keys ────────────────────────────────────────────────────────

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const withAlt = (letter) => `${isMac ? "Ctrl" : "Alt"}+${letter}`;
const single = (letter) => (getOutputSettingsSync().toolbarShortcuts ? letter : "");

/**
 * Left to right: words for the two that are used most, icons for the rest.
 * `mode` marks a key that stays down while it is what the pointer is for;
 * `soon` makes the tooltip come quickly, for keys that are explored, not
 * known. What is rarer lives in the panel, behind the last key: the other
 * ways to capture, and the settings.
 */
const KEYS = [
  {
    id: "capture-visible",
    icon: "visible",
    text: "Visible Area",
    name: "Visible Area",
    hint: "Copies and saves what the window shows now.",
    key: () => withAlt("S"),
    press: () => run("visible"),
  },
  {
    id: "capture-text",
    icon: "words",
    text: "Copy Text",
    mode: "text",
    name: "Copy Text",
    hint: "Drag over any text on the page. It is copied as you let go.",
    key: () => single("W"),
    press: (btn) => run(btn.getAttribute("aria-pressed") === "true" ? "region" : "text"),
  },
  {
    id: "capture-full",
    icon: "full",
    cls: "qs-icon-btn",
    name: "Full Page",
    hint: "The whole page, top to bottom, as one picture.",
    // Not Alt+F: outside macOS that opens Chrome's own menu.
    key: () => (isMac ? "Ctrl+F" : "Alt+Shift+F"),
    press: () => run("full"),
  },
  {
    id: "annotate",
    icon: "annotate",
    cls: "qs-icon-btn",
    name: "Annotate",
    hint: "Arrows, boxes, numbered steps, and blur for private text.",
    key: () => single("A"),
    press: () => run("annotate"),
    near: warmStudio,
  },
  {
    id: "convert",
    icon: "convert",
    cls: "qs-gallery-btn qs-tile-convert",
    name: "Batch Converter",
    hint: "Opens in a new tab: drop images, convert, resize, compress.",
    soon: true,
    press: () => leaveFor("open-convert"),
  },
  {
    id: "gallery",
    icon: "gallery",
    cls: "qs-gallery-btn qs-tile-gallery qs-fuse",
    name: "Gallery",
    hint: "Recent captures, ready to drag into the page or copy.",
    soon: true,
    press: (btn) => openPeek(btn, "gallery"),
  },
  {
    // Only there while the toolbar is pinned: the way to let it go again.
    id: "stay",
    icon: "pin",
    cls: "qs-icon-btn qs-fuse qs-stay",
    name: "Pinned",
    hint: "The toolbar comes back after every capture. Press to let it go.",
    soon: true,
    press: () => setStaying(false),
  },
  {
    id: "expand",
    icon: "more",
    cls: "qs-expand-btn",
    name: "More",
    hint: "Several areas, a whole panel, fixed shapes, recording, and the settings.",
    soon: true,
    press: (btn) => (isPeekOpen() ? closePeek() : openPeek(btn)),
  },
];

function makeKey({ id, icon, text, cls, mode, name, hint, key, soon, press, near }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `qs-guide-btn${cls ? ` ${cls}` : ""}`;
  btn.dataset.action = id;
  btn.dataset.hue = hueOf(icon);
  btn.setAttribute("aria-label", name);
  btn.innerHTML = (id === "expand" ? ink("chevron") : bead(icon)) + (text ? `<span>${text}</span>` : "");
  if (id === "expand") btn.setAttribute("aria-expanded", "false");
  if (mode) {
    btn.dataset.mode = mode;
    btn.setAttribute("aria-pressed", "false");
  }
  attachTooltip(btn, name, hint, key?.() || "", soon ? 350 : 700);
  if (near) btn.addEventListener("pointerenter", near, { once: true });
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideCustomTooltip();
    press(btn);
  };
  return btn;
}

/**
 * Tab reaches the toolbar once; the arrow keys, Home and End move inside
 * it. Chrome 150 does this by itself, older versions need the script.
 */
function oneTabStop(bar) {
  bar.setAttribute("focusgroup", "toolbar wrap");
  if ("focusGroup" in HTMLElement.prototype) return;
  const all = [...bar.children];
  const stopAt = (key) => all.forEach((b) => (b.tabIndex = b === key ? 0 : -1));
  stopAt(all[0]);
  bar.addEventListener("focusin", (e) => stopAt(e.target.closest("button")));
  bar.addEventListener("keydown", (e) => {
    // Keys folded into the open panel are not there to be reached.
    const keys = all.filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const at = keys.indexOf(e.target.closest("button"));
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    keys.at(to % keys.length).focus();
  });
}

export function showToolbar() {
  if (leaving) removeToolbar();
  if (!guideHost?.isConnected) {
    if (!staying()) place = null;
    ({ host: guideHost, el: guideEl } = makeShadowOverlay("qs-guide"));
    guideHost.id = "qs-guide-host";
    guideEl.dataset.look = pickToolbarLook();
    const surface = document.createElement("div");
    surface.className = "qs-glass-surface";
    const keys = document.createElement("div");
    keys.className = "qs-guide-buttons";
    keys.setAttribute("role", "toolbar");
    keys.setAttribute("aria-label", "SwiftSelect capture toolbar");
    keys.append(...KEYS.map(makeKey));
    oneTabStop(keys);
    guideEl.append(surface, keys);
    makeDraggable(guideEl);
    showStaying();
  }
  // Theme first, then reflow: the other way round the browser would work out
  // the unthemed colours and animate from them, a visible flash.
  applyElementTheme(guideEl, currentUserTheme);
  guideHost.style.display = "flex";
  void guideEl.offsetWidth;
}

let leaving = null; // { host, timer }

/**
 * The bar and its panel make way for a selection: gone from the first press
 * on the page, faded rather than cut. It takes no pointer and no key from
 * then on, so nothing on it can answer to what is meant for the selection.
 */
export function dismissToolbar() {
  if (!guideHost || leaving) return;
  hideCustomTooltip();
  const host = guideHost;
  host.inert = true;
  host.shadowRoot.activeElement?.blur();
  if (reducedMotion()) return removeToolbar();
  guideEl.classList.add("qs-hiding");
  leaving = { host, timer: setTimeout(removeToolbar, 170) };
}

/**
 * What the pointer is for, on the key it belongs to: "text", "several",
 * "panel", or "" for a plain picture.
 */
export function showMode(purpose) {
  const mode = purpose === "picture" ? "" : purpose;
  if (!guideEl) return;
  guideEl.dataset.mode = mode;
  for (const key of guideEl.querySelectorAll("[data-mode]")) {
    if (key.matches("button") && key.hasAttribute("aria-pressed")) key.setAttribute("aria-pressed", String(key.dataset.mode === mode));
  }
}

/** The pin on the bar, and the one in its panel, as things are. */
export function showStaying() {
  if (!guideEl) return;
  const on = staying();
  const key = guideEl.querySelector(".qs-stay");
  key.classList.toggle("is-away", !on);
  key.setAttribute("aria-pressed", String(on));
  guideEl.querySelector(".qs-peek-stay")?.setAttribute("aria-pressed", String(on));
}

export function removeToolbar() {
  clearTimeout(leaving?.timer);
  leaving = null;
  hideCustomTooltip();
  closePeek({ immediate: true });
  guideHost?.remove();
  guideHost = null;
  guideEl = null;
}
