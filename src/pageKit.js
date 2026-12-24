/**
 * Small shared toolkit for the extension pages: icons, the sliding liquid
 * pill, ripples, toasts, confirm dialogs and locale-aware formatting.
 * No framework, no dependencies.
 */

import { morph, flip, reducedMotion, motionToken, reveal } from "./motion.js";
import { pullPill, softKeys } from "./jelly.js";
import { showToast } from "./toastKit.js";
import { keyDone } from "./doneKey.js";
import { bead, ink, white } from "./icons/index.js";
import { logo } from "./icons/logo.js";
import { tipGlass } from "./tipGlass.js";
export { showToast };
import { sendMessage, formatNumber } from "./shared.js";

// Motion lives in src/motion.js; these names stay exported from the page
// toolkit for the pages that already import them from here.
export { morph, flip, reducedMotion, motionToken as motion, reveal };

/** An icon in the ink of the words round it (src/icons/index.js). */
export const icon = (name, className = "icon") => ink(name, `${className} icon-${name}`);
/** The same on a bead of coloured glass, for a thing one can go to or do. */
export { bead };

const PLAIN = new Set(["prev", "next"]); // arrows that turn a page are not things
/** The icon of a key: on a bead, and plain white on a key that is coloured itself. */
export function keyIcon(name, main = false) {
  return main ? white(name, "icon") : PLAIN.has(name) ? icon(name) : bead(name);
}

/** Fill every <i data-icon="name"> placeholder in a subtree. */
export function hydrateIcons(root = document) {
  root.querySelectorAll("i[data-icon]").forEach((el) => {
    const { icon: name } = el.dataset;
    const key = el.closest(".btn");
    el.outerHTML = key ? keyIcon(name, key.matches(".btn-primary, .btn-danger-solid")) : "bead" in el.dataset ? bead(name, el.className) : icon(name, el.className || "icon");
  });
  root.querySelectorAll("[data-logo]").forEach((el) => {
    el.innerHTML = logo();
    el.addEventListener("pointerdown", () => playLogo(el));
  });
  // It says hello once, when the page has settled.
  if (root === document) setTimeout(playLogo, 420);
}

/** The mark tosses its upper pane once: something good has happened. */
export function playLogo(only) {
  for (const el of only ? [only] : document.querySelectorAll("[data-logo]")) {
    clearTimeout(el._logo);
    el.classList.remove("is-playing");
    void el.offsetWidth; // from the start, also in the middle of one
    el.classList.add("is-playing");
    el._logo = setTimeout(() => el.classList.remove("is-playing"), 1150);
  }
}

/** The mark floats while something is being worked on. */
export function logoWaits(on) {
  document.querySelectorAll("[data-logo] > .ss-logo").forEach((el) => el.classList.toggle("is-waiting", on));
}

/**
 * Give a container a pill that glides to its active child.
 * Returns a function to call after the active child changes.
 */
export function mountPill(container, activeSelector) {
  const pill = document.createElement("span");
  pill.className = "liquid-pill";
  pill.setAttribute("aria-hidden", "true");
  container.prepend(pill);

  let prevX = null;
  let prevY = null;

  const sync = () => {
    const active = container.querySelector(activeSelector);
    if (!active || !active.offsetWidth) {
      pill.style.opacity = "0";
      return;
    }
    pill.style.opacity = "";
    // Measure untransformed layout geometry relative to the container so
    // :active press scaling on the clicked button can NEVER lock the pill
    // to shrunk dimensions or offset its edges from the item.
    let x = 0;
    let y = 0;
    let node = active;
    while (node && node !== container) {
      x += node.offsetLeft;
      y += node.offsetTop;
      node = node.offsetParent;
    }
    // Fallback if container is not an offsetParent chain ancestor.
    if (node !== container) {
      const c = container.getBoundingClientRect();
      const r = active.getBoundingClientRect();
      const k = container.offsetWidth ? c.width / container.offsetWidth : 1;
      x = (r.left - c.left) / k - container.clientLeft;
      y = (r.top - c.top) / k - container.clientTop;
    }
    const w = active.offsetWidth;
    const h = active.offsetHeight;

    const ready = pill.classList.contains("is-ready");
    // Like a drop, pulled along to the next one.
    if (ready && prevX !== null) pullPill(pill, x - prevX, y - prevY);
    prevX = x;
    prevY = y;

    pill.style.setProperty("--pill-x", `${x.toFixed(2)}px`);
    pill.style.setProperty("--pill-y", `${y.toFixed(2)}px`);
    pill.style.setProperty("--pill-w", `${w.toFixed(2)}px`);
    pill.style.setProperty("--pill-h", `${h.toFixed(2)}px`);
    // First placement must not animate from the corner.
    if (!ready) {
      requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add("is-ready")));
    }
  };

  sync();
  new ResizeObserver(sync).observe(container);
  document.fonts?.ready?.then(sync);
  return sync;
}

