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
import { JELLY, reducedMotion, softBody } from "./jelly.js";
import { flip } from "./motion.js";
import { BAR_KEYS } from "./barKeys.js";
import { habitNow } from "./habit.js";
import { takeAgain } from "./capture/region.js";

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
    // Its keys are being moved, not the bar.
    if (el.matches(".qs-arrange")) return;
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

/** What a key does, and its letter while the toolbar is open. */
const WORK = {
  "capture-visible": { key: () => withAlt("S"), press: () => run("visible") },
  "capture-text": { key: () => single("W"), press: (btn) => choose(btn, "text") },
  // Not Alt+F: outside macOS that opens Chrome's own menu.
  "capture-full": { key: () => (isMac ? "Ctrl+F" : "Alt+Shift+F"), press: () => run("full") },
  annotate: { key: () => single("A"), press: () => run("annotate"), near: warmStudio },
  convert: { press: () => leaveFor("open-convert") },
  gallery: { press: () => openPeek(guideEl.querySelector(".qs-expand-btn"), "gallery") },
  several: { key: () => single("M"), press: (btn) => choose(btn, "several") },
  panel: { key: () => single("P"), press: (btn) => choose(btn, "panel") },
  last: { key: () => single("R"), press: () => run("last") },
  horizontal: { key: () => single("H"), press: () => run("horizontal") },
  timer: { key: () => single("T"), press: () => run("timer") },
  record: { key: () => single("O"), press: () => run("record") },
};
/** Pressed again, a way of choosing is put down: back to a plain area. */
const choose = (btn, mode) => run(btn.getAttribute("aria-pressed") === "true" ? "region" : mode);

/** Press what a key stands for, wherever it stands: on the bar or in the panel. */
export const pressKey = (id, btn) => WORK[id].press(btn);

/**
 * Left to right: words for the two first, icons for the rest, in the order
 * the person gave them (barKeys.js, arrange.js). `mode` marks a key that
 * stays down while it is what the pointer is for; `soon` makes the tooltip
 * come quickly, for keys that are explored, not known. What does not stand on
 * the bar is in the panel, behind the last key.
 */
const LAST_KEYS = [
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

const keyFor = (id) => {
  const about = BAR_KEYS.find((k) => k.id === id);
  const cls = { gallery: "qs-tile-gallery qs-fuse", convert: "qs-tile-convert" }[id] || "";
  return makeKey({ ...about, name: about.name || about.text, cls: `qs-bar-key ${cls}`, ...WORK[id] });
};

/** The keys that can be seen on the bar now: a small window has fewer. */
export const onBar = () => [...(guideEl?.querySelectorAll(".qs-bar-key:not(.is-over)") || [])].map((k) => k.dataset.action);

/** Set the bar's keys, in this order. The ones that were there glide over. */
export function layBar(order) {
  const bar = guideEl.querySelector(".qs-guide-buttons");
  const there = new Map([...bar.querySelectorAll(".qs-bar-key")].map((k) => [k.dataset.action, k]));
  const first = !there.size;
  const lay = () => {
    const stay = bar.querySelector(".qs-stay");
    order.forEach((id, i) => {
      const key = there.get(id) || keyFor(id);
      key.classList.toggle("qs-wide", i < 2);
      key.classList.toggle("qs-icon-btn", i > 1);
      bar.insertBefore(key, stay);
      if (!first && !there.has(id) && !reducedMotion()) key.animate({ scale: ["0.4", "1"], opacity: [0, 1] }, { duration: 420, easing: JELLY });
      there.delete(id);
    });
    for (const key of there.values()) key.remove();
    fitBar();
  };
  if (first) lay();
  else flip([...bar.children], lay, { duration: 420 });
}

/**
 * Make the bar fit the window: without its words first, then without its last
 * keys, which wait in the panel. It is measured on a copy, so that nothing
 * which still moves is in the way.
 */
function fitBar() {
  if (!guideEl) return;
  const bar = guideEl.querySelector(".qs-guide-buttons");
  const copy = document.createElement("div");
  copy.className = [...guideEl.classList].filter((c) => !/^qs-(grow|arrange|hiding|dragging)/.test(c)).join(" ");
  copy.classList.add("qs-measure");
  copy.append(bar.cloneNode(true));
  guideEl.parentNode.append(copy);
  const inner = copy.firstChild;
  const shape = (el, tight, over) => {
    el.classList.toggle("is-tight", tight);
    const keys = [...el.querySelectorAll(".qs-bar-key")];
    keys.forEach((k, i) => k.classList.toggle("is-over", i >= keys.length - over));
  };
  const set = (tight, over) => {
    shape(inner, tight, over);
    const pad = getComputedStyle(copy);
    return inner.offsetWidth + parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight) <= innerWidth - 24;
  };
  if (!set(false, 0) && !set(true, 0)) for (let over = 1; over < inner.querySelectorAll(".qs-bar-key").length && !set(true, over); over++);
  shape(bar, inner.matches(".is-tight"), inner.querySelectorAll(".is-over").length);
  copy.remove();
}

