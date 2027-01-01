/**
 * Unrolling: getting a page ready to be photographed in parts, and putting
 * it back exactly as it was.
 *
 * A long page is not scrolled while it is captured. <html> is made as tall
 * as its content and slid under the window with a transform, so nothing on
 * the page reacts to scrolling half way through. Every change made here goes
 * through override() or onRestore(), which remember what was there before,
 * and restorePage() plays them back in reverse. Nothing else needs undoing.
 */
import { standaloneMediaRect } from "./utils.js";
import { PROGRESS_BAND } from "./progress.js";

const SHIFT_X = "--ss-shift-x";
const SHIFT_Y = "--ss-shift-y";

let undo = [];

function onRestore(fn) {
  undo.push(fn);
}

/** Set inline styles with !important, remembering value and priority. */
function override(el, props) {
  const hadStyle = el.hasAttribute("style");
  const before = Object.keys(props).map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
  for (const [p, v] of Object.entries(props)) el.style.setProperty(p, v, "important");
  onRestore(() => {
    for (const [p, v, priority] of before) {
      if (v) el.style.setProperty(p, v, priority);
      else el.style.removeProperty(p);
    }
    if (!hadStyle && !el.getAttribute("style")) el.removeAttribute("style");
  });
}

/** Bring an element (or the page) back to where the reader had it. */
function keepScroll(el) {
  const { scrollTop: top, scrollLeft: left } = el;
  onRestore(() => el.scrollTo({ top, left, behavior: "instant" }));
}

export function restorePage() {
  const steps = undo;
  undo = [];
  while (steps.length) {
    try {
      steps.pop()();
    } catch {}
  }
}

/** SwiftSelect's own layers stay out of every scan of the page. */
function isOwnLayer(el) {
  return el.classList.contains("qs-shadow-host") || el.id === "swiftselect-annotate-root";
}

function* pageElements() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, (node) =>
    /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(node.tagName) || isOwnLayer(node)
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT,
  );
  while (walker.nextNode()) yield walker.currentNode;
}

const canScroll = (v) => v === "auto" || v === "scroll" || v === "overlay";

/**
 * App-style pages keep the document still and scroll a panel inside it.
 * Returns that panel, or null when the document itself is what scrolls.
 *
 * A panel only counts when it hides more than the document does in the
 * direction being captured. Without that rule a big code block on a long
 * article was taken for the page, and "Full Page" came back one screen tall
 * and as wide as the longest line of code.
 */
export function findScroller(mode = "full") {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const root = document.scrollingElement || document.documentElement;
  const docDown = root.scrollHeight - vh;
  const docAcross = root.scrollWidth - vw;
  const counts = (down, across, style) => {
    const scrollsDown = down > 50 && canScroll(style.overflowY);
    const scrollsAcross = across > 50 && canScroll(style.overflowX);
    if (mode === "horizontal") return scrollsAcross && across > docAcross;
    if (docDown > 50) return scrollsDown && down > docDown;
    return scrollsDown || scrollsAcross;
  };
  let best = null;
  let bestArea = vw * vh * 0.2;
  for (const el of pageElements()) {
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w < vw * 0.3 || h < vh * 0.3) continue;
    const down = el.scrollHeight - h;
    const across = el.scrollWidth - w;
    if (Math.max(down, across) <= 50 || !counts(down, across, getComputedStyle(el))) continue;
    const r = el.getBoundingClientRect();
    const seen = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (seen > bestArea) {
      bestArea = seen;
      best = el;
    }
  }
  return best;
}

const isPageScroller = (el) => el === document.scrollingElement || el === document.documentElement || el === document.body;

/**
 * The scrolling panel at a point of the window: the innermost box that hides
 * part of its content behind a scroll bar (a chat, a table, a code box).
 * Resolves to { el, rect } with the part of it in the window, or null.
 */
