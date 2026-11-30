/**
 * Liquid glass refraction.
 *
 * Frosted blur alone is not liquid glass. What gives the material its
 * class is that the glass is thick: near its rim, light bends, so the page
 * behind visibly curves into the edge like it would through a lens.
 *
 * liquidGlass(el) makes that real. It draws a displacement map for the
 * element's exact size and corner radius (neutral in the middle, bending
 * outward in a band along the rim, strongest at the edge), wraps it in an
 * SVG filter placed in the element's own tree (the document, or the shadow
 * root it lives in) together with the frost, and makes that filter the
 * element's backdrop-filter. Maps are cached by size and redrawn
 * when the element resizes.
 *
 * Chromium only (backdrop-filter with an SVG reference). Elsewhere, or with
 * reduced transparency, it does nothing and the CSS frosted glass remains.
 */

const NS = "http://www.w3.org/2000/svg";
const maps = new Map(); // "w×h×r×bezel" -> data URL
const live = new WeakMap(); // el -> { dispose }
let seq = 0;

function supported() {
  try {
    if (matchMedia("(prefers-reduced-transparency: reduce)").matches) return false;
    return CSS.supports("backdrop-filter", "url(#a)") || CSS.supports("-webkit-backdrop-filter", "url(#a)");
  } catch {
    return false;
  }
}

/** Signed distance from a point to a rounded rectangle (negative inside). */
function sdf(x, y, w, h, r) {
  const qx = Math.abs(x - w / 2) - (w / 2 - r);
  const qy = Math.abs(y - h / 2) - (h / 2 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * The displacement map: red = horizontal, green = vertical, 128 = none.
 * Inside the rim band each pixel samples the backdrop from further in
 * along the edge normal, by an amount that rises steeply toward the edge
 * (a convex lens profile), so the scene stretches and curves into the rim.
 */
function drawMap(w, h, r, bezel) {
  const key = `${w}x${h}x${r}x${bezel}`;
  if (maps.has(key)) return maps.get(key);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dist = -sdf(px, py, w, h, r); // >= 0 inside
      let dx = 0;
      let dy = 0;
      if (dist >= 0 && dist < bezel) {
        // Outward normal from the distance field's gradient
        const gx = sdf(px + 0.5, py, w, h, r) - sdf(px - 0.5, py, w, h, r);
        const gy = sdf(px, py + 0.5, w, h, r) - sdf(px, py - 0.5, w, h, r);
        const len = Math.hypot(gx, gy) || 1;
        const t = 1 - dist / bezel; // 1 at the edge, 0 at the inner bezel line
        const m = 1 - Math.sqrt(1 - t * t); // circular lens profile: flat inside, steep at the rim
        // Sample from further IN along the normal: Chromium only hands the
        // filter the backdrop inside the element, so looking outward would
        // pull in transparency and leave a pale halo at the rim.
        dx = -(gx / len) * m;
        dy = -(gy / len) * m;
      }
      const i = (y * w + x) * 4;
      d[i] = Math.round(128 + dx * 127);
      d[i + 1] = Math.round(128 + dy * 127);
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL("image/png");
  if (maps.size > 48) maps.delete(maps.keys().next().value);
  maps.set(key, url);
  return url;
}

function holderFor(root) {
  const host = root instanceof ShadowRoot ? root : document.body || document.documentElement;
  let svg = host.querySelector?.(":scope > svg.ss-glass-defs");
  if (!svg) {
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "ss-glass-defs");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    svg.appendChild(document.createElementNS(NS, "defs"));
    host.appendChild(svg);
  }
  return svg.firstChild;
}

/** A surface's frost, from its CSS: --lg-blur (px), --lg-sat, --lg-bright. */
function frostOf(el, fallback) {
  const cs = getComputedStyle(el);
  const num = (name, d) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? v : d;
  };
  return { blur: num("--lg-blur", fallback.blur), sat: num("--lg-sat", fallback.sat), bright: num("--lg-bright", fallback.bright) };
}

/**
 * Give `el` liquid glass: frost, refraction at the rim, colour.
 *   bezel     width of the curved rim, px
 *   strength  how far the rim bends the backdrop, px
 *   blur / sat / bright   defaults when the surface's CSS sets none
 *
 * Everything happens inside one SVG filter (blur → bend → saturate →
 * brightness). Chromium ignores most of a CSS blur() that follows an SVG
 * reference in backdrop-filter, which left the glass under-frosted; doing
 * the blur in the filter (with duplicated edges, so no dark halo at the
 * rim) gives the full frost. Re-reads the surface's frost when its class,
 * the editor's tone or the page theme change.
 * Returns a function that removes the effect.
 */
