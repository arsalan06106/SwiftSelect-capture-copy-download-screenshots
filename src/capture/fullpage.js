import {
  loadImage,
  toggleCursor,
  getSmartFilename,
  getOutputSettings,
  detectStandaloneMediaOrActiveBounds,
  writeImageBlobToClipboard,
} from "./utils.js";
import { setLastBlob, downloadBlob } from "./download.js";
import { saveToGallery } from "./deliver.js";
import { wantsCopy, CAPTURE_PACE } from "../settings.js";
import { handleCaptureVisible, captureFrame } from "./region.js";
import {
  PROGRESS_BAND,
  showCaptureProgress,
  setCaptureProgress,
  setCaptureStitching,
  hideCaptureProgress,
} from "./progress.js";
import { computeGridPoints } from "../shared.js";

let _unrollStyle = null;
let _unrollScrollStyle = null;
let _originalScrollTop = 0;
let _originalScrollLeft = 0;
let _hiddenStickyElements = [];
let _innerScrollContainer = null;
let _innerScrollOriginalStyles = null;
let _abortCapture = false;

/**
 * Decode a captured frame off the main thread (createImageBitmap), so
 * decoding large PNGs does not stall the page or the progress pill. Falls
 * back to an <img> where bitmaps are unavailable.
 */
async function decodeFrame(dataUrl) {
  try {
    if (typeof createImageBitmap === "function") {
      const blob = await (await fetch(dataUrl)).blob();
      return await createImageBitmap(blob);
    }
  } catch {}
  return loadImage(dataUrl);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/**
 * Lazy pace, before anything is unrolled: walk the real scroll position
 * down the page so images and sections that load on approach start
 * loading, then come back to where the reader was.
 */
async function preloadLazyContent(maxMs = 9000) {
  const startTop = window.scrollY || document.documentElement.scrollTop || 0;
  const startLeft = window.scrollX || document.documentElement.scrollLeft || 0;
  const t0 = performance.now();
  const step = Math.max(200, Math.round(window.innerHeight * 0.85));
  let y = 0;
  while (!_abortCapture && performance.now() - t0 < maxMs) {
    const total = measureFullContentHeight();
    window.scrollTo({ top: y, left: startLeft, behavior: "instant" });
    await sleep(160);
    if (y >= total - window.innerHeight) break;
    y += step;
  }
  window.scrollTo({ top: startTop, left: startLeft, behavior: "instant" });
  await sleep(220);
}

/**
 * Wait (up to `budget` ms) for the images now in view to finish loading
 * and decoding, so a part is never photographed half drawn.
 */
async function waitForImagesInView(budget) {
  if (!budget) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pending = [];
  for (const img of document.images) {
    if (img.complete && img.naturalWidth) continue;
    const r = img.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    if (img.loading === "lazy") img.loading = "eager";
    pending.push(
      new Promise((res) => {
        img.addEventListener("load", res, { once: true });
        img.addEventListener("error", res, { once: true });
      }).then(() => img.decode?.().catch(() => {})),
    );
  }
  if (!pending.length) return;
  await Promise.race([Promise.all(pending), sleep(budget)]);
}

/** Give the page a turn: paint, run animations, then carry on. */
function yieldToPage() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  return new Promise((r) => setTimeout(r, 0));
}

