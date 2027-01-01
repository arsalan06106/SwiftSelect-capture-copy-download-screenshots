/**
 * The capture toolbar: a glass bar with a key per capture, and the panel
 * (peek.js) that unfolds from it.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { getOutputSettingsSync, pickToolbarLook } from "./capture/utils.js";
import { warmStudio } from "./capture/annotate.js";
import { makeShadowOverlay } from "./overlay.js";
import { attachTooltip, hideCustomTooltip } from "./tooltip.js";
import { openPeek, openMedia, closePeek, isPeekOpen, leaveFor, placeHead } from "./peek.js";
import { keepOnTop, letGo } from "./top.js";
import { bead, hueOf, icon as sign, ink } from "./icons/index.js";
import { run } from "./run.js";
import { noteLies, staying, unpinToolbar } from "./stay.js";
import { FLOW, jellyOut, reducedMotion, softBody, dropIn, dropOut, joinUp, resize } from "./jelly.js";
import { flip } from "./motion.js";
import { BAR_KEYS, NAMED } from "./barKeys.js";
import { forgetHabit, habitNow } from "./habit.js";
import { takeAgain } from "./capture/region.js";
import { copyArticle, copyPage, copyWindow } from "./capture/article.js";

export let guideHost = null;
export let guideEl = null;

// ─── Moving it ───────────────────────────────────────────────────────
// Press anywhere on the bar and move more than a few pixels to drag it; a
// press that does not move is still a click. The spot is kept as a fraction
// of the window, so it survives a resize, but only while this toolbar is
// open: each one opens at home (top right), but for a pinned one, which comes
// back to where it was, also on the site's next page. Double-click the empty glass to
// send it home.
let place = null;
export const putAt = (to) => (place = to || null);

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
      names?.none();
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
    noteLies({ place });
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
    noteLies({ place });
    applyPlace(el);
  });
  requestAnimationFrame(() => applyPlace(el));
}

// ─── The keys ────────────────────────────────────────────────────────

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const withAlt = (letter) => `${isMac ? "Ctrl" : "Alt"}+${letter}`;
const single = (letter) => (getOutputSettingsSync().toolbarShortcuts ? letter : "");

const expandKey = () => guideEl.querySelector(".qs-expand-btn");

/** What a key does, and its letter while the toolbar is open. */
const WORK = {
  "capture-visible": { key: () => withAlt("S"), press: () => run("visible") },
  "capture-text": { key: () => single("W"), press: (btn) => choose(btn, "text") },
  // Not Alt+F: outside macOS that opens Chrome's own menu.
  "capture-full": { key: () => (isMac ? "Ctrl+F" : "Alt+Shift+F"), press: () => run("full") },
  annotate: { key: () => single("A"), press: (btn, e) => run(e?.shiftKey ? "studio" : "annotate"), near: warmStudio },
  draw: { key: () => single("D"), press: () => run("draw") },
  convert: { press: () => leaveFor("open-convert") },
  gallery: { press: () => openPeek(expandKey(), "gallery") },
  images: { press: () => openMedia("image", expandKey()) },
  videos: { press: () => openMedia("video", expandKey()) },
  gifs: { press: () => openMedia("gif", expandKey()) },
  side: { press: () => leaveFor("open-side-panel") },
  several: { key: () => single("M"), press: (btn) => choose(btn, "several") },
  panel: { key: () => single("P"), press: (btn) => choose(btn, "panel") },
  last: { key: () => single("R"), press: () => run("last") },
  horizontal: { key: () => single("H"), press: () => run("horizontal") },
  timer: { key: () => single("T"), press: () => run("timer") },
  record: { key: () => single("O"), press: () => run("record") },
};
/** Pressed again, a way of choosing is put down: back to a plain area, or, pinned, to the page. */
const choose = (btn, mode) => {
  if (btn.getAttribute("aria-pressed") !== "true") return run(mode);
  if (staying()) return window.SwiftSelect.events.rest();
  run("region");
};

/** Only there while the toolbar is pinned, and at rest: it chooses an area, as an open toolbar does by itself. */
const SELECT = {
  id: "select",
  icon: "region",
  text: "Select",
  mode: "picture",
  cls: "qs-select",
  name: "Select an Area",
  hint: "Drag over what you want. Press again to go on with the page.",
  press: (btn) => choose(btn, "region"),
};