if (typeof document !== "undefined") softKeys(document);

// ─── Portal tooltips ─────────────────────────────────────────────────
// Rendered directly on <body> at z-index 9999 so glass panels (backdrop-filter),
// sticky bars, and overflow:hidden containers can never clip or bury a tooltip.

let _tipEl = null;
let _tipWired = false;
let _tipTarget = null;
let _tipShowTimer = 0;
let _tipLastHiddenAt = 0;

function isTipSuppressed(el) {
  if (!el || !el.isConnected) return true;
  const text = el.getAttribute("data-tip");
  if (!text || !text.trim()) return true;
  if (el.disabled || el.getAttribute("aria-disabled") === "true") return true;
  if (el.getAttribute("aria-expanded") === "true") return true;
  // On wide viewports the bulk action bar already renders full text labels beside
  // icons; suppress redundant tooltips there and show them when labels collapse.
  if (el.matches(".bulk-group:not(.bulk-pick) .bulk-btn")) {
    const label = el.querySelector("span");
    if (label && label.offsetWidth > 0 && getComputedStyle(label).display !== "none") return true;
  }
  return false;
}

function ensureTipEl() {
  if (_tipEl && _tipEl.isConnected) return _tipEl;
  _tipEl = document.createElement("div");
  _tipEl.className = "ss-tip";
  _tipEl.setAttribute("role", "tooltip");
  _tipEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(_tipEl);
  return _tipEl;
}

