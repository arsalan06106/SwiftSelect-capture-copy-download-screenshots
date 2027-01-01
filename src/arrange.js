/**
 * Arranging the toolbar: which keys stand on it, and where.
 *
 * It is a state of its own, entered with a key in the panel, so a key is
 * never moved by accident: outside of it a drag moves the bar and a press
 * does what it says. In it no key does its work. One is dragged along the
 * bar, up from the panel or back down into it, or simply pressed to change
 * sides; let go anywhere else, it goes back to where it was. Visible Area
 * and the last key stay where they are. Or a whole bar is taken at once, ready
 * made for some kind of work (SETS). Every change is kept at once.
 */
import { BAR_KEYS, LOCKED, MOST_KEYS, SETS, moveKey } from "./barKeys.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { setSettings } from "./settings.js";
import { bead, ink, white } from "./icons/index.js";
import { layBar, takeOffer } from "./toolbar.js";
import { layTools } from "./panelCapture.js";
import { hideCustomTooltip } from "./tooltip.js";
import { glide, reducedMotion, EASE, resize, dropIn } from "./jelly.js";

const HOW = "Choose a set, or drag a key up to the bar and back down. A press moves it too.";
const nameOf = (id) => BAR_KEYS.find((k) => k.id === id).text;

/** What is in the head and is no key to be moved; the side panel's is one. */
const tabsOf = (guide) => guide.querySelectorAll(".qs-peek-head > :not(.qs-peek-side)");

let s = null; // { root, guide, tools, order, drag, off }

export function startArranging(root) {
  if (s) return;
  const guide = root.closest(".qs-guide");
  const off = new AbortController();
  s = { root, guide, tools: root.querySelector(".qs-pn-tools"), order: getOutputSettingsSync().barKeys, drag: null, off };
  hideCustomTooltip();
  takeOffer();

  const foot = document.createElement("div");
  foot.className = "qs-pn-sheet qs-pn-arrange";
  foot.innerHTML = `<div class="qs-pn-sets"><b id="qs-pn-sets">Made for</b><div class="qs-pn-seg" role="radiogroup" aria-labelledby="qs-pn-sets">${SETS.map(({ id, name }) => `<button type="button" role="radio" data-set="${id}">${name}</button>`).join("")}</div></div><p role="status"></p><button type="button" class="qs-pn-do is-main ss-tinted" data-hue="iris" data-do="done">${white("done")}<span>Done</span></button>`;
  easing(() => {
    guide.classList.add("qs-arrange");
    for (const el of tabsOf(guide)) el.inert = true;
    s.tools.after(foot);
    draw(s.order);
    say(HOW);
  });
  foot.querySelector('[data-do="done"]').focus({ preventScroll: true });

  const on = (type, fn) => guide.addEventListener(type, fn, { capture: true, signal: off.signal });
  on("pointerdown", onDown);
  on("pointermove", onMove);
  on("pointerup", (e) => onUp(e, true));
  on("pointercancel", (e) => onUp(e, false));
  on("click", onClick);
  on("keydown", onKey);
}

/** Esc, the chevron: a drag is called off first, then arranging is over. True if there was anything. */
export function stepBack({ all = false } = {}) {
  if (!s) return false;
  if (s.drag?.ghost) {
    letGo(false);
    if (!all) return true;
  }
  const { root, guide, tools, off, order } = s;
  off.abort();
  easing(() => {
    s = null;
    guide.classList.remove("qs-arrange");
    for (const el of tabsOf(guide)) el.inert = false;
    root.querySelector(".qs-pn-arrange").remove();
    for (const mark of guide.querySelectorAll(".qs-move-mark")) mark.remove();
    layBar(order); // it may take only half of the window again
    layTools(tools);
  }, root);
  if (!all) root.querySelector('[data-do="arrange"]')?.focus({ preventScroll: true });
  return true;
}

function say(words) {
  s.root.querySelector(".qs-pn-arrange p").textContent = words;
}

