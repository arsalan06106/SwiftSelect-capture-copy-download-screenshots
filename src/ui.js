/**
 * The in-page interface as one thing: open it, get it out of a picture,
 * take it away. The parts live in their own modules and are re-exported
 * here, so everything else asks window.SwiftSelect.ui.
 *
 *   overlay.js   shadow roots, the frozen page, the selection, the flash
 *   toolbar.js   the capture toolbar
 *   tooltip.js   its tooltips
 *   status.js    the status message and long-capture progress
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { sendMessage } from "./shared.js";
import { studioOpen } from "./run.js";
import { makeShadowOverlay, openOverlay, closeOverlay, overlayHost, removeFlash, setCrosshairCursor, removeCrosshairCursor } from "./overlay.js";
import { showToolbar, removeToolbar, guideHost } from "./toolbar.js";
import { dropTooltip } from "./tooltip.js";
import { hideStatusNow, removeStatus, setStatus } from "./status.js";

export * from "./overlay.js";
export * from "./toolbar.js";
export * from "./tooltip.js";
export * from "./status.js";

/** The toolbar and the crosshair, ready for a selection. */
export function ensureUi() {
  if (studioOpen()) return;
  removeFlash();
  setCrosshairCursor();
  openOverlay();
  showToolbar();
}

// ─── Countdown ───────────────────────────────────────────────────────

let countdown = null; // { host, timer, stop }

export function startTimedCountdown(seconds, onDone) {
  countdown?.stop();
  // The toolbar would only be in the way of the menu being opened.
  window.SwiftSelect.events.cleanup();
  cleanup();
  const { host, el } = makeShadowOverlay("qs-countdown-card");
  host.style.display = "flex";
  el.innerHTML = `
    <div class="qs-countdown-ring-box">
      <svg class="qs-countdown-svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" class="qs-ring-bg"/><circle cx="36" cy="36" r="30" class="qs-ring-prog"/></svg>
      <span class="qs-countdown-num"></span>
    </div>
    <div class="qs-countdown-text">
      <span class="qs-countdown-title">Timed Capture</span>
      <span class="qs-countdown-subtitle">Open the menu or tooltip you want in it</span>
    </div>
    <button type="button" class="qs-countdown-cancel" aria-label="Cancel (Esc)">✕</button>`;
  const ring = el.querySelector(".qs-ring-prog");
  const number = el.querySelector(".qs-countdown-num");
  applyElementTheme(el, currentUserTheme);

  let left = seconds;
  const show = () => {
    number.textContent = left;
    ring.style.strokeDashoffset = (1 - left / seconds) * 188.5;
  };
  const stop = () => {
    clearInterval(countdown?.timer);
    window.removeEventListener("keydown", onKey, true);
    host.remove();
    countdown = null;
  };
  const cancel = () => {
    stop();
    setStatus("Timer Canceled", 1200);
  };
  function onKey(e) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cancel();
  }
  window.addEventListener("keydown", onKey, true);
  el.querySelector(".qs-countdown-cancel").onclick = cancel;
  show();
  countdown = {
    stop,
    timer: setInterval(() => {
      left--;
      if (left > 0) return show();
      stop();
      onDone();
    }, 1000),
  };
}

// ─── Out of the picture, and away ────────────────────────────────────

/** Hide every layer and wait until the page has painted without them. */
export async function hideUiForCapture() {
  removeFlash();
  dropTooltip();
  for (const host of [guideHost, overlayHost]) if (host) host.style.display = "none";
  hideStatusNow();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/**
 * Take the interface off the page.
 *   keepStatus  leave the status message (it is about to change)
 *   keepFrame   leave the frozen frame (an area is about to be cut from it)
 */
export function cleanup(keepStatus = false, keepFrame = false) {
  countdown?.stop();
  removeFlash();
  removeToolbar();
  dropTooltip();
  removeCrosshairCursor();
  closeOverlay({ keepFrame });
  if (!keepStatus) removeStatus();
}

export function updateBadge(text, color) {
  sendMessage({ type: "update-badge", text, color });
}