export function panelAt(x, y) {
  const top = document.elementsFromPoint(x, y).find((el) => !el.closest(".qs-shadow-host, #swiftselect-annotate-root"));
  for (let el = top; el && !isPageScroller(el); el = el.parentElement) {
    const down = el.scrollHeight - el.clientHeight;
    const across = el.scrollWidth - el.clientWidth;
    if ((down <= 8 && across <= 8) || el.clientWidth < 80 || el.clientHeight < 40) continue;
    const style = getComputedStyle(el);
    if (!(down > 8 && canScroll(style.overflowY)) && !(across > 8 && canScroll(style.overflowX))) continue;
    if (/^(TEXTAREA|SELECT|INPUT)$/.test(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    const left = Math.max(0, r.left);
    const at = Math.max(0, r.top);
    return { el, rect: { left, top: at, width: Math.min(innerWidth, r.right) - left, height: Math.min(innerHeight, r.bottom) - at } };
  }
  return null;
}

/** How big the page really is: { width, height, scroller }. Changes nothing. */
export function measurePage(mode = "full") {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const root = document.documentElement;
  const body = document.body;

  // An image opened on its own: Chrome fits it to the window until it is
  // clicked to 100 %. Measure what is drawn, not the file's own size.
  const lone = document.querySelector("body > img");
  if (lone && (document.contentType?.startsWith("image/") || body.children.length === 1)) {
    const r = lone.getBoundingClientRect();
    const bottom = Math.ceil(r.bottom + window.scrollY);
    const right = Math.ceil(r.right + window.scrollX);
    return {
      height: bottom > vh + 5 ? Math.max(bottom, root.scrollHeight) : vh,
      width: right > vw + 5 ? Math.max(right, root.scrollWidth) : vw,
      scroller: null,
    };
  }

  const scroller = findScroller(mode);
  const docWidth = Math.max(root.scrollWidth, body?.scrollWidth || 0);
  let width = docWidth > vw + 5 ? docWidth : vw;
  let height = Math.max(root.scrollHeight, body?.scrollHeight || 0, vh);
  if (scroller) {
    height = Math.max(height, scroller.scrollHeight + Math.max(0, vh - scroller.clientHeight));
    if (scroller.scrollWidth > scroller.clientWidth + 20 && canScroll(getComputedStyle(scroller).overflowX)) {
      width = Math.max(width, scroller.scrollWidth + Math.max(0, vw - scroller.clientWidth));
    }
  }
  return { width: Math.round(width), height, scroller };
}

/**
 * Open an inner scroller to its full size. Everything around it grows by
 * the same amount, or a wrapper with a fixed height would cut the content
 * off again; min-height wins over height, flex and insets alike.
 */
function openScroller(el, { down, across }) {
  keepScroll(el);
  const growDown = down ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;
  const growAcross = across ? Math.max(0, el.scrollWidth - el.clientWidth) : 0;
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const props = { "overflow-x": "visible", "overflow-y": "visible" };
    if (growDown) {
      props["max-height"] = "none";
      props["min-height"] = `${node.offsetHeight + growDown}px`;
    }
    if (growAcross) {
      props["max-width"] = "none";
      props["min-width"] = `${node.offsetWidth + growAcross}px`;
    }
    override(node, props);
  }
}

/**
 * Sticky bars follow the scroll position, and an unrolled page has none:
 * they go back to their natural place in the flow. (Making them absolute,
 * as before, took them out of the flow and pulled the content up under
 * them.) Fixed ones need nothing on a full page: the transform on <html>
 * already makes them part of it.
 */
function settleSticky() {
  const sticky = [];
  for (const el of pageElements()) if (getComputedStyle(el).position === "sticky") sticky.push(el);
  for (const el of sticky) override(el, { position: "relative", top: "auto", right: "auto", bottom: "auto", left: "auto" });
}

/**
 * A sideways capture keeps the reader's vertical position, so fixed bars
 * must stay where they were seen although the transform on <html> now
 * measures them from the top of the page. Call before the unroll styles go
 * in; the function it returns closes the gap afterwards.
 */
function holdFixed() {
  const held = [];
  for (const el of pageElements()) {
    if (getComputedStyle(el).position === "fixed") held.push([el, el.getBoundingClientRect().top]);
  }
  return () => {
    const moved = held.map(([el, before]) => [el, before - el.getBoundingClientRect().top, getComputedStyle(el).translate]);
    for (const [el, gap, now] of moved) {
      if (Math.abs(gap) < 1) continue;
      const [x = "0px", y = "0px"] = now && now !== "none" ? now.match(/calc\([^)]*\)|\S+/g) || [] : [];
      override(el, { translate: `${x} calc(${y} + ${gap}px)` });
    }
  };
}

