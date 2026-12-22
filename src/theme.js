/**
 * The tone of the in-page surfaces: light glass or dark glass.
 *
 * The setting is "light", "dark" or "system". System follows the page, not
 * the computer: a toolbar over a dark site is dark glass. How dark the page
 * is comes from what the page says about itself, then from the snapshot of
 * it when there is one, and last from the colours of its elements.
 */
import { normalizeTheme } from "./settings.js";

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

  let scrollPending = false;
  const onScrollOrResize = () => {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(() => {
      const ui = window.SwiftSelect?.ui;
      if (
        (ui?.guideHost && ui.guideHost.style.display !== "none") ||
        (ui?.statusHost && ui.statusHost.style.display !== "none")
      ) {
        applyTheme(currentUserTheme);
      }
      scrollPending = false;
    });
  };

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

function _getPageSurfaceColor() {
  const roots = [
    document.body,
    document.documentElement,
    document.querySelector("#root, #__next, #app, main, .app, [id*='app'], [class*='app']"),
  ].filter(Boolean);
  for (const el of roots) {
    const color = _parseColor(window.getComputedStyle(el).backgroundColor);
    if (color && color.a >= 0.7) return color;
  }

  const vw = window.innerWidth || document.documentElement.clientWidth || 1;
  const vh = window.innerHeight || document.documentElement.clientHeight || 1;
  const points = [
    [vw * 0.5, vh * 0.5],
    [vw * 0.2, vh * 0.2],
    [vw * 0.8, vh * 0.2],
    [vw * 0.2, vh * 0.8],
    [vw * 0.8, vh * 0.8],
  ];

  for (const [rawX, rawY] of points) {
    const x = Math.max(0, Math.min(vw - 1, Math.round(rawX)));
    const y = Math.max(0, Math.min(vh - 1, Math.round(rawY)));
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (!_isThemeSampleCandidate(el)) continue;
      const color = _parseColor(window.getComputedStyle(el).backgroundColor);
      if (color && color.a >= 0.7 && _chroma(color) < 80) return color;
    }
  }

  return null;
}

let _tabScreenshotCanvas = null;
let _tabScreenshotCtx = null;
let _tabScreenshotVersion = 0;
let _scratchCtx = null;

/** A copy small enough to read quickly: tone needs colours, not detail. */
const TONE_WIDTH = 480;

export function setTabScreenshot(dataUrl) {
  if (!dataUrl) return;
  const version = ++_tabScreenshotVersion;
  const img = new Image();
  img.onload = () => {
    if (version !== _tabScreenshotVersion) return;
    if (!_tabScreenshotCanvas) {
      _tabScreenshotCanvas = document.createElement("canvas");
    }
    const k = Math.min(1, TONE_WIDTH / img.naturalWidth);
    _tabScreenshotCanvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    _tabScreenshotCanvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    _tabScreenshotCtx = _tabScreenshotCanvas.getContext("2d", {
      willReadFrequently: true,
    });
    _tabScreenshotCtx.drawImage(img, 0, 0, _tabScreenshotCanvas.width, _tabScreenshotCanvas.height);

    applyTheme();
  };
  img.src = dataUrl;
}

