/**
 * Small helpers shared by every context: the service worker, the extension
 * pages, the content script (bundled) and the editor (bundled).
 *
 * Nothing here touches the DOM or chrome.* when the module loads, so it is
 * safe to import anywhere. Each helper used to exist as two or three
 * slightly different copies; this is the one copy.
 */

/**
 * chrome.runtime.sendMessage as a promise that never rejects. A missing
 * response resolves to `fallback`: pages treat "no answer" as fine, capture
 * code treats it as a failure, so each caller says which it means.
 */
export function sendMessage(message, fallback = { success: false, error: "No response" }) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(resp || fallback);
      });
    } catch (err) {
      resolve({ success: false, error: err?.message });
    }
  });
}

/** canvas.toBlob as a promise. `quality` only applies to lossy formats. */
export function canvasToBlob(canvas, mime = "image/png", quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas encoding failed"))),
      mime,
      mime === "image/png" ? undefined : quality,
    );
  });
}

/** Re-encode any image Blob as PNG (the clipboard only takes PNG). */
export async function toPng(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return canvasToBlob(canvas, "image/png");
}

/** 512 B · 4.2 KB · 38 KB · 1.4 MB · 120 MB · 1.25 GB */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 100 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Pages Chrome never lets an extension script or capture. */
export function isRestrictedUrl(url) {
  if (!url) return true;
  return (
    /^(chrome|edge|about|chrome-extension|view-source|devtools):/i.test(url) ||
    url.startsWith("https://chrome.google.com/webstore") ||
    url.startsWith("https://chromewebstore.google.com")
  );
}

/** "Alt+Shift+S" -> <kbd>Alt</kbd><kbd>Shift</kbd><kbd>S</kbd> (HTML string). */
export function keysToHtml(shortcut) {
  return String(shortcut || "")
    .split("+")
    .map((k) => `<kbd class="kbd">${k.trim().replace(/[<>&]/g, "")}</kbd>`)
    .join("");
}

/**
 * Scroll positions that tile `totalSize` with viewports of `viewportSize`,
 * overlapping by `overlap` px so seams never show. The last tile is pinned
 * to the end. offscreen.js (a classic script) keeps a copy of this.
 */
export function computeGridPoints(totalSize, viewportSize, overlap = 2) {
  if (totalSize <= viewportSize + 5) return [0];
  const points = [];
  const step = Math.max(1, viewportSize - overlap);
  const maxPos = Math.max(0, Math.round(totalSize - viewportSize));
  for (let current = 0; current < maxPos; current += step) points.push(current);
  if (points.length === 0 || points[points.length - 1] < maxPos) points.push(maxPos);
  return points;
}

/**
 * Place a tooltip bubble under its anchor (or above, when there is no room
 * below), kept inside the window. Marks which side it opened on
 * (data-side="bottom" means below the anchor) and where its tail must sit
 * (--tail-x, px from the bubble's left edge) so the tail always points at
 * the control even when the bubble is pushed in from the edge.
 * The bubble is centred on `left` with translateX(-50%) in CSS.
 */