export function liquidGlass(el, { bezel = 16, strength = 28, blur = 20, sat = 1.8, bright = 1 } = {}) {
  if (!el || !supported()) return () => {};
  live.get(el)?.dispose();
  const root = el.getRootNode();
  const defs = holderFor(root);
  const id = `ss-glass-${++seq}`;
  const mk = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const filter = mk("filter", { id, x: "0", y: "0", filterUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
  const soften = mk("feGaussianBlur", { in: "SourceGraphic", edgeMode: "duplicate", result: "frost" });
  const map = mk("feImage", { x: "0", y: "0", preserveAspectRatio: "none", result: "map" });
  const bend = mk("feDisplacementMap", { in: "frost", in2: "map", xChannelSelector: "R", yChannelSelector: "G", scale: String(strength), result: "bent" });
  const colour = mk("feColorMatrix", { in: "bent", type: "saturate", result: "rich" });
  const light = mk("feComponentTransfer", { in: "rich" });
  const fr = mk("feFuncR", { type: "linear" });
  const fg = mk("feFuncG", { type: "linear" });
  const fb = mk("feFuncB", { type: "linear" });
  light.append(fr, fg, fb);
  filter.append(soften, map, bend, colour, light);
  defs.appendChild(filter);

  const applyFrost = () => {
    const f = frostOf(el, { blur, sat, bright });
    soften.setAttribute("stdDeviation", String(f.blur));
    colour.setAttribute("values", String(f.sat));
    for (const fn of [fr, fg, fb]) fn.setAttribute("slope", String(f.bright));
  };

  let last = "";
  const paint = () => {
    const w = Math.round(el.offsetWidth);
    const h = Math.round(el.offsetHeight);
    if (w < 8 || h < 8) return;
    applyFrost();
    const raw = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const r = Math.min(raw, w / 2, h / 2);
    const b = Math.min(bezel, Math.floor(Math.min(w, h) / 2) - 1);
    const sig = `${w}x${h}x${r}x${b}`;
    if (sig === last) return;
    last = sig;
    for (const node of [filter, map]) {
      node.setAttribute("width", String(w));
      node.setAttribute("height", String(h));
    }
    map.setAttribute("href", drawMap(w, h, Math.round(r), b));
    el.style.setProperty("backdrop-filter", `url(#${id})`, "important");
    el.style.setProperty("-webkit-backdrop-filter", `url(#${id})`, "important");
  };
  paint();
  // While a surface is springing to a new size the old map simply
  // stretches; the exact one is drawn once it settles.
  let raf = 0;
  const ro = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => {
        clearTimeout(raf);
        raf = setTimeout(paint, 120);
      })
    : null;
  ro?.observe(el);
  // Tone changes (light/dark) change the frost, not the size.
  const mo = new MutationObserver(() => applyFrost());
  mo.observe(el, { attributes: true, attributeFilter: ["class"] });
  const toneRoot = el.closest?.("#swiftselect-annotate-root");
  if (toneRoot) mo.observe(toneRoot, { attributes: true, attributeFilter: ["data-tone"] });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const dispose = () => {
    ro?.disconnect();
    mo.disconnect();
    clearTimeout(raf);
    filter.remove();
    el.style.removeProperty("backdrop-filter");
    el.style.removeProperty("-webkit-backdrop-filter");
    live.delete(el);
  };
  live.set(el, { dispose });
  return dispose;
}

/** Apply liquidGlass to every element matching `selector` inside `root`, now and as they appear. */
export function liquidGlassAll(root, selector, options) {
  if (!root || !supported()) return () => {};
  const seen = new WeakSet();
  const scan = () => {
    root.querySelectorAll(selector).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      liquidGlass(el, typeof options === "function" ? options(el) : options);
    });
  };
  scan();
  // New surfaces get glass; removed ones give their filter back.
  const release = (node) => {
    if (!(node instanceof Element)) return;
    for (const el of [node, ...node.querySelectorAll(selector)]) if (live.has(el)) live.get(el).dispose();
  };
  const mo = new MutationObserver((records) => {
    for (const r of records) r.removedNodes.forEach((n) => !n.isConnected && release(n));
    scan();
  });
  mo.observe(root, { childList: true, subtree: true });
  return () => mo.disconnect();
}

/**
 * The product's surfaces and how thick their glass is. Bars are strips of
 * keys (clearer, a narrower rim); panels hold text. The frost after the
 * bend comes from each surface's --lg-frost (CSS), so light and dark and
 * bar and panel keep their own.
 */
export const GLASS_BAR = { bezel: 14, strength: 26, blur: 20, sat: 1.85, bright: 1.03 };
export const GLASS_PANEL = { bezel: 18, strength: 30, blur: 30, sat: 1.8, bright: 1.02 };

export const INPAGE_BARS = ".qs-glass-surface, .qs-status, .qs-annotate-toolbar, .qs-crop-controls";
export const EDITOR_BARS = ".qs-annotate-toolbar, .qs-crop-controls, .qs-wing, .qs-stage-info, .qs-zoom";
export const EDITOR_PANELS = ".qs-wing-drawer, .qs-add-popover, .qs-gp-modal, .qs-empty-card";
export const PAGE_BARS = ".topbar.glass, .toast, .bulk-bar, .lightbox-bar, .dock";
export const PAGE_PANELS = ".sidebar.glass, .actions.glass, .recent.glass, .modal";