function _isSwiftSelectElement(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
  // getAttribute, not .id: a <form> holding <input name="id"> clobbers el.id
  // with the input element, and .startsWith on that throws.
  const id = String(el.getAttribute?.("id") || "");
  if (id && (id.startsWith("qs-") || id.includes("swiftselect"))) return true;
  if (typeof el.className === "string" && (el.className.includes("qs-") || el.className.includes("swiftselect")))
    return true;
  if (el.closest?.("#swiftselect-annotate-root, .qs-annotate-root, [id^='qs-'], [class*='qs-']"))
    return true;

  const ui = window.SwiftSelect?.ui;
  if (ui) {
    if (
      el === ui.guideHost ||
      el === ui.statusHost ||
      el === ui.overlayHost ||
      el === ui.highlighterHost
    ) {
      return true;
    }
  }

  const root = el.getRootNode();
  if (root instanceof ShadowRoot) {
    const host = root.host;
    if (
      host &&
      (host === ui?.guideHost ||
        host === ui?.statusHost ||
        host === ui?.overlayHost ||
        host === ui?.highlighterHost ||
        (typeof host.className === "string" && (host.className.includes("qs-") || host.className.includes("swiftselect"))))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * The colour an image, a video or a canvas shows at a point of the window,
 * or null. One pixel is copied to a scratch canvas of our own: calling
 * getContext on the page's canvas could claim it before the page does.
 */
function _pixelOf(el, x, y) {
  const w = el.naturalWidth || el.videoWidth || (el instanceof HTMLCanvasElement ? el.width : 0);
  const h = el.naturalHeight || el.videoHeight || (el instanceof HTMLCanvasElement ? el.height : 0);
  if (!w || !h || el.complete === false || (el.readyState !== undefined && el.readyState < 2)) return null;
  try {
    _scratchCtx ||= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
    const r = el.getBoundingClientRect();
    const sx = Math.max(0, Math.min(w - 1, Math.round((x - r.left) * (w / r.width))));
    const sy = Math.max(0, Math.min(h - 1, Math.round((y - r.top) * (h / r.height))));
    _scratchCtx.clearRect(0, 0, 1, 1);
    _scratchCtx.drawImage(el, sx, sy, 1, 1, 0, 0, 1, 1);
    const [red, green, blue, alpha] = _scratchCtx.getImageData(0, 0, 1, 1).data;
    return alpha > 2 ? { r: red, g: green, b: blue, a: alpha / 255 } : null;
  } catch {
    return null; // another site's picture: Chrome does not let us look
  }
}

function samplePointTheme(x, y) {
  // 1. Ground truth: sample the physical screen pixels from tab screenshot if available
  if (_tabScreenshotCanvas && _tabScreenshotCtx) {
    try {
      const vw = window.innerWidth || document.documentElement.clientWidth || 1;
      const vh =
        window.innerHeight || document.documentElement.clientHeight || 1;
      const sx = Math.max(
        0,
        Math.min(
          _tabScreenshotCanvas.width - 1,
          Math.round(x * (_tabScreenshotCanvas.width / vw)),
        ),
      );
      const sy = Math.max(
        0,
        Math.min(
          _tabScreenshotCanvas.height - 1,
          Math.round(y * (_tabScreenshotCanvas.height / vh)),
        ),
      );
      const pixel = _tabScreenshotCtx.getImageData(sx, sy, 1, 1).data;
      if (pixel[3] > 30) {
        const luma = _luma({ r: pixel[0], g: pixel[1], b: pixel[2] });
        return luma < 128 ? "dark" : "light";
      }
    } catch (e) {}
  }

  // 2. DOM Sampling Fallback
  let stack = [];
  try {
    stack = document.elementsFromPoint(x, y) || [];
  } catch (e) {
    return null;
  }

  const cleanStack = stack.filter((el) => !_isSwiftSelectElement(el));
  if (cleanStack.length === 0) {
    return null;
  }

  let rAcc = 0;
  let gAcc = 0;
  let bAcc = 0;
  let aAcc = 0;
  let textTheme = null;
  let isInsideVideoPlayer = false;

  // Lay a colour under what has been gathered; true once nothing shows through.
  const blend = (c) => {
    const out = aAcc + c.a * (1 - aAcc);
    if (out > 0) {
      const under = c.a * (1 - aAcc);
      rAcc = (rAcc * aAcc + c.r * under) / out;
      gAcc = (gAcc * aAcc + c.g * under) / out;
      bAcc = (bAcc * aAcc + c.b * under) / out;
      aAcc = out;
    }
    return aAcc >= 0.95;
  };

  for (const el of cleanStack) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) continue;

    if (
      el instanceof HTMLVideoElement ||
      el.tagName === "VIDEO" ||
      (el.className &&
        typeof el.className === "string" &&
        (el.className.includes("video") ||
          el.className.includes("player") ||
          el.className.includes("ytp-") ||
          el.className.includes("caption")))
    ) {
      isInsideVideoPlayer = true;
    }

    let style = null;
    try {
      style = window.getComputedStyle(el);
    } catch (e) {
      continue;
    }
    if (!style) continue;

    const bg = _parseColor(style.backgroundColor);
    if (bg && bg.a > 0.01 && blend(bg)) break;

    const seen = _pixelOf(el, x, y);
    if (seen && blend(seen)) break;

    // Check text color cues (e.g. subtitles)
    if (!textTheme && el.innerText && el.innerText.trim().length > 0) {
      const textColor = _parseColor(style.color);
      if (textColor && textColor.a >= 0.5) {
        const tl = _luma(textColor);
        if (tl > 180) textTheme = "dark";
        else if (tl < 75) textTheme = "light";
      }
    }
  }

  // If a confident background color was found from elements or video:
  if (aAcc >= 0.75) {
    const finalLuma = _luma({ r: rAcc, g: gAcc, b: bAcc });
    return finalLuma < 128 ? "dark" : "light";
  }

  // If transparent but we found clear text cues (like white subtitles!), trust it!
  if (textTheme) {
    return textTheme;
  }

  // If inside a video player container and no background was found, player is dark
  if (isInsideVideoPlayer) {
    return "dark";
  }

  const rootBg = _getPageSurfaceColor();
  const base =
    rootBg && rootBg.a >= 0.5
      ? rootBg
      : window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches
        ? { r: 24, g: 25, b: 28 }
        : { r: 255, g: 255, b: 255 };

  const aTop = aAcc;
  rAcc = rAcc * aTop + base.r * (1 - aTop);
  gAcc = gAcc * aTop + base.g * (1 - aTop);
  bAcc = bAcc * aTop + base.b * (1 - aTop);

  const finalLuma = _luma({ r: rAcc, g: gAcc, b: bAcc });
  return finalLuma < 128 ? "dark" : "light";
}

export function isAreaDark(rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return isPageDark();
  }

  const vw = window.innerWidth || document.documentElement.clientWidth || 1;
  const vh = window.innerHeight || document.documentElement.clientHeight || 1;

  const samplePoints = [];
  const xFracs = [0.2, 0.5, 0.8];
  const yFracs = [0.25, 0.5, 0.75];

  for (const fx of xFracs) {
    for (const fy of yFracs) {
      const px = Math.max(
        0,
        Math.min(vw - 1, Math.round(rect.left + rect.width * fx)),
      );
      const py = Math.max(
        0,
        Math.min(vh - 1, Math.round(rect.top + rect.height * fy)),
      );
      samplePoints.push([px, py]);
    }
  }

  let darkVotes = 0;
  let lightVotes = 0;

  for (const [x, y] of samplePoints) {
    const vote = samplePointTheme(x, y);
    if (vote === "dark") darkVotes++;
    else if (vote === "light") lightVotes++;
  }

  if (darkVotes + lightVotes > 0) {
    return darkVotes > lightVotes;
  }

  return isPageDark();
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

export function isPageDark() {
  try {
    const explicitTheme = _readExplicitPageTheme();
    if (explicitTheme) return explicitTheme === "dark";

    // 1. Direct page surface color check
    const surface = _getPageSurfaceColor();
    if (surface) {
      return _luma(surface) < 128;
    }

    // 2. Sample physical screenshot pixels if available
    if (_tabScreenshotCanvas && _tabScreenshotCtx) {
      try {
        const vw = _tabScreenshotCanvas.width;
        const vh = _tabScreenshotCanvas.height;
        const pts = [
          [vw * 0.5, vh * 0.5],
          [vw * 0.2, vh * 0.2],
          [vw * 0.8, vh * 0.2],
          [vw * 0.2, vh * 0.8],
          [vw * 0.8, vh * 0.8],
          [vw * 0.5, Math.min(120, vh * 0.15)],
        ];
        let darks = 0;
        let total = 0;
        for (const [x, y] of pts) {
          const pixel = _tabScreenshotCtx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
          if (pixel[3] > 30) {
            total++;
            if (_luma({ r: pixel[0], g: pixel[1], b: pixel[2] }) < 128) darks++;
          }
        }
        if (total > 0) {
          return darks >= total / 2;
        }
      } catch (e) {}
    }

    // 3. Grid DOM sampling
    const vw = window.innerWidth || document.documentElement.clientWidth || 1;
    const vh = window.innerHeight || document.documentElement.clientHeight || 1;
    const points = [
      [vw * 0.5, vh * 0.5],
      [vw * 0.5, Math.min(96, vh * 0.2)],
      [Math.min(96, vw * 0.2), Math.min(96, vh * 0.2)],
      [Math.max(vw - 96, vw * 0.8), Math.min(96, vh * 0.2)],
      [vw * 0.25, vh * 0.35],
      [vw * 0.75, vh * 0.35],
      [vw * 0.25, vh * 0.75],
      [vw * 0.75, vh * 0.75],
    ];

    let darkScore = 0;
    let lightScore = 0;

    for (const [rawX, rawY] of points) {
      const x = Math.max(0, Math.min(vw - 1, Math.round(rawX)));
      const y = Math.max(0, Math.min(vh - 1, Math.round(rawY)));
      const vote = samplePointTheme(x, y);

      if (vote === "dark") darkScore += 1;
      if (vote === "light") lightScore += 1;
    }

    if (lightScore || darkScore) {
      return darkScore >= lightScore;
    }

    const roots = [document.documentElement, document.body].filter(Boolean);
    for (const r of roots) {
      const bg = _parseColor(window.getComputedStyle(r).backgroundColor);
      if (bg && bg.a >= 0.5) {
        return _luma(bg) < 128;
      }
    }

    return Boolean(
      window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches,
    );
  } catch (e) {
    return false;
  }
}

function _readExplicitPageTheme() {
  const nodes = [document.documentElement, document.body].filter(Boolean);

  for (const el of nodes) {
    const classStr = typeof el.className === "string" ? el.className : "";
    const explicit = [
      el.getAttribute("data-theme"),
      el.getAttribute("data-mode"),
      el.getAttribute("data-color-mode"),
      el.getAttribute("data-color-scheme"),
      classStr,
      el.style?.colorScheme,
      window.getComputedStyle(el).colorScheme,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (/\b(dark|theme-dark|dark-mode|dark-theme|night|black)\b/i.test(explicit) && !/\b(light|theme-light|light-mode|light-theme)\b/i.test(explicit))
      return "dark";
    if (/\b(light|theme-light|light-mode|light-theme)\b/i.test(explicit) && !/\b(dark|theme-dark|dark-mode|dark-theme|night|black)\b/i.test(explicit))
      return "light";
  }

  const metaTheme = document.querySelector('meta[name="color-scheme"], meta[name="theme-color"]');
  if (metaTheme) {
    const content = (metaTheme.getAttribute("content") || "").toLowerCase();
    if (content.includes("dark") && !content.includes("light")) return "dark";
    if (content.includes("light") && !content.includes("dark")) return "light";
  }

  return null;
}

function _isThemeSampleCandidate(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (
    el.className &&
    typeof el.className === "string" &&
    el.className.includes("qs-")
  )
    return false;
  if (el.clientWidth < 24 || el.clientHeight < 24) return false;
  return true;
}

function _parseColor(colorStr) {
  if (!colorStr) return null;
  if (colorStr === "transparent" || colorStr === "rgba(0, 0, 0, 0)")
    return null;

  if (colorStr.startsWith("#")) {
    let hex = colorStr.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split("")
        .map((char) => char + char)
        .join("");
    }
    if (hex.length !== 6) return null;

    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return { r, g, b, a: 1 };
  }

  const match = colorStr.match(/(\d+(\.\d+)?)/g);
  if (!match || match.length < 3) return null;

  const r = parseFloat(match[0]);
  const g = parseFloat(match[1]);
  const b = parseFloat(match[2]);
  const a = match.length > 3 ? parseFloat(match[3]) : 1;

  if (a < 0.1) return null;

  return { r, g, b, a };
}

function _luma({ r, g, b }) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function _chroma({ r, g, b }) {
  return Math.max(r, g, b) - Math.min(r, g, b);
}