export function placeTip(tip, anchor, { gap = 10, margin = 12 } = {}) {
  const w = tip.offsetWidth || 160;
  const h = tip.offsetHeight || 36;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let side = "bottom";
  let top = anchor.bottom + gap;
  if (top + h > vh - margin) {
    side = "top";
    top = Math.max(margin, anchor.top - h - gap);
  }
  const cx = anchor.left + anchor.width / 2;
  const center = Math.max(w / 2 + margin, Math.min(vw - w / 2 - margin, cx));
  const tail = Math.max(14, Math.min(w - 14, cx - (center - w / 2)));
  tip.style.left = `${Math.round(center)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tip.dataset.side = side;
  tip.style.setProperty("--tail-x", `${Math.round(tail)}px`);
}

/**
 * Tooltip timing, shared by every tooltip controller (the in-page toolbar
 * in ui.js and the editor). The first tip waits for its delay; while one
 * is showing, and for a moment after it fades, the next control's tip
 * shows at once and the bubble glides there, the way native toolbars
 * behave. Pressing a control cools it down again.
 */
const TIP_WARM_MS = 600;
let tipWarmUntil = 0;
export const tipClock = {
  /** The wait before showing: the control's own delay, or none while warm. */
  delay(base) {
    return performance.now() < tipWarmUntil ? 0 : base;
  },
  /** A tip is on screen: stay warm until it goes. */
  shown() {
    tipWarmUntil = Infinity;
  },
  /** The tip faded out: stay warm a moment longer. */
  hidden() {
    if (tipWarmUntil === Infinity) tipWarmUntil = performance.now() + TIP_WARM_MS;
  },
  /** The control was used: the next tip waits again. */
  reset() {
    tipWarmUntil = 0;
  },
};

/**
 * Show a tooltip element: placed against `anchor`, fading in. When the
 * bubble is still on screen (moving between neighbouring controls) it
 * glides to the new place instead of blinking out and back. The tooltip is
 * moved to the end of its parent so it paints above every sibling layer,
 * which matters because z-index values above 2147483647 are clamped by the
 * browser and siblings at the maximum fall back to document order.
 */
export function revealTip(tip, parent, anchor) {
  if (parent && tip.parentNode === parent && parent.lastElementChild !== tip) parent.appendChild(tip);
  clearTimeout(tip.__ssHide);
  const onScreen = tip.style.display === "flex";
  tip.classList.toggle("qs-tip-glide", onScreen);
  tip.style.display = "flex";
  placeTip(tip, anchor);
  if (onScreen) {
    tip.classList.add("qs-tooltip-visible");
  } else {
    // Start from the resting offset, then fade and drift in.
    tip.classList.remove("qs-tooltip-visible");
    void tip.offsetWidth;
    requestAnimationFrame(() => tip.isConnected && tip.style.display === "flex" && tip.classList.add("qs-tooltip-visible"));
  }
  tipClock.shown();
}

/** Fade a tooltip out (or drop it at once); keeps the clock warm unless `immediate`. */
export function concealTip(tip, immediate = false) {
  if (!tip) return;
  clearTimeout(tip.__ssHide);
  const wasShowing = tip.classList.contains("qs-tooltip-visible");
  tip.classList.remove("qs-tooltip-visible");
  if (immediate) tipClock.reset();
  else tipClock.hidden();
  if (immediate || !wasShowing) {
    tip.style.display = "none";
    tip.classList.remove("qs-tip-glide");
    return;
  }
  tip.__ssHide = setTimeout(() => {
    if (tip.classList.contains("qs-tooltip-visible")) return;
    tip.style.display = "none";
    tip.classList.remove("qs-tip-glide");
  }, 200);
}

/** Paint a range input's groove up to its value (sets --fill). */
export function rangeFill(input) {
  if (!input || input.type !== "range") return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--fill", `${Math.max(0, Math.min(100, pct))}%`);
}

/** Keep every range inside `root` filled, now and whenever one moves. */
export function wireRangeFill(root = document) {
  const fillAll = () => root.querySelectorAll?.('input[type="range"]').forEach(rangeFill);
  fillAll();
  if (!root.__ssRangeFill) {
    root.__ssRangeFill = true;
    root.addEventListener("input", (e) => rangeFill(e.target), true);
  }
  return fillAll;
}

/**
 * A raised key that glides between the options of a segmented control
 * instead of the highlight jumping. Call after the active option changes;
 * the group gets one `.qs-seg-pill` and the class `has-pill`. A
 * ResizeObserver re-places it when the group is shown or resized.
 */
const _pillSeen = new WeakMap();
export function slidePill(group, active) {
  if (!group) return;
  let pill = group.querySelector(":scope > .qs-seg-pill");
  if (!pill) {
    pill = document.createElement("i");
    pill.className = "qs-seg-pill";
    pill.setAttribute("aria-hidden", "true");
    group.prepend(pill);
    group.classList.add("has-pill");
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => place(false)).observe(group);
    }
  }
  const place = (animate) => {
    const on = group.__pillActive;
    if (!on || !on.isConnected || !on.offsetWidth) {
      pill.style.opacity = on ? pill.style.opacity : "0";
      return;
    }
    const x = on.offsetLeft;
    const w = on.offsetWidth;
    const prev = _pillSeen.get(group);
    pill.style.opacity = "1";
    pill.style.width = `${w}px`;
    pill.style.transform = `translateX(${x}px)`;
    if (animate && prev && Math.abs(prev - x) > 2 && typeof pill.animate === "function") {
      const reduce = matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (!reduce) {
        pill.animate([{ scale: "1 1" }, { scale: "1.06 0.9", offset: 0.4 }, { scale: "1 1" }], { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      }
    }
    _pillSeen.set(group, x);
  };
  group.__pillActive = active || null;
  place(true);
}