/**
 * With Text chosen, the keys to its right make room for the ways to have
 * text: parts of the Text key itself, in its colour (styles.css). A drag over
 * the page still takes just what it covers.
 */
const TEXT_KEYS = [
  { id: "text-main", icon: "textMain", text: "Main", name: "The Main Text", hint: "The article or what the page is about, with its headings, lists and links. No menus, no ads.", soon: true, press: () => copyArticle() },
  { id: "text-all", icon: "textPage", text: "Whole", name: "All of the Text", hint: "Every word on the page, top to bottom, menus and all.", soon: true, press: () => copyPage() },
  { id: "text-view", icon: "textView", text: "View", name: "What Is in View", hint: "The text in this window, as you see it now.", soon: true, press: () => copyWindow() },
];

/** Side by side, these are one key in two parts. The two last ones are while the toolbar is pinned. */
const PAIRS = { again: "again-off", images: "videos", annotate: "draw", "capture-visible": "select", stay: "expand" };

/** Press what a key stands for, wherever it stands: on the bar or in the panel. */
export const pressKey = (id, btn) => WORK[id].press(btn);

/**
 * Left to right: words for the two first, icons for the rest, in the order
 * the person gave them (barKeys.js, arrange.js). Never more than two words at
 * once (NAMED): pinned, those of Visible and Select. `mode` marks a key that
 * stays down while it is what the pointer is for; `soon` makes the tooltip
 * come quickly, for keys that are explored, not known. What does not stand on
 * the bar is in the panel, behind the last key.
 */
const LAST_KEYS = [
  {
    // Only there while the toolbar is pinned: the way to let it go again.
    id: "stay",
    icon: "pin",
    cls: "qs-icon-btn qs-fuse qs-stay ss-pin",
    name: "Pinned",
    hint: "It stays in this tab while you are on this website. Press to let it go.",
    soon: true,
    press: () => unpinToolbar({ away: true }),
  },
  {
    id: "expand",
    icon: "more",
    cls: "qs-expand-btn",
    name: "More",
    hint: "Several areas, a whole panel, fixed shapes, recording, and the settings.",
    soon: true,
    press: (btn) => (isPeekOpen() ? closePeek({ byHand: true }) : openPeek(btn)),
  },
];

const keyFor = (id) => {
  const way = TEXT_KEYS.find((k) => k.id === id);
  if (way) return makeKey({ ...way, cls: "qs-bar-key qs-text-way" });
  const about = BAR_KEYS.find((k) => k.id === id);
  return makeKey({ ...about, name: about.name || about.text, cls: "qs-bar-key", ...WORK[id] });
};

const orderNow = () => [...guideEl.querySelectorAll(".qs-bar-key")].map((k) => k.dataset.action);

/** Which keys have their word beside their picture while there is room, the one that keeps it longest first. */
function namedOf(order) {
  // The same spot again is what is offered now: no other key speaks beside it.
  if (guideEl.querySelector(".qs-again")) return ["again"];
  if (guideEl.matches(".is-text")) return ["capture-text"];
  return staying() ? ["capture-visible", "select"] : order.slice(0, NAMED);
}
const nameIt = (key, named) => {
  key.classList.toggle("qs-wide", named);
  key.classList.toggle("qs-icon-btn", !named);
};

/** What belongs together lies together (styles.css), and comes together like two drops. */
function pairUp(bar, still) {
  for (const key of [...bar.children]) {
    const next = key.nextElementSibling;
    const on = !!next && PAIRS[key.dataset.action] === next.dataset.action && !key.matches(".is-away");
    if (on === key.matches(".is-paired")) continue;
    if (!still) {
      bar.classList.add("is-joining"); // the corners flow too
      clearTimeout(joining);
      joining = setTimeout(() => bar.classList.remove("is-joining"), 900);
      if (on) joinUp(key, next, { delay: key.matches(".qs-stay") || next.matches(".qs-select") ? 330 : 120 });
    }
    key.classList.toggle("is-paired", on);
  }
}
let joining = 0;

