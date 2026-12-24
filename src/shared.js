/**
 * Small helpers shared by every context: the service worker, the extension
 * pages, the content script (bundled) and the editor (bundled).
 *
 * Nothing here touches the DOM or chrome.* when the module loads, so it is
 * safe to import anywhere. Each helper used to exist as two or three
 * slightly different copies; this is the one copy.
 */
import { pullPill } from "./jelly.js";
import { tipGlass } from "./tipGlass.js";

/** What each kind of capture is called. */
export const TYPE_LABEL = {
  region: "Region",
  visible: "Visible",
  fullpage: "Full page",
  horizontal: "Full width",
  panel: "Panel",
  recording: "Recording",
  text: "Text",
  annotated: "Annotated",
  imported: "Imported",
  converted: "Converted",
  screenshot: "Capture",
};

/** A file format has one colour, wherever it is named (design/icons.css). */
const FORMAT_HUE = { png: "blue", jpg: "orange", jpeg: "orange", webp: "teal", avif: "violet", gif: "pink", bmp: "slate", ico: "iris", svg: "gold", pdf: "red", txt: "amber", mp4: "pink", webm: "pink" };
export const formatHue = (format) => FORMAT_HUE[String(format || "").toLowerCase()] || "iris";

/**
 * An update of the extension leaves what the old one put on open pages
 * behind, without anybody to talk to. It still copies and saves files; for
 * the rest it says so, once, through what `whenGone` was given.
 */
export const stillHere = () => !!globalThis.chrome?.runtime?.id;
let onGone = () => {};
export const whenGone = (say) => (onGone = say);
/** Is there nobody any more? Then that has been said. */
export function isGone() {
  if (stillHere()) return false;
  onGone();
  return true;
}

/** Keep small things in this browser. Never fails: they are not worth an error. */
export function remember(things) {
  try {
    chrome.storage.local.set(things).catch(() => {});
  } catch {}
}

/**
 * chrome.runtime.sendMessage as a promise that never rejects. A missing
 * response resolves to `fallback`: pages treat "no answer" as fine, capture
 * code treats it as a failure, so each caller says which it means.
 */
