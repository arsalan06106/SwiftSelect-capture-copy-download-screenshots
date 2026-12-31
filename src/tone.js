/**
 * Is what lies here dark or light? Read from what can be seen: the colours of
 * the page at many points of the window, weighed by where they are. A dark
 * sidebar, head or picture is a part of a light page and stays one. What a
 * page says of itself is a hint and no more, and only where it speaks of the
 * whole page: "sidebar-dark" does not.
 */

const colours = new Map();
let pen = null;
/** A CSS colour as { r, g, b, a }, or null for none: also oklch(), lab() and color(). */
export function colourOf(css) {
  if (!css || css === "transparent") return null;
  if (colours.has(css)) return colours.get(css);
  let it = null;
  const plain = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+)(%?))?\s*\)$/.exec(css);
  if (plain) it = { r: +plain[1], g: +plain[2], b: +plain[3], a: plain[4] === undefined ? 1 : +plain[4] / (plain[5] ? 100 : 1) };
  else if (typeof OffscreenCanvas === "function") {
    // Drawn, it is read whatever it is written in.
    pen ||= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = "rgba(0, 0, 0, 0)";
    pen.fillStyle = css;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    it = { r, g, b, a: a / 255 };
  }
  if (colours.size > 400) colours.clear();
  colours.set(css, it);
  return it;
}
export const alphaOf = (css) => colourOf(css)?.a || 0;
export const luma = ({ r, g, b }) => 0.299 * r + 0.587 * g + 0.114 * b;
export const DARK = 128;

/** `top` laid over `under`. */
export function over(top, under) {
  const a = top.a + under.a * (1 - top.a);
  if (!a) return { r: 0, g: 0, b: 0, a: 0 };
  const of = (k) => (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a;
  return { r: of("r"), g: of("g"), b: of("b"), a };
}

/** The colours of a gradient, evenly mixed. */
function gradientOf(image) {
  if (!/gradient\(/.test(image)) return null;
  const all = (image.match(/(?:rgba?|oklch|oklab|lab|lch|color|hsla?)\([^()]*\)/g) || []).map(colourOf).filter(Boolean);
  if (!all.length) return null;
  const mean = (k) => all.reduce((sum, c) => sum + c[k], 0) / all.length;
  return { r: mean("r"), g: mean("g"), b: mean("b"), a: mean("a") };
}

/** Is it one of ours? getAttribute, not .id: a form's field named "id" hides that. */
export function isOurs(el) {
  if (el.dataset?.qsRole || String(el.getAttribute("id") || "").startsWith("qs-")) return true;
  return !!el.closest('#swiftselect-annotate-root, [id^="qs-"], [data-qs-role], .qs-annotate-root');
}

/**
 * What an image, a video or a canvas shows at a point, or null. One pixel is
 * copied to a canvas of our own: asking the page's for its context could
 * claim it before the page does.
 */
function pixelOf(el, x, y) {
  const w = el.naturalWidth || el.videoWidth || (el.localName === "canvas" ? el.width : 0);
  const h = el.naturalHeight || el.videoHeight || (el.localName === "canvas" ? el.height : 0);
  if (!w || !h || el.complete === false || (el.readyState !== undefined && el.readyState < 2)) return null;
  try {
    const canvas = new OffscreenCanvas(1, 1).getContext("2d");
    const r = el.getBoundingClientRect();
    const at = (v, size, all) => Math.max(0, Math.min(all - 1, Math.round((v * all) / size)));
    canvas.drawImage(el, at(x - r.left, r.width, w), at(y - r.top, r.height, h), 1, 1, 0, 0, 1, 1);
    const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
    return alpha > 2 ? { r: red, g: green, b: blue, a: alpha / 255 } : null;
  } catch {
    return null; // another site's picture: Chrome does not let us look
  }
}

/** What the browser paints under a page that paints nothing itself. */
export function paper() {
  const scheme = getComputedStyle(document.documentElement).colorScheme;
  const dark = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia("(prefers-color-scheme: dark)").matches);
  return dark ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
}

/** The colour that is seen at a point of the window. `media`: with what pictures and films show. */
export function groundAt(x, y, { media = true } = {}) {
  let seen = { r: 0, g: 0, b: 0, a: 0 };
  let film = false;
  for (const el of document.elementsFromPoint(x, y)) {
    if (isOurs(el)) continue;
    const css = getComputedStyle(el);
    if (Number(css.opacity) < 0.1) continue; // a veil that is not shown now
    const shows = media && /^(?:img|video|canvas)$/.test(el.localName);
    film ||= shows && el.localName === "video";
    const mine = [shows && pixelOf(el, x, y), gradientOf(css.backgroundImage), colourOf(css.backgroundColor)];
    for (const c of mine) if (c?.a) seen = over(seen, { ...c, a: c.a * Number(css.opacity) });
    if (seen.a > 0.95) return seen;
  }
  // A film that may not be looked into is dark more often than not.
  return over(seen, film ? { r: 20, g: 20, b: 22, a: 1 } : paper());
}

const WORDS = { dark: /^(?:dark|night|black|dim|(?:theme|mode|scheme|color-scheme)[-_:]?dark|dark[-_]?(?:theme|mode|scheme))$/i, light: /^(?:light|day|white|(?:theme|mode|scheme|color-scheme)[-_:]?light|light[-_]?(?:theme|mode|scheme))$/i };
const SAYS = ["data-theme", "data-mode", "data-color-mode", "data-color-scheme", "data-bs-theme", "data-mui-color-scheme", "theme"];
/** What these words say of the whole page: 1 dark, -1 light, 0 nothing or both. */
export function claimOf(words) {
  const has = (which) => words.some((w) => WORDS[which].test(w));
  return Number(has("dark")) - Number(has("light"));
}
function claim() {
  const words = [];
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    words.push(...String(el.getAttribute("class") || "").split(/\s+/), ...SAYS.map((name) => el.getAttribute(name) || ""));
  }
  return claimOf(words.filter(Boolean));
}