/** How much of the page's colour runs in the glass: as a number, so that it can flow (styles.css, 34). */
try {
  CSS.registerProperty({ name: "--ss-wash", syntax: "<number>", inherits: true, initialValue: "1" });
} catch {} // it is there already, from the last time this ran on the page

/** The keys that can be seen on the bar now: a small window has fewer. */
export const onBar = () => [...(guideEl?.querySelectorAll(".qs-bar-key:not(.is-over)") || [])].map((k) => k.dataset.action);

/** Set the bar's keys, in this order. The ones that were there glide over. `first`: what else comes or goes with that. */
export function layBar(order, { calm = false, first: change = null } = {}) {
  const bar = guideEl.querySelector(".qs-guide-buttons");
  const there = new Map([...bar.querySelectorAll(".qs-bar-key")].map((k) => [k.dataset.action, k]));
  const first = !there.size;
  names?.none(true);
  const lay = () => {
    change?.();
    const stay = bar.querySelector(".qs-stay");
    let fresh = 0;
    order.forEach((id) => {
      const key = there.get(id) || keyFor(id);
      bar.insertBefore(key, stay);
      if (!first && !there.has(id)) dropIn(key, { delay: 30 * fresh++, ...(key.matches(".qs-text-way") && { origin: "0 50%" }) });
      there.delete(id);
    });
    for (const key of there.values()) key.remove();
    laySelect(bar, first);
    pairUp(bar, first);
    fitBar();
  };
  if (first) return lay();
  glideAll(lay, calm ? { duration: 460, easing: FLOW } : { duration: 420 });
}
/** The keys glide to where `lay` puts them, and the glass goes along. (Open, the panel holds its width.) */
function glideAll(lay, how) {
  const before = guideEl.offsetWidth;
  flip([...guideEl.querySelector(".qs-guide-buttons").children], lay, how);
  const after = guideEl.offsetWidth;
  if (before !== after && !guideEl.matches(".qs-grow:not(.qs-grow-out)")) resize(guideEl, { width: before }, { width: after }, { duration: how.duration });
}
const flipBar = (change) => glideAll(() => (change(), pairUp(guideEl.querySelector(".qs-guide-buttons"), true), fitBar()), { duration: 460, easing: FLOW });

/** The key that chooses an area, beside the first one. */
function laySelect(bar, still) {
  const old = bar.querySelector(".qs-select");
  if (!staying()) return old?.remove();
  const key = old || makeKey(SELECT);
  bar.querySelector('[data-action="capture-visible"]').after(key);
  if (old || still || reducedMotion()) return;
  dropIn(key, { delay: 130 }); // when the others have made room for it
}
/** The bar while text is chosen: what stands up to Text, and then the ways to have it. */
function layMode(mode) {
  const text = mode === "text";
  if (guideEl.classList.contains("is-text") === text) return;
  guideEl.classList.toggle("is-text", text);
  const all = getOutputSettingsSync().barKeys;
  const upTo = Math.max(all.indexOf("capture-text"), 0);
  layBar(text ? [...all.slice(0, upTo + 1), ...TEXT_KEYS.map((k) => k.id)] : all, { first: text ? takeOffer : offerHabit });
}

/** The bar never takes more than half of the window. While it is arranged all of its keys have to be seen. */
const mostWide = () => Math.min(innerWidth - 24, guideEl.matches(".qs-arrange") ? Infinity : innerWidth / 2);

/**
 * Make the bar fit: without one word after the other first, then with smaller
 * keys, then without its last ones, which wait in the panel. It is measured
 * on a copy, so that nothing which still moves is in the way.
 */
