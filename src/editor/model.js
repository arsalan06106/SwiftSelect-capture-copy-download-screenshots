/**
 * SwiftSelect Annotate Studio — Pure Editor State, Presets, Geometry & History.
 *
 * Zero DOM dependencies so every layout calculation, filter formula, template
 * preset, layer stack operation, hit-test, and undo/redo transition can be
 * verified deterministically via `node:test`.
 */

import { cutWords } from "../words.js";

import { arrowCurve, arrowPoints, bendTo } from "./marks.js";

export const BACKGROUNDS = [
  { id: "solid-white", name: "Pure White", kind: "solid", color: "#ffffff", preview: "#ffffff" },
  { id: "transparent", name: "Transparent", kind: "transparent", preview: "transparent" },
  { id: "solid-mist", name: "Soft Mist", kind: "solid", color: "#f1f5f9", preview: "#f1f5f9" },
  { id: "solid-carbon", name: "Dark Carbon", kind: "solid", color: "#121318", preview: "#121318" },
  { id: "grad-lavender", name: "Lavender Sky", kind: "linear", angle: 135, stops: ["#e0c3fc", "#8ec5fc"], preview: "linear-gradient(135deg, #e0c3fc, #8ec5fc)" },
  { id: "grad-peach", name: "Warm Peach", kind: "linear", angle: 135, stops: ["#ffecd2", "#fcb69f"], preview: "linear-gradient(135deg, #ffecd2, #fcb69f)" },
  { id: "grad-breeze", name: "Cool Breeze", kind: "linear", angle: 135, stops: ["#a1c4fd", "#c2e9fb"], preview: "linear-gradient(135deg, #a1c4fd, #c2e9fb)" },
  { id: "grad-sunset", name: "Sunset Glow", kind: "linear", angle: 135, stops: ["#fa709a", "#fee140"], preview: "linear-gradient(135deg, #fa709a, #fee140)" },
  { id: "grad-plum", name: "Deep Plum", kind: "linear", angle: 135, stops: ["#667eea", "#764ba2"], preview: "linear-gradient(135deg, #667eea, #764ba2)" },
  { id: "grad-obsidian", name: "Obsidian Indigo", kind: "linear", angle: 140, stops: ["#0f172a", "#1e1b4b", "#312e81"], preview: "linear-gradient(140deg, #0f172a, #1e1b4b, #312e81)" },
  { id: "grad-ocean", name: "Ocean Dusk", kind: "linear", angle: 135, stops: ["#0f2027", "#203a43", "#2c5364"], preview: "linear-gradient(135deg, #0f2027, #203a43, #2c5364)" },
  { id: "grad-sand", name: "Studio Sand", kind: "linear", angle: 135, stops: ["#e6e9f0", "#eef1f5"], preview: "linear-gradient(135deg, #e6e9f0, #eef1f5)" },
];

export const WINDOW_FRAMES = [
  { id: "none", label: "None" },
  { id: "macos-light", label: "Light" },
  { id: "macos-dark", label: "Dark" },
  { id: "browser", label: "Browser" },
  { id: "glass", label: "Glass" },
];