/** What is done again and again (habit.js), as a key of its own at the front. */
function offerHabit() {
  const step = habitNow();
  const bar = guideEl?.querySelector(".qs-guide-buttons");
  if (!step || !bar || bar.querySelector(".qs-again") || guideEl.matches(".qs-arrange, .qs-hiding")) return;
  const about = {
    picture: ["repeat", "Same Spot", "Same Spot Again", "You took this spot three times lately. One press takes it again."],
    words: ["repeat", "Same Text", "Same Text Again", "You copied from this spot three times lately. One press copies it again."],
    annotate: ["repeat", "Same Spot", "Same Spot, to Annotate", "You marked up this spot three times lately. One press opens it again."],
    pin: ["repeat", "Same Spot", "Same Spot, Pinned", "You pinned this spot three times lately. One press pins it again."],
  }[step.rect ? step.do : ""];
  let key;
  if (about) {
    const [icon, text, name, hint] = about;
    key = { icon, text, name, hint, press: () => takeAgain(step) };
  } else {
    // A mode is only worth a key when it has none on the bar.
    const of = BAR_KEYS.find((k) => k.id === (BAR_FOR[step.do] || step.do));
    if (!of || onBar().includes(of.id)) return;
    key = { icon: of.icon, text: of.text, name: of.text, hint: "You used it three times lately. Arrange the toolbar to keep it here.", mode: of.mode, press: (btn) => pressKey(of.id, btn) };
  }
  const again = makeKey({ ...key, id: "again", cls: "qs-wide qs-again", soon: true });
  if (key.mode) again.setAttribute("aria-pressed", String(guideEl.dataset.mode === key.mode));
  const outline = document.createElement("i");
  outline.className = "qs-again-mark";
  again.append(outline);
  bar.prepend(again);
  fitBar();
}
const BAR_FOR = { visible: "capture-visible", full: "capture-full" };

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
  const stopAt = (key) => [...bar.children].forEach((b) => (b.tabIndex = b === key ? 0 : -1));
  stopAt(bar.firstElementChild);
  bar.addEventListener("focusin", (e) => stopAt(e.target.closest("button")));
  bar.addEventListener("keydown", (e) => {
    // Keys folded into the open panel are not there to be reached.
    const keys = [...bar.children].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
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
    // As it stays from its very first moment: a key that folds away or comes
    // after that makes the whole bar slide.
    keys.append(...LAST_KEYS.map(makeKey));
    keys.querySelector(".qs-stay").classList.toggle("is-away", !staying());
    guideEl.append(surface, keys);
    makeDraggable(guideEl);
    applyElementTheme(guideEl, currentUserTheme);
    layBar(getOutputSettingsSync().barKeys);
    oneTabStop(keys);
    showStaying();
    offerHabit();
    addEventListener("resize", fitBar);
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
  fitBar();
}

export function removeToolbar() {
  clearTimeout(leaving?.timer);
  leaving = null;
  hideCustomTooltip();
  closePeek({ immediate: true });
  removeEventListener("resize", fitBar);
  guideHost?.remove();
  guideHost = null;
  guideEl = null;
}