const aboutText = (key) => key.matches('.qs-text-way, [data-action="capture-text"]');
export function fitBar() {
  if (!guideEl) return;
  names?.none(true);
  const bar = guideEl.querySelector(".qs-guide-buttons");
  const copy = document.createElement("div");
  copy.className = [...guideEl.classList].filter((c) => !/^qs-(grow|arrange|hiding|dragging)/.test(c)).join(" ");
  copy.classList.add("qs-measure");
  copy.append(bar.cloneNode(true));
  guideEl.parentNode.append(copy);
  const inner = copy.firstChild;
  const named = namedOf(orderNow());
  const most = mostWide();
  const shape = (el, { words, snug, over }) => {
    el.classList.toggle("is-snug", snug);
    for (const key of el.children) if (!key.matches(".qs-stay, .qs-expand-btn, .qs-again-off")) nameIt(key, named.indexOf(key.dataset.action) >= 0 && named.indexOf(key.dataset.action) < words);
    // The last ones go first; with Text chosen, what is not about text.
    const goes = [...el.querySelectorAll(".qs-bar-key")].reverse();
    if (guideEl.matches(".is-text")) goes.sort((a, b) => aboutText(a) - aboutText(b));
    goes.forEach((k, i) => k.classList.toggle("is-over", i < over));
  };
  const fits = (how) => {
    shape(inner, how);
    const pad = getComputedStyle(copy);
    return inner.offsetWidth + parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight) <= most;
  };
  const ways = [];
  for (let words = named.length; words >= 0; words--) {
    ways.push({ words, snug: false, over: 0 });
    // One that is alone with its word keeps it longer than the keys their size.
    if (words && named.length === 1) ways.push({ words, snug: true, over: 0 });
  }
  for (let over = 0; over < orderNow().length; over++) ways.push({ words: 0, snug: true, over });
  // At once: whoever moves the keys measures where they end, and a bar that opens stands still.
  bar.classList.add("is-fitting");
  shape(bar, ways.find(fits) || ways.at(-1));
  void bar.offsetWidth;
  bar.classList.remove("is-fitting");
  copy.remove();
  placeHead();
}

/** The same spot once more (habit.js), as a key of its own at the front, with a way to be rid of it. */
const AGAIN = {
  picture: ["Same Spot", "Same Spot Again", "The area you just took twice. One press takes it again."],
  words: ["Same Text", "Same Text Again", "You just copied from here twice. One press copies it again."],
  annotate: ["Same Spot", "Same Spot, to Annotate", "The area you just marked up twice. One press opens it again."],
  pin: ["Same Spot", "Same Spot, Pinned", "The area you just pinned twice. One press pins it again."],
};
/** Put there before the keys are laid: it has a say in which of them speak. */
function offerHabit() {
  const step = habitNow();
  const bar = guideEl?.querySelector(".qs-guide-buttons");
  if (!AGAIN[step?.do] || !bar || bar.querySelector(".qs-again") || guideEl.matches(".qs-arrange, .qs-hiding, .is-text")) return;
  // With Repeat Last on the bar there is a key for it already.
  if (step.do === "picture" && getOutputSettingsSync().barKeys.includes("last")) return;
  const [text, name, hint] = AGAIN[step.do];
  bar.prepend(
    makeKey({ id: "again", icon: "repeat", text, name, hint, cls: "qs-again", soon: true, press: () => takeAgain(step) }),
    makeKey({ id: "again-off", icon: "close", name: "Not now", hint: "Puts this key away. It comes back when you take one spot twice again.", cls: "qs-again-off", soon: true, press: putOfferAway }),
  );
}
/** Off the bar, for what comes in its place. */
export const takeOffer = () => guideEl?.querySelectorAll(".qs-again, .qs-again-off").forEach((key) => key.remove());
/** By hand: it shrinks away, the others close up and have their words again. */
function putOfferAway() {
  forgetHabit();
  const el = guideEl;
  const gone = el.querySelectorAll(".qs-again, .qs-again-off");
  const close = () => {
    if (guideEl !== el) return;
    flipBar(takeOffer);
  };
  if (reducedMotion()) return close();
  for (const key of gone) {
    key.inert = true;
    dropOut(key);
  }
  setTimeout(close, 180);
}

