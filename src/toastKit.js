/**
 * SwiftSelect toasts · the one toast for the whole extension.
 *
 * Every message the product shows (the gallery and popup, the Annotate
 * Studio, the status message on web pages) is built from these pieces and
 * styled by one stylesheet, design/toast.css:
 *
 *   toastSign(type, icon)      the icon and colour a message wears
 *   toastTile(sign)            the round tile with it, the countdown ring
 *                              around it
 *   playTile(tile)             the tile arrives, and its icon moves as it does
 *                              under the pointer
 *   runRing(tile, ms)          the time left, draining round the tile
 *   showToast({...})           a complete stacked toast (pages, studio)
 *
 * The status message on web pages (src/status.js setStatus) keeps its own
 * lifecycle, because it morphs in place from progress to result, but it is
 * built from toastTile / playTile / runRing and wears the same classes.
 */
import { liquidEnter, liquidLeave, flip, turnInto, reducedMotion } from "./motion.js";
import { JELLY } from "./jelly.js";
import { hueOf, play, white } from "./icons/index.js";
import { secondLine } from "./labels.js";

/**
 * How it went, and the sign for it. A message that is about a thing (the
 * Trash, a collection, the layers) names that thing's icon and wears the
 * colour the icon has everywhere. The words are never searched for a sign:
 * "Unsaved changes" once came with the arrow for "saved".
 */
const OUTCOMES = {
  success: { icon: "check", hue: "green" },
  saved: { icon: "download", hue: "green" },
  info: { icon: "info", hue: "blue" },
  warn: { icon: "warn", hue: "amber" },
  error: { icon: "failed", hue: "red" },
};

/** `type` is an outcome, or right away the name of an icon. What failed is always red. */
export function toastSign(type = "success", icon = "") {
  const outcome = OUTCOMES[type];
  if (type === "error") return { type, ...outcome };
  const name = icon || (outcome ? "" : type);
  if (name) return { type: outcome ? type : "success", icon: name, hue: hueOf(name) };
  return { type: outcome ? type : "success", ...(outcome || OUTCOMES.success) };
}

/** The tile: a round body in the icon's colour, with a ring for the time left. `swatch` is a colour that was picked. */
export function toastTile(sign = toastSign(), { swatch = "" } = {}) {
  const tile = document.createElement("span");
  tile.className = "ss-toast-tile";
  tile.dataset.hue = sign.hue;
  tile.dataset.sign = sign.icon;
  if (swatch) {
    tile.classList.add("is-swatch");
    tile.style.setProperty("--ss-swatch", swatch);
  }
  tile.innerHTML =
    white(sign.icon, "ss-toast-glyph") +
    '<svg class="ss-toast-ring" viewBox="0 0 48 48" aria-hidden="true">' +
    '<circle class="ss-toast-ring-track" cx="24" cy="24" r="22.5" pathLength="1"/>' +
    '<circle class="ss-toast-ring-fill" cx="24" cy="24" r="22.5" pathLength="1"/></svg>';
  return tile;
}

function tag(anim) {
  if (anim) anim.id = "ss-tile";
  return anim;
}

/**
 * The tile settles in like a drop (src/jelly.js), its icon a beat later, and
 * then the icon moves once the way it does under the pointer: the lid of the
 * bin lifts, the bell swings. A check is drawn. `turning`: it takes over from
 * another tile in the same place, so only the icon arrives.
 */