/** The panel eases to its new height. */
function easing(change, root = s.root) {
  const before = root.offsetHeight;
  change();
  const after = root.offsetHeight;
  if (before !== after) resize(root, { height: before }, { height: after }, { clip: true });
}

/** Show this order. `held` is the key in the hand: its place is kept open. */
function draw(order, held = "", fromPanel = false) {
  easing(() => {
    layBar(order);
    layTools(s.tools, { also: fromPanel ? held : "" });
    for (const key of [...s.guide.querySelectorAll(".qs-bar-key, .qs-expand-btn"), ...s.tools.querySelectorAll("[data-key]"), ...s.guide.querySelectorAll(".qs-peek-side")]) {
      const id = key.dataset.key || key.dataset.action;
      key.classList.toggle("is-held", id === held);
      if (key.querySelector(".qs-move-mark")) continue;
      const mark = document.createElement("i");
      mark.className = "qs-move-mark";
      const fixed = id === LOCKED || id === "expand";
      mark.innerHTML = ink(fixed ? "lock" : key.dataset.key ? "plus" : "minus");
      if (fixed) mark.classList.add("is-lock");
      key.append(mark);
    }
  });
  const sets = s.root.querySelector(".qs-pn-sets > .qs-pn-seg");
  for (const b of sets.children) if (b.dataset.set) b.setAttribute("aria-checked", String(String(SETS.find(({ id }) => id === b.dataset.set).bar) === String(order)));
  glide(sets, sets.querySelector('[aria-checked="true"]'));
}

function keep(order, words) {
  s.order = order;
  draw(order);
  setSettings({ barKeys: order });
  say(words);
}

const idOf = (e) => {
  const key = e.target.closest?.(".qs-bar-key, .qs-pn-tool, .qs-peek-side");
  return key?.dataset.key || key?.dataset.action || "";
};

// ─── By pressing, by key ─────────────────────────────────────────────

function change(id) {
  if (id === LOCKED) return say(`${nameOf(id)} always stays on the bar.`);
  if (s.order.includes(id)) return keep(moveKey(s.order, id, -1), `${nameOf(id)} waits in the panel now.`);
  if (s.order.length >= MOST_KEYS) return say(`The bar is full with ${MOST_KEYS} keys. Take one off first.`);
  keep(moveKey(s.order, id, s.order.length), `${nameOf(id)} is on the bar now.`);
}

function onClick(e) {
  const what = e.target.closest("button")?.dataset || {};
  if (what.action === "expand") return; // it closes, as always
  e.stopPropagation();
  e.preventDefault();
  if (s.moved) return void (s.moved = false);
  if (what.do === "done") return void stepBack();
  const set = SETS.find(({ id }) => id === what.set);
  if (set) return keep([...set.bar], set.says);
  const id = idOf(e);
  if (id) change(id);
}

/** Shift and an arrow move the key that has the focus. */
function onKey(e) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  const id = idOf(e);
  if (!step || !e.shiftKey || !s.order.includes(id)) return;
  e.preventDefault();
  e.stopPropagation();
  const order = moveKey(s.order, id, s.order.indexOf(id) + step);
  if (String(order) === String(s.order)) return;
  keep(order, `${nameOf(id)}, ${order.indexOf(id) + 1} of ${order.length}.`);
  s.guide.querySelector(`[data-action="${id}"]`).focus();
}

// ─── By hand ─────────────────────────────────────────────────────────

function onDown(e) {
  s.moved = false;
  const id = idOf(e);
  if (e.button !== 0 || !id || e.target.closest(".qs-move-mark")) return; // the mark is pressed, never dragged
  hideCustomTooltip();
  s.drag = { id, x: e.clientX, y: e.clientY, pointer: e.pointerId, order: s.order, fromPanel: !s.order.includes(id), ghost: null, changedAt: null };
}