function makeKey({ id, icon, text, cls, mode, name, hint, key, soon, press, near }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `qs-guide-btn${cls ? ` ${cls}` : ""}`;
  btn.dataset.action = id;
  btn.dataset.hue = hueOf(icon);
  btn.setAttribute("aria-label", name);
  btn.innerHTML = (id === "expand" ? ink("chevron") : id === "again-off" ? ink("close") : /qs-text-way/.test(cls) ? sign(icon) : bead(icon)) + (text ? `<span class="qs-key-name">${text}</span>` : "");
  if (id === "expand") btn.setAttribute("aria-expanded", "false");
  if (mode) {
    btn.dataset.mode = mode;
    btn.setAttribute("aria-pressed", "false");
  }
  // A key with its name on it has said what it is: only who stays on it wants
  // to know more. That is asked of the key as it stands, with or without.
  attachTooltip(btn, name, hint, key?.() || "", () => (btn.matches(".qs-wide") ? { own: 2600 } : soon ? 700 : 1100));
  if (near) btn.addEventListener("pointerenter", near, { once: true });
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideCustomTooltip();
    press(btn, e);
  };
  return btn;
}

/**
 * A key without a word says its name when the pointer rests on it: the key
 * opens to it, and folds again as the pointer leaves. Only for a pointer that
 * has slowed down on it. One on its way across the bar opens nothing. Two keys
 * with their words are the most: with both there, the second lends its room
 * for that long, so the bar hardly changes its width.
 */
let names = null;
function tellNames(bar) {
  const REST = 260; // ms of quiet before the first one opens
  const NEXT = 90; // …and once one is open, the next
  let [told, wanted, timer, last] = [null, null, 0, null];
  let lent = null; // { key, own, back }: who gave its room, how wide it is else
  let rests = 0; // how wide the bar is with none open
  const giveBack = (now) => {
    if (!lent) return;
    const { key } = lent;
    key.classList.remove("is-lent");
    clearTimeout(lent.back);
    const done = () => (key.classList.remove("is-lending"), ["--own", "--sign-from", "--sign-to"].forEach((v) => key.style.removeProperty(v)));
    now ? done() : (lent.back = setTimeout(done, 360));
    lent = null;
  };
  const fold = (now) => {
    told?.classList.remove("is-told");
    told = null;
    giveBack(now);
  };
  /** `now`: what comes next is measured. */
  const none = (now = false) => {
    clearTimeout(timer);
    wanted = null;
    fold(now);
  };
  const open = (key) => {
    if (!key.isConnected || told === key) return;
    if (!told) rests = guideEl.offsetWidth;
    const wide = [...bar.querySelectorAll(".qs-wide:not(.is-over)")];
    const lender = lent?.key || (wide.length >= NAMED ? wide.at(-1) : null);
    const own = lent?.own || lender?.offsetWidth || 0;
    const room = lender ? own - key.offsetHeight : 0;
    // Hung up by its left side the key itself moves into that room: it has to fill it, or the pointer is off it.
    const more = Math.max(key.querySelector(".qs-key-name").scrollWidth + 18, place ? room : 0);
    const r = guideEl.getBoundingClientRect();
    const grows = more - room;
    // Where the bar has nowhere to grow, the tooltip says it alone.
    if (!guideEl.matches(".qs-grow") && (rests + grows > mostWide() || (place ? r.left + rests + grows > innerWidth - 8 : r.right - rests - grows < 8))) return;
    told?.classList.remove("is-told");
    if (lender && !lent) {
      lent = { key: lender, own };
      // Its sign goes from where it is to the middle of the round key: centred with a word that no longer fits, it would be cut off.
      const mark = lender.firstElementChild;
      lender.style.setProperty("--own", `${own}px`);
      lender.style.setProperty("--sign-from", `${mark.getBoundingClientRect().left - lender.getBoundingClientRect().left - lender.clientLeft}px`);
      lender.style.setProperty("--sign-to", `${(lender.clientHeight - mark.offsetWidth) / 2}px`);
      lender.classList.add("is-lending");
      void lender.offsetWidth;
      lender.classList.add("is-lent");
    }
    key.style.setProperty("--told", `${more}px`);
    key.classList.add("is-told");
    told = key;
  };
  const wait = (key, ms) => {
    clearTimeout(timer);
    wanted = key;
    timer = setTimeout(() => (key ? open(key) : fold()), ms);
  };
  bar.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || e.buttons || guideEl.matches(".qs-arrange, .qs-dragging, .qs-hiding")) return;
    const key = e.target.closest(".qs-icon-btn, .is-lent");
    const can = key?.querySelector(".qs-key-name") && !key.matches(".is-away, .is-over, .is-lent") ? key : null;
    const quick = last && Math.hypot(e.clientX - last.x, e.clientY - last.y) / Math.max(1, e.timeStamp - last.t) > 0.35;
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (can === told && can) return void clearTimeout(timer);
    if (can !== wanted) wait(can, can ? (told ? NEXT : REST) : 160);
    else if (quick && can && !told) wait(can, REST);
  });
  bar.addEventListener("pointerleave", () => wait(null, 160));
  bar.addEventListener("pointerdown", () => clearTimeout(timer));
  names = { none };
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
    if (!staying()) noteLies({ place: (place = null), panel: false });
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
    offerHabit();
    layBar(getOutputSettingsSync().barKeys);
    oneTabStop(keys);
    tellNames(keys);
    showStaying();
    addEventListener("resize", fitBar);
  }
  // Theme first, then reflow: the other way round the browser would work out
  // the unthemed colours and animate from them, a visible flash.
  applyElementTheme(guideEl, currentUserTheme);
  guideHost.style.display = "flex";
  void guideEl.offsetWidth;
}