function addStyle(css) {
  const style = document.createElement("style");
  style.dataset.swiftselectUnroll = "";
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
  onRestore(() => style.remove());
}

const QUIET = `
  *, *::before, *::after {
    transition: none !important;
    animation-play-state: paused !important;
    scrollbar-width: none !important;
  }
  * { cursor: none !important; pointer-events: none !important; }
  ::-webkit-scrollbar { display: none !important; }
`;

function solid(color) {
  return color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)" ? color : "";
}

/** Slide the page so this point of it is at the window's top left corner. */
export function shiftPage(top, left = 0) {
  const { style } = document.documentElement;
  style.setProperty(SHIFT_Y, `${-top}px`);
  style.setProperty(SHIFT_X, `${-left}px`);
}

/**
 * Unroll the page and report what planCapture() (stitch.js) needs.
 *   mode  "full" (down, and across when it is wider) | "horizontal"
 */
export function unrollPage(mode = "full") {
  restorePage();
  const root = document.documentElement;
  const body = document.body;
  const sideOnly = mode === "horizontal";
  // Before the scrollbars go: hiding them must not make the page wider.
  const clientWidth = root.clientWidth || window.innerWidth;
  const page = measurePage(mode);
  const wide = page.width > window.innerWidth + 5;
  const top = window.scrollY;

  document.activeElement?.blur?.();
  for (const el of document.querySelectorAll(":hover")) {
    for (const type of ["mouseleave", "mouseout"]) el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  }

  keepScroll(document.scrollingElement || root);
  if (body !== document.scrollingElement) keepScroll(body);
  if (sideOnly) {
    // The rows stay where they are; only the page's own sideways scroll goes.
    (document.scrollingElement || root).scrollTo({ left: 0, behavior: "instant" });
  } else {
    (document.scrollingElement || root).scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  // Runs before the scroll goes back (steps are undone in reverse).
  onRestore(() => {
    root.style.removeProperty(SHIFT_X);
    root.style.removeProperty(SHIFT_Y);
    if (!root.getAttribute("style")) root.removeAttribute("style");
  });

  const width = wide ? page.width : clientWidth;
  if (page.scroller) openScroller(page.scroller, { down: !sideOnly, across: wide });

  const settleFixed = sideOnly ? holdFixed() : null;

  addStyle(
    sideOnly
      ? `${QUIET}
        html {
          transform: translate3d(var(${SHIFT_X}, 0px), 0, 0) !important;
          overflow: visible !important;
          max-width: none !important;
          width: ${width}px !important;
        }
        body { overflow: visible !important; }`
      : `${QUIET}
        html {
          transform: translate3d(var(${SHIFT_X}, 0px), var(${SHIFT_Y}, 0px), 0) !important;
          overflow: hidden !important;
          box-sizing: border-box !important;
          width: ${width}px !important;
          min-width: ${width}px !important;
          max-width: ${width}px !important;
          height: ${page.height}px !important;
          min-height: 100vh !important;
          max-height: none !important;
        }
        body { width: ${width}px !important; max-width: ${width}px !important; overflow: visible !important; }
        body > img { max-width: none !important; max-height: none !important; }`,
  );
  shiftPage(0, 0);
  if (sideOnly) settleFixed();
  else settleSticky();

  const rect = root.getBoundingClientRect();
  const contentHeight = sideOnly ? window.innerHeight : Math.max(page.height, Math.ceil(rect.height));
  const contentWidth = wide ? Math.max(page.width, Math.ceil(rect.width)) : clientWidth;
  const crop = standaloneMediaRect();
  return {
    mode,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clientWidth,
    contentWidth,
    contentHeight,
    dpr: window.devicePixelRatio || 1,
    crop,
    background: solid(getComputedStyle(body).backgroundColor) || solid(getComputedStyle(root).backgroundColor) || "#ffffff",
    scrollTop: sideOnly ? top : 0,
    // The progress pill sits in a strip at the window's foot that is never
    // stitched. That needs several rows; other captures use whole frames. A
    // picture opened by itself has several too, once it is taller than the window.
    reserveBottom: !sideOnly && !(crop && crop.height <= window.innerHeight) && contentHeight > window.innerHeight - PROGRESS_BAND + 5 ? PROGRESS_BAND : 0,
  };
}

/**
 * Everything that is not in the panel or around it stops showing, but keeps
 * its place: a header or a reply box floating over the panel would otherwise
 * be in the picture, once, in the middle of the content.
 */
function hideAround(panel) {
  for (let el = panel; el && el !== document.documentElement; el = el.parentElement) {
    for (const other of el.parentElement?.children || []) {
      if (other !== el && !isOwnLayer(other) && other.style && !/^(SCRIPT|STYLE|HEAD|LINK|META)$/.test(other.tagName)) {
        override(other, { visibility: "hidden" });
      }
    }
  }
}

/**
 * Unroll one scrolling panel to its full size, wherever it is on the page,
 * and report what planCapture() needs to photograph just that.
 */
export function unrollPanel(panel) {
  restorePage();
  const root = document.documentElement;
  const scroller = document.scrollingElement || root;
  const clientWidth = root.clientWidth || window.innerWidth;
  document.activeElement?.blur?.();
  keepScroll(scroller);
  if (document.body !== scroller) keepScroll(document.body);
  scroller.scrollTo({ top: 0, left: 0, behavior: "instant" });
  onRestore(() => {
    root.style.removeProperty(SHIFT_X);
    root.style.removeProperty(SHIFT_Y);
    if (!root.getAttribute("style")) root.removeAttribute("style");
  });
  const { overflowX, overflowY } = getComputedStyle(panel);
  hideAround(panel);
  openScroller(panel, { down: canScroll(overflowY), across: canScroll(overflowX) });
  // The page keeps its own height: only what holds the panel grows with it.
  addStyle(`${QUIET}
    html {
      transform: translate3d(var(${SHIFT_X}, 0px), var(${SHIFT_Y}, 0px), 0) !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      width: ${clientWidth}px !important;
      min-height: 100vh !important;
    }
    body { overflow: visible !important; }`);
  shiftPage(0, 0);
  settleSticky();

  const dpr = window.devicePixelRatio || 1;
  const r = panel.getBoundingClientRect();
  // Whole device pixels, or every part would be drawn between two of them.
  const origin = { x: Math.round(r.left * dpr) / dpr, y: Math.round(r.top * dpr) / dpr };
  const width = Math.max(panel.offsetWidth, r.width);
  const height = Math.max(panel.offsetHeight, r.height);
  return {
    mode: "panel",
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clientWidth: width,
    contentWidth: width,
    contentHeight: height,
    dpr,
    crop: null,
    origin,
    background: backgroundBehind(panel),
    scrollTop: 0,
    reserveBottom: height > window.innerHeight - PROGRESS_BAND + 5 ? PROGRESS_BAND : 0,
  };
}

/** The first solid colour at or behind an element. */
function backgroundBehind(el) {
  for (let node = el; node; node = node.parentElement) {
    const colour = solid(getComputedStyle(node).backgroundColor);
    if (colour && !/rgba\(.*, 0?\.\d+\)$/.test(colour)) return colour;
  }
  return "#ffffff";
}

/**
 * Did the opened panel stay empty? Long chats and tables often draw only
 * the rows around the scroll position. Then whole screens of it hold
 * nothing, and it has to be scrolled for real (openPanelRows below).
 */
export function isHollow(panel) {
  const box = panel.getBoundingClientRect();
  const band = window.innerHeight / 2;
  const bands = new Set();
  const total = Math.ceil(box.height / band);
  if (total < 4) return false;
  const walker = document.createTreeWalker(panel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = 0; walker.nextNode() && n < 60000; n++) {
    const node = walker.currentNode;
    const counts = node.nodeType === Node.TEXT_NODE ? node.data.trim() : /^(IMG|SVG|CANVAS|VIDEO|INPUT|BUTTON|HR)$/i.test(node.tagName);
    if (!counts) continue;
    const r = (node.nodeType === Node.TEXT_NODE ? node.parentElement : node).getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const last = Math.floor((r.bottom - box.top) / band);
    for (let i = Math.max(0, Math.floor((r.top - box.top) / band)); i <= Math.min(last, total); i++) bands.add(i);
    if (bands.size >= total) return false;
  }
  let empty = 0;
  for (let i = 0; i < total - 1; i++) {
    empty = bands.has(i) ? 0 : empty + 1;
    if (empty >= 3) return true;
  }
  return false;
}

/**
 * The second way through a panel: scroll it, one view at a time, for panels
 * that only draw what is in view. `height` is what scrolls by; show(y) goes
 * there and says which rows of the content are now where in the window.
 */
export function openPanelRows(panel, { reserve = 0 } = {}) {
  restorePage();
  const root = document.scrollingElement || document.documentElement;
  keepScroll(panel);
  keepScroll(root);
  hideAround(panel);
  addStyle(QUIET);
  panel.scrollIntoView({ block: "nearest", behavior: "instant" });
  // Bars that stick to the panel's top are in the first part, and those at
  // its foot in the last; in between they would cover rows.
  const bars = [...panel.querySelectorAll("*")].filter((el) => getComputedStyle(el).position === "sticky");
  const kept = bars.map((el) => ({ el, foot: getComputedStyle(el).top === "auto" }));
  const r = panel.getBoundingClientRect();
  const top = Math.max(0, r.top + panel.clientTop);
  const bottom = Math.min(window.innerHeight - reserve, r.top + panel.clientTop + panel.clientHeight);
  const left = Math.max(0, r.left + panel.clientLeft);
  const right = Math.min(document.documentElement.clientWidth, r.left + panel.clientLeft + panel.clientWidth);
  const hiddenAbove = top - (r.top + panel.clientTop);
  const height = panel.scrollHeight;
  const styles = kept.map(({ el }) => [el, el.style.getPropertyValue("visibility"), el.style.getPropertyPriority("visibility")]);
  onRestore(() => {
    for (const [el, value, priority] of styles) {
      if (value) el.style.setProperty("visibility", value, priority);
      else el.style.removeProperty("visibility");
    }
  });
  return {
    height,
    view: { left, top, width: right - left, height: bottom - top },
    background: backgroundBehind(panel),
    show(y) {
      const first = y <= 0;
      const last = y + (bottom - top) >= height;
      for (const { el, foot } of kept) {
        if (foot ? last : first) el.style.removeProperty("visibility");
        else el.style.setProperty("visibility", "hidden", "important");
      }
      panel.scrollTo({ top: Math.max(0, y - hiddenAbove), behavior: "instant" });
      return panel.scrollTop + hiddenAbove;
    },
  };
}

/** Lazy pace: walk down the page once so what loads on approach is there. */
export async function preloadPage({ stopped = () => false, maxMs = 9000, scroller = measurePage().scroller } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const el = scroller || document.scrollingElement || document.documentElement;
  const { scrollTop: top, scrollLeft: left } = el;
  const view = scroller ? scroller.clientHeight : window.innerHeight;
  const until = performance.now() + maxMs;
  for (let y = 0; !stopped() && performance.now() < until; y += Math.max(200, Math.round(view * 0.85))) {
    el.scrollTo({ top: y, left, behavior: "instant" });
    await sleep(160);
    if (y >= el.scrollHeight - view) break;
  }
  el.scrollTo({ top, left, behavior: "instant" });
  await sleep(220);
}

/** Wait, up to `budget` ms, for the images now in view to load and decode. */
export async function imagesInView(budget) {
  if (!budget) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pending = [];
  for (const img of document.images) {
    if (img.complete && img.naturalWidth) continue;
    const r = img.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    if (img.loading === "lazy") img.loading = "eager";
    pending.push(img.decode().catch(() => {}));
  }
  if (pending.length) await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, budget))]);
}
