/**
 * Our tooltip for what stands on a page by itself: the keys on a video, the
 * clipboard, a text window. Chrome's own is never used: it comes at once, looks
 * like nothing of ours, and lies over what one is about to press.
 *
 *   ownTips(root, { wait, dark })   for every [data-tip] in it, now and later
 *
 * It comes only when the pointer has rested on a key for a while, follows at
 * once to the next one, and goes with any press. `npm run lint` finds a
 * `title` that is not ours.
 */
import { concealTip, isSaid, revealTip, tipClock } from "./shared.js";

const RESTS = 1100;

export function ownTips(root, { wait = RESTS, dark = null } = {}) {
  let tip = null;
  let on = null;
  let timer = 0;
  let sees = 0;
  if (root.dataset) root.dataset.ownTips = ""; // pageKit.js leaves these alone
  const isShown = (el) => el.isConnected && el.checkVisibility() && el.getAttribute("aria-expanded") !== "true";
  function hide(at = false) {
    clearTimeout(timer);
    clearInterval(sees);
    if (tip) concealTip(tip, at);
  }
  function show() {
    const el = on;
    const words = el?.dataset.tip;
    if (!words || !isShown(el) || isSaid(el, words)) return;
    if (!tip) {
      tip = document.createElement("div");
      tip.setAttribute("role", "tooltip");
      tip.popover = "manual"; // over a menu or a dialog, which lie over all else
      tip.style.margin = "0";
    }
    if (!tip.isConnected) root.append(tip);
    const isDark = dark ?? !!el.closest(".qs-theme-glass-dark");
    tip.className = `qs-custom-tooltip qs-tooltip-compact qs-theme-glass${isDark ? " qs-theme-glass-dark" : ""}`;
    const line = document.createElement("span");
    line.className = "qs-tooltip-title";
    line.textContent = words;
    tip.replaceChildren(line);
    if (tip.style.display !== "flex" && tip.matches(":popover-open")) tip.hidePopover();
    if (!tip.matches(":popover-open")) tip.showPopover();
    revealTip(tip, null, el.getBoundingClientRect());
    clearInterval(sees);
    sees = setInterval(() => (on === el && isShown(el)) || hide(true), 250); // what it speaks of may go by itself
  }
  root.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const el = e.target.closest?.("[data-tip]") || null;
    if (el === on) return;
    on = el;
    hide();
    if (el) timer = setTimeout(show, tipClock.delay(wait));
  });
  root.addEventListener("pointerout", (e) => {
    if (!on || on.contains(e.relatedTarget)) return;
    on = null;
    hide();
  });
  for (const type of ["pointerdown", "click", "wheel", "keydown"]) root.addEventListener(type, () => hide(true), { capture: true, passive: true });
}