/** By hand, from where it lies: it is drawn into its pin. */
export async function putToolbarAway() {
  const el = guideEl;
  if (!el) return;
  guideHost.inert = true;
  hideCustomTooltip();
  await jellyOut(el, { to: "0.9 0.7", duration: 220 });
  if (guideEl === el) window.SwiftSelect.ui.cleanup();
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
 * "panel", "picture", or "rest" for nothing at all (beside a pinned toolbar).
 */
export function showMode(purpose) {
  const mode = /^(?:picture|rest)$/.test(purpose) ? "" : purpose;
  if (!guideEl) return;
  guideEl.dataset.mode = mode;
  guideHost.toggleAttribute("data-rest", purpose === "rest");
  // What stays for long has to stay over the page.
  if (purpose === "rest") keepOnTop(guideHost, () => guideEl?.querySelector(".qs-guide-buttons"));
  else letGo(guideHost);
  // Text is taken from the page: nothing may lie open over it.
  if (mode === "text" && isPeekOpen()) closePeek();
  layMode(mode);
  for (const key of guideEl.querySelectorAll("[data-mode]")) {
    if (key.matches("button") && key.hasAttribute("aria-pressed")) key.setAttribute("aria-pressed", String(key.dataset.mode === purpose));
  }
}

/**
 * The pin on the bar, and the one in its panel, as things are. Pinned, the bar
 * gets two keys, Select and the pin. All of it is one movement: the others
 * glide apart once and the new ones swell in the room between; let go, those
 * shrink away first and the others close up. No key comes out of another.
 */
export function showStaying() {
  if (!guideEl) return;
  const on = staying();
  const key = guideEl.querySelector(".qs-stay");
  key.setAttribute("aria-pressed", String(on));
  guideEl.querySelector(".qs-peek-stay")?.setAttribute("aria-pressed", String(on));
  const select = guideEl.querySelector(".qs-select");
  if (on === !!select && key.matches(".is-away") === !on) return fitBar();
  const el = guideEl;
  const settle = () => {
    if (guideEl !== el || staying() !== on) return;
    key.getAnimations().forEach((a) => a.cancel());
    key.style.setProperty("transition", "none", "important"); // it is there at its full width at once: the others glide just once
    key.classList.toggle("is-away", !on);
    layBar(orderNow(), { calm: true });
    if (on && !reducedMotion()) dropIn(key, { delay: 190 });
    requestAnimationFrame(() => requestAnimationFrame(() => key.style.removeProperty("transition")));
  };
  if (on || !select || reducedMotion() || !el.isConnected) return settle();
  dropOut(select);
  dropOut(key);
  setTimeout(settle, 200);
}

export function removeToolbar() {
  clearTimeout(leaving?.timer);
  leaving = null;
  hideCustomTooltip();
  closePeek({ immediate: true });
  removeEventListener("resize", fitBar);
  names?.none();
  if (guideHost) letGo(guideHost);
  guideHost?.remove();
  guideHost = null;
  guideEl = null;
}