export const ASPECT_RATIOS = [
  { id: "auto", label: "Auto", ratio: null },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "16:10", label: "16:10", ratio: 16 / 10 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

export const STITCH_LAYOUTS = [
  { id: "side-by-side", label: "Side by Side" },
  { id: "stacked", label: "Stacked" },
  { id: "grid", label: "Grid" },
];

/** Screenshot adjustments: tone only, never a "look". */
export const DEFAULT_FILTERS = Object.freeze({
  preset: "original",
  brightness: 100, // 50..150
  contrast: 100, // 50..150
  saturation: 100, // 0..200
  grayscale: 0, // 0..100
  night: 0, // 1 turns light into dark and keeps the colours
});

export const FILTER_PRESETS = [
  { id: "original", name: "Original", values: { ...DEFAULT_FILTERS } },
  { id: "crisp", name: "Crisp", values: { brightness: 103, contrast: 114, saturation: 104 } },
  { id: "vivid", name: "Vivid", values: { brightness: 103, contrast: 110, saturation: 130 } },
  { id: "punch", name: "Punchy", values: { brightness: 100, contrast: 132, saturation: 110 } },
  { id: "noir", name: "Mono", values: { brightness: 100, contrast: 118, saturation: 0, grayscale: 100 } },
  { id: "night", name: "Night", values: { night: 1 } },
];

/** The frame a screenshot gets the moment it is designed: 5 % padding,
 * 10 % corners, full shadow. Used for the default frame and whenever a
 * raw capture first gets a backdrop or a window. */
export const DESIGN_DEFAULTS = Object.freeze({ padding: 5, radius: 4, shadow: 100 });

export const DEFAULT_FRAME = Object.freeze({
  bgId: "solid-white",
  customColor: "#3b82f6",
  customColor2: "#8b5cf6",
  customMode: "preset", // preset | solid | linear
  customAngle: 135,
  aspectRatio: "auto",
  padding: DESIGN_DEFAULTS.padding, // percent of base dim (0..24)
  radius: DESIGN_DEFAULTS.radius, // percent of base dim (0..14)
  shadow: DESIGN_DEFAULTS.shadow, // 0..100
  border: 1, // 0..3
  windowStyle: "none", // none | macos-light | macos-dark | browser | glass
  windowTitle: "", // the window bar shows the captured page's host (see hostOf)
  stitchLayout: "side-by-side", // side-by-side | stacked | grid
  stitchGap: 0.4, // percent of base dim (0..6)
  stitchDivider: true,
});

export const RAW_FRAME = Object.freeze({
  ...DEFAULT_FRAME,
  bgId: "transparent",
  padding: 0,
  radius: 0,
  shadow: 0,
  border: 0,
  windowStyle: "none",
});

export const DEFAULT_TRANSFORM = Object.freeze({
  rotation: 0, // 0 | 90 | 180 | 270
  flipH: false,
  flipV: false,
});

/**
 * Starting points for presenting a screenshot. Rules every template keeps:
 *   - it never changes the screenshot's colours (filters are the user's
 *     choice, in the Filters drawer),
 *   - it never stamps text the user did not write, except labels a layout
 *     needs to make sense (Before / After),
 *   - window bars show the captured page's own address, never ours.
 * `minImages` marks layouts that only make sense with several images.
 */
export const TEMPLATES = [
  {
    id: "clean-studio",
    short: "Clean", // tile label in the Design drawer
    name: "Clean",
    subtitle: "White card, soft shadow",
    previewBg: "#ffffff",
    previewCard: "#f8fafc",
    chrome: "none",
    frame: {
      bgId: "solid-white",
      customMode: "preset",
      aspectRatio: "auto",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 35,
      border: 1,
      windowStyle: "none",
    },
    layers: [],
  },
  {
    id: "transparent-float",
    short: "Clear", // tile label in the Design drawer
    name: "Transparent",
    subtitle: "Alpha PNG for slides and docs",
    previewBg: "transparent",
    previewCard: "#ffffff",
    chrome: "none",
    frame: {
      bgId: "transparent",
      customMode: "preset",
      aspectRatio: "auto",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 42,
      border: 1,
      windowStyle: "none",
    },
    layers: [],
  },
  {
    id: "browser-window",
    short: "Browser", // tile label in the Design drawer
    name: "Browser Window",
    subtitle: "Your page in a browser frame",
    previewBg: "linear-gradient(135deg, #e6e9f0, #eef1f5)",
    previewCard: "#ffffff",
    chrome: "browser",
    frame: {
      bgId: "grad-sand",
      customMode: "preset",
      aspectRatio: "auto",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 44,
      border: 1,
      windowStyle: "browser",
    },
    layers: [],
  },
  {
    id: "macos-spotlight",
    short: "Dark", // tile label in the Design drawer
    name: "Dark Window",
    subtitle: "Dark window on a deep backdrop",
    previewBg: "linear-gradient(140deg, #0f172a, #1e1b4b, #312e81)",
    previewCard: "#111827",
    chrome: "macos-dark",
    frame: {
      bgId: "grad-obsidian",
      customMode: "preset",
      aspectRatio: "16:10",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 72,
      border: 1,
      windowStyle: "macos-dark",
    },
    layers: [],
  },
  {
    id: "glass-showcase",
    short: "Glass", // tile label in the Design drawer
    name: "Glass",
    subtitle: "Frosted bezel on a soft gradient",
    previewBg: "linear-gradient(135deg, #e0c3fc, #8ec5fc)",
    previewCard: "rgba(255,255,255,0.68)",
    chrome: "glass",
    frame: {
      bgId: "grad-lavender",
      customMode: "preset",
      aspectRatio: "16:9",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 54,
      border: 1,
      windowStyle: "glass",
    },
    layers: [],
  },
  {
    id: "social-square",
    short: "Square", // tile label in the Design drawer
    name: "Social Square",
    subtitle: "1:1 for feeds and posts",
    ownsFormat: true, // picking this look by hand also sets its 1:1 format
    previewBg: "linear-gradient(135deg, #fa709a, #fee140)",
    previewCard: "#ffffff",
    chrome: "macos-light",
    frame: {
      bgId: "grad-sunset",
      customMode: "preset",
      aspectRatio: "1:1",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 56,
      border: 1,
      windowStyle: "macos-light",
    },
    layers: [],
  },
  {
    id: "before-after",
    short: "Compare", // tile label in the Design drawer
    name: "Before / After",
    subtitle: "Two captures side by side, labelled",
    minImages: 2,
    previewBg: "linear-gradient(135deg, #0f2027, #203a43, #2c5364)",
    previewCard: "#1e293b",
    chrome: "none",
    frame: {
      bgId: "grad-ocean",
      customMode: "preset",
      aspectRatio: "auto",
      padding: DESIGN_DEFAULTS.padding,
      radius: DESIGN_DEFAULTS.radius,
      shadow: 60,
      border: 1,
      windowStyle: "none",
      stitchLayout: "side-by-side",
      stitchGap: 1.4,
      stitchDivider: true,
    },
    templateLayers: [
      {
        type: "text",
        name: "Before Tag",
        relX: 0.27,
        relY: 0.045,
        text: "BEFORE",
        color: "#475569",
        font: "sans",
        fontSizeScale: 0.02,
        bold: true,
        italic: false,
        fill: true,
        opacity: 0.95,
      },
      {
        type: "text",
        name: "After Tag",
        relX: 0.73,
        relY: 0.045,
        text: "AFTER",
        color: "#10b981",
        font: "sans",
        fontSizeScale: 0.02,
        bold: true,
        italic: false,
        fill: true,
        opacity: 0.96,
      },
    ],
  },
];

export const TOOL_PALETTE = [
  "#FF3333",
  "#FF9500",
  "#FFCC00",
  "#10B981",
  "#007AFF",
  "#8B5CF6",
  "#FFFFFF",
  "#16171D",
];

export const TEXT_FONTS = {
  sans: "'SS Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
  hand: "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive",
};

let _uidSeq = 1;
export function nextLayerId(prefix = "layer") {
  _uidSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${_uidSeq}`;
}

export function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Create a clean, serializable studio document state.
 * Note: actual HTMLImageElement instances live in a separate runtime Map keyed by
 * `assetId` so snapshots for undo/redo remain lightweight pure JSON objects!
 */
/** "https://www.example.com/a" -> "example.com"; "" when there is no web address. */
export function hostOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

export function createDocument({ title = "Untitled Studio", url = "", rawFrame = false } = {}) {
  return {
    title,
    url,
    baseImages: [], // [{ assetId, name, width, height, crop?: { x, y, width, height } }]
    blankSize: null, // { width, height } when starting from a blank canvas
    frame: { ...(rawFrame ? RAW_FRAME : DEFAULT_FRAME), windowTitle: hostOf(url) },
    filters: { ...DEFAULT_FILTERS },
    transform: { ...DEFAULT_TRANSFORM },
    layers: [], // Ordered bottom-to-top: [{ id, type, name, visible, locked, opacity, blendMode, ... }]
    selectedLayerId: null,
    stepCounter: 1,
  };
}

/**
 * Keep user annotations anchored over the same image pixels when outer frame
 * padding, window chrome, or aspect ratio changes.
 */
export function reanchorLayersForLayout(doc, oldLayout, newLayout) {
  if (!doc || !oldLayout?.contentRect || !newLayout?.contentRect) return;
  const dx = newLayout.contentRect.x - oldLayout.contentRect.x;
  const dy = newLayout.contentRect.y - oldLayout.contentRect.y;
  if (!dx && !dy) return;
  for (const layer of doc.layers || []) {
    if (!layer.fromTemplate) shiftLayer(layer, dx, dy);
  }
}

/** Everything a layer places on the canvas, moved together. */
function shiftLayer(layer, dx, dy) {
  for (const p of layer.points || []) {
    p.x += dx;
    p.y += dy;
  }
  if (typeof layer.x1 === "number") {
    layer.x1 += dx;
    layer.x2 += dx;
    layer.y1 += dy;
    layer.y2 += dy;
  }
  if (typeof layer.x === "number") {
    layer.x += dx;
    layer.y += dy;
  }
  if (layer.from) {
    layer.from.x += dx;
    layer.from.y += dy;
  }
}

export function clampCropRect(rect, maxW, maxH, minSize = 20) {
  if (!rect) return null;
  const wLimit = Math.max(minSize, maxW || minSize);
  const hLimit = Math.max(minSize, maxH || minSize);
  const width = Math.round(clamp(rect.width, minSize, wLimit));
  const height = Math.round(clamp(rect.height, minSize, hLimit));
  const x = Math.round(clamp(rect.x, 0, Math.max(0, wLimit - width)));
  const y = Math.round(clamp(rect.y, 0, Math.max(0, hLimit - height)));
  return { x, y, width, height };
}

/**
 * Build a standard CSS / Canvas2D filter string from a filter settings object.
 */
export function buildFilterString(f = DEFAULT_FILTERS) {
  const parts = [];
  const brightness = clamp(f.brightness ?? 100, 50, 150);
  const contrast = clamp(f.contrast ?? 100, 50, 150);
  const saturation = clamp(f.saturation ?? 100, 0, 200);
  const grayscale = clamp(f.grayscale ?? 0, 0, 100);

  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturation !== 100) parts.push(`saturate(${saturation}%)`);
  if (grayscale > 0) parts.push(`grayscale(${grayscale}%)`);
  if (f.night) parts.push("invert(92%) hue-rotate(180deg)");

  return parts.length ? parts.join(" ") : "none";
}

export function isDefaultFilters(f = DEFAULT_FILTERS) {
  return (
    (f.brightness ?? 100) === 100 &&
    (f.contrast ?? 100) === 100 &&
    (f.saturation ?? 100) === 100 &&
    (f.grayscale ?? 0) === 0 &&
    !f.night
  );
}

/**
 * Brightness and contrast that let a picture use the whole range from black
 * to white, read from RGBA pixels (a small copy is plenty). One in a hundred
 * pixels at either end does not count. Null when it already does.
 */
export function autoTone(data) {
  const bins = new Array(256).fill(0);
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    bins[Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722)]++;
    n++;
  }
  if (!n) return null;
  const edge = (from, step) => {
    let seen = 0;
    let v = from;
    while (v > 0 && v < 255 && (seen += bins[v]) <= n / 100) v += step;
    return (step > 0 ? Math.max(v, 0) : Math.min(v, 255)) / 255;
  };
  const lo = bins[0] > n / 100 ? 0 : edge(1, 1);
  const hi = bins[255] > n / 100 ? 1 : edge(254, -1);
  if (hi - lo < 0.04) return null; // one flat colour
  // v -> (v * b - 0.5) * c + 0.5 takes lo to 0 and hi to 1.
  const k = 1 / (hi - lo);
  const c = clamp(2 * lo * k + 1, 1, 1.5);
  const b = clamp(k / c, 0.7, 1.5);
  const tone = { brightness: Math.round(b * 100), contrast: Math.round(c * 100) };
  return Math.abs(tone.brightness - 100) < 2 && tone.contrast < 103 ? null : tone;
}

/**
 * Effective source dimensions of a base image after crop & 90/270 rotation.
 */
export function effectiveBaseImageSize(img, transform = DEFAULT_TRANSFORM) {
  const rawW = img.crop ? img.crop.width : img.width;
  const rawH = img.crop ? img.crop.height : img.height;
  const rotated = Math.abs(transform.rotation || 0) % 180 === 90;
  return {
    width: Math.max(1, Math.round(rotated ? rawH : rawW)),
    height: Math.max(1, Math.round(rotated ? rawW : rawH)),
  };
}

/**
 * Compute exact layout geometry for the entire output canvas:
 * - Multi-image stitch slots (side-by-side, stacked, grid)
 * - Window chrome header/footer/bezel offsets
 * - Outer padding & target aspect ratio expansion
 */
export function computeCanvasLayout(doc) {
  const frame = doc.frame || DEFAULT_FRAME;
  const transform = doc.transform || DEFAULT_TRANSFORM;
  const images = doc.baseImages || [];

  let innerW = 0;
  let innerH = 0;
  const slots = [];
  const dividers = [];

  if (images.length === 0) {
    innerW = doc.blankSize?.width || 1440;
    innerH = doc.blankSize?.height || 900;
  } else if (images.length === 1) {
    const sz = effectiveBaseImageSize(images[0], transform);
    innerW = sz.width;
    innerH = sz.height;
    slots.push({ index: 0, assetId: images[0].assetId, x: 0, y: 0, width: innerW, height: innerH });
  } else {
    const sizes = images.map((im) => effectiveBaseImageSize(im, transform));
    const layout = frame.stitchLayout || "side-by-side";
    const refDim = Math.min(sizes[0].width, sizes[0].height);
    const gapPx = Math.max(0, Math.round(refDim * ((frame.stitchGap ?? 0.4) / 100)));
    const divPx = frame.stitchDivider ? Math.max(2, Math.round(refDim * 0.003)) : 0;
    const sep = Math.max(gapPx, divPx);

    if (layout === "stacked") {
      const targetW = sizes[0].width;
      let curY = 0;
      sizes.forEach((sz, i) => {
        const scale = targetW / sz.width;
        const h = Math.max(1, Math.round(sz.height * scale));
        slots.push({ index: i, assetId: images[i].assetId, x: 0, y: curY, width: targetW, height: h });
        curY += h;
        if (i < sizes.length - 1) {
          if (frame.stitchDivider && gapPx <= divPx) {
            dividers.push({ x: 0, y: curY, width: targetW, height: sep });
          }
          curY += sep;
        }
      });
      innerW = targetW;
      innerH = curY;
    } else if (layout === "grid") {
      const cols = Math.ceil(Math.sqrt(images.length));
      const rows = Math.ceil(images.length / cols);
      const cellW = sizes[0].width;
      const cellH = sizes[0].height;
      images.forEach((im, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        slots.push({
          index: i,
          assetId: im.assetId,
          x: col * (cellW + sep),
          y: row * (cellH + sep),
          width: cellW,
          height: cellH,
          cover: true,
        });
      });
      innerW = cols * cellW + Math.max(0, cols - 1) * sep;
      innerH = rows * cellH + Math.max(0, rows - 1) * sep;
    } else {
      // Side-by-side (Gradia Web signature stitch!)
      const targetH = sizes[0].height;
      let curX = 0;
      sizes.forEach((sz, i) => {
        const scale = targetH / sz.height;
        const w = Math.max(1, Math.round(sz.width * scale));
        slots.push({ index: i, assetId: images[i].assetId, x: curX, y: 0, width: w, height: targetH });
        curX += w;
        if (i < sizes.length - 1) {
          if (frame.stitchDivider && gapPx <= divPx) {
            dividers.push({ x: curX, y: 0, width: sep, height: targetH });
          }
          curX += sep;
        }
      });
      innerW = curX;
      innerH = targetH;
    }
  }

  const baseDim = Math.max(200, Math.min(innerW, innerH));
  const winStyle = frame.windowStyle || "none";

  let chromeTop = 0;
  const chromeBottom = 0; // no frame style adds a bottom band any more
  let bezel = 0;
  if (winStyle === "macos-light" || winStyle === "macos-dark") {
    chromeTop = Math.max(28, Math.round(baseDim * 0.044));
  } else if (winStyle === "browser") {
    chromeTop = Math.max(36, Math.round(baseDim * 0.056));
  } else if (winStyle === "glass") {
    bezel = Math.max(12, Math.round(baseDim * 0.024));
  }

  const cardW = innerW + bezel * 2;
  const cardH = innerH + chromeTop + chromeBottom + bezel * 2;

  const padPct = clamp(frame.padding ?? 4.5, 0, 24) / 100;
  const padPx = Math.round(baseDim * padPct);
  const radiusPx = Math.round(baseDim * (clamp(frame.radius ?? 4.2, 0, 14) / 100));

  let totalW = cardW + padPx * 2;
  let totalH = cardH + padPx * 2;

  const ratioDef = ASPECT_RATIOS.find((a) => a.id === frame.aspectRatio);
  if (ratioDef && ratioDef.ratio) {
    const target = ratioDef.ratio;
    const current = totalW / totalH;
    if (current < target) {
      totalW = Math.round(totalH * target);
    } else if (current > target) {
      totalH = Math.round(totalW / target);
    }
  }

  // Cap extreme canvas dimensions gently while preserving ratio
  const cardX = Math.round((totalW - cardW) / 2);
  const cardY = Math.round((totalH - cardH) / 2);
  const contentX = cardX + bezel;
  const contentY = cardY + bezel + chromeTop;

  return {
    totalWidth: Math.max(1, totalW),
    totalHeight: Math.max(1, totalH),
    baseDim,
    padPx,
    radiusPx,
    bezel,
    chromeTop,
    chromeBottom,
    cardRect: { x: cardX, y: cardY, width: cardW, height: cardH },
    contentRect: { x: contentX, y: contentY, width: innerW, height: innerH },
    slots: slots.map((s) => ({ ...s, x: s.x + contentX, y: s.y + contentY })),
    dividers: dividers.map((d) => ({ ...d, x: d.x + contentX, y: d.y + contentY })),
  };
}

/**
 * How a base image is put into its slot of w × h: which part of the source,
 * at what size, turned how. The renderer draws by it and words and covers
 * are placed by it, so a cover can never slip off what it hides.
 */
export function placeImage(srcW, srcH, crop, w, h, transform, cover = false) {
  let { x: sx, y: sy, width: sw, height: sh } = crop || { x: 0, y: 0, width: srcW, height: srcH };
  const rot = (((transform?.rotation || 0) % 360) + 360) % 360;
  const side = rot === 90 || rot === 270;
  const dw = side ? h : w;
  const dh = side ? w : h;
  if (cover) {
    const ratio = dw / dh;
    if (sw / sh > ratio) {
      const cw = sh * ratio;
      sx += (sw - cw) / 2;
      sw = cw;
    } else {
      const ch = sw / ratio;
      sy += (sh - ch) / 2;
      sh = ch;
    }
  }
  return { sx, sy, sw, sh, dw, dh, rot, flipH: !!transform?.flipH, flipV: !!transform?.flipV };
}

/** A box of the source picture, on the canvas; cx, cy is the slot's middle. */
export function placeBox(box, p, cx, cy) {
  const turn = (p.rot * Math.PI) / 180;
  const at = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => {
    const u = (((x - p.sx) / p.sw) * p.dw - p.dw / 2) * (p.flipH ? -1 : 1);
    const v = (((y - p.sy) / p.sh) * p.dh - p.dh / 2) * (p.flipV ? -1 : 1);
    return [cx + u * Math.cos(turn) - v * Math.sin(turn), cy + u * Math.sin(turn) + v * Math.cos(turn)];
  });
  const xs = at.map(([x]) => x);
  const ys = at.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * Every captured picture on the canvas that has words:
 *   { holder, text, place, cx, cy }
 * holder is the base image or image layer; its `covers` are the boxes that
 * hide something, in pixels of the picture itself.
 */
export function picturesWithText(doc, texts) {
  const out = [];
  const layout = computeCanvasLayout(doc);
  for (const slot of layout.slots) {
    const holder = doc.baseImages[slot.index];
    const text = texts.get(slot.assetId);
    if (!holder || !text) continue;
    const place = placeImage(holder.width, holder.height, holder.crop, slot.width, slot.height, doc.transform, !!slot.cover);
    out.push({ holder, text, place, cx: slot.x + slot.width / 2, cy: slot.y + slot.height / 2 });
  }
  for (const holder of doc.layers) {
    const text = holder.type === "image" && holder.visible && texts.get(holder.assetId);
    if (!text) continue;
    const b = getLayerBounds(holder);
    const place = { ...placeImage(text.width, text.height, null, b.width, b.height), rot: Number(holder.rotation) || 0 };
    out.push({ holder, text, place, cx: b.x + b.width / 2, cy: b.y + b.height / 2 });
  }
  return out;
}

const share = (w, b) => {
  const x = Math.min(w.x + w.width, b.x + b.width) - Math.max(w.x, b.x);
  const y = Math.min(w.y + w.height, b.y + b.height) - Math.max(w.y, b.y);
  return x > 0 && y > 0 ? (x * y) / (w.width * w.height || 1) : 0;
};

/** Is a word hidden, wholly or partly, by this mark? When in doubt, yes. */
function isUnder(word, layer) {
  if (!layer.visible) return false;
  if (layer.type === "blur") return share(word, getLayerBounds(layer)) > 0.05;
  if (layer.type === "image" || layer.type === "magnify" || (layer.fill && (layer.type === "rect" || layer.type === "ellipse"))) return share(word, getLayerBounds(layer)) > 0.3;
  if (layer.type === "pen" && (layer.lineWidth || 7) > word.height * 0.2) {
    // Scribbled over: the line runs through the middle of the word.
    const reach = (layer.lineWidth || 7) / 2;
    return (layer.points || []).some((p) => p.x > word.x - reach && p.x < word.x + word.width + reach && Math.abs(p.y - word.y - word.height / 2) < word.height * 0.3 + reach);
  }
  return false;
}

/** Does this mark lie over words of a picture, so that they cannot be read? */
export function hiddenBy(doc, texts, layer) {
  if (layer.type !== "pen" && layer.type !== "image") return false;
  const place = doc.layers.indexOf(layer);
  return picturesWithText(doc, texts).some(
    ({ holder, text, place: p, cx, cy }) => holder !== layer && doc.layers.indexOf(holder) < place && text.words.some((w) => isUnder(placeBox(w, p, cx, cy), layer)),
  );
}

/**
 * The words that can still be read in the finished picture, placed on the
 * canvas. What is covered, blurred, painted over or cropped away is gone
 * from them, and so is every link that `keepLink` refuses.
 */
export function wordsOnCanvas(doc, texts, keepLink = () => true) {
  const { totalWidth: width, totalHeight: height } = computeCanvasLayout(doc);
  const words = [];
  let block = 0;
  for (const { holder, text, place, cx, cy } of picturesWithText(doc, texts)) {
    const shown = { x: place.sx, y: place.sy, width: place.sw, height: place.sh };
    const blocks = new Map();
    const above = doc.layers.slice(doc.layers.indexOf(holder) + 1);
    for (const w of cutWords(text.words, shown)) {
      const own = { ...w, x: w.x + shown.x, y: w.y + shown.y };
      if ((holder.covers || []).some((c) => share(own, c) > 0.05)) continue;
      const box = placeBox(own, place, cx, cy);
      if (above.some((layer) => isUnder(box, layer))) continue;
      if (!blocks.has(w.block)) blocks.set(w.block, ++block);
      const { href, ...rest } = w;
      words.push({ ...rest, ...box, block: blocks.get(w.block), ...(href && keepLink(href) && { href }) });
    }
  }
  return { width, height, words };
}

/** Default human-readable name for a new layer. */
export function defaultLayerName(type, existingCount = 0) {
  const labels = {
    image: "Image Layer",
    pen: "Freehand Ink",
    highlighter: "Highlighter",
    arrow: "Arrow",
    rect: "Rectangle",
    ellipse: "Ellipse",
    spotlight: "Spotlight",
    counter: "Step Badge",
    blur: "Redact",
    text: "Text",
    callout: "Callout",
    magnify: "Magnifier",
    measure: "Measure",
  };
  const base = labels[type] || "Layer";
  return existingCount > 0 ? `${base} ${existingCount + 1}` : base;
}

/** Add a layer onto the top of the stack and select it. */
export function addLayer(doc, layerProps) {
  const sameType = doc.layers.filter((l) => l.type === layerProps.type).length;
  const layer = {
    id: layerProps.id || nextLayerId(layerProps.type || "layer"),
    type: layerProps.type || "rect",
    name: layerProps.name || defaultLayerName(layerProps.type, sameType),
    visible: layerProps.visible !== false,
    locked: !!layerProps.locked,
    opacity: clamp(layerProps.opacity ?? 1, 0.05, 1),
    blendMode: layerProps.blendMode || (layerProps.type === "highlighter" ? "multiply" : "source-over"),
    rotation: Number(layerProps.rotation) || 0,
    ...layerProps,
  };
  doc.layers.push(layer);
  doc.selectedLayerId = layer.id;
  if (layer.type === "counter") {
    doc.stepCounter = Math.max(doc.stepCounter + 1, (layer.number || 1) + 1);
  }
  return layer;
}

export function findLayer(doc, id) {
  return doc.layers.find((l) => l.id === id) || null;
}

export function findLayerIndex(doc, id) {
  return doc.layers.findIndex((l) => l.id === id);
}

export function removeLayer(doc, id) {
  const idx = findLayerIndex(doc, id);
  if (idx === -1) return false;
  doc.layers.splice(idx, 1);
  if (doc.selectedLayerId === id) {
    doc.selectedLayerId = doc.layers[Math.min(idx, doc.layers.length - 1)]?.id || null;
  }
  return true;
}

export function toggleLayerVisibility(doc, id) {
  const layer = findLayer(doc, id);
  if (!layer) return false;
  layer.visible = !layer.visible;
  if (!layer.visible && doc.selectedLayerId === id) {
    doc.selectedLayerId = null;
  }
  return true;
}

export function toggleLayerLock(doc, id) {
  const layer = findLayer(doc, id);
  if (!layer) return false;
  layer.locked = !layer.locked;
  return true;
}

/**
 * Move a layer in z-order.
 * Remember `doc.layers` is bottom-to-top (index 0 = bottom, length-1 = top).
 * direction: 'up' (+1) | 'down' (-1) | 'front' | 'back'
 */
export function reorderLayer(doc, id, direction) {
  const idx = findLayerIndex(doc, id);
  if (idx === -1) return false;
  const len = doc.layers.length;
  let target = idx;
  if (direction === "up") target = Math.min(len - 1, idx + 1);
  else if (direction === "down") target = Math.max(0, idx - 1);
  else if (direction === "front") target = len - 1;
  else if (direction === "back") target = 0;
  else if (typeof direction === "number") target = clamp(direction, 0, len - 1);
  if (target === idx) return false;
  const [item] = doc.layers.splice(idx, 1);
  doc.layers.splice(target, 0, item);
  return true;
}

/**
 * Put a mark against a side or the middle of the picture.
 * `to`: "left" | "center" | "right" | "top" | "middle" | "bottom"
 */
export function alignLayer(doc, id, to) {
  const layer = findLayer(doc, id);
  const box = layer && getLayerBounds(layer);
  if (!box || layer.locked) return false;
  const { contentRect: r } = computeCanvasLayout(doc);
  const dx = { left: r.x - box.x, center: r.x + (r.width - box.width) / 2 - box.x, right: r.x + r.width - box.width - box.x }[to] || 0;
  const dy = { top: r.y - box.y, middle: r.y + (r.height - box.height) / 2 - box.y, bottom: r.y + r.height - box.height - box.y }[to] || 0;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return false;
  moveLayerBy(layer, dx, dy);
  return true;
}

export function duplicateLayer(doc, id, offset = 24) {
  const layer = findLayer(doc, id);
  if (!layer) return null;
  const copy = deepClone(layer);
  copy.id = nextLayerId(copy.type);
  copy.name = `${copy.name} Copy`;
  copy.locked = false;
  moveLayerBy(copy, offset, offset);
  if (copy.type === "counter") {
    copy.number = doc.stepCounter++;
  }
  const idx = findLayerIndex(doc, id);
  doc.layers.splice(idx + 1, 0, copy);
  doc.selectedLayerId = copy.id;
  return copy;
}

/** `part` "from" moves only the place a magnifier looks at, "lens" only its lens. */
export function moveLayerBy(layer, dx, dy, part = "") {
  if (!layer || layer.locked) return;
  if (part === "from") {
    layer.from.x += dx;
    layer.from.y += dy;
  } else if (part === "lens") {
    layer.x += dx;
    layer.y += dy;
  } else {
    shiftLayer(layer, dx, dy);
  }
}

/**
 * Keep annotations on the same pixels when the screenshot is rotated or
 * flipped. `op` is "cw" | "ccw" | "flipH" | "flipV"; `before` / `after` are
 * computeCanvasLayout() results around the change. Points are mapped
 * through the content rectangle; boxes are rebuilt from their mapped
 * corners (so width and height swap on a quarter turn); point-anchored
 * marks (text, callouts, step badges) move with their anchor; image
 * layers keep their size and turn with the canvas.
 */
export function transformAnnotations(doc, op, before, after) {
  if (!doc || !before?.contentRect || !after?.contentRect) return;
  const a = before.contentRect;
  const b = after.contentRect;
  const W = a.width;
  const H = a.height;
  const map = (x, y) => {
    const u = x - a.x;
    const v = y - a.y;
    let nu = u;
    let nv = v;
    if (op === "cw") [nu, nv] = [H - v, u];
    else if (op === "ccw") [nu, nv] = [v, W - u];
    else if (op === "flipH") nu = W - u;
    else if (op === "flipV") nv = H - v;
    return { x: b.x + nu, y: b.y + nv };
  };
  const turn = op === "cw" ? 90 : op === "ccw" ? -90 : 0;
  for (const layer of doc.layers || []) {
    if (layer.fromTemplate) continue;
    if (Array.isArray(layer.points)) {
      for (const p of layer.points) Object.assign(p, map(p.x, p.y));
    }
    if (typeof layer.x1 === "number") {
      const p1 = map(layer.x1, layer.y1);
      const p2 = map(layer.x2, layer.y2);
      layer.x1 = p1.x;
      layer.y1 = p1.y;
      layer.x2 = p2.x;
      layer.y2 = p2.y;
      if (layer.bend && !turn) layer.bend = -layer.bend; // mirrored
    }
    if (layer.from) {
      const f = layer.from;
      const c1 = map(f.x, f.y);
      const c2 = map(f.x + f.width, f.y + f.height);
      layer.from = { x: Math.min(c1.x, c2.x), y: Math.min(c1.y, c2.y), width: Math.abs(c2.x - c1.x), height: Math.abs(c2.y - c1.y) };
    }
    if (typeof layer.x === "number" && typeof layer.width === "number" && layer.type !== "image") {
      const c1 = map(layer.x, layer.y);
      const c2 = map(layer.x + layer.width, layer.y + layer.height);
      layer.x = Math.min(c1.x, c2.x);
      layer.y = Math.min(c1.y, c2.y);
      layer.width = Math.abs(c2.x - c1.x);
      layer.height = Math.abs(c2.y - c1.y);
    } else if (layer.type === "image" && typeof layer.width === "number") {
      const c = map(layer.x + layer.width / 2, layer.y + layer.height / 2);
      layer.x = c.x - layer.width / 2;
      layer.y = c.y - layer.height / 2;
      if (turn) layer.rotation = (((Number(layer.rotation) || 0) + turn + 540) % 360) - 180;
    } else if (typeof layer.x === "number") {
      Object.assign(layer, map(layer.x, layer.y));
    }
  }
}

const BOXES = new Set(["rect", "ellipse", "blur", "spotlight", "image", "magnify"]);
const isBox = (layer) => BOXES.has(layer.type);
const isLine = (layer) => layer.type === "arrow" || layer.type === "measure";

/**
 * Compute axis-aligned bounding box `{ x, y, width, height }` for any layer
 * in canvas coordinates.
 */
export function getLayerBounds(layer) {
  if (!layer) return null;
  if (isBox(layer)) {
    const x = layer.width < 0 ? layer.x + layer.width : layer.x;
    const y = layer.height < 0 ? layer.y + layer.height : layer.y;
    return { x, y, width: Math.abs(layer.width || 0), height: Math.abs(layer.height || 0) };
  }
  if (isLine(layer)) {
    const pts = arrowPoints(layer);
    const minX = Math.min(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxX = Math.max(...pts.map((p) => p.x));
    const maxY = Math.max(...pts.map((p) => p.y));
    const pad = Math.max(12, (layer.lineWidth || 5) * 2.5);
    return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
  }
  if (layer.type === "pen" || layer.type === "highlighter") {
    const pts = layer.points || [];
    if (!pts.length) return { x: 0, y: 0, width: 0, height: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(8, (layer.lineWidth || 6) * 0.8);
    return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
  }
  if (layer.type === "counter") {
    const r = layer.radius || Math.max(16, (layer.lineWidth || 6) * 3.2);
    return { x: layer.x - r, y: layer.y - r, width: r * 2, height: r * 2 };
  }
  if (layer.type === "text" || layer.type === "callout") {
    const fontSize = layer.fontSize || 28;
    const lines = String(layer.text || "Text").split("\n");
    const longest = Math.max(...lines.map((l) => l.length), 1);
    const w = layer.measuredWidth || Math.max(fontSize * 2, longest * fontSize * 0.62);
    const lineH = fontSize * 1.3;
    const h = layer.measuredHeight || lines.length * lineH;
    const padX = layer.fill || layer.type === "callout" ? fontSize * 0.65 : 8;
    const padY = layer.fill || layer.type === "callout" ? fontSize * 0.35 : 6;
    const bx = layer.align === "center" ? layer.x - w / 2 - padX : layer.x - padX;
    return { x: bx, y: layer.y - padY, width: w + padX * 2, height: h + padY * 2 };
  }
  return null;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Hit-test layers from topmost to bottommost. Skips hidden or locked layers.
 */
export function hitTestLayers(doc, px, py, tolerance = 10) {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const layer = doc.layers[i];
    if (!layer.visible || layer.locked) continue;

    if (isLine(layer)) {
      const pts = arrowPoints(layer);
      const hitDist = Math.max(tolerance, (layer.lineWidth || 6) * 2.2);
      if (pts.some((p, j) => j && distToSegment(px, py, pts[j - 1].x, pts[j - 1].y, p.x, p.y) <= hitDist)) return layer;
      continue;
    }

    if (layer.type === "pen" || layer.type === "highlighter") {
      const pts = layer.points || [];
      const hitDist = Math.max(tolerance, (layer.lineWidth || 6) * 1.4);
      for (let j = 1; j < pts.length; j++) {
        if (distToSegment(px, py, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= hitDist) {
          return layer;
        }
      }
      continue;
    }

    const b = getLayerBounds(layer);
    if (!b) continue;
    if (isIn(b, px, py, tolerance) || (layer.from && isIn(layer.from, px, py, tolerance))) return layer;
  }
  return null;
}

const isIn = (b, px, py, tolerance) =>
  px >= b.x - tolerance && px <= b.x + b.width + tolerance && py >= b.y - tolerance && py <= b.y + b.height + tolerance;

/** Which part of a magnifier is under a point: its lens, or the place it looks at. */
export function partAt(layer, px, py) {
  if (layer?.type !== "magnify") return "";
  return isIn(layer.from, px, py, 0) && !isIn(layer, px, py, 0) ? "from" : "lens";
}

/**
 * Resize handles for a selected layer (8 corners/edges for boxes & images, 2 endpoints for arrows).
 */
export function getResizeHandles(layer) {
  if (!layer || layer.locked || !layer.visible) return [];
  if (isLine(layer)) {
    const ends = [
      { id: "start", x: layer.x1, y: layer.y1, cursor: "grab" },
      { id: "end", x: layer.x2, y: layer.y2, cursor: "grab" },
    ];
    if (layer.type === "arrow") {
      const { mx, my } = arrowCurve(layer);
      ends.push({ id: "bend", x: mx, y: my, cursor: "grab", round: true });
    }
    return ends;
  }
  if (layer.type === "magnify") {
    const f = layer.from;
    const corners = (b, pre) => [
      { id: `${pre}tl`, x: b.x, y: b.y, cursor: "nwse-resize" },
      { id: `${pre}tr`, x: b.x + b.width, y: b.y, cursor: "nesw-resize" },
      { id: `${pre}br`, x: b.x + b.width, y: b.y + b.height, cursor: "nwse-resize" },
      { id: `${pre}bl`, x: b.x, y: b.y + b.height, cursor: "nesw-resize" },
    ];
    return [...corners(layer, ""), { ...corners(f, "from-")[2], round: true }];
  }
  if (isBox(layer)) {
    const b = getLayerBounds(layer);
    if (!b) return [];
    const mx = b.x + b.width / 2;
    const my = b.y + b.height / 2;
    return [
      { id: "tl", x: b.x, y: b.y, cursor: "nwse-resize" },
      { id: "tm", x: mx, y: b.y, cursor: "ns-resize" },
      { id: "tr", x: b.x + b.width, y: b.y, cursor: "nesw-resize" },
      { id: "rm", x: b.x + b.width, y: my, cursor: "ew-resize" },
      { id: "br", x: b.x + b.width, y: b.y + b.height, cursor: "nwse-resize" },
      { id: "bm", x: mx, y: b.y + b.height, cursor: "ns-resize" },
      { id: "bl", x: b.x, y: b.y + b.height, cursor: "nesw-resize" },
      { id: "lm", x: b.x, y: my, cursor: "ew-resize" },
    ];
  }
  if (layer.type === "text" || layer.type === "callout") {
    const b = getLayerBounds(layer);
    if (!b) return [];
    return [
      { id: "tl", x: b.x, y: b.y, cursor: "nwse-resize" },
      { id: "tr", x: b.x + b.width, y: b.y, cursor: "nesw-resize" },
      { id: "br", x: b.x + b.width, y: b.y + b.height, cursor: "nwse-resize" },
      { id: "bl", x: b.x, y: b.y + b.height, cursor: "nesw-resize" },
    ];
  }
  return [];
}

export function hitTestHandle(layer, px, py, radius = 12) {
  const handles = getResizeHandles(layer);
  for (const h of handles) {
    if (Math.hypot(px - h.x, py - h.y) <= radius) return h;
  }
  return null;
}

export function applyHandleDrag(layer, startSnap, handleId, px, py, dx, dy, shiftKey = false) {
  if (!layer || !startSnap || layer.locked) return;
  if (isLine(layer)) {
    if (handleId === "bend") {
      layer.bend = bendTo(layer, px, py);
    } else if (handleId === "start") {
      if (shiftKey) {
        const ang = Math.round(Math.atan2(py - layer.y2, px - layer.x2) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.max(10, Math.hypot(px - layer.x2, py - layer.y2));
        layer.x1 = Math.round(layer.x2 + Math.cos(ang) * len);
        layer.y1 = Math.round(layer.y2 + Math.sin(ang) * len);
      } else {
        layer.x1 = px;
        layer.y1 = py;
      }
    } else if (handleId === "end") {
      if (shiftKey) {
        const ang = Math.round(Math.atan2(py - layer.y1, px - layer.x1) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.max(10, Math.hypot(px - layer.x1, py - layer.y1));
        layer.x2 = Math.round(layer.x1 + Math.cos(ang) * len);
        layer.y2 = Math.round(layer.y1 + Math.sin(ang) * len);
      } else {
        layer.x2 = px;
        layer.y2 = py;
      }
    }
    return;
  }

  if (layer.type === "text" || layer.type === "callout") {
    const origFontSize = startSnap.fontSize || 28;
    const origW = Math.max(36, startSnap.measuredWidth || 120);
    const sign = handleId === "tl" || handleId === "bl" ? -1 : 1;
    const scale = clamp((origW + sign * dx) / origW, 0.3, 5);
    layer.fontSize = Math.round(clamp(origFontSize * scale, 12, 160));
    return;
  }

  if (layer.type === "magnify") {
    const f = startSnap.from;
    if (handleId === "from-br") {
      // Look at more or less of the picture, enlarged as much as before.
      const zoom = startSnap.width / f.width;
      layer.from.width = Math.max(12, f.width + dx);
      layer.from.height = Math.max(12, f.height + dy);
      layer.width = Math.round(layer.from.width * zoom);
      layer.height = Math.round(layer.from.height * zoom);
      return;
    }
    const wide = Math.max(24, startSnap.width + (handleId.includes("l") ? -dx : dx));
    const zoom = clamp(wide / f.width, 1, 8);
    layer.width = Math.round(f.width * zoom);
    layer.height = Math.round(f.height * zoom);
    layer.x = handleId.includes("l") ? startSnap.x + startSnap.width - layer.width : startSnap.x;
    layer.y = handleId.includes("t") ? startSnap.y + startSnap.height - layer.height : startSnap.y;
    return;
  }

  if (isBox(layer)) {
    const sb = getLayerBounds(startSnap);
    if (!sb) return;
    let x1 = sb.x;
    let y1 = sb.y;
    let x2 = sb.x + sb.width;
    let y2 = sb.y + sb.height;
    if (handleId.includes("l")) x1 = Math.min(x2 - 12, sb.x + dx);
    if (handleId.includes("r")) x2 = Math.max(x1 + 12, sb.x + sb.width + dx);
    if (handleId.includes("t")) y1 = Math.min(y2 - 12, sb.y + dy);
    if (handleId.includes("b")) y2 = Math.max(y1 + 12, sb.y + sb.height + dy);
    if (layer.type === "image" && sb.height > 0 && (shiftKey || !handleId.includes("m"))) {
      const ratio = sb.width / sb.height;
      const w = x2 - x1;
      const h = Math.max(12, Math.round(w / ratio));
      if (handleId.includes("t")) y1 = y2 - h;
      else y2 = y1 + h;
    }
    layer.x = x1;
    layer.y = y1;
    layer.width = Math.max(12, x2 - x1);
    layer.height = Math.max(12, y2 - y1);
  }
}

/**
 * Apply a one-click Creative Template cleanly onto a document.
 * Replaces previous template-tagged text layers while keeping user annotations intact.
 *
 * A look restyles; it does not reshape. The canvas format (aspect ratio) is
 * the user's choice in Format, so it is kept, unless the look IS a format
 * (`ownsFormat`, e.g. Social Square) and the user picked that look by hand.
 * Shuffle passes `{ keepFormat: true }`: a random restyle never reshapes.
 */
export function applyTemplateToDoc(doc, templateId, { keepFormat = false } = {}) {
  const tpl = TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return false;
  const beforeLayout = computeCanvasLayout(doc);
  const { aspectRatio, ...style } = tpl.frame || {};
  const format = tpl.ownsFormat && !keepFormat && aspectRatio ? { aspectRatio } : {};
  doc.frame = { ...doc.frame, ...style, ...format, lookId: tpl.id };
  // A window bar names the page that was captured, unless the user typed a title.
  if (!String(doc.frame.windowTitle || "").trim()) doc.frame.windowTitle = hostOf(doc.url);
  const afterLayout = computeCanvasLayout(doc);
  reanchorLayersForLayout(doc, beforeLayout, afterLayout);
  // Remove only layers created by a previous template switch
  doc.layers = doc.layers.filter((l) => !l.fromTemplate);

  if (Array.isArray(tpl.templateLayers) && tpl.templateLayers.length) {
    const layout = computeCanvasLayout(doc);
    for (const spec of tpl.templateLayers) {
      const fontSize = Math.max(16, Math.round(layout.totalHeight * (spec.fontSizeScale || 0.024)));
      addLayer(doc, {
        type: spec.type,
        name: spec.name,
        fromTemplate: true,
        x: Math.round(layout.totalWidth * spec.relX),
        y: Math.round(layout.totalHeight * spec.relY),
        text: spec.text,
        color: spec.color,
        font: spec.font || "sans",
        fontSize,
        bold: spec.bold !== false,
        italic: !!spec.italic,
        fill: !!spec.fill,
        align: "center",
        opacity: spec.opacity ?? 1,
      });
    }
    doc.selectedLayerId = null;
  }
  return true;
}

/**
 * Undo/Redo snapshot history manager with coalescing for rapid slider drags.
 */
export function createHistory(initialDoc, maxEntries = 60) {
  let past = [];
  let present = deepClone(initialDoc);
  let future = [];
  let lastKey = "";
  let lastAt = 0;

  return {
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get depth() {
      return past.length;
    },
    reset(doc) {
      past = [];
      present = deepClone(doc);
      future = [];
      lastKey = "";
      lastAt = 0;
    },
    push(doc, coalesceKey = "", now = Date.now()) {
      const next = deepClone(doc);
      if (JSON.stringify(next) === JSON.stringify(present)) return false;
      if (coalesceKey && coalesceKey === lastKey && now - lastAt < 600 && past.length > 0) {
        present = next;
        lastAt = now;
      } else {
        past.push(present);
        if (past.length > maxEntries) past.shift();
        present = next;
        lastKey = coalesceKey;
        lastAt = now;
      }
      future = [];
      return true;
    },
    undo() {
      if (!past.length) return null;
      future.push(present);
      present = past.pop();
      lastKey = "";
      return deepClone(present);
    },
    redo() {
      if (!future.length) return null;
      past.push(present);
      present = future.pop();
      lastKey = "";
      return deepClone(present);
    },
  };
}

/**
 * A two-colour backdrop drawn from an image's own colours ("Match image").
 * `data` is RGBA pixels (a small downscaled copy is plenty). Saturated
 * pixels vote for their hue, weighted by saturation; the strongest hue and
 * the strongest one at least 35° away from it become a soft light-to-deep
 * gradient. A colourless image (text, greys) gets a quiet neutral pair in
 * its own lightness. Returns { c1, c2, angle } as hex colours.
 */
export function backdropFromPixels(data) {
  const bins = new Array(24).fill(0);
  let lum = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    lum += l;
    n++;
    const d = max - min;
    if (d < 0.08 || l < 0.12 || l > 0.92) continue;
    const sat = d / (1 - Math.abs(2 * l - 1));
    if (sat < 0.22) continue;
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    bins[Math.floor(h / 15) % 24] += sat;
  }
  const avgL = n ? lum / n : 0.5;
  const total = bins.reduce((a, v) => a + v, 0);
  const hex = (h, sPct, lPct) => {
    const s = sPct / 100;
    const l = lPct / 100;
    const f = (k) => {
      const kk = (k + h / 30) % 12;
      const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(kk - 3, 9 - kk, 1));
      return Math.round(c * 255).toString(16).padStart(2, "0");
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  if (!n || total < n * 0.02) {
    return avgL > 0.5
      ? { c1: "#f1f3f8", c2: "#d9dee9", angle: 135 }
      : { c1: "#2a2f3d", c2: "#11141c", angle: 135 };
  }
  let first = 0;
  bins.forEach((v, i) => {
    if (v > bins[first]) first = i;
  });
  let second = -1;
  bins.forEach((v, i) => {
    const gap = Math.min(Math.abs(i - first), 24 - Math.abs(i - first));
    if (gap >= 3 && v > total * 0.08 && (second < 0 || v > bins[second])) second = i;
  });
  const h1 = first * 15 + 7.5;
  const h2 = second >= 0 ? second * 15 + 7.5 : (h1 + 40) % 360;
  return avgL > 0.55
    ? { c1: hex(h1, 72, 84), c2: hex(h2, 62, 68), angle: 135 }
    : { c1: hex(h1, 58, 46), c2: hex(h2, 55, 24), angle: 135 };
}
