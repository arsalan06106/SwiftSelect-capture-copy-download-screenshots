/**
 * Tooltips of the in-page surfaces: one bubble, moved from key to key.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { currentToolbarLook } from "./capture/utils.js";
import { isSaid, revealTip, concealTip, tipClock } from "./shared.js";

let menuTooltipEl = null;
let tooltipTimer = null;
let tooltipGuard = null;

/**
 * Let the surface that owns the buttons veto a tooltip, e.g. while a panel
 * opens where the tooltip would land, or while another preview is showing.
 * The guard gets the button and returns false to keep the tooltip hidden.
 */
export function setTooltipGuard(fn) {
  tooltipGuard = typeof fn === "function" ? fn : null;
  if (tooltipGuard) hideCustomTooltip();
}

/**
 * Hide the tooltip. Programmatic callers (a panel opening, the bar being
 * dragged or closed) drop it at once; leaving a control fades it, and the
 * next control's tip then follows at once (tipClock in shared.js).
 */
export function hideCustomTooltip(immediate = true) {
  if (tooltipTimer) {
    clearTimeout(tooltipTimer);
    tooltipTimer = null;
  }
  if (menuTooltipEl) concealTip(menuTooltipEl, immediate === true);
}

function showCustomTooltip(btn, title, desc = "", key = "", host = null) {
  if (!btn || !btn.isConnected) return;
  try {
    if (tooltipGuard && tooltipGuard(btn) === false) return;
  } catch {}
  if (!desc && !key && isSaid(btn, title)) return;
  const parent = host || btn.getRootNode();

  if (!menuTooltipEl || !menuTooltipEl.isConnected || menuTooltipEl.parentNode !== parent) {
    menuTooltipEl?.remove();
    menuTooltipEl = document.createElement("div");
    menuTooltipEl.className = "qs-custom-tooltip";
    menuTooltipEl.setAttribute("role", "tooltip");
    parent.appendChild(menuTooltipEl);
  }

  const isCompact = !desc;
  menuTooltipEl.classList.toggle("qs-tooltip-compact", isCompact);

  menuTooltipEl.innerHTML = `
    <div class="qs-tooltip-header">
      <span class="qs-tooltip-title">${title}</span>
      ${key ? `<span class="qs-tooltip-key">${key}</span>` : ""}
    </div>
    ${desc ? `<div class="qs-tooltip-desc">${desc}</div>` : ""}
  `;

  // A tooltip wears the tone of the bar it belongs to. Sampling the page
  // under it instead gave light glass with dark text over dark pages.
  const surface = btn.closest(".qs-theme-glass");
  menuTooltipEl.dataset.look = btn.closest("[data-look]")?.dataset.look || currentToolbarLook();
  if (surface) {
    menuTooltipEl.classList.add("qs-theme-glass");
    menuTooltipEl.classList.toggle("qs-theme-glass-dark", surface.classList.contains("qs-theme-glass-dark"));
  } else {
    applyElementTheme(menuTooltipEl, currentUserTheme);
  }

  revealTip(menuTooltipEl, parent, btn.getBoundingClientRect());
}

/** `delayMs` may be a function; { own } waits that long even right after another tooltip. */
export function attachTooltip(btn, title, desc, key, delayMs = 1000, host = null) {
  if (!btn) return;
  btn.addEventListener("pointerenter", () => {
    if (tooltipTimer) clearTimeout(tooltipTimer);
    const wait = typeof delayMs === "function" ? delayMs() : delayMs;
    tooltipTimer = setTimeout(() => {
      tooltipTimer = null;
      showCustomTooltip(btn, typeof title === "function" ? title() : title, typeof desc === "function" ? desc() : desc, key, host);
    }, wait.own || tipClock.delay(wait));
  });
  btn.addEventListener("pointerleave", () => hideCustomTooltip(false));
  btn.addEventListener("pointerdown", () => hideCustomTooltip(true));
  btn.addEventListener("click", () => hideCustomTooltip(true));
}

/** Forget the bubble when the surface it lived in is gone. */
export function dropTooltip(root = null) {
  if (root && menuTooltipEl?.getRootNode() !== root) return;
  hideCustomTooltip();
  if (!root) menuTooltipEl = null;
}