export function playTile(tile, { delay = 90, turning = false } = {}) {
  if (!tile || !tile.isConnected || reducedMotion()) return;
  for (const a of tile.getAnimations({ subtree: true })) if (a.id === "ss-tile") a.cancel();
  const glyph = tile.querySelector(".ss-toast-glyph");
  if (!turning) tag(
    tile.animate(
      [
        { scale: "0.5", opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { scale: "1", opacity: 1 },
      ],
      { duration: 620, delay, easing: JELLY, fill: "backwards" },
    ),
  );
  if (!glyph) return;
  const at = delay + (turning ? 20 : 120);
  tag(glyph.animate([{ scale: 0.4, opacity: 0 }, { scale: 1.2, opacity: 1, offset: 0.45 }, { scale: 0.94, offset: 0.72 }, { scale: 1 }], { duration: 560, delay: at, easing: "ease-in-out", fill: "backwards" }));
  const stroke = tile.dataset.sign === "check" && glyph.querySelector(".i1s");
  if (stroke) tag(stroke.animate([{ strokeDasharray: 26, strokeDashoffset: 26 }, { strokeDasharray: 26, strokeDashoffset: 0 }], { duration: 340, delay: at + 60, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards" }));
  // An X that turns looks like something still going on: it just arrives.
  else if (tile.dataset.sign !== "close") setTimeout(() => tile.isConnected && play(glyph, 1100), at + 380);
}

/** The tile leaves a beat ahead of its glass. */
export function leaveTile(tile) {
  if (!tile || !tile.isConnected || reducedMotion()) return;
  tag(tile.animate([{ scale: "1", opacity: 1 }, { scale: "0.85", opacity: 0 }], { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }));
}

/**
 * The time left, as the ring round the tile draining clockwise from the
 * top. Returns a handle: pause() while the pointer rests on the toast,
 * resume(ms) to carry on from where it stands.
 */
export function runRing(tile, duration, { delay = 420 } = {}) {
  const fill = tile?.querySelector(".ss-toast-ring-fill");
  const ring = tile?.querySelector(".ss-toast-ring");
  if (!fill || !ring) return { pause() {}, resume() {}, stop() {} };
  ring.classList.add("is-running");
  let anim = null;
  const start = (from, ms, wait) => {
    anim?.cancel();
    if (reducedMotion()) return;
    anim = fill.animate([{ strokeDashoffset: from }, { strokeDashoffset: 1 }], {
      duration: Math.max(300, ms),
      delay: wait,
      easing: "linear",
      fill: "both",
    });
  };
  start(0, duration, delay);
  const where = () => {
    try {
      return Number(getComputedStyle(fill).strokeDashoffset) || 0;
    } catch {
      return 0;
    }
  };
  return {
    pause() {
      try {
        anim?.pause();
      } catch {}
    },
    resume(ms) {
      start(Math.min(0.96, where()), ms, 0);
    },
    stop() {
      anim?.cancel();
      ring.classList.remove("is-running");
    },
  };
}

// ─── A complete toast, stacked in a rail (pages, the studio) ──────────

const _rails = new WeakMap();

function railFor(root) {
  let rail = _rails.get(root);
  if (!rail || !rail.isConnected) {
    rail = document.createElement("div");
    rail.className = "ss-toast-rail";
    rail.setAttribute("role", "status");
    rail.setAttribute("aria-live", "polite");
    root.appendChild(rail);
    _rails.set(root, rail);
  }
  return rail;
}

/**
 * showToast({ message, detail, type, icon, action, onAction, keys, duration, root, dark })
 *   detail    a second line: words, or what is known of a file (fileLabels)
 *   type      success | saved | info | warn | error
 *   icon      what it is about, when that says more than how it went
 *   action    a text key, e.g. "Undo"
 *   keys      extra round keys: [{ label, html, onClick }]
 *   root      where the rail lives (document.body, or the studio's root)
 *   dark      true / false to force the tone; otherwise the page's
 * A message that only says something turns into the next one. One that still
 * offers something (Undo) keeps its place, and the next comes above it.
 * Returns a function that dismisses it.
 */
export function showToast({
  message,
  detail = "",
  type = "success",
  icon = "",
  action = "",
  onAction = null,
  keys = [],
  duration = 2800,
  root = document.body,
  dark = null,
} = {}) {
  if (!message) return () => {};
  const rail = railFor(root);
  const live = [...rail.children].filter((c) => !c.classList.contains("is-leaving"));
  const last = live.at(-1);
  const turning = !!last && !last._waits;
  if (!turning && live.length >= 3) live[0]._dismiss?.();

  const sign = toastSign(type, icon);
  const el = turning ? last : document.createElement("div");
  if (turning) last._stop();
  const tile = toastTile(sign);
  const fill = () => {
    el.className = "ss-toast";
    el.dataset.hue = sign.hue;
    if (dark === null) delete el.dataset.tone;
    else el.dataset.tone = dark ? "dark" : "light";
    const text = document.createElement("span");
    text.className = "ss-toast-text";
    const b = document.createElement("b");
    b.textContent = message;
    text.appendChild(b);
    if (detail) text.appendChild(secondLine(detail));
    el.replaceChildren(tile, text, ...buttons());
  };

  let timer = 0;
  let ring = null;
  const stop = () => {
    clearTimeout(timer);
    ring?.stop();
  };
  const dismiss = () => {
    // It may have turned into a later message, which is not ours to close.
    if (el._dismiss !== dismiss || el.classList.contains("is-leaving")) return;
    el.classList.add("is-leaving");
    stop();
    leaveTile(tile);
    liquidLeave(el).then(() => {
      if (!el.isConnected) return;
      const rest = [...rail.children].filter((c) => c !== el);
      flip(rest, () => el.remove());
    });
  };
  const button = (cls, press, closes = true) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.onclick = () => {
      // What it does may say how it went: that takes this one's place.
      el._waits = false;
      press?.();
      if (closes) dismiss();
      else el._waits = true;
    };
    return btn;
  };
  const buttons = () => {
    const all = [];
    if (action) {
      const btn = button("ss-toast-key is-text", onAction);
      btn.textContent = action;
      all.push(btn);
    }
    for (const key of keys) {
      const btn = button("ss-toast-key", key.onClick, key.dismiss !== false);
      btn.setAttribute("aria-label", key.label || "");
      if (key.label) btn.dataset.tip = key.label;
      btn.innerHTML = key.html || "";
      all.push(btn);
    }
    return all;
  };

  if (turning) turnInto(el, fill);
  else {
    fill();
    flip([...rail.children], () => rail.appendChild(el));
    liquidEnter(el);
  }
  playTile(tile, turning ? { delay: 60, turning } : {});

  // The countdown ring is a promise to someone who has to act: only a
  // toast with something to press (Undo, a key) shows the time draining.
  // A plain message just says what happened and leaves quietly.
  const actionable = !!action || keys.length > 0;
  const span = actionable ? Math.max(duration, 5200) : duration;
  if (actionable) ring = runRing(tile, span);
  else tile.querySelector(".ss-toast-ring")?.remove();
  timer = setTimeout(dismiss, span + (actionable ? 420 : 0));

  Object.assign(el, { _dismiss: dismiss, _stop: stop, _waits: actionable });
  el.onpointerenter = () => {
    if (el.classList.contains("is-leaving")) return;
    clearTimeout(timer);
    ring?.pause();
  };
  el.onpointerleave = () => {
    if (el.classList.contains("is-leaving")) return;
    clearTimeout(timer);
    ring?.resume(1800);
    timer = setTimeout(dismiss, 1800);
  };
  return dismiss;
}
