/**
 * The tone of the in-page surfaces: light glass or dark glass.
 *
 * The setting is "light", "dark" or "system". System follows the page, not
 * the computer: a toolbar over a dark site is dark glass. How dark the page
 * is, is read in tone.js: from the snapshot of it while there is one, or else
 * from the colours of its elements.
 */
import { normalizeTheme } from "./settings.js";
import * as tone from "./tone.js";

export let currentUserTheme = "system";

export function init() {
  if (chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(["userTheme"], (data) => {
      currentUserTheme = normalizeTheme(data?.userTheme);
      applyTheme(currentUserTheme);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.userTheme) {
        currentUserTheme = normalizeTheme(changes.userTheme.newValue);
        applyTheme(currentUserTheme);
      }
    });
  }

  if (window.matchMedia) {
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", () => {
        applyTheme(currentUserTheme);
      });
  }
  // Coming back to a tab (or the window) re-reads the page and the OS, in
  // case either changed while it was in the background.
  const recheck = () => {
    if (document.visibilityState === "visible") applyTheme(currentUserTheme);
  };
  document.addEventListener("visibilitychange", recheck);
  window.addEventListener("focus", recheck);

  let themeUpdatePending = false;
  const observer = new MutationObserver(() => {
    if (themeUpdatePending) return;
    themeUpdatePending = true;
    requestAnimationFrame(() => {
      applyTheme(currentUserTheme);
      themeUpdatePending = false;
    });
  });

  const config = {
    attributes: true,
    attributeFilter: [
      "class",
      "style",
      "data-theme",
      "data-mode",
      "data-color-mode",
      "data-color-scheme",
    ],
  };

  if (document.documentElement) {
    observer.observe(document.documentElement, config);
  }
  if (document.body) {
    observer.observe(document.body, config);
  }

  // Scrolled, resized, or pressed (its own switch for dark and light): looked
  // at now, and once more when it has come to rest.
  let again = 0;
  let looked = 0;
  const look = () => {
    looked = performance.now();
    const ui = window.SwiftSelect?.ui;
    if ([ui?.guideHost, ui?.statusHost].some((host) => host && host.style.display !== "none")) applyTheme(currentUserTheme);
  };
  const onScrollOrResize = () => {
    clearTimeout(again);
    again = setTimeout(look, 240);
    if (performance.now() - looked > 240) look();
  };
  window.addEventListener("click", () => {
    clearTimeout(again);
    again = setTimeout(look, 420);
  }, { passive: true });
  window.addEventListener("scroll", onScrollOrResize, { passive: true });
  window.addEventListener("resize", onScrollOrResize, { passive: true });
}

export function applyTheme(theme = currentUserTheme) {
  const ui = window.SwiftSelect?.ui;
  // The page changes far more often than the toolbar is open: with nothing
  // of ours on screen there is nothing to re-tone.
  const shown = [ui?.guideEl, ui?.statusEl, ui?.hudEl].filter((el) => el?.isConnected);
  for (const el of shown) applyElementTheme(el, theme);
  // The selection frame and its veil take the page's tone. The tooltip is
  // not re-toned: it takes its bar's tone each time it opens.
  const veil = [ui?.box, ui?.overlay].filter(Boolean);
  if (veil.length) setTone(veil, toneFor(theme, isPageDark));
}

function toneFor(theme, isDark) {
  return theme === "dark" || (theme !== "light" && isDark());
}

function setTone(els, dark) {
  for (const el of els) {
    el.classList.add("qs-theme-glass");
    el.classList.toggle("qs-theme-glass-dark", dark);
  }
}

export function applyElementTheme(
  el,
  theme = currentUserTheme,
  targetRect = null,
) {
  if (!el) return false;

  let rect = targetRect;
  if (!rect) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      rect = r;
    } else {
      rect = _getFallbackRectForElement(el);
    }
  }

  const isToolbar =
    el.classList?.contains("qs-guide") ||
    el.classList?.contains("qs-annotate-toolbar") ||
    el.classList?.contains("qs-crop-controls");

  const isDark = toneFor(theme, () => (isToolbar ? isPageDark() : isAreaDark(rect)));
  setTone([el], isDark);
  return isDark;
}

let photo = null; // { ctx, x, y, at }: the page as it was photographed, small
let photos = 0;
/** So small that each of its points is the mean of what lies there: words do not count for more than their paper. */
const PHOTO_WIDTH = 120;
const PHOTO_LASTS = 60000;

export function setTabScreenshot(dataUrl) {
  if (!dataUrl) return;
  const mine = ++photos;
  const where = { x: scrollX, y: scrollY, at: performance.now() };
  const img = new Image();
  img.onload = () => {
    if (mine !== photos) return;
    const canvas = document.createElement("canvas");
    const k = Math.min(1, PHOTO_WIDTH / img.naturalWidth);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    photo = { ctx, ...where };
    applyTheme();
  };
  img.src = dataUrl;
}

/** What the photograph shows at a share of the window; nothing once the page has moved on. */
function shotAt(fx, fy) {
  if (!photo || photo.x !== scrollX || photo.y !== scrollY || performance.now() - photo.at > PHOTO_LASTS) return null;
  const { width, height } = photo.ctx.canvas;
  const [r, g, b, a] = photo.ctx.getImageData(Math.min(width - 1, Math.floor(fx * width)), Math.min(height - 1, Math.floor(fy * height)), 1, 1).data;
  return a > 30 ? { r, g, b, a: 1 } : null;
}

export function isPageDark() {
  try {
    return tone.isPageDark(shotAt);
  } catch {
    return false; // a document without a body
  }
}
export function isAreaDark(rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return isPageDark();
  return tone.isAreaDark(rect, shotAt);
}

/** Where a surface will be, for one that is not laid out yet. */
function _getFallbackRectForElement(el) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const centred = (width, height, top) => ({ left: Math.max(0, (vw - width) / 2), top: Math.max(0, top), width, height });
  const is = (name) => el.classList.contains(name);
  if (is("qs-guide")) return { left: Math.max(0, vw - 344), top: 24, width: 320, height: 56 };
  if (is("qs-status")) return centred(260, 76, vh - 116);
  if (is("qs-hud")) return centred(100, 30, (vh - 30) / 2);
  if (is("qs-annotate-toolbar")) return centred(600, 50, 20);
  if (is("qs-crop-controls")) return centred(500, 50, vh - 74);
  return null;
}
