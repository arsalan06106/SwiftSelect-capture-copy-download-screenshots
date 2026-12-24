/**
 * Small things every part of the Studio uses: tooltips, messages, cursors.
 */
import { concealTip, placePopover, revealTip, tipClock } from "../shared.js";
import { showToast } from "../toastKit.js";
import { cursor } from "../cursors.js";
import { TOOLS } from "./catalog.js";
import { studio } from "./state.js";

export function hasWorkspaceContent() {
  return studio.doc.baseImages.length > 0 || !!studio.doc.blankSize;
}

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function isRecentRecord(r) {
  return Date.now() - (r?.createdAt || 0) < 24 * 60 * 60 * 1000;
}

export function nextPaintFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

// Show a shortcut in a tooltip only where it works: always in the Gallery's
// own editor, and on web pages when Settings › Editor shortcuts is on.
export function keyHint(key) {
  try {
    return studio.inlineHost || studio.adapter?.getOutputSettingsSync?.()?.editorShortcuts ? key : "";
  } catch {
    return "";
  }
}

/** The pointer over the picture: a sign of the tool, and exact at its point. */
export function getToolCursor(tool = studio.currentTool) {
  const colour = studio.currentColor;
  if (tool === "select") return cursor("arrow");
  if (tool === "pen" || tool === "highlighter") {
    const c = studio.canvasEl;
    const scale = c?.width ? c.getBoundingClientRect().width / c.width : 1;
    const wide = tool === "highlighter" ? Math.max(18, studio.currentLineWidth * 3.2) : studio.currentLineWidth;
    return cursor(tool === "pen" ? "brush" : "marker", { colour, ring: Math.round(Math.max(6, Math.min(96, wide * scale))) });
  }
  if (tool === "counter") return cursor("step", { colour, number: studio.doc.stepCounter });
  if (tool === "text") return cursor("text");
  const { icon } = TOOLS.find((t) => t.id === tool) || { icon: "crop" };
  return cursor(tool === "callout" ? "text" : "cross", { icon });
}

// ─── Built-in Liquid Glass Tooltip (fallback when ui.js is absent) ───────

export function createTooltipHelper() {
  if (studio.adapter?.tooltip) {
    return studio.adapter.tooltip;
  }
  let tipEl = null;
  let timer = 0;
  let guardFn = null;

  // Leaving a control fades its tip and keeps the clock warm, so the next
  // control's tip follows at once and the bubble glides there; pressing a
  // control or anything programmatic drops it straight away.
  const hide = (immediate = true) => {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (tipEl) concealTip(tipEl, immediate === true);
  };

  const show = (btn, title, desc = "", key = "", host = null) => {
    if (!btn || !btn.isConnected) return;
    try {
      if (guardFn && guardFn(btn) === false) return;
    } catch {}
    const parent = host || studio.root;
    if (!parent) return;

    if (!tipEl || !tipEl.isConnected || tipEl.parentNode !== parent) {
      tipEl?.remove();
      tipEl = document.createElement("div");
      tipEl.className = "qs-custom-tooltip";
      tipEl.setAttribute("role", "tooltip");
      parent.appendChild(tipEl);
    }

    const isCompact = !desc;
    tipEl.classList.toggle("qs-tooltip-compact", isCompact);
    tipEl.innerHTML = `
      <div class="qs-tooltip-header">
        <span class="qs-tooltip-title">${escapeHtml(title)}</span>
        ${key ? `<span class="qs-tooltip-key">${escapeHtml(key)}</span>` : ""}
      </div>
      ${desc ? `<div class="qs-tooltip-desc">${escapeHtml(desc)}</div>` : ""}`;

    const isDark = studio.root?.dataset?.tone === "dark";
    tipEl.classList.remove("qs-theme-glass", "qs-theme-glass-dark");
    tipEl.classList.add("qs-theme-glass");
    if (isDark) tipEl.classList.add("qs-theme-glass-dark");
    tipEl.dataset.look = studio.root?.dataset?.look || "clear";

    // Drawers, popovers and the picker are added to the root after the
    // tooltip and share its (clamped) z-index; revealTip moves the tooltip
    // back to the top of the root each time it shows.
    revealTip(tipEl, parent, btn.getBoundingClientRect());
  };

  const attach = (btn, title, desc = "", key = "", delayMs = 350, host = null) => {
    // The tooltip's title is also the button's name for assistive tech;
    // icon-only buttons had none.
    if (btn && title && !btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", key ? `${title} (${key})` : title);
    if (!btn) return;
    btn.addEventListener("pointerenter", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = 0;
        show(btn, title, desc, key, host);
      }, tipClock.delay(Math.max(delayMs, 450)));
    });
    btn.addEventListener("pointerleave", () => hide(false));
    btn.addEventListener("pointerdown", () => hide(true));
    btn.addEventListener("click", () => hide(true));
  };

  /** For every [data-say="Title|What it does"] in a box, also those that come later. */
  const within = (box, host = null) => {
    let on = null;
    box.addEventListener("pointerover", (e) => {
      const el = e.target.closest?.("[data-say]");
      if (el === on) return;
      on = el;
      hide(false);
      if (!el) return;
      timer = setTimeout(() => {
        timer = 0;
        const [title, desc = "", key = ""] = el.dataset.say.split("|");
        show(el, title, desc, key, host);
      }, tipClock.delay(450));
    });
    box.addEventListener("pointerleave", () => {
      on = null;
      hide(false);
    });
    box.addEventListener("pointerdown", () => hide(true));
  };

  const setGuard = (fn) => {
    guardFn = typeof fn === "function" ? fn : null;
    if (guardFn) hide();
  };

  studio.tooltipCleanup = () => {
    hide();
    tipEl?.remove();
    tipEl = null;
    guardFn = null;
  };

  return { attach, within, hide, setGuard };
}

/**
 * The studio's messages are the extension's one toast (src/toastKit.js):
 * the same glass, tile, glyph motion and countdown ring as the gallery and
 * web pages. They stack at the foot of the studio, above the canvas.
 * `type` is an outcome, or the icon of what the message is about.
 */
export function notify(message, type = "success", detail = "") {
  if (studio.adapter?.notify && !studio.inlineHost) {
    studio.adapter.notify(message, type, detail);
    return;
  }
  if (!studio.root) return;
  showToast({
    message,
    detail,
    type,
    root: studio.root,
    dark: studio.root.dataset.tone === "dark",
    duration: type === "error" ? 3200 : 2600,
  });
}

// ─── Build UI ────────────────────────────────────────────────────────────

/** The colours of the bar, for a popover that lies outside it. */
export function syncDetachedTheme(el) {
  el.classList.remove("qs-theme-glass", "qs-theme-glass-dark");
  studio.toolbarEl.classList.forEach((c) => {
    if (c.startsWith("qs-theme")) el.classList.add(c);
  });
}

/**
 * Open a popover at a key of the bar. It drops from the bar (not from the
 * key) with its tail on the key; src/shared.js placePopover is the one
 * placement for every dropdown in the extension.
 */
export function placePopoverNear(el, trigger) {
  syncDetachedTheme(el);
  // Siblings at the maximum z-index paint in document order: go last so
  // the wings never cover the menu or its tail.
  if (el.parentNode && el.parentNode.lastElementChild !== el) el.parentNode.appendChild(el);
  const bar = studio.toolbarEl.getBoundingClientRect();
  const side = placePopover(el, trigger.getBoundingClientRect(), { xMode: "center", below: bar.bottom, above: bar.top, gap: 12 });
  el.classList.toggle("qs-pop-up", side === "top");
}
