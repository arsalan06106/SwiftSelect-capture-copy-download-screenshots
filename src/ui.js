/**
 * The in-page interface as one thing: open it, get it out of a picture,
 * take it away. The parts live in their own modules and are re-exported
 * here, so everything else asks window.SwiftSelect.ui.
 *
 *   overlay.js   shadow roots, the frozen page, the selection
 *   magnifier.js the lens beside the pointer
 *   toolbar.js   the capture toolbar
 *   tooltip.js   its tooltips
 *   status.js    the status message and long-capture progress
 */
import { hideShelf } from "./clips/stage.js";
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { painted, sendMessage } from "./shared.js";
import { wobble } from "./jelly.js";
import { bead } from "./icons/index.js";
import { studioOpen } from "./run.js";
import { closeHow } from "./capture/recordBar.js";
import { makeShadowOverlay, openOverlay, closeOverlay, overlayHost, setCrosshairCursor, removeCrosshairCursor } from "./overlay.js";
import { showToolbar, removeToolbar, guideHost } from "./toolbar.js";
import { comeBack } from "./stay.js";
import { toTop } from "./top.js";
import { dropTooltip } from "./tooltip.js";
import { hideStatusNow, removeStatus, setStatus } from "./status.js";

export * from "./overlay.js";
export * from "./magnifier.js";
export * from "./toolbar.js";
export * from "./tooltip.js";
export * from "./status.js";

/**
 * The toolbar and the crosshair, ready for a selection. `kept` goes on with
 * a picture of the page taken before; then there is nothing to choose, so
 * `toolbar: false` leaves the menu away.
 */
export function ensureUi({ kept = null, toolbar = true } = {}) {
  if (studioOpen()) return;
  closeHow();
  setCrosshairCursor();
  // Where the toolbar stands already (pinned), it would be in a picture taken
  // now: that is taken when it is wanted, with ours out of the way.
  const stands = !!guideHost?.isConnected;
  openOverlay({ kept: kept || (stands ? { frame: null, words: null } : null) });
  if (toolbar) showToolbar();
  if (stands) toTop(guideHost);
}

// ─── Countdown ───────────────────────────────────────────────────────

let countdown = null; // { host, timer, stop }

/**
 * Count down on a small glass card, then call onDone. Esc calls it off:
 * then `canceled` is said and onCancel called.
 */
export function startTimedCountdown(seconds, onDone, { title = "Timed Capture", says = "Open the menu or tooltip you want in it", canceled = "Timer Canceled", onCancel, now = false } = {}) {
  countdown?.stop();
  // The toolbar would only be in the way of the menu being opened.
  window.SwiftSelect.events.cleanup();
  cleanup();
  const { host, el } = makeShadowOverlay("qs-countdown-card");
  host.style.display = "flex";
  el.innerHTML = `
    <div class="qs-countdown-ring-box" data-hue="red">
      <svg class="qs-countdown-svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" class="qs-ring-bg"/><circle cx="36" cy="36" r="30" class="qs-ring-prog"/></svg>
      <span class="qs-countdown-num"></span>
    </div>
    <div class="qs-countdown-text">
      <span class="qs-countdown-title">${title}</span>
      <span class="qs-countdown-subtitle">${says}</span>
    </div>
    <button type="button" class="qs-countdown-cancel" aria-label="Cancel (Esc)">${bead("close")}</button>`;
  const ring = el.querySelector(".qs-ring-prog");
  const number = el.querySelector(".qs-countdown-num");
  applyElementTheme(el, currentUserTheme);

  let left = seconds;
  const show = () => {
    if (number.textContent) wobble(number, { x: 0.16, y: -0.12 });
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
    setStatus(canceled, 1200, "info", false, { icon: "close" });
    onCancel?.();
  };
  function onKey(e) {
    if (e.key !== "Escape" && !(now && e.key === "Enter")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === "Escape") return cancel();
    stop();
    onDone();
  }
  window.addEventListener("keydown", onKey, true);
  el.querySelector(".qs-countdown-cancel").onclick = cancel;
  show();
  countdown = {
    stop,
    say: (text) => (el.querySelector(".qs-countdown-subtitle").textContent = text),
    timer: setInterval(() => {
      left--;
      if (left > 0) return show();
      stop();
      onDone();
    }, 1000),
  };
}

/** Something to know before it begins. */
export const sayInCountdown = (text) => countdown?.say(text);

// ─── Out of the picture, and away ────────────────────────────────────

/** Hide every layer and wait until the page has painted without them. */
export async function hideUiForCapture() {
  dropTooltip();
  for (const host of [guideHost, overlayHost]) if (host) host.style.display = "none";
  hideStatusNow();
  hideShelf();
  await painted();
}

/** Bring the overlay back after a snapshot taken half way through. */
export function showUiAgain() {
  if (overlayHost) overlayHost.style.display = "block";
  if (guideHost) guideHost.style.display = "flex";
}

/**
 * Take the interface off the page.
 *   keepStatus  leave the status message (it is about to change)
 *   keepFrame   leave the frozen frame (an area is about to be cut from it)
 */
export function cleanup(keepStatus = false, keepFrame = false) {
  countdown?.stop();
  closeHow();
  removeToolbar();
  dropTooltip();
  removeCrosshairCursor();
  closeOverlay({ keepFrame });
  if (!keepStatus) removeStatus();
  comeBack();
}

export function updateBadge(text, color) {
  sendMessage({ type: "update-badge", text, color });
}