export function neutralizeStickyElements() {
  _hiddenStickyElements = [];
  const candidates = [];
  const scrollY = window.scrollY || document.documentElement.scrollTop;
  const scrollX = window.scrollX || document.documentElement.scrollLeft;

  // Faster scan using TreeWalker
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT,
    {
      acceptNode: (node) => {
        const tag = node.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT")
          return NodeFilter.FILTER_REJECT;
        if (node.hasAttribute("data-swiftselect-unroll"))
          return NodeFilter.FILTER_REJECT;
        // SwiftSelect's own overlays (the status pill showing capture
        // progress, the toolbar, the editor) must stay pinned to the
        // viewport. Turning the status host into an absolute element is
        // what made the progress appear only after the capture ended.
        if (node.classList?.contains("qs-shadow-host") || node.id === "swiftselect-annotate-root")
          return NodeFilter.FILTER_REJECT;
        if (node.id === "swift-select-filters") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  // Phase 1: Batch READS
  let el;
  while ((el = walker.nextNode())) {
    const style = window.getComputedStyle(el);
    const pos = style.position;

    if (pos === "fixed" || pos === "sticky") {
      candidates.push({
        el,
        style,
        pos,
        rect: el.getBoundingClientRect(),
      });
    }
  }

  // Phase 2: Batch WRITES
  for (const cand of candidates) {
    const { el, style, pos, rect } = cand;

    _hiddenStickyElements.push({
      element: el,
      originalPosition: el.style.position,
      originalTop: el.style.top,
      originalLeft: el.style.left,
      originalRight: el.style.right,
      originalBottom: el.style.bottom,
      originalWidth: el.style.width,
      originalHeight: el.style.height,
      originalZIndex: el.style.zIndex,
      originalVisibility: el.style.visibility,
      originalMargin: el.style.margin,
      computedPosition: pos,
    });

    el.style.setProperty("position", "absolute", "important");
    el.style.setProperty("margin", "0", "important");
    el.style.setProperty("right", "auto", "important");
    el.style.setProperty("bottom", "auto", "important");
    el.style.setProperty("width", `${rect.width}px`, "important");
    el.style.setProperty("height", `${rect.height}px`, "important");

    // Calculate document-relative coordinates
    const docTop = rect.top + scrollY;
    const docLeft = rect.left + scrollX;

    // Use a secondary pass for top/left if we wanted to be perfectly thrash-free,
    // but computing top/left relative to offsetParent usually needs offsetParent.docTop.
    // We can approximate or accept one layout break here if candidates are few.
    let offParent = el.offsetParent || document.body;
    let parentRect = offParent.getBoundingClientRect();
    let parentDocTop = parentRect.top + scrollY;
    let parentDocLeft = parentRect.left + scrollX;

    el.style.setProperty("top", `${docTop - parentDocTop}px`, "important");
    el.style.setProperty("left", `${docLeft - parentDocLeft}px`, "important");
  }
}

export function restoreStickyElements() {
  for (const entry of _hiddenStickyElements) {
    const el = entry.element;
    if (!el.isConnected) continue;
    el.style.position = entry.originalPosition;
    el.style.top = entry.originalTop;
    el.style.left = entry.originalLeft;
    el.style.right = entry.originalRight;
    el.style.bottom = entry.originalBottom;
    el.style.width = entry.originalWidth;
    el.style.height = entry.originalHeight;
    el.style.zIndex = entry.originalZIndex;
    el.style.visibility = entry.originalVisibility;
    el.style.margin = entry.originalMargin || "";
  }
  _hiddenStickyElements = [];
}

export function findInnerScrollContainer() {
  const winH = window.innerHeight;
  const winW = window.innerWidth;

  // Deep scan all potential scrolling containers to catch Gemini's custom elements
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT,
    {
      acceptNode: (node) => {
        const tag = node.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT")
          return NodeFilter.FILTER_REJECT;
        if (node.id === "swift-select-filters") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  let bestElement = null;
  let bestArea = 0;

  let el = document.body;
  const candidates = [document.body];

  while ((el = walker.nextNode())) {
    candidates.push(el);
  }

  for (const cand of candidates) {
    if (
      !cand ||
      cand.clientWidth < winW * 0.3 ||
      cand.clientHeight < winH * 0.3
    )
      continue;

    const style = window.getComputedStyle(cand);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    const overflow = style.overflow;

    const hasScrollY =
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflow === "auto" ||
        overflow === "scroll") &&
      cand.scrollHeight > cand.clientHeight + 50;

    const hasScrollX =
      (overflowX === "auto" ||
        overflowX === "scroll" ||
        overflow === "auto" ||
        overflow === "scroll") &&
      cand.scrollWidth > cand.clientWidth + 50;

    if (hasScrollY || hasScrollX) {
      const r = cand.getBoundingClientRect();
      const area = r.width * r.height;

      // Weight the container by how much screen space it takes up.
      // E.g., a main chat wrapper will be huge.
      if (area > bestArea && area > winH * winW * 0.2) {
        bestArea = area;
        bestElement = cand;
      }
    }
  }

  return bestElement;
}

export function measureFullContentHeight() {
  const docSH = document.documentElement?.scrollHeight || 0;
  const bodySH = document.body?.scrollHeight || 0;
  const winH = window.innerHeight;

  // An image opened on its own: Chrome scales it to fit the window until it
  // is clicked to 100%. Measure what is rendered, not the file's natural
  // size, or a fitted image "needs" scrolling that the page cannot do and the
  // stitch fills the rest with black.
  const standaloneImg = document.querySelector("body > img");
  if (standaloneImg && (document.contentType?.startsWith("image/") || document.body?.children?.length === 1)) {
    const r = standaloneImg.getBoundingClientRect();
    const rendered = Math.ceil(r.bottom + (window.scrollY || 0));
    return rendered > winH + 5 ? Math.max(rendered, docSH) : winH;
  }

  const innerScroller = findInnerScrollContainer();
  if (innerScroller && innerScroller !== document.body) {
    _innerScrollContainer = innerScroller;
    innerScroller.scrollTo({ top: 0, left: 0, behavior: "instant" });
    const nonScrollerHeight = winH - innerScroller.clientHeight;
    return innerScroller.scrollHeight + Math.max(0, nonScrollerHeight);
  }

  _innerScrollContainer = null;
  if (docSH > winH + 50 || bodySH > winH + 50) {
    return Math.max(docSH, bodySH);
  }
  return Math.max(docSH, bodySH, winH);
}

export function measureFullContentWidth() {
  const winW = window.innerWidth;
  const doc = document.documentElement;
  const body = document.body;

  const docSW = doc?.scrollWidth || 0;
  const bodySW = body?.scrollWidth || 0;

  const standaloneImg = document.querySelector("body > img");
  if (standaloneImg && (document.contentType?.startsWith("image/") || document.body?.children?.length === 1)) {
    const r = standaloneImg.getBoundingClientRect();
    const rendered = Math.ceil(r.right + (window.scrollX || 0));
    return rendered > winW + 5 ? Math.max(rendered, docSW) : winW;
  }

  // Real horizontal overflow exists only if scrollWidth exceeds innerWidth
  let width = winW;
  if (docSW > winW + 5) width = Math.max(width, docSW);
  if (bodySW > winW + 5) width = Math.max(width, bodySW);

  // Check if an actual horizontal inner scroll container exists
  if (_innerScrollContainer) {
    const isHorizontalScroller =
      _innerScrollContainer.scrollWidth >
        _innerScrollContainer.clientWidth + 20 &&
      (() => {
        const style = window.getComputedStyle(_innerScrollContainer);
        return style.overflowX === "auto" || style.overflowX === "scroll";
      })();
    if (isHorizontalScroller) {
      const nonScrollerWidth = Math.max(
        0,
        winW - _innerScrollContainer.clientWidth,
      );
      width = Math.max(
        width,
        _innerScrollContainer.scrollWidth + nonScrollerWidth,
      );
    }
  }

  return Math.round(width);
}

export function applyUnrollCSS(
  contentHeight,
  contentWidth,
  initialScrollTop = 0,
  mode = "full",
  clientWidth = 0,
) {
  _originalScrollTop = window.scrollY || document.documentElement.scrollTop;
  _originalScrollLeft = window.scrollX || document.documentElement.scrollLeft;

  const isHorizontal = mode === "horizontal";

  // If in horizontal mode and content width does not overflow, bypass unrolling completely!
  if (isHorizontal && (!contentWidth || contentWidth <= window.innerWidth + 5)) {
    _unrollStyle = document.createElement("style");
    _unrollStyle.setAttribute("data-swiftselect-unroll", "true");
    _unrollStyle.textContent = `
      html, body {
        cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
      }
      * {
        cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
        pointer-events: none !important;
      }
      html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
        display: none !important; 
        width: 0 !important; 
        height: 0 !important;
        opacity: 0 !important;
      }
      html, body, * { 
        scrollbar-width: none !important; 
        -ms-overflow-style: none !important; 
      }
    `;
    document.head.appendChild(_unrollStyle);
    return;
  }

  // When unrolling horizontally with actual overflow:
  if (isHorizontal) {
    document.scrollingElement?.scrollTo({ left: 0, behavior: "instant" });
    neutralizeStickyElements();

    _unrollStyle = document.createElement("style");
    _unrollStyle.setAttribute("data-swiftselect-unroll", "true");
    _unrollStyle.textContent = `
      html, body {
        cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
      }
      * {
        transition: none !important;
        animation-play-state: paused !important;
        box-shadow: none !important;
        cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
        pointer-events: none !important;
      }
      html {
        transform: translate3d(var(--scroll-left, 0px), 0px, 0px) !important;
        overflow: hidden !important;
        min-width: 100vw !important;
        max-width: none !important;
        width: ${contentWidth}px !important;
      }
      body {
        overflow: visible !important;
      }
      html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
        display: none !important; 
        width: 0 !important; 
        height: 0 !important;
        opacity: 0 !important;
      }
      html, body, * { 
        scrollbar-width: none !important; 
        -ms-overflow-style: none !important; 
      }
    `;
    document.head.appendChild(_unrollStyle);
    setUnrollPosition(0, 0);
    return;
  }

  // Full page mode:
  document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: "instant" });

  _unrollStyle = document.createElement("style");
  _unrollStyle.setAttribute("data-swiftselect-unroll", "true");

  const heightCSS = contentHeight ? `height: ${contentHeight}px !important;` : "";
  // Strictly lock width to clientWidth (or contentWidth if genuine horizontal scroll)
  // so hiding the vertical scrollbar does not reflow/stretch responsive layouts or shift margins!
  const effectiveWidth =
    contentWidth && contentWidth > window.innerWidth + 5
      ? contentWidth
      : (clientWidth || document.documentElement.clientWidth || window.innerWidth);
  const innerScroller = _innerScrollContainer;

  if (innerScroller) {
    _innerScrollOriginalStyles = {
      overflow: innerScroller.style.overflow,
      overflowY: innerScroller.style.overflowY,
      overflowX: innerScroller.style.overflowX,
      maxHeight: innerScroller.style.maxHeight,
      maxWidth: innerScroller.style.maxWidth,
      height: innerScroller.style.height,
      width: innerScroller.style.width,
    };

    innerScroller.style.setProperty("overflow", "visible", "important");
    innerScroller.style.setProperty("overflow-y", "visible", "important");
    innerScroller.style.setProperty("overflow-x", "visible", "important");
    innerScroller.style.setProperty("max-height", "none", "important");
    innerScroller.style.setProperty("max-width", "none", "important");
    innerScroller.style.setProperty(
      "height",
      innerScroller.scrollHeight + "px",
      "important",
    );
    if (innerScroller.scrollWidth > innerScroller.clientWidth) {
      innerScroller.style.setProperty(
        "width",
        innerScroller.scrollWidth + "px",
        "important",
      );
    }
    if (initialScrollTop === 0) {
      innerScroller.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } else {
      innerScroller.scrollTo({ left: 0, behavior: "instant" });
    }
  }

  _unrollStyle.textContent = `
    html, body {
      cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
    }
    * {
      transition: none !important;
      animation-play-state: paused !important;
      box-shadow: none !important;
      cursor: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto !important;
      pointer-events: none !important;
    }
    html {
      transform: translate3d(var(--scroll-left, 0px), var(--scroll-top, 0px), 0px) !important;
      overflow: hidden !important;
      min-height: 100vh !important;
      max-height: none !important;
      width: ${effectiveWidth}px !important;
      min-width: ${effectiveWidth}px !important;
      max-width: ${effectiveWidth}px !important;
      box-sizing: border-box !important;
      ${heightCSS}
    }
    body {
      width: ${effectiveWidth}px !important;
      max-width: ${effectiveWidth}px !important;
      overflow: visible !important;
    }
    body > img {
      max-width: none !important;
      max-height: none !important;
    }
    html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
      display: none !important; 
      width: 0 !important; 
      height: 0 !important;
      opacity: 0 !important;
    }
    html, body, * { 
      scrollbar-width: none !important; 
      -ms-overflow-style: none !important; 
    }
  `;
  document.head.appendChild(_unrollStyle);
  setUnrollPosition(initialScrollTop, 0);
  neutralizeStickyElements();
}

export function removeUnrollCSS() {
  restoreStickyElements();
  if (_innerScrollContainer && _innerScrollOriginalStyles) {
    const el = _innerScrollContainer;
    const orig = _innerScrollOriginalStyles;
    el.style.overflow = orig.overflow;
    el.style.overflowY = orig.overflowY;
    el.style.overflowX = orig.overflowX || "";
    el.style.maxHeight = orig.maxHeight;
    el.style.maxWidth = orig.maxWidth || "";
    el.style.height = orig.height;
    el.style.width = orig.width || "";
    _innerScrollContainer = null;
    _innerScrollOriginalStyles = null;
  }
  if (_unrollStyle) {
    _unrollStyle.remove();
    _unrollStyle = null;
  }
  if (_unrollScrollStyle) {
    _unrollScrollStyle.remove();
    _unrollScrollStyle = null;
  }
  requestAnimationFrame(() => {
    window.scrollTo(_originalScrollLeft, _originalScrollTop);
  });
}

export function setUnrollPosition(scrollTop, scrollLeft = 0) {
  if (_unrollScrollStyle) _unrollScrollStyle.remove();
  _unrollScrollStyle = document.createElement("style");
  _unrollScrollStyle.setAttribute("data-swiftselect-unroll-scroll", "true");
  _unrollScrollStyle.textContent = `html { --scroll-top: ${-scrollTop}px !important; --scroll-left: ${-scrollLeft}px !important; }`;
  document.head.appendChild(_unrollScrollStyle);
}

export function handleUnrollPage(data = {}) {
  const mode = data?.mode || "full";
  toggleCursor(true);
  document.activeElement?.blur();
  const hovered = document.querySelectorAll(":hover");
  hovered.forEach((el) => {
    el.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
  });
  document.documentElement.dispatchEvent(
    new MouseEvent("mouseleave", { bubbles: true, clientX: -1, clientY: -1 }),
  );

  const initialScrollTop =
    window.scrollY || document.documentElement.scrollTop || 0;
  // Measure client dimensions before unrolling and hiding scrollbars
  const clientWidth = document.documentElement.clientWidth || window.innerWidth;
  const contentHeight =
    mode === "horizontal" ? window.innerHeight : measureFullContentHeight();
  const contentWidth = measureFullContentWidth();
  applyUnrollCSS(
    contentHeight,
    contentWidth,
    mode === "horizontal" ? initialScrollTop : 0,
    mode,
    clientWidth,
  );
  void document.documentElement.offsetHeight;

  const rect = document.documentElement.getBoundingClientRect();
  const bodyBg = window.getComputedStyle(document.body).backgroundColor;
  const htmlBg = window.getComputedStyle(
    document.documentElement,
  ).backgroundColor;
  const bgColor =
    bodyBg && bodyBg !== "rgba(0, 0, 0, 0)" && bodyBg !== "transparent"
      ? bodyBg
      : htmlBg && htmlBg !== "rgba(0, 0, 0, 0)" && htmlBg !== "transparent"
        ? htmlBg
        : null;

  const actualWidth =
    mode === "horizontal" && contentWidth <= window.innerWidth + 5
      ? window.innerWidth
      : contentWidth <= window.innerWidth + 5
        ? clientWidth
        : Math.max(contentWidth, rect.width);

  // Compute active bounds / cropRect
  const mediaInfo = detectStandaloneMediaOrActiveBounds();
  let cropRect = null;
  if (mediaInfo.cropRect) {
    cropRect = mediaInfo.cropRect;
  }

  // The progress pill lives in a strip at the bottom of the viewport that
  // the capture never stitches. That only holds when the page is stepped
  // vertically in several rows; a horizontal capture or a cropped media
  // capture uses whole frames, so there the strip stays off.
  const reserveBottom =
    mode !== "horizontal" && !cropRect && contentHeight > window.innerHeight - PROGRESS_BAND + 5
      ? PROGRESS_BAND
      : 0;

  return {
    reserveBottom,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clientWidth,
    devicePixelRatio: window.devicePixelRatio || 1,
    scrollHeight: Math.max(contentHeight, rect.height),
    scrollWidth: actualWidth,
    initialScrollTop: mode === "horizontal" ? initialScrollTop : 0,
    rect: {
      height: rect.height,
      bottom: rect.bottom,
      width: actualWidth,
      right: rect.right,
    },
    rectBottom: rect.bottom,
    rectRight: rect.right,
    bgColor,
    cropRect,
    abort: _abortCapture,
  };
}

let _streamPace = null;

export async function handleUpdateUnroll(scrollTop, scrollLeft = 0) {
  if (_abortCapture) return { abort: true };
  setUnrollPosition(scrollTop, scrollLeft);
  void document.documentElement.offsetHeight;
  // The long-page path keeps the chosen pace too: the part repaints and
  // its images arrive before the offscreen document takes the frame.
  if (_streamPace?.images) {
    await twoFrames();
    await waitForImagesInView(_streamPace.images);
    if (_abortCapture) return { abort: true };
  }
  const rect = document.documentElement.getBoundingClientRect();
  return {
    rectBottom: rect.bottom,
    rectRight: rect.right,
    rect: {
      height: rect.height,
      bottom: rect.bottom,
      width: rect.width,
      right: rect.right,
    },
  };
}

export function handleRestoreUnroll() {
  toggleCursor(false);
  removeUnrollCSS();
}

export async function captureStream({
  mode = "full",
  actionName = "capture-full",
  label = "Full Page",
  filenameType = "fullpage",
} = {}) {
  let originalIcon = null;
  _abortCapture = false;

  const onAbortKey = (e) => {
    if (e.key === "Escape") {
      _abortCapture = true;
      window.SwiftSelect.ui.setStatus("Aborting...", 1500);
    }
  };

  let btn = null;

  try {
    window.addEventListener("keydown", onAbortKey, true);
    window.SwiftSelect.ui.ensureUi();
    window.SwiftSelect.ui.removeCrosshairCursor();
    window.SwiftSelect.events.removeListeners();
    // A quiet dot on the toolbar icon says a capture is running; the numbers
    // live in the progress message on the page, not on the icon.
    window.SwiftSelect.ui.updateBadge(" ", "#7B5CF5");

    btn = window.SwiftSelect.ui.guideShadow?.querySelector(
      `[data-action="${actionName}"]`,
    );
    originalIcon = btn?.cloneNode(true);

    if (window.SwiftSelect?.ui?.guideHost) {
      window.SwiftSelect.ui.guideHost.style.display = "none";
    }
    if (window.SwiftSelect?.ui?.overlayHost) {
      window.SwiftSelect.ui.overlayHost.style.display = "none";
    }
    if (typeof window.SwiftSelect?.ui?.releaseFreeze === "function") {
      window.SwiftSelect.ui.releaseFreeze();
    }
    if (typeof window.SwiftSelect?.ui?.removeFlash === "function") {
      window.SwiftSelect.ui.removeFlash();
    }

    const tCursor =
      "url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=), auto";
    if (document.documentElement?.style) {
      document.documentElement.style.setProperty("cursor", tCursor, "important");
    }
    if (document.body?.style) {
      document.body.style.setProperty("cursor", tCursor, "important");
    }

    await new Promise((r) => requestAnimationFrame(r));
    document.activeElement?.blur();

    const outputSettings = await getOutputSettings();
    const { destination } = outputSettings;
    const pace = CAPTURE_PACE[outputSettings.speed] || CAPTURE_PACE.optimal;
    const captureFormat = outputSettings.mime;
    const captureQuality = outputSettings.quality;
    const fileExt = outputSettings.ext;
    let stitchedWidth = 0;
    let stitchedHeight = 0;

    const contentHeight =
      mode === "horizontal" ? window.innerHeight : measureFullContentHeight();
    const contentWidth = measureFullContentWidth();
    const isHorizontal = mode === "horizontal";
    const isSinglePage =
      (contentHeight <= window.innerHeight + 5 && contentWidth <= window.innerWidth + 5) ||
      (isHorizontal && contentWidth <= window.innerWidth + 5);

    // Fast-path for single-viewport content: 100% native compositor snapshot
    if (isSinglePage) {
      if (document.documentElement?.style) document.documentElement.style.cursor = "";
      if (document.body?.style) document.body.style.cursor = "";
      return handleCaptureVisible({ forceDownload: true, label, type: filenameType });
    }

    function dataUrlToBlob(dataUrl) {
      try {
        const parts = dataUrl.split(",");
        const mime = parts[0].match(/:(.*?);/)?.[1] || "image/jpeg";
        const bstr = atob(parts[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        return new Blob([u8arr], { type: mime });
      } catch (e) {
        console.warn("dataUrlToBlob failed:", e);
        return null;
      }
    }

    let blob = null;
    let fallbackBlobUrl = "";

    if (pace.preload && mode !== "horizontal") {
      showCaptureProgress({ title: "Loading the page" });
      await preloadLazyContent();
      if (_abortCapture) throw new Error("Capture Aborted");
    }

    // Unroll the page
    const meta = handleUnrollPage({ mode });
    if (_abortCapture || meta?.abort) throw new Error("Capture Aborted");

    // Allow browser compositor to settle after unroll styles
    await twoFrames();
    await sleep(Math.max(60, pace.settle));

    const { innerWidth, innerHeight, clientWidth, devicePixelRatio: dpr, cropRect } = meta;
    const rectHeight = meta.rect?.height || meta.scrollHeight || innerHeight;
    const rectWidth = meta.rect?.width || meta.scrollWidth || innerWidth;

    const hasCrop = !!cropRect;
    const isHorizontalOnly = mode === "horizontal";
    const reserve = meta.reserveBottom || 0;

    const yPoints = (isHorizontalOnly || (hasCrop && Math.round(cropRect.height * dpr) <= innerHeight * dpr))
      ? [0]
      : computeGridPoints(rectHeight, innerHeight - reserve, 2);

    const xPoints = (hasCrop && Math.round(cropRect.width * dpr) <= innerWidth * dpr)
      ? [0]
      : computeGridPoints(rectWidth, innerWidth, 2);

    const totalFrames = xPoints.length * yPoints.length;

    // Chromium refuses canvases beyond 32,767px per side or 268,435,456px in
    // area. Output that large goes to the offscreen path, which scales to fit.
    const projectedW = Math.ceil(rectWidth * dpr);
    const projectedH = isHorizontalOnly ? Math.ceil(innerHeight * dpr) : Math.ceil(rectHeight * dpr);
    const fitsCanvas = projectedW <= 32767 && projectedH <= 32767 && projectedW * projectedH <= 268435456;

    if (reserve) showCaptureProgress({ total: totalFrames });
    // The Lazy pace showed "Loading the page" before the page was unrolled;
    // where no strip is kept free for the pill it must leave every shot.
    else if (pace.preload) await window.SwiftSelect?.ui?.hideUiForCapture?.();

    // Use lossless compositor snapshots for up to 12 viewports
    if (totalFrames <= 12 && fitsCanvas) {
      const frames = [];
      let frameCount = 0;
      let lastShot = 0;

      for (let yi = 0; yi < yPoints.length && !_abortCapture; yi++) {
        const logicalY = yPoints[yi];
        for (let xi = 0; xi < xPoints.length && !_abortCapture; xi++) {
          const logicalX = xPoints[xi];

          setUnrollPosition(logicalY, logicalX);
          void document.documentElement.offsetHeight;

          // The chosen pace: let the part repaint, let its images arrive,
          // and keep shots evenly spaced under Chrome's two-a-second limit
          // so the capture moves at a steady beat instead of racing ahead
          // and stalling on the limit.
          await sleep(pace.settle);
          await waitForImagesInView(pace.images);
          const since = performance.now() - lastShot;
          if (lastShot && since < pace.gap) await sleep(pace.gap - since);
          await twoFrames();
          if (_abortCapture) break;

          const dataUrl = await captureFrame(3);
          lastShot = performance.now();
          const frameImg = await decodeFrame(dataUrl);

          frames.push({
            img: frameImg,
            dx: Math.floor(logicalX * dpr),
            dy: isHorizontalOnly ? 0 : Math.floor(logicalY * dpr),
          });

          frameCount++;
          const progress = Math.min(100, Math.round((frameCount / totalFrames) * 100));
          setCaptureProgress(frameCount, totalFrames);
          if (btn) {
            let ps = btn.querySelector(".qs-progress-text");
            if (!ps) {
              ps = document.createElement("span");
              ps.className = "qs-progress-text";
              btn.appendChild(ps);
            }
            ps.textContent = `${progress}%`;
          }
        }
      }

      handleRestoreUnroll();
      if (_abortCapture) throw new Error("Capture Aborted");
      setCaptureStitching();
      // Let "Putting it together" paint before the heavy work starts.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const effectiveClientW = clientWidth || innerWidth;
      const hasHorizontalOverflow = rectWidth > innerWidth + 5;
      const activeContentW = Math.round(effectiveClientW * dpr);
      const contentW = hasHorizontalOverflow ? Math.ceil(innerWidth * dpr) : activeContentW;
      const contentH = Math.ceil(innerHeight * dpr);

      const rawCanvasWidth = (xPoints.length === 1 && !hasHorizontalOverflow)
        ? activeContentW
        : Math.ceil(rectWidth * dpr);
      const rawCanvasHeight = isHorizontalOnly ? Math.ceil(innerHeight * dpr) : Math.ceil(rectHeight * dpr);

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, rawCanvasWidth);
      canvas.height = Math.max(1, rawCanvasHeight);
      const ctx = canvas.getContext("2d");

      const safeBg = meta.bgColor && meta.bgColor !== "transparent" && meta.bgColor !== "rgba(0, 0, 0, 0)"
        ? meta.bgColor
        : "#ffffff";
      ctx.fillStyle = safeBg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let yi = 0; yi < yPoints.length; yi++) {
        const startY = Math.round(yPoints[yi] * dpr);
        const endY = (yi < yPoints.length - 1)
          ? Math.round(yPoints[yi + 1] * dpr)
          : rawCanvasHeight;
        const sliceH = Math.max(0, endY - startY);

        for (let xi = 0; xi < xPoints.length; xi++) {
          const idx = yi * xPoints.length + xi;
          const f = frames[idx];
          if (!f || !f.img) continue;

          const startX = Math.round(xPoints[xi] * dpr);
          const endX = (xi < xPoints.length - 1)
            ? Math.round(xPoints[xi + 1] * dpr)
            : rawCanvasWidth;
          const sliceW = Math.max(0, endX - startX);

          if (sliceW > 0 && sliceH > 0) {
            const sw = Math.min(sliceW, f.img.width);
            const sh = Math.min(sliceH, f.img.height);
            ctx.drawImage(f.img, 0, 0, sw, sh, startX, startY, sw, sh);
          }
          f.img.close?.();
          f.img = null;
          // Hand the main thread back between frames, so the pill's
          // animation keeps running while the parts are put together.
          await yieldToPage();
        }
      }

      let finalCanvas = canvas;
      if (hasCrop) {
        const cropX = Math.max(0, Math.round(cropRect.x * dpr));
        const cropY = Math.max(0, Math.round(cropRect.y * dpr));
        const cropW = Math.max(1, Math.min(canvas.width - cropX, Math.round(cropRect.width * dpr)));
        const cropH = Math.max(1, Math.min(canvas.height - cropY, Math.round(cropRect.height * dpr)));

        if (cropW > 0 && cropH > 0 && (cropX > 0 || cropY > 0 || cropW < canvas.width || cropH < canvas.height)) {
          const croppedCanvas = document.createElement("canvas");
          croppedCanvas.width = cropW;
          croppedCanvas.height = cropH;
          const cctx = croppedCanvas.getContext("2d");
          cctx.fillStyle = safeBg;
          cctx.fillRect(0, 0, cropW, cropH);
          cctx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
          finalCanvas = croppedCanvas;
        }
      }

      stitchedWidth = finalCanvas.width;
      stitchedHeight = finalCanvas.height;
      blob = await new Promise((res, rej) =>
        finalCanvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), captureFormat, captureQuality),
      );
    } else {
      // Fallback for massive >12-viewport pages: offscreen tab capture stream
      handleRestoreUnroll();
      _streamPace = pace;
      const result = await new Promise((resolve) => {
        chrome.runtime.sendMessage(
          {
            type: "start-fullpage-capture",
            mode,
            frameInterval: pace.stream,
            format: captureFormat,
            quality: captureQuality,
          },
          resolve,
        );
      });

      _streamPace = null;
      if (_abortCapture || result?.abort) throw new Error("Capture Aborted");
      setCaptureStitching();
      if (!result || !result.success) {
        throw new Error(result?.error || `${label} capture failed`);
      }

      if (result.dataUrl) {
        blob = dataUrlToBlob(result.dataUrl);
      }
      if (!blob && result.blobUrl) {
        fallbackBlobUrl = result.blobUrl;
        try {
          const response = await fetch(result.blobUrl);
          blob = await response.blob();
        } catch (err) {
          try {
            const bgResp = await new Promise((resolve) => {
              chrome.runtime.sendMessage(
                { type: "fetch-blob-url", blobUrl: result.blobUrl },
                resolve,
              );
            });
            if (bgResp?.success && bgResp.dataUrl) {
              blob = dataUrlToBlob(bgResp.dataUrl);
            }
          } catch {}
        }
      }
    }

    if (!blob) throw new Error("Could not process captured full-page image");
    setLastBlob(blob, fileExt);

    if (fallbackBlobUrl) {
      try {
        URL.revokeObjectURL(fallbackBlobUrl);
      } catch {}
    }

    window.SwiftSelect.ui.updateBadge("✓", "#10B981");
    if (btn) {
      btn.classList.remove("qs-loading");
      btn.querySelector(".qs-progress-text")?.remove();
      btn.classList.add("qs-success");
      const tick = window.SwiftSelect.ui.createSvg("0 -960 960 960", {
        d: "M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z",
      });
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      btn.appendChild(tick);
      if (label && originalIcon?.querySelector("span")) {
        const span = document.createElement("span");
        span.textContent = label;
        btn.appendChild(span);
      }

      setTimeout(() => {
        btn.classList.remove("qs-success");
        if (originalIcon) {
          while (btn.firstChild) btn.removeChild(btn.firstChild);
          originalIcon.childNodes.forEach((n) =>
            btn.appendChild(n.cloneNode(true)),
          );
        }
      }, 2000);
    }

    // Gallery write runs alongside delivery and never delays the status pill.
    saveToGallery(blob, { type: filenameType, width: stitchedWidth, height: stitchedHeight });

    const copyWanted = wantsCopy(destination);
    let clipOk = false;
    if (copyWanted) {
      try {
        let clipBlob = blob;
        if (fileExt !== "png") {
          const imgBitmap = await createImageBitmap(blob);
          const c = document.createElement("canvas");
          c.width = imgBitmap.width;
          c.height = imgBitmap.height;
          const cx = c.getContext("2d");
          cx.drawImage(imgBitmap, 0, 0);
          imgBitmap.close();
          clipBlob = await new Promise((r) => c.toBlob(r, "image/png"));
        }
        if (clipBlob) {
          clipOk = await writeImageBlobToClipboard(clipBlob);
        }
      } catch (e) {
        console.debug("Fullpage clipboard write fallback failed:", e);
      }
    }

    // Download when asked to, and also when a clipboard-only capture could not
    // reach the clipboard, so a long capture is never lost.
    // Full page and horizontal captures are always saved as a file.
    const downloaded = true;
    if (downloaded) {
      await downloadBlob(blob, getSmartFilename(filenameType, fileExt), {
        blobUrl: fallbackBlobUrl,
      });
    }

    // The file is always saved; the message only adds what else happened.
    const statusMsg = clipOk ? "Copied & Saved" : copyWanted ? "Saved (Clipboard Blocked)" : "Page Saved";
    const statusType = "saved";

    if (document.documentElement?.style) document.documentElement.style.cursor = "";
    if (document.body?.style) document.body.style.cursor = "";
    // Keep the status pill: it is showing the progress and turns into the
    // result below.
    window.SwiftSelect?.ui?.cleanup?.(true);
    window.SwiftSelect?.events?.removeListeners?.();
    window.removeEventListener("keydown", onAbortKey, true);

    await hideCaptureProgress("done");

    const kb = blob?.size ? blob.size / 1024 : 0;
    const sizeText = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
    window.SwiftSelect?.ui?.setStatus?.(statusMsg, 5000, statusType, false, {
      sourceBlob: blob,
      downloaded: true,
      offerPdf: true,
      pdfType: filenameType,
      detail:
        stitchedWidth && stitchedHeight
          ? `${stitchedWidth.toLocaleString()} × ${stitchedHeight.toLocaleString()} · ${String(fileExt || "png").toUpperCase()} · ${sizeText}`
          : "",
    });

    window.SwiftSelect?.ui?.updateBadge?.("✓", "#10B981");
    setTimeout(() => window.SwiftSelect?.ui?.updateBadge?.(""), 1500);
  } catch (err) {
    const cancelled = _abortCapture || /aborted|cancelled/i.test(err?.message || "");
    hideCaptureProgress("stop");
    if (!cancelled) console.warn(`SwiftSelect: ${label} capture stopped:`, err?.message || err);
    handleRestoreUnroll();
    window.SwiftSelect?.ui?.updateBadge?.("!", "#EF4444");
    setTimeout(() => window.SwiftSelect?.ui?.updateBadge?.(""), 2000);
    if (btn) {
      btn.classList.remove("qs-loading");
      btn.classList.remove("qs-success");
      btn.querySelector(".qs-progress-text")?.remove();
      if (originalIcon) {
        while (btn.firstChild) btn.removeChild(btn.firstChild);
        originalIcon.childNodes.forEach((n) =>
          btn.appendChild(n.cloneNode(true)),
        );
      }
    }
    if (document.documentElement?.style) document.documentElement.style.cursor = "";
    if (document.body?.style) document.body.style.cursor = "";
    if (cancelled) {
      window.SwiftSelect?.ui?.setStatus?.("Capture cancelled", 1800, "info");
    } else {
      // The worker already keeps full-page failures for the Gallery.
      window.SwiftSelect?.ui?.setStatus?.("Capture Failed", 3500, "error", false, { detail: "Details are in the Gallery" });
    }
    if (window.SwiftSelect?.ui?.guideHost)
      window.SwiftSelect.ui.guideHost.style.display = "flex";
    window.removeEventListener("keydown", onAbortKey, true);
  }
}

export async function handleCaptureFullPage() {
  const contentHeight = measureFullContentHeight();
  const contentWidth = measureFullContentWidth();
  if (
    contentHeight <= window.innerHeight + 5 &&
    contentWidth <= window.innerWidth + 5
  ) {
    return handleCaptureVisible({ forceDownload: true, type: "fullpage" });
  }
  return captureStream({
    mode: "full",
    actionName: "capture-full",
    label: "Full Page",
    filenameType: "fullpage",
  });
}

export async function handleCaptureHorizontal() {
  if (measureFullContentWidth() <= window.innerWidth + 5) {
    return handleCaptureVisible({ forceDownload: true, type: "horizontal" });
  }
  return captureStream({
    mode: "horizontal",
    actionName: "capture-horizontal",
    label: "Horizontal View",
    filenameType: "horizontal",
  });
}

/** Progress reported by the offscreen capture (very long pages). */
export function handleRemoteProgress(current, total) {
  setCaptureProgress(current, total);
}