// A tip reads "Label · Shortcut" or "Label · extra words". The part after the
// dot becomes keycaps when it looks like keys, otherwise a second line.
// data-tip-desc adds (or replaces) that second line.
const TIP_KEY = /^(?:Ctrl|Cmd|⌘|⌥|⇧|Shift|Alt|Option|Esc|Del|Delete|Enter|Return|Tab|Space|Home|End|PgUp|PgDn|[A-Z0-9]|F\d{1,2}|[←→↑↓+−\-\[\]=,./])$/;
function parseTip(text) {
  const raw = String(text || "").trim();
  const at = raw.lastIndexOf(" · ");
  let label = raw;
  let keys = [];
  let note = "";
  if (at > 0) {
    const tail = raw.slice(at + 3).trim();
    const parts = tail.split(/\s+/);
    if (parts.length <= 3 && parts.every((k) => TIP_KEY.test(k))) keys = parts;
    else note = tail;
    label = raw.slice(0, at).trim();
  }
  return { label, keys, note };
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
function renderTip(tip, target) {
  const { label, keys, note } = parseTip(target.getAttribute("data-tip"));
  const desc = target.getAttribute("data-tip-desc") || note;
  const keyHtml = keys.length ? `<span class="ss-tip-keys">${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join("")}</span>` : "";
  tip.classList.toggle("has-desc", !!desc);
  tip.innerHTML = `<span class="ss-tip-row"><b class="ss-tip-label">${esc(label)}</b>${keyHtml}</span>${desc ? `<span class="ss-tip-desc">${esc(desc)}</span>` : ""}`;
}

function placeTooltip(target) {
  const tip = ensureTipEl();
  const text = target.getAttribute("data-tip");
  if (!text) return false;
  renderTip(tip, target);

  const rect = target.getBoundingClientRect();
  if (!rect.width && !rect.height) return false;

  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const gap = 12; // room for the tail
  const pad = 10;

  // Measure at natural size before applying final coordinates.
  tip.style.left = "0px";
  tip.style.top = "0px";
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;

  let side = target.getAttribute("data-tip-pos") || "top";
  if (side === "top" && rect.top - gap - th < pad && rect.bottom + gap + th <= vh - pad) {
    side = "bottom";
  } else if (side === "bottom" && rect.bottom + gap + th > vh - pad && rect.top - gap - th >= pad) {
    side = "top";
  } else if (side === "left" && rect.left - gap - tw < pad && rect.right + gap + tw <= vw - pad) {
    side = "right";
  } else if (side === "right" && rect.right + gap + tw > vw - pad && rect.left - gap - tw >= pad) {
    side = "left";
  }

  let left = 0;
  let top = 0;
  if (side === "bottom") {
    left = rect.left + rect.width / 2 - tw / 2;
    top = rect.bottom + gap;
  } else if (side === "left") {
    left = rect.left - gap - tw;
    top = rect.top + rect.height / 2 - th / 2;
  } else if (side === "right") {
    left = rect.right + gap;
    top = rect.top + rect.height / 2 - th / 2;
  } else {
    side = "top";
    left = rect.left + rect.width / 2 - tw / 2;
    top = rect.top - gap - th;
  }

  left = Math.max(pad, Math.min(vw - tw - pad, left));
  top = Math.max(pad, Math.min(vh - th - pad, top));

  // The tail keeps pointing at the target even when the bubble is pushed
  // back inside the window.
  const inset = 16;
  const tailX = Math.max(inset, Math.min(tw - inset, rect.left + rect.width / 2 - left));
  const tailY = Math.max(inset, Math.min(th - inset, rect.top + rect.height / 2 - top));
  tip.style.setProperty("--tail-x", `${Math.round(tailX)}px`);
  tip.style.setProperty("--tail-y", `${Math.round(tailY)}px`);

  tip.dataset.side = side;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tipGlass(tip, side, side === "left" || side === "right" ? tailY : tailX);
  return true;
}

export function hideTooltip() {
  clearTimeout(_tipShowTimer);
  _tipShowTimer = 0;
  if (_tipEl?.classList.contains("is-open")) {
    _tipEl.classList.remove("is-open");
    _tipEl.setAttribute("aria-hidden", "true");
    _tipLastHiddenAt = performance.now();
  }
  _tipTarget = null;
}

export function enableTooltips() {
  if (_tipWired || typeof document === "undefined") return;
  _tipWired = true;
  document.documentElement.classList.add("has-portal-tips");

  const schedule = (target, immediate = false) => {
    clearTimeout(_tipShowTimer);
    if (isTipSuppressed(target)) {
      hideTooltip();
      return;
    }
    _tipTarget = target;
    const warm = _tipEl?.classList.contains("is-open") || performance.now() - _tipLastHiddenAt < 340;
    const delay = immediate ? 0 : warm ? 40 : 240;
    _tipShowTimer = setTimeout(() => {
      if (_tipTarget !== target || isTipSuppressed(target)) return;
      if (placeTooltip(target)) {
        _tipEl.classList.add("is-open");
        _tipEl.setAttribute("aria-hidden", "false");
      }
    }, delay);
  };

  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const target = e.target?.closest?.("[data-tip]");
    if (!target) return;
    if (target === _tipTarget && _tipEl?.classList.contains("is-open")) return;
    schedule(target);
  });

  document.addEventListener("pointerout", (e) => {
    if (!_tipTarget) return;
    const next = e.relatedTarget?.closest?.("[data-tip]");
    if (next === _tipTarget) return;
    if (!next) hideTooltip();
  });

  document.addEventListener("focusin", (e) => {
    const target = e.target?.closest?.("[data-tip]");
    if (target && target.matches(":focus-visible")) schedule(target, false);
  });

  document.addEventListener("focusout", hideTooltip);
  document.addEventListener("pointerdown", hideTooltip, true);
  document.addEventListener("click", hideTooltip, true);
  document.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);
  window.addEventListener("blur", hideTooltip);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideTooltip();
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enableTooltips, { once: true });
  } else {
    enableTooltips();
  }
}

// ─── Liquid motion helpers ───────────────────────────────────────────
/** The button itself says it worked (src/doneKey.js). */
export const confirmButton = (btn, label = "Done", { hold = 1500 } = {}) => keyDone(btn, label, { hold });

export function toast(message, { action = "", onAction = null, error = false, duration = 2600, detail = "", type = "", icon = "" } = {}) {
  // One toast for the whole extension (src/toastKit.js, design/toast.css).
  return showToast({
    message,
    detail,
    type: error ? "error" : type || "success",
    icon,
    action,
    onAction,
    duration,
    root: document.body,
  });
}

/**
 * No press goes without an answer: what fails on a page of ours right after
 * one, and nobody has said anything about, is said here.
 */
let pressed = 0;
for (const type of ["pointerup", "keydown", "drop", "paste"]) globalThis.addEventListener?.(type, () => (pressed = performance.now()), { capture: true, passive: true });
globalThis.addEventListener?.("unhandledrejection", (e) => {
  const { name = "", message = "" } = e.reason || {};
  if (name === "AbortError" || performance.now() - pressed > 6000) return;
  const full = /quota|disk|no space/i.test(name + message);
  toast("That did not work", { error: true, duration: 5000, detail: full ? "The disk is full, or nearly. Emptying the Trash makes room" : "Try it once more, or reload this page" });
});

