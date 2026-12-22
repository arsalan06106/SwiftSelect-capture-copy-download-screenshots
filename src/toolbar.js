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
import { ICONS } from "./icons.js";
import { run } from "./run.js";

export let guideHost = null;
export let guideEl = null;

// ─── Moving it ───────────────────────────────────────────────────────
// Press anywhere on the bar and move more than a few pixels to drag it; a
// press that does not move is still a click. The spot is kept as a fraction
// of the window, so it survives a resize, but only while this toolbar is
// open: each one opens at home (top right). Double-click the empty glass to
// send it home.
let place = null;

function applyPlace(el) {
  if (!place) {
    el.style.removeProperty("left");
    el.style.removeProperty("top");
    el.style.removeProperty("right");
    return;
  }
  const r = el.getBoundingClientRect();
  const w = r.width || 400;
  const h = r.height || 64;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, place.x * window.innerWidth));
  const top = Math.max(8, Math.min(window.innerHeight - h - 8, place.y * window.innerHeight));
  el.style.setProperty("left", `${Math.round(left)}px`, "important");
  el.style.setProperty("top", `${Math.round(top)}px`, "important");
  el.style.setProperty("right", "auto", "important");
}

function makeDraggable(el) {
  let drag = null;
  let suppressClick = false;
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
    place = { x: left / window.innerWidth, y: top / window.innerHeight };
    applyPlace(el);
  });
  const end = (e) => {
    if (!drag) return;
    const wasDragging = drag.active;
    drag = null;
    el.classList.remove("qs-dragging");
    if (!wasDragging) return;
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

/**
 * Left to right. `text` shows on the key (icon only without it); `soon`
 * makes the tooltip come quickly, for keys that are explored, not known.
 * Full Width has no key: it is rarely used, and lives on Alt+H, H and the
 * menus.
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
    text: "Annotate",
    name: "Annotate",
    hint: "Arrows, boxes, numbered steps, and blur for private text.",
    key: () => (getOutputSettingsSync().toolbarShortcuts ? "A" : ""),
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
    id: "settings",
    icon: "settings",
    cls: "qs-gallery-btn qs-tile-settings qs-fuse",
    name: "Settings",
    hint: "The settings you change most, without leaving the page.",
    soon: true,
    press: (btn) => openPeek(btn, "settings"),
  },
  {
    id: "expand",
    icon: "more",
    cls: "qs-expand-btn",
    name: "More",
    hint: "Gallery and Settings in one panel.",
    soon: true,
    press: (btn) => (isPeekOpen() ? closePeek() : openPeek(btn)),
  },
];

function makeKey({ id, icon, text, cls, name, hint, key, soon, press, near }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `qs-guide-btn${cls ? ` ${cls}` : ""}`;
  btn.dataset.action = id;
  btn.setAttribute("aria-label", name);
  btn.innerHTML = ICONS[icon] + (text ? `<span>${text}</span>` : "");
  if (id === "expand") btn.setAttribute("aria-expanded", "false");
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
  if (!guideHost?.isConnected) {
    place = null;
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
  }
  // Theme first, then reflow: the other way round the browser would work out
  // the unthemed colours and animate from them, a visible flash.
  applyElementTheme(guideEl, currentUserTheme);
  guideHost.style.display = "flex";
  void guideEl.offsetWidth;
}

export function removeToolbar() {
  hideCustomTooltip();
  closePeek({ immediate: true });
  guideHost?.remove();
  guideHost = null;
  guideEl = null;
}