export function sendMessage(message, fallback = { success: false, error: "No response" }) {
  if (isGone()) return Promise.resolve({ success: false, error: "Extension context invalidated" });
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

/** Numbers follow the browser's language. */
export const formatNumber = (n) => new Intl.NumberFormat().format(n);

/** 512 B · 4.2 KB · 38 KB · 1.4 MB · 120 MB · 1.25 GB */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 100 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Our own page to practice on, the one extension page that can be captured. */
const PRACTICE = globalThis.chrome?.runtime?.id ? chrome.runtime.getURL("welcome.html") : "";
const OWN = globalThis.chrome?.runtime?.id ? chrome.runtime.getURL("") : "";
/** One of SwiftSelect's own pages. */
export const isOwnPage = (url) => !!OWN && String(url).startsWith(OWN);
export const isPracticePage = (url) => !!PRACTICE && String(url).startsWith(PRACTICE);

/** Pages Chrome never lets an extension script or capture. */
export function isRestrictedUrl(url) {
  if (!url) return true;
  if (isPracticePage(url)) return false;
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
export function placeTip(tip, anchor, { gap = 12, margin = 12 } = {}) {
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
  tipGlass(tip, side, tail);
}

/**
 * Place a dropdown (menu, popover, picker) against the control that opened
 * it, with a tail pointing back at that control: the same shape as the
 * tooltips. Opens below the anchor, or above when there is no room, and is
 * kept inside the window. Sets data-side ("bottom" = below the anchor),
 * --tail-x (px from the popover's left edge) and --pop-origin (the tail
 * tip, for the open animation), and places the tail (see syncPopTail).
 *
 *   align  "center" centres on the anchor, "end" lines the right edges up,
 *          "start" the left edges.
 *   xMode  how `left` is written: "left" (the box's left edge), "center"
 *          (for CSS that centres with translateX(-50%)) or "right" (sets
 *          `right` instead, for menus anchored to the window's right side).
 *   below  a y to open below instead of the anchor's bottom (the editor's
 *          popovers drop from the bar, not from the key).
 */
export function placePopover(pop, anchor, { align = "center", xMode = "left", gap = 12, margin = 12, below, above } = {}) {
  if (!pop || !anchor) return;
  pop.classList.add("has-tail");
  const w = pop.offsetWidth || 260;
  const h = pop.offsetHeight || 240;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  const downTop = (below ?? anchor.bottom) + gap;
  const upTop = (above ?? anchor.top) - gap - h;
  let side = "bottom";
  let top = downTop;
  if (downTop + h > vh - margin && upTop >= margin) {
    side = "top";
    top = upTop;
  }
  const cx = anchor.left + anchor.width / 2;
  let left;
  if (align === "end") left = anchor.right - w;
  else if (align === "start") left = anchor.left;
  else left = cx - w / 2;
  left = Math.max(margin, Math.min(vw - margin - w, left));
  const radius = parseFloat(getComputedStyle(pop).borderTopLeftRadius) || 16;
  const inset = Math.max(18, Math.min(radius + 8, w / 2));
  const tail = Math.max(inset, Math.min(w - inset, cx - left));
  if (xMode === "center") {
    pop.style.left = `${Math.round(left + w / 2)}px`;
    pop.style.right = "auto";
  } else if (xMode === "right") {
    pop.style.right = `${Math.round(vw - left - w)}px`;
    pop.style.left = "auto";
  } else {
    pop.style.left = `${Math.round(left)}px`;
    pop.style.right = "auto";
  }
  pop.style.top = `${Math.round(top)}px`;
  pop.dataset.side = side;
  pop.style.setProperty("--tail-x", `${Math.round(tail)}px`);
  pop.style.setProperty("--pop-origin", `${Math.round(tail)}px ${side === "bottom" ? "-8px" : "calc(100% + 8px)"}`);
  syncPopTail(pop, { side, tailX: tail });
  return side;
}

/**
 * The panel and its tail are ONE surface. The panel's own paint (fill,
 * sheen, frost, rim, shadow) is read from its computed style, switched off
 * on the panel, and redrawn by two children traced around body + tail:
 *   skin  the fill and frost, clipped to the shape (a child can frost the
 *         page because the panel itself no longer has a backdrop-filter);
 *   edge  the panel's outer shadow outside the shape and its rim (hairline
 *         and lit top line) along the whole outline, tail included.
 * Being children, both scale and fade with the panel's own open/close
 * motion. The shape is exposed as --pop-shape (a clip-path in the skin's
 * box, which starts TAIL_H above the panel when the tail is on top) for
 * content that reaches the panel's edge, like the About banner.
 */
const TAIL_W = 22;
const TAIL_H = 10;
const SKIN_PROPS = [
  "background",
  "-webkit-backdrop-filter",
  "backdrop-filter",
  "box-shadow",
  "border-color",
  "overflow",
  "filter",
];

/** The outline of body + tail, in the skin's box (W x H+TAIL_H), inset by d. */
export function popShapePath(W, H, radius, tailX, side, d = 0) {
  const T = TAIL_H;
  const hw = TAIL_W / 2 - d * 0.75;
  const x0 = d;
  const x1 = W - d;
  const y0 = T + d;
  const y1 = T + H - d;
  const fillet = 4;
  const tx = Math.max(x0 + hw + 6, Math.min(x1 - hw - 6, tailX));
  // A corner gives way to a tail that sits close to it.
  const room = (edge) => Math.max(2, edge - fillet);
  const rl = Math.max(2, Math.min(radius - d, room(tx - hw - x0), (y1 - y0) / 2));
  const rr = Math.max(2, Math.min(radius - d, room(x1 - (tx + hw)), (y1 - y0) / 2));
  const rb = Math.max(2, Math.min(radius - d, (x1 - x0) / 2, (y1 - y0) / 2));
  const k = 0.5523;
  const tipY = d * 1.45;
  const along = (a, b, len) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const n = Math.hypot(dx, dy) || 1;
    return [a[0] + (dx / n) * len, a[1] + (dy / n) * len];
  };
  const A = [tx - hw, y0];
  const P = [tx, tipY];
  const B = [tx + hw, y0];
  const segs = [
    ["M", x0 + rl, y0],
    ["L", A[0] - fillet, y0],
    ["Q", ...A, ...along(A, P, fillet)],
    ["L", ...along(P, A, 3.2)],
    ["Q", ...P, ...along(P, B, 3.2)],
    ["L", ...along(B, P, fillet)],
    ["Q", ...B, B[0] + fillet, y0],
    ["L", x1 - rr, y0],
    ["C", x1 - rr + k * rr, y0, x1, y0 + rr - k * rr, x1, y0 + rr],
    ["L", x1, y1 - rb],
    ["C", x1, y1 - rb + k * rb, x1 - rb + k * rb, y1, x1 - rb, y1],
    ["L", x0 + rb, y1],
    ["C", x0 + rb - k * rb, y1, x0, y1 - rb + k * rb, x0, y1 - rb],
    ["L", x0, y0 + rl],
    ["C", x0, y0 + rl - k * rl, x0 + rl - k * rl, y0, x0 + rl, y0],
  ];
  const total = H + T;
  const fy = (y) => (side === "top" ? total - y : y);
  const r2 = (v) => Math.round(v * 100) / 100;
  return (
    segs
      .map(([c, ...v]) => c + v.map((n, i) => r2(i % 2 ? fy(n) : n)).join(" "))
      .join(" ") + " Z"
  );
}

/** Split a computed CSS list at its top-level commas. */
function splitTop(value) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of value || "") {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The colour stops of a computed linear-gradient, as [color, 0..1] pairs. */
function gradientStops(value) {
  const inner = value.slice(value.indexOf("(") + 1, value.lastIndexOf(")"));
  const parts = splitTop(inner).filter((p) => !/^(-?[\d.]+(deg|turn|rad)|to )/.test(p));
  return parts.map((p, i) => {
    const color = (p.match(/(?:rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}/i) || ["transparent"])[0];
    const at = p.replace(color, "").match(/(-?[\d.]+)%/);
    return [color, at ? parseFloat(at[1]) / 100 : i / Math.max(1, parts.length - 1)];
  });
}

/** Split a computed box-shadow list into { inset, outer } shadow records. */
function parseShadows(value) {
  if (!value || value === "none") return [];
  return splitTop(value).map((s) => {
    const color = (s.match(/(?:rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}/i) || ["rgba(0,0,0,0.3)"])[0];
    const nums = s.replace(color, "").match(/-?[\d.]+px|\b0\b/g) || [];
    const [x = 0, y = 0, blur = 0, spread = 0] = nums.map((n) => parseFloat(n));
    return { color, x, y, blur, spread, inset: /\binset\b/.test(s) };
  });
}

/**
 * A CSS colour as SVG paint: an opaque rgb() and its alpha apart. SVG
 * paints drawn as an image don't take every CSS colour syntax (color(srgb …),
 * an alpha inside rgba()), and a fade to "transparent" passes through grey
 * because transparent is transparent black. So each stop is written as
 * colour + opacity, and a fade ends on the same colour at zero.
 */
function svgPaint(value) {
  const v = String(value || "").trim();
  let r = 0, g = 0, b = 0, a = 0;
  let m;
  if ((m = v.match(/^color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.e+-]+%?))?\)/i))) {
    [r, g, b] = [m[1], m[2], m[3]].map((n) => Math.round(Math.min(1, Math.max(0, parseFloat(n))) * 255));
    a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  } else if ((m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i))) {
    [r, g, b] = [m[1], m[2], m[3]].map((n) => Math.round(parseFloat(n)));
    a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  } else if ((m = v.match(/^#([0-9a-f]{3,8})$/i))) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  }
  return { color: `rgb(${r},${g},${b})`, opacity: +a.toFixed(4) };
}
function svgStop(offset, value, fallback) {
  let p = svgPaint(value);
  // "transparent" fades keep the neighbour's hue so the ramp stays clean
  if ((p.opacity === 0 || /^transparent$/i.test(String(value).trim())) && fallback) p = { color: svgPaint(fallback).color, opacity: 0 };
  return `<stop offset="${offset}" stop-color="${p.color}" stop-opacity="${p.opacity}"/>`;
}

function syncPopTail(pop, { side, tailX }) {
  pop.__ssTailState = { side, tailX };
  let skin = pop.__ssSkin;
  if (!skin) {
    // A panel from before this change may still carry the old sibling tail.
    pop.__ssTail?.__rim?.remove();
    pop.__ssTail?.remove();
    skin = document.createElement("ss-pop-skin");
    skin.__edge = document.createElement("ss-pop-skin");
    for (const el of [skin, skin.__edge]) el.setAttribute("aria-hidden", "true");
    pop.__ssSkin = skin;
    if (typeof ResizeObserver === "function") {
      let last = "";
      new ResizeObserver(() => {
        const key = `${pop.offsetWidth}x${pop.offsetHeight}`;
        if (key !== last && pop.__ssTailState && pop.offsetWidth) {
          last = key;
          syncPopTail(pop, pop.__ssTailState);
        }
      }).observe(pop);
    }
  }
  if (pop.firstChild !== skin) pop.prepend(skin);
  if (skin.nextSibling !== skin.__edge) skin.after(skin.__edge);

  // Read the panel's own paint with this module's overrides lifted.
  for (const p of SKIN_PROPS) pop.style.removeProperty(p);
  const cs = getComputedStyle(pop);
  // A gradient rim drawn as a border-box layer under a padding-box body
  // (the dark glass, pages.css "DARK LIQUID GLASS") is stroked along the
  // whole outline instead of filling the skin.
  const layers = cs.backgroundImage === "none" ? [] : splitTop(cs.backgroundImage);
  const clips = splitTop(cs.backgroundClip);
  const rimLayer = layers.length > 1 && clips[layers.length - 1] === "border-box" && /gradient/.test(layers.at(-1)) ? layers.at(-1) : null;
  const paint = {
    color: cs.backgroundColor,
    image: rimLayer ? layers.slice(0, -1).join(", ") : cs.backgroundImage,
    rim: rimLayer ? gradientStops(rimLayer) : null,
    frost: cs.backdropFilter && cs.backdropFilter !== "none" ? cs.backdropFilter : "none",
    shadows: parseShadows(cs.boxShadow),
    radius: parseFloat(cs.borderTopLeftRadius) || 16,
    bl: parseFloat(cs.borderLeftWidth) || 0,
    bt: parseFloat(cs.borderTopWidth) || 0,
    scrolls: /auto|scroll/.test(cs.overflowY) || /auto|scroll/.test(cs.overflowX),
  };
  if (cs.position === "static") pop.style.position = "relative";
  const imp = (p, v) => pop.style.setProperty(p, v, "important");
  imp("background", "none");
  imp("-webkit-backdrop-filter", "none");
  imp("backdrop-filter", "none");
  imp("box-shadow", "none");
  imp("border-color", "transparent");
  // A filter (even blur(0) left by an entry animation) would make the
  // panel a backdrop root and the skin would frost nothing.
  imp("filter", "none");
  // The tail hangs outside the panel's box; a scrolling list keeps its clip.
  if (!paint.scrolls) imp("overflow", "visible");

  const W = pop.offsetWidth;
  const H = pop.offsetHeight;
  const T = TAIL_H;
  const top = -paint.bt - (side === "bottom" ? T : 0);
  const shape = popShapePath(W, H, paint.radius, tailX, side);
  pop.style.setProperty("--pop-shape", `path("${shape}")`);
  pop.style.setProperty("--pop-shape-top", `${side === "bottom" ? -T : 0}px`);
  const base = {
    position: "absolute",
    display: "block",
    left: `${-paint.bl}px`,
    top: `${top}px`,
    width: `${W}px`,
    height: `${H + T}px`,
    margin: "0",
    padding: "0",
    border: "0",
    "border-radius": "0",
    "z-index": "-1",
    "pointer-events": "none",
    transform: "none",
    opacity: "1",
    "box-shadow": "none",
  };
  const apply = (el, styles) => {
    el.style.cssText = Object.entries(styles)
      .map(([k, v]) => `${k}: ${v} !important`)
      .join("; ");
  };
  apply(skin, {
    ...base,
    "background-color": paint.color,
    "background-image": paint.image,
    "background-repeat": "no-repeat",
    "background-size": "100% 100%",
    "-webkit-backdrop-filter": paint.frost,
    "backdrop-filter": paint.frost,
    "clip-path": `path("${shape}")`,
  });

  // Edge: the outer shadows (cut away inside the shape) and the lit rim. The
  // rim of the bars is a stack of inset shadows; each is drawn as CSS would
  // draw it, only along this outline, round the tail and back.
  const outer = paint.shadows.filter((s) => !s.inset);
  const inner = paint.shadows.filter((s) => s.inset).reverse(); // the first one lies on top
  const M = Math.ceil(Math.max(8, ...outer.map((s) => s.blur + Math.abs(s.y) + Math.abs(s.x) + Math.max(0, s.spread))));
  let filter = "";
  outer.forEach((s, i) => {
    const src = s.spread
      ? `<feMorphology in="SourceAlpha" operator="${s.spread > 0 ? "dilate" : "erode"}" radius="${Math.abs(s.spread)}" result="m${i}"/>`
      : "";
    filter +=
      src +
      `<feGaussianBlur in="${s.spread ? `m${i}` : "SourceAlpha"}" stdDeviation="${s.blur / 2}"/>` +
      `<feOffset dx="${s.x}" dy="${s.y}" result="o${i}"/>` +
      `<feFlood flood-color="${svgPaint(s.color).color}" flood-opacity="${svgPaint(s.color).opacity}"/>` +
      `<feComposite operator="in" in2="o${i}" result="s${i}"/>`;
  });
  const merge = outer.map((_, i) => `<feMergeNode in="s${i}"/>`).join("");
  const all = `x="${-M}" y="${-M}" width="${W + 2 * M}" height="${H + T + 2 * M}"`;
  const rims = inner.map((s, i) => {
    const { color, opacity } = svgPaint(s.color);
    // The hole the shadow leaves: the shape, moved, and let out or drawn in.
    const hole = `<path d="${shape}" transform="translate(${s.x} ${s.y})" fill="#000" stroke="${s.spread > 0 ? "#fff" : "#000"}" stroke-width="${Math.abs(s.spread) * 2}" stroke-linejoin="round"/>`;
    return {
      def:
        (s.blur ? `<filter id="b${i}" filterUnits="userSpaceOnUse" ${all}><feGaussianBlur stdDeviation="${s.blur / 2}"/></filter>` : "") +
        `<mask id="i${i}" maskUnits="userSpaceOnUse" ${all}><g${s.blur ? ` filter="url(#b${i})"` : ""}><rect ${all} fill="#fff"/>${hole}</g></mask>`,
      draw: `<rect ${all} fill="${color}" fill-opacity="${opacity}" mask="url(#i${i})"/>`,
    };
  });
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W + 2 * M}" height="${H + T + 2 * M}">` +
    `<defs><filter id="s" filterUnits="userSpaceOnUse" ${all}>` +
    `${filter}<feMerge>${merge}</feMerge><feComposite operator="out" in2="SourceAlpha"/></filter>` +
    `<clipPath id="c"><path d="${shape}"/></clipPath>` +
    rims.map((r) => r.def).join("") +
    (paint.rim
      ? `<linearGradient id="r" x1="0" y1="0" x2="1" y2="1">` +
        paint.rim.map(([c, o], i, all) => svgStop(o, c, (all[i + 1] || all[i - 1] || [c])[0])).join("") +
        `</linearGradient>`
      : "") +
    `</defs>` +
    `<g transform="translate(${M} ${M})">` +
    (outer.length ? `<path d="${shape}" fill="#000" filter="url(#s)"/>` : "") +
    `<g clip-path="url(#c)">${rims.map((r) => r.draw).join("")}</g>` +
    (paint.rim ? `<path d="${popShapePath(W, H, paint.radius, tailX, side, 0.5)}" fill="none" stroke="url(#r)" stroke-width="1"/>` : "") +
    `</g></svg>`;
  apply(skin.__edge, {
    ...base,
    left: `${-paint.bl - M}px`,
    top: `${top - M}px`,
    width: `${W + 2 * M}px`,
    height: `${H + T + 2 * M}px`,
    background: `url("data:image/svg+xml,${encodeURIComponent(svg)}") no-repeat`,
  });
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
  const at = (v) => (max > min ? Math.max(0, Math.min(100, ((Number(v) - min) / (max - min)) * 100)) : 0);
  const pct = at(input.value);
  input.style.setProperty("--fill", `${pct}%`);
  // One that goes both ways is filled from its middle.
  if (!input.dataset.from) return;
  const mid = at(input.dataset.from);
  input.style.setProperty("--fill-a", `${Math.min(mid, pct)}%`);
  input.style.setProperty("--fill-b", `${Math.max(mid, pct)}%`);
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
    if (animate && prev !== undefined) pullPill(pill, x - prev);
    _pillSeen.set(group, x);
  };
  group.__pillActive = active || null;
  place(true);
}