function onMove(e) {
  const d = s.drag;
  if (!d) return;
  e.stopPropagation();
  if (!d.ghost) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
    if (d.id === LOCKED) {
      s.drag = null;
      return say(`${nameOf(d.id)} always stays on the bar.`);
    }
    s.moved = true;
    s.guide.setPointerCapture(d.pointer);
    d.ghost = document.createElement("div");
    d.ghost.className = "qs-carried";
    d.ghost.innerHTML = bead(BAR_KEYS.find((k) => k.id === d.id).icon);
    s.guide.parentNode.append(d.ghost);
    dropIn(d.ghost, { duration: 460 });
  }
  d.ghost.style.translate = `${e.clientX}px ${e.clientY}px`;
  const order = orderAt(e.clientX, e.clientY);
  // What just made room must not be asked again before the hand has moved on.
  if (String(order) === String(d.order) && d.drawn) return;
  if (d.changedAt && Math.hypot(e.clientX - d.changedAt[0], e.clientY - d.changedAt[1]) < 6) return;
  d.changedAt = [e.clientX, e.clientY];
  d.drawn = true;
  d.order = order;
  draw(order, d.id, d.fromPanel);
}

/** The bar as it would be if the key were let go here. */
function orderAt(x, y) {
  const { id } = s.drag;
  const bar = s.guide.querySelector(".qs-guide-buttons");
  const r = bar.getBoundingClientRect();
  if (y > r.top - 30 && y < r.bottom + 14 && x > r.left - 40 && x < r.right + 40) {
    if (!s.order.includes(id) && s.order.length >= MOST_KEYS) {
      say(`The bar is full with ${MOST_KEYS} keys. Take one off first.`);
      return s.order;
    }
    // The place that would lie under the hand, with the others moved up as if
    // the key were not there: so it is the same one before and after they make
    // room. Where they lie, not where they still glide to it from.
    const base = r.left - bar.offsetLeft;
    const all = [...bar.querySelectorAll(".qs-bar-key")];
    const mine = all.findIndex((k) => k.dataset.action === id);
    const others = all.filter((_, i) => i !== mine);
    const wide = (all[mine] || all.at(-1)).offsetWidth;
    const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
    const lefts = others.map((k, i) => base + k.offsetLeft - (mine >= 0 && i >= mine ? wide + gap : 0));
    lefts.push(lefts.at(-1) + others.at(-1).offsetWidth + gap);
    const off = lefts.map((left) => Math.abs(left + wide / 2 - x));
    return moveKey(s.order, id, off.indexOf(Math.min(...off)));
  }
  const p = s.guide.querySelector(".qs-peek-drawer").getBoundingClientRect();
  if (x > p.left && x < p.right && y > p.top && y < p.bottom) return moveKey(s.order, id, -1);
  return s.order;
}

function onUp(e, good) {
  if (!s.drag) return;
  if (!s.drag.ghost) return void (s.drag = null);
  e.stopPropagation();
  letGo(good);
  // The click that ends a drag comes at once, or not at all.
  setTimeout(() => s && (s.moved = false));
}

function letGo(good) {
  const { id, ghost, order } = s.drag;
  s.drag = null;
  if (good && String(order) !== String(s.order)) keep(order, order.includes(id) ? `${nameOf(id)} is on the bar now.` : `${nameOf(id)} waits in the panel now.`);
  else draw(s.order);
  // The bead sinks into its place.
  const to = (s.guide.querySelector(`.qs-bar-key[data-action="${id}"]`) || s.guide.querySelector(`.qs-peek-drawer [data-key="${id}"]:not([hidden])`))?.querySelector(".ssi-bead").getBoundingClientRect();
  if (!to || reducedMotion()) return ghost.remove();
  ghost.animate([{}, { translate: `${to.x + to.width / 2}px ${to.y + to.height / 2}px`, scale: "0.8", opacity: 0.2 }], { duration: 220, easing: EASE.inOut, fill: "forwards" }).finished.finally(() => ghost.remove());
}