/**
 * Dark or not, from points { dark, weight }, what the page claims, and what it
 * was a moment ago: near the middle it stays as it is and does not flicker.
 */
export function judge(points, says = 0, was = null) {
  const all = points.reduce((sum, p) => sum + p.weight, 0);
  const dark = all ? points.reduce((sum, p) => sum + (p.dark ? p.weight : 0), 0) / all : 0.5;
  return dark + says * 0.15 + (was === null ? 0 : was ? 0.07 : -0.07) > 0.5;
}
/** The middle of a page is what it is about; its edges are menus and heads. */
export const weightAt = (fx, fy) => (fx > 0.24 && fx < 0.8 ? 3 : 1) * (fy > 0.14 ? 1.5 : 0.7);
const COLUMNS = [0.04, 0.13, 0.27, 0.4, 0.52, 0.64, 0.76, 0.88, 0.96];
const ROWS = [0.05, 0.2, 0.38, 0.56, 0.74, 0.92];

let last = { at: -1e9, dark: null };
const FRESH = 180; // a page is asked again and again while it scrolls
/** The tone of the page as a whole. `shot(fx, fy)`: the colour a photograph of it shows there, if there is one. */
export function isPageDark(shot = null) {
  const now = performance.now();
  if (now - last.at < FRESH && last.dark !== null) return last.dark;
  const points = [];
  for (const fx of COLUMNS) {
    for (const fy of ROWS) {
      const c = shot?.(fx, fy) || groundAt(fx * (innerWidth - 1), fy * (innerHeight - 1));
      points.push({ dark: luma(c) < DARK, weight: weightAt(fx, fy) });
    }
  }
  last = { at: now, dark: judge(points, claim(), last.dark) };
  return last.dark;
}
/** The tone under a place on the page. */
export function isAreaDark(rect, shot = null) {
  let sum = 0;
  let n = 0;
  for (const kx of [0.15, 0.4, 0.6, 0.85]) {
    for (const ky of [0.2, 0.5, 0.8]) {
      const x = Math.max(0, Math.min(innerWidth - 1, rect.left + rect.width * kx));
      const y = Math.max(0, Math.min(innerHeight - 1, rect.top + rect.height * ky));
      sum += luma(shot?.(x / innerWidth, y / innerHeight) || groundAt(x, y));
      n++;
    }
  }
  return sum / n < DARK;
}