/** Liquid glass confirmation dialog. Resolves true when confirmed. */
export function confirmDialog({ title, body, confirm = "Confirm", cancel = "Cancel", glyph = "trash", tone = "danger" }) {
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.className = "modal-root";
    root.innerHTML = `
      <div class="modal glass glass-dense" role="alertdialog" aria-modal="true" aria-labelledby="ss-modal-title" aria-describedby="ss-modal-body">
        ${bead(glyph, "modal-glyph", ...(tone === "danger" ? ["red"] : []))}
        <h2 id="ss-modal-title"></h2>
        <p id="ss-modal-body"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-role="cancel"></button>
          <button type="button" class="btn ${tone === "danger" ? "btn-danger-solid" : "btn-primary"}" data-role="confirm"></button>
        </div>
      </div>`;
    root.querySelector("h2").textContent = title;
    root.querySelector("p").textContent = body;
    const cancelBtn = root.querySelector('[data-role="cancel"]');
    const confirmBtn = root.querySelector('[data-role="confirm"]');
    cancelBtn.textContent = cancel;
    confirmBtn.textContent = confirm;

    const previous = document.activeElement;
    const close = (value) => {
      root.classList.remove("is-open");
      document.removeEventListener("keydown", onKey, true);
      setTimeout(() => root.remove(), 280);
      previous?.focus?.();
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(false);
      } else if (e.key === "Tab") {
        // Two buttons: keep focus inside the dialog.
        e.preventDefault();
        (document.activeElement === confirmBtn ? cancelBtn : confirmBtn).focus();
      }
    };

    cancelBtn.onclick = () => close(false);
    confirmBtn.onclick = () => close(true);
    root.addEventListener("pointerdown", (e) => {
      if (e.target === root) close(false);
    });
    document.addEventListener("keydown", onKey, true);

    document.body.appendChild(root);
    requestAnimationFrame(() => {
      root.classList.add("is-open");
      cancelBtn.focus();
    });
  });
}

/**
 * Ask for a name in the same glass dialog. Resolves with the text, or ""
 * when the person thinks better of it.
 */
export function askName({ title, body = "", value = "", placeholder = "", confirm = "OK", glyph = "folder", most = 60 }) {
  return new Promise((resolve) => {
    const root = document.createElement("form");
    root.className = "modal-root";
    root.innerHTML = `
      <div class="modal glass glass-dense" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title">
        ${bead(glyph, "modal-glyph")}
        <h2 id="ss-modal-title"></h2>
        <p></p>
        <input class="input modal-input" autocomplete="off" spellcheck="false" aria-labelledby="ss-modal-title" />
        <div class="modal-actions">
          <button type="button" class="btn" data-role="cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" data-role="confirm"></button>
        </div>
      </div>`;
    root.querySelector("h2").textContent = title;
    root.querySelector("p").textContent = body;
    root.querySelector("p").hidden = !body;
    const input = root.querySelector("input");
    const ok = root.querySelector('[data-role="confirm"]');
    Object.assign(input, { value, placeholder, maxLength: most });
    ok.textContent = confirm;
    const sync = () => (ok.disabled = !input.value.trim());
    input.addEventListener("input", sync);
    sync();

    const previous = document.activeElement;
    const close = (answer) => {
      root.classList.remove("is-open");
      document.removeEventListener("keydown", onKey, true);
      setTimeout(() => root.remove(), 280);
      previous?.focus?.();
      resolve(answer);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close("");
      } else if (e.key === "Tab") {
        e.preventDefault();
        const keys = [...root.querySelectorAll("input, button")].filter((el) => !el.disabled);
        keys[(keys.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + keys.length) % keys.length].focus();
      }
    };
    root.querySelector('[data-role="cancel"]').onclick = () => close("");
    root.addEventListener("submit", (e) => {
      e.preventDefault();
      if (input.value.trim()) close(input.value.trim());
    });
    root.addEventListener("pointerdown", (e) => {
      if (e.target === root) close("");
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(root);
    requestAnimationFrame(() => {
      root.classList.add("is-open");
      input.focus();
      input.select();
    });
  });
}

// ─── Dates and numbers, as the browser writes them ──────────────────────────────────────────────────────────

export { formatNumber };

export function formatDateTime(ts) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts));
}

/** "just now", "12 min ago", "Yesterday", then a short date. */
export function formatRelative(ts, now = Date.now()) {
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });
  if (min < 60) return rtf.format(-min, "minute");
  const hours = Math.floor(min / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return rtf.format(-days, "day");
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(ts));
}

export function send(message) {
  // Pages treat "no answer" as success (the worker had nothing to say).
  return sendMessage(message, { success: true });
}
