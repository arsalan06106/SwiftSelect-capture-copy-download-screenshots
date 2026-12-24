/**
 * The highlighter finds the line of text under it.
 */
import { clamp } from "./model.js";
import { edgeIn } from "./marks.js";
import { renderStudioCanvas } from "./renderer.js";
import { studio } from "./state.js";

function ensureBaseSampleCanvas() {
  const key = JSON.stringify({
    b: studio.doc.baseImages,
    f: studio.doc.frame,
    t: studio.doc.transform,
    fl: studio.doc.filters,
    bl: studio.doc.blankSize,
  });
  if (studio.fitKey === key && studio.fitCanvas) return studio.fitCanvas;
  if (!studio.fitCanvas) studio.fitCanvas = document.createElement("canvas");
  const baseOnlyDoc = { ...studio.doc, layers: [], selectedLayerId: null };
  renderStudioCanvas(studio.fitCanvas, baseOnlyDoc, studio.assets, { showSelection: false });
  studio.fitCtx = studio.fitCanvas.getContext("2d", { willReadFrequently: true });
  studio.fitKey = key;
  return studio.fitCanvas;
}

/**
 * The hard edge of the picture nearest to a point, along one axis ("x" or
 * "y"), within `reach` pixels: the coordinate, or the one it was given.
 */
export function edgeNear(x, y, axis, reach) {
  const v = axis === "x" ? x : y;
  try {
    const c = ensureBaseSampleCanvas();
    const n = Math.max(2, Math.ceil(reach));
    const most = axis === "x" ? c.width : c.height;
    const a = Math.max(0, v - n - 1);
    const size = Math.min(most, v + n + 1) - a;
    if (size < 2) return v;
    const [sx, sy, w, h] = axis === "x" ? [a, clamp(y, 0, c.height - 1), size, 1] : [clamp(x, 0, c.width - 1), a, 1, size];
    const edge = edgeIn(studio.fitCtx.getImageData(sx, sy, w, h).data, v - a, n);
    return edge === null ? v : a + edge;
  } catch {
    return v;
  }
}

export function fitTextLine(x, y) {
  try {
    const sample = ensureBaseSampleCanvas();
    if (!sample || !studio.fitCtx) return null;
    const iw = sample.width;
    const ih = sample.height;
    const reach = Math.round(Math.max(90, Math.min(220, iw / 12)));
    const bw = Math.min(iw, reach * 2);
    const bx = Math.round(Math.max(0, Math.min(iw - bw, x - bw / 2)));
    const by = Math.round(Math.max(0, y - reach));
    const bh = Math.min(ih - by, Math.round(y + reach) - by);
    if (bw < 8 || bh < 8) return null;
    const data = studio.fitCtx.getImageData(bx, by, bw, bh).data;

    const luma = new Uint8Array(bw * bh);
    const hist = new Uint32Array(32);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const l = (data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19) >> 8;
      luma[j] = l;
      hist[l >> 3]++;
    }
    let mode = 0;
    for (let i = 1; i < 32; i++) if (hist[i] > hist[mode]) mode = i;
    const bg = mode * 8 + 4;

    const ink = new Uint8Array(bh);
    const need = Math.max(2, Math.round(bw * 0.012));
    for (let r = 0; r < bh; r++) {
      let n = 0;
      for (let c = 0, o = r * bw; c < bw; c++) if (Math.abs(luma[o + c] - bg) > 42) n++;
      ink[r] = n >= need ? 1 : 0;
    }

    let row = Math.round(y - by);
    if (!ink[row]) {
      let found = -1;
      for (let d = 1; d <= 10 && found < 0; d++) {
        if (ink[row - d]) found = row - d;
        else if (ink[row + d]) found = row + d;
      }
      if (found < 0) return null;
      row = found;
    }
    const GAP = 2;
    let top = row;
    for (let r = row - 1, gap = 0; r >= 0; r--) {
      if (ink[r]) {
        top = r;
        gap = 0;
      } else if (++gap > GAP) break;
    }
    let bottom = row;
    for (let r = row + 1, gap = 0; r < bh; r++) {
      if (ink[r]) {
        bottom = r;
        gap = 0;
      } else if (++gap > GAP) break;
    }
    const h = bottom - top + 1;
    if (h < 6 || top <= 1 || bottom >= bh - 2 || h > reach * 1.2) return null;
    return { cy: by + (top + bottom) / 2, h };
  } catch {
    return null;
  }
}

export function fitWidth(h) {
  return Math.round(Math.max(10, Math.min(200, h * 1.34 + 4)));
}

export function sampleHighlighterBlend(x, y) {
  try {
    ensureBaseSampleCanvas();
    if (!studio.fitCtx) return "multiply";
    const sx = clamp(Math.round(x), 0, Math.max(0, studio.fitCanvas.width - 1));
    const sy = clamp(Math.round(y), 0, Math.max(0, studio.fitCanvas.height - 1));
    const px = studio.fitCtx.getImageData(sx, sy, 1, 1).data;
    return (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255 < 0.35 ? "screen" : "multiply";
  } catch {
    return "multiply";
  }
}
