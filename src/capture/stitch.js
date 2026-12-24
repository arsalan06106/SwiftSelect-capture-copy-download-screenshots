/**
 * Stitching: the arithmetic and the drawing behind every multi-part capture.
 *
 * Two places take the parts (the page itself for up to a dozen screens, the
 * offscreen document for longer pages) and both put them together here, so
 * a page looks the same whichever way it was captured.
 */
import { computeGridPoints } from "../shared.js";

/** Chromium's canvas limits: past these a canvas comes back empty. */
export const MAX_SIDE = 32767;
export const MAX_AREA = 268435456;

/** Parts overlap by this many CSS pixels, so rounding never leaves a seam. */
export const OVERLAP = 2;

/** The largest scale (at most 1) at which a width × height canvas is allowed. */
export function fitScale(width, height) {
  const side = Math.min(1, MAX_SIDE / width, MAX_SIDE / height);
  return Math.min(side, Math.sqrt(MAX_AREA / (width * height)));
}

/**
 * Plan a capture from what the page measured (see unrollPage in unroll.js).
 *   xs, ys         where each part starts, in CSS pixels
 *   width, height  the finished image in device pixels, before scaling
 *   scale          1, or less when the image would pass the canvas limits
 *   crop           device-pixel rectangle to keep, or null for all of it
 *   origin         where the content starts on the unrolled page: not at its
 *                  corner when one panel is captured. Parts are measured
 *                  from here.
 */
export function planCapture(meta) {
  const { innerWidth: vw, innerHeight: vh, contentWidth, contentHeight, crop } = meta;
  const dpr = meta.dpr || 1;
  const wide = contentWidth > vw + 5;
  const oneRow = meta.mode === "horizontal" || (crop && crop.height <= vh);
  const oneCol = !wide || (crop && crop.width <= vw);
  const ys = oneRow ? [0] : computeGridPoints(contentHeight, vh - (meta.reserveBottom || 0), OVERLAP);
  const xs = oneCol ? [0] : computeGridPoints(contentWidth, vw, OVERLAP);
  const width = Math.max(1, Math.ceil((oneCol && !wide ? meta.clientWidth || vw : contentWidth) * dpr));
  const height = Math.max(1, Math.ceil((meta.mode === "horizontal" ? vh : contentHeight) * dpr));
  return {
    xs,
    ys,
    dpr,
    width,
    height,
    total: xs.length * ys.length,
    scale: fitScale(width, height),
    background: meta.background || "#ffffff",
    origin: meta.origin || { x: 0, y: 0 },
    crop: crop
      ? {
          x: Math.max(0, Math.round(crop.x * dpr)),
          y: Math.max(0, Math.round(crop.y * dpr)),
          width: Math.max(1, Math.round(crop.width * dpr)),
          height: Math.max(1, Math.round(crop.height * dpr)),
        }
      : null,
  };
}

/** Where part `index` lands: { x, y, width, height } in device pixels. */
export function partRect(plan, index) {
  const { xs, ys, dpr } = plan;
  const xi = index % xs.length;
  const yi = Math.floor(index / xs.length);
  const x = Math.round(xs[xi] * dpr);
  const y = Math.round(ys[yi] * dpr);
  const right = xi < xs.length - 1 ? Math.round(xs[xi + 1] * dpr) : plan.width;
  const bottom = yi < ys.length - 1 ? Math.round(ys[yi + 1] * dpr) : plan.height;
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/** Copy a rectangle of `source` onto a canvas of its own. */
export function cropToCanvas(source, { x, y, width, height }, background = "#ffffff") {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * A canvas that takes the parts one by one. Each part is drawn as it
 * arrives and its bitmap released, so a long page never holds more than one
 * full-size frame in memory next to the result.
 */
export function createStitcher(plan) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(plan.width * plan.scale));
  canvas.height = Math.max(1, Math.floor(plan.height * plan.scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = plan.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (plan.scale < 1) {
    ctx.imageSmoothingQuality = "high";
    ctx.scale(plan.scale, plan.scale);
  }
  return {
    add(index, frame) {
      const r = partRect(plan, index);
      const w = Math.min(r.width, frame.width);
      const h = Math.min(r.height, frame.height);
      if (w > 0 && h > 0) ctx.drawImage(frame, 0, 0, w, h, r.x, r.y, w, h);
      frame.close?.();
    },
    /** The finished image, cropped to the media when the page is just that. */
    finish() {
      const c = plan.crop;
      if (!c) return canvas;
      const k = plan.scale;
      const x = Math.round(c.x * k);
      const y = Math.round(c.y * k);
      const width = Math.min(canvas.width - x, Math.round(c.width * k));
      const height = Math.min(canvas.height - y, Math.round(c.height * k));
      if (width < 1 || height < 1 || (x === 0 && y === 0 && width === canvas.width && height === canvas.height)) return canvas;
      return cropToCanvas(canvas, { x, y, width, height }, plan.background);
    },
  };
}
