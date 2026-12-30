/**
 * SwiftSelect Annotate Studio — Pure Canvas 2D Compositor.
 *
 * Renders the full non-destructive scene:
 *   1. Canvas backdrop (transparent, solid, linear gradient, multi-orb mesh, custom)
 *   2. Multi-pass studio drop shadow & device/window chrome (macOS Light/Dark, Browser, Frosted Glass, Polaroid)
 *   3. Base screenshot(s) (with stitch layout, rotation/flip, non-destructive tone filter)
 *   4. Spotlight focus masks (dimming everything outside highlighted regions)
 *   5. Ordered annotation & overlay image layers (with opacity, blend modes, per-layer filters, corner radius)
 *   6. Interactive selection handles & crop reticle (only in live preview mode, never in export)
 */

import {
  BACKGROUNDS,
  DEFAULT_FILTERS,
  TEXT_FONTS,
  buildFilterString,
  computeCanvasLayout,
  getLayerBounds,
  getResizeHandles,
  placeImage,
} from "./model.js";
import { edgesOf, isBare, layerDoc } from "./dress.js";
import { arrowPoints, lengthOf, beamLines, measureText, pixelsAt, trimPoints } from "./marks.js";

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Perceived brightness of a #rrggbb colour, 0 (black) to 1 (white). */
export function luminance(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return 0;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isLightHex(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

function drawLinearGradient(ctx, w, h, angleDeg, stops) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const len = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
  const dx = (Math.cos(rad) * len) / 2;
  const dy = (Math.sin(rad) * len) / 2;
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  stops.forEach((c, idx) => g.addColorStop(stops.length === 1 ? 0 : idx / (stops.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawBackground(ctx, w, h, frame, forceOpaqueWhite = false) {
  const mode = frame.customMode || "preset";
  if (mode === "solid") {
    ctx.fillStyle = frame.customColor || "#ffffff";
    ctx.fillRect(0, 0, w, h);
  } else if (mode === "linear") {
    drawLinearGradient(ctx, w, h, frame.customAngle ?? 135, [frame.customColor || "#3b82f6", frame.customColor2 || "#8b5cf6"]);
  } else {
    const preset = BACKGROUNDS.find((b) => b.id === frame.bgId) || BACKGROUNDS[0];
    if (preset.kind === "transparent") {
      if (forceOpaqueWhite) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
      }
    } else if (preset.kind === "solid") {
      ctx.fillStyle = preset.color;
      ctx.fillRect(0, 0, w, h);
    } else if (preset.kind === "linear") {
      drawLinearGradient(ctx, w, h, preset.angle ?? 135, preset.stops);
    } else if (preset.kind === "mesh") {
      ctx.fillStyle = preset.base || "#0b1120";
      ctx.fillRect(0, 0, w, h);
      for (const [color, rx, ry, rr] of preset.orbs || []) {
        const ox = w * rx;
        const oy = h * ry;
        const radius = Math.max(w, h) * rr;
        const rg = ctx.createRadialGradient(ox, oy, 0, ox, oy, radius);
        rg.addColorStop(0, color);
        rg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
  }

}

/** Solid boxes over private details, in the picture's own pixels. */
function drawCovers(ctx, covers, p) {
  if (!covers?.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-p.dw / 2, -p.dh / 2, p.dw, p.dh);
  ctx.clip();
  const kx = p.dw / p.sw;
  const ky = p.dh / p.sh;
  for (const c of covers) {
    ctx.fillStyle = c.color;
    // Whole pixels, outwards: no edge lets a line of what is below through.
    const x = Math.floor((c.x - p.sx) * kx - p.dw / 2);
    const y = Math.floor((c.y - p.sy) * ky - p.dh / 2);
    ctx.fillRect(x, y, Math.ceil((c.x + c.width - p.sx) * kx - p.dw / 2) - x, Math.ceil((c.y + c.height - p.sy) * ky - p.dh / 2) - y);
  }
  ctx.restore();
}

function drawTransformedImage(ctx, imgEl, meta, x, y, w, h, transform, cover = false) {
  const p = placeImage(imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height, meta.crop, w, h, transform, cover);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (p.rot) ctx.rotate((p.rot * Math.PI) / 180);
  if (p.flipH || p.flipV) ctx.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
  ctx.drawImage(imgEl, p.sx, p.sy, p.sw, p.sh, -p.dw / 2, -p.dh / 2, p.dw, p.dh);
  drawCovers(ctx, meta.covers, p);
  ctx.restore();
}

function drawWindowChrome(ctx, layout, frame) {
  const style = frame.windowStyle || "none";
  if (style === "none") return;
  const { cardRect, chromeTop, bezel, radiusPx } = layout;

  if (style === "macos-light" || style === "macos-dark" || style === "browser") {
    const dark = style === "macos-dark";
    ctx.save();
    ctx.fillStyle = dark ? "#1c1e26" : "#f3f4f8";
    ctx.fillRect(cardRect.x, cardRect.y, cardRect.width, chromeTop);

    // Subtle bottom hairline under bar
    ctx.fillStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
    ctx.fillRect(cardRect.x, cardRect.y + chromeTop - 1, cardRect.width, 1);

    // Traffic lights
    const dotR = Math.max(4.5, chromeTop * 0.16);
    const dotY = cardRect.y + chromeTop / 2;
    const startX = cardRect.x + Math.max(16, chromeTop * 0.52);
    const gap = dotR * 3.1;
    const colors = ["#ff5f57", "#febc2e", "#28c840"];
    colors.forEach((c, idx) => {
      ctx.beginPath();
      ctx.arc(startX + idx * gap, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });

    const title = String(frame.windowTitle || "").trim();
    if (style === "browser") {
      const pillW = Math.min(cardRect.width * 0.52, Math.max(180, cardRect.width * 0.36));
      const pillH = Math.max(20, chromeTop * 0.56);
      const pillX = cardRect.x + (cardRect.width - pillW) / 2;
      const pillY = cardRect.y + (chromeTop - pillH) / 2;
      roundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      if (title) {
        ctx.fillStyle = "#475569";
        ctx.font = `500 ${Math.max(11, Math.round(pillH * 0.48))}px ${TEXT_FONTS.sans}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(title, cardRect.x + cardRect.width / 2, dotY + 0.5, pillW - 24);
      }
    } else if (title) {
      ctx.fillStyle = dark ? "rgba(241,245,249,0.72)" : "rgba(30,41,59,0.68)";
      ctx.font = `600 ${Math.max(11, Math.round(chromeTop * 0.34))}px ${TEXT_FONTS.sans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(title, cardRect.x + cardRect.width / 2, dotY + 0.5, cardRect.width * 0.55);
    }
    ctx.restore();
  } else if (style === "glass") {
    ctx.save();
    roundedRectPath(ctx, cardRect.x, cardRect.y, cardRect.width, cardRect.height, radiusPx);
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.58)";
    ctx.lineWidth = Math.max(1.5, bezel * 0.08);
    ctx.stroke();
    ctx.restore();
  }
}

function applyDash(ctx, layer) {
  const lw = layer.lineWidth || 5;
  if (layer.dash === "dashed") {
    ctx.setLineDash([lw * 2.6, lw * 1.9]);
  } else if (layer.dash === "dotted") {
    ctx.setLineDash([0.01, lw * 2.1]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawArrowHead(ctx, fromX, fromY, toX, toY, lw, color) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const headLen = Math.max(14, lw * 3.8);
  const spread = Math.PI / 6.5;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - headLen * Math.cos(angle - spread), toY - headLen * Math.sin(angle - spread));
  ctx.lineTo(toX - headLen * 0.68 * Math.cos(angle), toY - headLen * 0.68 * Math.sin(angle));
  ctx.lineTo(toX - headLen * Math.cos(angle + spread), toY - headLen * Math.sin(angle + spread));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMosaicRedact(ctx, sourceCanvas, x, y, w, h, solid = false) {
  const rx = Math.round(w < 0 ? x + w : x);
  const ry = Math.round(h < 0 ? y + h : y);
  const rw = Math.max(1, Math.round(Math.abs(w)));
  const rh = Math.max(1, Math.round(Math.abs(h)));
  if (rw <= 4 || rh <= 4) return;
  if (solid) {
    ctx.save();
    ctx.fillStyle = "#0b0b0f";
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();
    return;
  }
  const cell = Math.max(12, Math.min(64, Math.round(Math.min(rw, rh) / 5)));
  const sw = Math.max(1, Math.round(rw / cell));
  const sh = Math.max(1, Math.round(rh / cell));
  const tmp = document.createElement("canvas");
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext("2d", { willReadFrequently: true });
  tctx.drawImage(sourceCanvas, rx, ry, rw, rh, 0, 0, sw, sh);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, sw, sh, rx, ry, rw, rh);
  ctx.restore();
}

/** A line with a bar at both ends and the distance in a pill on it. */
function drawMeasure(ctx, layer, { doc, layout }) {
  const color = layer.color || "#FF3333";
  const k = layer.k || 1;
  const lw = Math.max(1, (layer.lineWidth || 7) * 0.32 * k);
  const size = Math.round((12 + (layer.lineWidth || 7) * 0.6) * k);
  const { x1, y1, x2, y2 } = layer;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  const bar = Math.max(5 * k, lw * 3);
  // The bars lie just inside the ends: their outer edge is the measured place.
  for (const [x, y] of [[x1 + (ux * lw) / 2, y1 + (uy * lw) / 2], [x2 - (ux * lw) / 2, y2 - (uy * lw) / 2]]) {
    ctx.moveTo(x - uy * bar, y + ux * bar);
    ctx.lineTo(x + uy * bar, y - ux * bar);
  }
  ctx.stroke();

  const text = measureText(layer, pixelsAt(doc, layout, mx, my));
  ctx.font = `600 ${size}px ${TEXT_FONTS.sans}`;
  const w = Math.ceil(ctx.measureText(text).width + size * 1.1);
  const h = Math.round(size * 1.6);
  // On the line when it leaves enough of it to see, beside it when not.
  const along = Math.abs(ux) * w + Math.abs(uy) * h;
  const beside = along > len * 0.6;
  let cx = mx;
  let cy = my;
  if (beside) {
    const off = bar + 5 * k + (Math.abs(uy) * w + Math.abs(ux) * h) / 2;
    const side = Math.abs(ux) > Math.abs(uy) ? -Math.sign(ux) : Math.sign(uy) || 1;
    cx += -uy * off * -side;
    cy += ux * off * side;
  }
  cx = Math.max(w / 2 + 2, Math.min(layout.totalWidth - w / 2 - 2, cx));
  cy = Math.max(h / 2 + 2, Math.min(layout.totalHeight - h / 2 - 2, cy));
  roundedRectPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = isLightHex(color) ? "#111318" : "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + size * 0.06);
}

/** Can this layer hide what lies under it? Then a lens must not show it. */
const HIDING = new Set(["blur", "image", "pen", "text", "callout", "counter"]);
const hides = (l) => l.visible && l.type !== "magnify" && (HIDING.has(l.type) || !!l.fill);

/** A place of the picture, enlarged in a lens beside it. */
function drawMagnifier(ctx, layer, { doc, layout, assets, canvas }) {
  const color = layer.color || "#FF3333";
  const lw = Math.max(1.5, (layer.lineWidth || 7) * 0.5);
  const f = layer.from;
  const b = getLayerBounds(layer);
  const round = !!layer.fill;
  const shape = (r) => {
    if (round) {
      ctx.beginPath();
      ctx.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2);
    } else {
      roundedRectPath(ctx, r.x, r.y, r.width, r.height, Math.min(r.width, r.height) * 0.12);
    }
  };

  // The place as it looks when finished: a mark that hides something counts
  // even when it was drawn after the lens.
  const scale = Math.min(1, 2400 / Math.max(f.width, f.height));
  const seen = document.createElement("canvas");
  seen.width = Math.max(1, Math.round(f.width * scale));
  seen.height = Math.max(1, Math.round(f.height * scale));
  const sctx = seen.getContext("2d");
  sctx.setTransform(seen.width / f.width, 0, 0, seen.height / f.height, (-f.x * seen.width) / f.width, (-f.y * seen.height) / f.height);
  sctx.drawImage(canvas, 0, 0);
  const place = doc.layers.indexOf(layer);
  for (const above of place < 0 ? [] : doc.layers.slice(place + 1)) {
    if (hides(above)) drawSingleLayer(sctx, above, { doc, layout, assets, canvas });
  }

  const size = Math.min(b.width, b.height);
  const fine = Math.max(1.5, lw * 0.62);
  const lines = beamLines(f, b, round);
  if (lines.length) {
    // Beside the place, not over it.
    ctx.save();
    shape(f);
    ctx.rect(f.x - 1e5, f.y - 1e5, 2e5 + f.width, 2e5 + f.height);
    ctx.clip("evenodd");
    drawBeam(ctx, lines, f, b, color, fine);
    ctx.restore();
  }

  // The place itself: tinted a breath, its frame on a pale one so it shows
  // on a dark picture and in a busy one alike.
  shape(f);
  ctx.save();
  ctx.globalAlpha *= 0.07;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.86)";
  ctx.lineWidth = fine * 2.3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = fine;
  ctx.stroke();

  // The lens stands above the page: one wide soft shadow, one close one.
  for (const [blur, drop, alpha] of [[0.2, 0.07, 0.3], [0.035, 0.012, 0.26]]) {
    ctx.save();
    ctx.shadowColor = `rgba(10, 14, 28, ${alpha})`;
    ctx.shadowBlur = Math.max(4, size * blur);
    ctx.shadowOffsetY = Math.max(1, size * drop);
    shape(b);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  shape(b);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(seen, b.x, b.y, b.width, b.height);
  // Thick glass is darker where it curves away, all around its edge.
  ctx.strokeStyle = "#000";
  ctx.lineWidth = lw * 2;
  ctx.shadowColor = "rgba(10, 14, 28, 0.42)";
  ctx.shadowBlur = Math.max(5, size * 0.055);
  shape(b);
  ctx.stroke();
  ctx.restore();

  // Its rim: a pale bezel lit from above, held in a ring of the colour.
  const bezel = ctx.createLinearGradient(b.x, b.y, b.x + b.width * 0.35, b.y + b.height);
  bezel.addColorStop(0, "#ffffff");
  bezel.addColorStop(0.5, "#eef0f5");
  bezel.addColorStop(1, "#d3d8e3");
  const rim = lw * 1.5;
  shape(b);
  ctx.strokeStyle = color;
  ctx.lineWidth = rim + lw * 1.1;
  ctx.stroke();
  ctx.strokeStyle = bezel;
  ctx.lineWidth = rim;
  ctx.stroke();
  // Light caught inside the rim, at the top and faintly at the bottom.
  const inner = { x: b.x + rim, y: b.y + rim, width: b.width - rim * 2, height: b.height - rim * 2 };
  if (inner.width > 8 && inner.height > 8) {
    const light = ctx.createLinearGradient(b.x, b.y, b.x + b.width * 0.3, b.y + b.height);
    light.addColorStop(0, "rgba(255, 255, 255, 0.85)");
    light.addColorStop(0.32, "rgba(255, 255, 255, 0.05)");
    light.addColorStop(0.78, "rgba(255, 255, 255, 0)");
    light.addColorStop(1, "rgba(255, 255, 255, 0.42)");
    shape(inner);
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(1, lw * 0.55);
    ctx.stroke();
  }
}

/**
 * What joins a place and its lens: a beam that leaves the place full and
 * thins out on its way, drawn in a little at the waist, as light does
 * between two lenses. It has no hard end: the lens lies over it.
 */
function drawBeam(ctx, lines, f, b, color, fine) {
  const [r, g, bl] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) || 0);
  const tint = (alpha) => `rgba(${r}, ${g}, ${bl}, ${alpha})`;
  const from = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const middle = ([p, q]) => ({ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 });
  const [m1, m2] = lines.map(middle);
  const heart = { x: (m1.x + m2.x) / 2, y: (m1.y + m2.y) / 2 };
  const [c1, c2] = [m1, m2].map((m) => ({ x: m.x + (heart.x - m.x) * 0.22, y: m.y + (heart.y - m.y) * 0.22 }));
  const across = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  across.addColorStop(0, tint(0.34));
  across.addColorStop(0.5, tint(0.2));
  across.addColorStop(1, tint(0.08));
  ctx.beginPath();
  ctx.moveTo(...lines[0][0]);
  ctx.quadraticCurveTo(c1.x, c1.y, ...lines[0][1]);
  ctx.lineTo(...lines[1][1]);
  ctx.quadraticCurveTo(c2.x, c2.y, ...lines[1][0]);
  ctx.closePath();
  ctx.fillStyle = across;
  ctx.fill();
  const edge = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  edge.addColorStop(0, tint(0.95));
  edge.addColorStop(1, tint(0.4));
  for (const [style, width] of [["rgba(255, 255, 255, 0.4)", fine * 1.9], [edge, fine * 0.8]]) {
    ctx.beginPath();
    ctx.moveTo(...lines[0][0]);
    ctx.quadraticCurveTo(c1.x, c1.y, ...lines[0][1]);
    ctx.moveTo(...lines[1][0]);
    ctx.quadraticCurveTo(c2.x, c2.y, ...lines[1][1]);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

const cards = new WeakMap(); // picture → its latest dressed cards, by design

/** A dressed picture layer as a picture: never larger than it has to be to look sharp. */
function cardOf(layer, imgEl, assets) {
  const doc = layerDoc(layer);
  const { totalWidth, totalHeight } = computeCanvasLayout(doc);
  const shown = Math.max(Math.abs(layer.width), Math.abs(layer.height));
  const k = Math.min(1, Math.max(1600, Math.ceil((shown * 1.5) / 800) * 800) / Math.max(totalWidth, totalHeight));
  const [base] = doc.baseImages;
  Object.assign(base, { width: Math.max(1, Math.round(base.width * k)), height: Math.max(1, Math.round(base.height * k)) });
  // A bare picture's shadow falls outside its box: it is drawn on the canvas.
  if (isBare(layer)) doc.frame = { ...doc.frame, shadow: 0 };
  const key = JSON.stringify(doc);
  let kept = cards.get(imgEl);
  if (!kept) cards.set(imgEl, (kept = new Map()));
  let card = kept.get(key);
  kept.delete(key);
  if (!card) renderStudioCanvas((card = document.createElement("canvas")), doc, assets);
  kept.set(key, card);
  if (kept.size > 3) kept.delete(kept.keys().next().value);
  return card;
}

/** A drawn mark with a shadow: the whole mark throws one, not each of its strokes. */
function drawLifted(ctx, layer, scene) {
  const b = getLayerBounds(layer);
  const m = ctx.getTransform();
  const sheet = document.createElement("canvas");
  const room = 40;
  const k = m.a || 1;
  sheet.width = Math.max(1, Math.ceil((b.width + room * 2) * k));
  sheet.height = Math.max(1, Math.ceil((b.height + room * 2) * k));
  const sctx = sheet.getContext("2d");
  sctx.setTransform(k, 0, 0, k, (room - b.x) * k, (room - b.y) * k);
  drawSingleLayer(sctx, { ...layer, lift: 0, opacity: 1, blendMode: "source-over" }, scene);
  const by = layer.lift / 100;
  const size = clampTo(scene.layout?.baseDim || 900, 500, 2400);
  ctx.save();
  ctx.globalAlpha = layer.opacity ?? 1;
  ctx.globalCompositeOperation = layer.blendMode || "source-over";
  ctx.shadowColor = `rgba(10, 14, 28, ${0.2 + 0.4 * by})`;
  ctx.shadowBlur = size * 0.022 * by * k;
  ctx.shadowOffsetY = size * 0.008 * by * k;
  ctx.drawImage(sheet, b.x - room, b.y - room, sheet.width / k, sheet.height / k);
  ctx.restore();
}
const clampTo = (v, a, b) => Math.min(b, Math.max(a, v));
/** The marks that can throw a shadow; the others change what is below them. */
export const LIFTS = new Set(["pen", "arrow", "rect", "ellipse", "text", "callout", "counter", "measure"]);

/** `scene` is what a layer may need besides itself: { doc, layout, assets, canvas }. */
/** One mark, as the Studio draws it; also live on a page (capture/ink.js). */
export function drawSingleLayer(ctx, layer, scene) {
  const { assets, canvas } = scene;
  if (!layer.visible) return;
  if (layer.lift && LIFTS.has(layer.type)) return drawLifted(ctx, layer, scene);
  ctx.save();
  ctx.globalAlpha = layer.opacity ?? 1;
  ctx.globalCompositeOperation = layer.blendMode || "source-over";

  if (layer.type === "image") {
    const imgEl = assets.get(layer.assetId);
    if (imgEl) {
      const b = getLayerBounds(layer);
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      ctx.save();
      ctx.translate(cx, cy);
      if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
      const card = layer.frame && layer.own ? cardOf(layer, imgEl, assets) : null;
      const bare = card && isBare(layer);
      const edges = edgesOf(layer);
      const r = Math.min(edges.radius, b.width / 2, b.height / 2);
      if (bare && edges.shadow) {
        ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.45, (edges.shadow / 100) * 0.5)})`;
        ctx.shadowBlur = Math.max(8, Math.min(b.width, b.height) * 0.08 * (edges.shadow / 100));
        ctx.shadowOffsetY = Math.max(2, Math.min(b.width, b.height) * 0.02 * (edges.shadow / 100));
      } else if (layer.shadow) {
        ctx.save();
        ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.45, (layer.shadow / 100) * 0.5)})`;
        ctx.shadowBlur = Math.max(8, Math.min(b.width, b.height) * 0.08 * (layer.shadow / 100));
        ctx.shadowOffsetY = Math.max(2, Math.min(b.width, b.height) * 0.02 * (layer.shadow / 100));
        roundedRectPath(ctx, -b.width / 2, -b.height / 2, b.width, b.height, r);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.restore();
      }
      ctx.imageSmoothingQuality = "high";
      if (card) {
        // The card has its corners, filters and covers in it already.
        if (!bare) {
          roundedRectPath(ctx, -b.width / 2, -b.height / 2, b.width, b.height, r);
          ctx.clip();
        }
        ctx.drawImage(card, -b.width / 2, -b.height / 2, b.width, b.height);
        ctx.restore();
        ctx.restore();
        return;
      }
      roundedRectPath(ctx, -b.width / 2, -b.height / 2, b.width, b.height, r);
      ctx.clip();
      const fStr = buildFilterString(layer.filters || DEFAULT_FILTERS);
      if (fStr !== "none") ctx.filter = fStr;
      ctx.drawImage(imgEl, -b.width / 2, -b.height / 2, b.width, b.height);
      drawCovers(ctx, layer.covers, placeImage(imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height, null, b.width, b.height));
      ctx.filter = "none";
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (layer.type === "pen" || layer.type === "highlighter") {
    const pts = layer.points || [];
    if (pts.length > 0) {
      const lw = layer.lineWidth || (layer.type === "highlighter" ? 24 : 7);
      const isHl = layer.type === "highlighter" || (layer.blendMode && layer.blendMode !== "source-over");
      ctx.strokeStyle = layer.color || "#FF3333";
      ctx.lineWidth = lw;
      ctx.lineCap = isHl ? "butt" : "round";
      ctx.lineJoin = "round";
      const opaque = (layer.opacity ?? 1) >= 1 && !isHl;
      if (!isHl && layer.pressure && opaque && (!layer.dash || layer.dash === "solid") && pts.length > 2) {
        let px = pts[0].x;
        let py = pts[0].y;
        for (let i = 1; i < pts.length; i++) {
          const last = i === pts.length - 1;
          const ex = last ? pts[i].x : (pts[i].x + pts[i + 1].x) / 2;
          const ey = last ? pts[i].y : (pts[i].y + pts[i + 1].y) / 2;
          ctx.beginPath();
          ctx.lineWidth = lw * (pts[i].p || 1);
          ctx.moveTo(px, py);
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, ex, ey);
          ctx.stroke();
          px = ex;
          py = ey;
        }
      } else {
        if (!isHl) applyDash(ctx, layer);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) / 2;
          const my = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        if (pts.length > 1) {
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x, last.y);
        } else {
          ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
    return;
  }

  if (layer.type === "arrow") {
    const color = layer.color || "#FF3333";
    const lw = layer.lineWidth || 6;
    const head = layer.head || "end";
    const line = arrowPoints(layer);
    const trim = head !== "none" ? Math.min(lengthOf(line) * 0.4, Math.max(10, lw * 2.2)) : 0;
    const shaft = trimPoints(line, head === "both" ? trim : 0, trim);

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = layer.dash && layer.dash !== "solid" ? "round" : head !== "none" ? "butt" : "round";
    ctx.lineJoin = "round";
    applyDash(ctx, layer);
    ctx.beginPath();
    shaft.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.stroke();
    ctx.setLineDash([]);

    if (head !== "both" && (!layer.dash || layer.dash === "solid")) {
      ctx.beginPath();
      ctx.arc(layer.x1, layer.y1, lw / 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // A head points the way the line arrives, not at the other end.
    const back = Math.max(14, lw * 3.8) * 0.68;
    if (head !== "none") {
      const from = layer.bend ? trimPoints(line, 0, back).at(-1) : line[0];
      drawArrowHead(ctx, from.x, from.y, layer.x2, layer.y2, lw, color);
    }
    if (head === "both") {
      const from = layer.bend ? trimPoints(line, back, 0)[0] : line.at(-1);
      drawArrowHead(ctx, from.x, from.y, layer.x1, layer.y1, lw, color);
    }
    ctx.restore();
    return;
  }

  if (layer.type === "measure") {
    drawMeasure(ctx, layer, scene);
    ctx.restore();
    return;
  }

  if (layer.type === "magnify") {
    drawMagnifier(ctx, layer, scene);
    ctx.restore();
    return;
  }

  if (layer.type === "rect") {
    const b = getLayerBounds(layer);
    const lw = layer.lineWidth || 5;
    const r = layer.radius ?? Math.min(14, lw * 1.25 + 2);
    roundedRectPath(ctx, b.x, b.y, b.width, b.height, r);
    if (layer.fill) {
      ctx.save();
      ctx.globalAlpha = (layer.opacity ?? 1) * 0.22;
      ctx.fillStyle = layer.color || "#FF3333";
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = layer.color || "#FF3333";
    ctx.lineWidth = lw;
    applyDash(ctx, layer);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (layer.type === "ellipse") {
    const b = getLayerBounds(layer);
    const lw = layer.lineWidth || 5;
    ctx.beginPath();
    ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, Math.max(1, b.width / 2), Math.max(1, b.height / 2), 0, 0, Math.PI * 2);
    if (layer.fill) {
      ctx.save();
      ctx.globalAlpha = (layer.opacity ?? 1) * 0.22;
      ctx.fillStyle = layer.color || "#FF3333";
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = layer.color || "#FF3333";
    ctx.lineWidth = lw;
    applyDash(ctx, layer);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (layer.type === "blur") {
    ctx.globalAlpha = 1;
    drawMosaicRedact(ctx, canvas, layer.x, layer.y, layer.width, layer.height, !!layer.fill);
    ctx.restore();
    return;
  }

  if (layer.type === "counter") {
    const r = layer.radius || Math.round(Math.max(15, 11 + (layer.lineWidth || 7)));
    const col = layer.color || "#FF3333";
    const isLight = isLightHex(col);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.arc(layer.x, layer.y, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = Math.max(2.5, r * 0.14);
    ctx.strokeStyle = isLight ? "#BA4B5C" : "#ffffff";
    ctx.beginPath();
    ctx.arc(layer.x, layer.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isLight ? "#18181b" : "#ffffff";
    ctx.font = `700 ${Math.round(r * 1.04)}px ${TEXT_FONTS.sans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(layer.number ?? 1), layer.x, layer.y + 1);
    ctx.restore();
    return;
  }

  if (layer.type === "text" || layer.type === "callout") {
    const fontSize = layer.fontSize || 28;
    const weight = layer.bold === false ? 500 : 700;
    const style = layer.italic ? "italic " : "";
    const family = TEXT_FONTS[layer.font] || TEXT_FONTS.sans;
    ctx.font = `${style}${weight} ${fontSize}px ${family}`;
    const lines = String(layer.text || "").split("\n");
    const widths = lines.map((l) => ctx.measureText(l).width);
    const maxW = Math.max(...widths, fontSize * 1.2);
    const lineH = fontSize * 1.28;
    const totalH = lines.length * lineH;
    // Cache measured text metrics onto layer so hit-testing stays pixel-exact
    layer.measuredWidth = maxW;
    layer.measuredHeight = totalH;

    const col = layer.color || "#FF3333";
    const isPill = !!layer.fill || layer.type === "callout";
    const padX = isPill ? fontSize * 0.62 : 0;
    const padY = isPill ? fontSize * 0.34 : 0;
    const align = layer.align || "left";
    const boxX = align === "center" ? layer.x - maxW / 2 - padX : layer.x - padX;
    const boxY = layer.y - padY;
    const boxW = maxW + padX * 2;
    const boxH = totalH + padY * 2;

    if (isPill) {
      ctx.save();
      const isCallout = layer.type === "callout";
      // Corners grow with the text so a big callout is still a soft bubble,
      // not a box with tiny rounded corners; a text pill stays a pill.
      const r = isCallout ? Math.min(Math.max(10, fontSize * 0.42), boxH * 0.42, boxW * 0.3) : boxH / 2;
      const body = new Path2D();
      if (isCallout) {
        // One shape: the rounded body with a curved tail growing out of its
        // lower-left, sized to the text.
        const tailW = Math.min(Math.max(16, fontSize * 0.62), boxW * 0.34);
        const tailH = Math.min(Math.max(14, fontSize * 0.58), 72);
        const tx0 = boxX + Math.max(r, Math.min(boxW * 0.18, fontSize * 0.9));
        const bottom = boxY + boxH;
        const rr = Math.max(0, Math.min(r, boxW / 2, boxH / 2));
        body.moveTo(boxX + rr, boxY);
        body.arcTo(boxX + boxW, boxY, boxX + boxW, bottom, rr);
        body.arcTo(boxX + boxW, bottom, boxX, bottom, rr);
        body.lineTo(tx0 + tailW, bottom);
        body.quadraticCurveTo(tx0 + tailW * 0.35, bottom + tailH * 0.2, tx0 - tailW * 0.12, bottom + tailH);
        body.quadraticCurveTo(tx0 + tailW * 0.08, bottom + tailH * 0.45, tx0, bottom);
        body.arcTo(boxX, bottom, boxX, boxY, rr);
        body.arcTo(boxX, boxY, boxX + boxW, boxY, rr);
        body.closePath();
      } else {
        body.roundRect(boxX, boxY, boxW, boxH, r);
      }
      ctx.shadowColor = "rgba(10,14,28,0.28)";
      ctx.shadowBlur = Math.max(10, fontSize * 0.4);
      ctx.shadowOffsetY = Math.max(3, fontSize * 0.1);
      ctx.fillStyle = col;
      ctx.fill(body);
      ctx.shadowColor = "transparent";
      // A soft gloss on the top half, like the rest of the glass.
      const gloss = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
      gloss.addColorStop(0, "rgba(255,255,255,0.18)");
      gloss.addColorStop(0.55, "rgba(255,255,255,0)");
      ctx.fillStyle = gloss;
      ctx.fill(body);
      ctx.restore();
    }

    ctx.fillStyle = isPill ? (isLightHex(col) ? "#111318" : "#ffffff") : col;
    ctx.textAlign = align;
    // Centre each line in its line box. A "top" baseline put the glyphs at
    // the top of a 1.28× line, so text sat high inside its bubble.
    ctx.textBaseline = "middle";
    if (!isPill) {
      ctx.shadowColor = "rgba(0,0,0,0.22)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
    }
    lines.forEach((line, idx) => {
      ctx.fillText(line, layer.x, layer.y + idx * lineH + lineH / 2);
    });
    ctx.restore();
    return;
  }

  ctx.restore();
}

export function drawSpotlightOverlay(ctx, doc, w, h) {
  const spots = (doc.layers || []).filter((l) => l.type === "spotlight" && l.visible);
  if (!spots.length) return;
  ctx.save();
  ctx.fillStyle = "rgba(8, 10, 18, 0.56)";
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  for (const s of spots) {
    const b = getLayerBounds(s);
    if (!b || b.width < 2 || b.height < 2) continue;
    const r = Math.min(16, b.width / 2, b.height / 2);
    // Counter-clockwise rounded cutout using evenodd fill rule
    ctx.moveTo(b.x + r, b.y);
    ctx.arcTo(b.x + b.width, b.y, b.x + b.width, b.y + b.height, r);
    ctx.arcTo(b.x + b.width, b.y + b.height, b.x, b.y + b.height, r);
    ctx.arcTo(b.x, b.y + b.height, b.x, b.y, r);
    ctx.arcTo(b.x, b.y, b.x + b.width, b.y, r);
    ctx.closePath();
  }
  ctx.fill("evenodd");

  // Crisp glowing highlight rim around each spotlight region
  for (const s of spots) {
    const b = getLayerBounds(s);
    if (!b || b.width < 2 || b.height < 2) continue;
    const r = Math.min(16, b.width / 2, b.height / 2);
    roundedRectPath(ctx, b.x, b.y, b.width, b.height, r);
    ctx.strokeStyle = s.color || "rgba(255,255,255,0.92)";
    ctx.lineWidth = Math.max(2, s.lineWidth || 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHoverOutline(ctx, layer, zoomScale = 1) {
  if (!layer || !layer.visible) return;
  const b = getLayerBounds(layer);
  if (!b) return;
  const inv = 1 / Math.max(0.2, zoomScale);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.lineWidth = 1.5 * inv;
  ctx.setLineDash([5 * inv, 4 * inv]);
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  roundedRectPath(ctx, b.x - 4 * inv, b.y - 4 * inv, b.width + 8 * inv, b.height + 8 * inv, 6 * inv);
  ctx.stroke();
  ctx.lineDashOffset = 5 * inv;
  ctx.strokeStyle = "rgba(37,99,235,0.95)";
  ctx.stroke();
  ctx.restore();
}

function drawSelectionChrome(ctx, layer, zoomScale = 1) {
  if (!layer || !layer.visible) return;
  const b = getLayerBounds(layer);
  if (!b) return;
  const inv = 1 / Math.max(0.2, zoomScale);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "#2563EB";
  ctx.lineWidth = 1.5 * inv;
  ctx.setLineDash([5 * inv, 4 * inv]);
  ctx.strokeRect(b.x - 4 * inv, b.y - 4 * inv, b.width + 8 * inv, b.height + 8 * inv);
  ctx.setLineDash([]);

  drawHandles(ctx, getResizeHandles(layer), inv);
  ctx.restore();
}

/** White dots to pull on; `inv` is canvas pixels per screen pixel. */
function drawHandles(ctx, handles, inv) {
  const size = 10 * inv;
  const lw = 1.75 * inv;
  for (const h of handles) {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#2563EB";
    ctx.lineWidth = lw;
    ctx.shadowColor = "rgba(15,23,42,0.35)";
    ctx.shadowBlur = 5 * inv;
    ctx.shadowOffsetY = 1 * inv;
    roundedRectPath(ctx, h.x - size / 2, h.y - size / 2, size, size, h.round ? size / 2 : 3 * inv);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.stroke();
    ctx.restore();
  }
}

/** The lines a mark lines up with while it is moved. */
function drawGuides(ctx, guides, zoomScale = 1) {
  const u = 1 / Math.max(0.1, zoomScale);
  ctx.save();
  ctx.lineWidth = 1.25 * u;
  ctx.strokeStyle = "#FF2D78";
  ctx.beginPath();
  for (const g of guides) {
    const a = g.from - 8 * u;
    const z = g.to + 8 * u;
    if (g.axis === "x") {
      ctx.moveTo(g.at, a);
      ctx.lineTo(g.at, z);
    } else {
      ctx.moveTo(a, g.at);
      ctx.lineTo(z, g.at);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** Finds that wait for a decision: covered as they will be, or left alone. */
function drawFinds(ctx, finds, zoomScale = 1) {
  const u = 1 / Math.max(0.1, zoomScale);
  ctx.save();
  ctx.lineWidth = 1.5 * u;
  for (const { boxes, on, color } of finds) {
    for (const b of boxes) {
      if (on) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.86;
        ctx.fillRect(b.x, b.y, b.width, b.height);
        ctx.globalAlpha = 1;
      }
      ctx.setLineDash(on ? [] : [4 * u, 3 * u]);
      ctx.strokeStyle = on ? "#2f7bff" : "rgba(47, 123, 255, 0.6)";
      roundedRectPath(ctx, b.x, b.y, b.width, b.height, 3 * u);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCropOverlay(ctx, cropRect, w, h, zoomScale = 1) {
  if (!cropRect) return;
  const inv = 1 / Math.max(0.2, zoomScale);
  ctx.save();
  ctx.fillStyle = "rgba(8, 10, 18, 0.56)";
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.rect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
  ctx.fill("evenodd");

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2 * inv;
  ctx.strokeRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);

  // Rule of thirds
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1 * inv;
  for (let i = 1; i <= 2; i++) {
    const vx = cropRect.x + (cropRect.width * i) / 3;
    const hy = cropRect.y + (cropRect.height * i) / 3;
    ctx.beginPath();
    ctx.moveTo(vx, cropRect.y);
    ctx.lineTo(vx, cropRect.y + cropRect.height);
    ctx.moveTo(cropRect.x, hy);
    ctx.lineTo(cropRect.x + cropRect.width, hy);
    ctx.stroke();
  }

  // Corner L-brackets
  const len = Math.min(22 * inv, cropRect.width * 0.25, cropRect.height * 0.25);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3.5 * inv;
  ctx.lineCap = "round";
  const { x, y, width, height } = cropRect;
  const corners = [
    [[x, y + len], [x, y], [x + len, y]],
    [[x + width - len, y], [x + width, y], [x + width, y + len]],
    [[x + width, y + height - len], [x + width, y + height], [x + width - len, y + height]],
    [[x + len, y + height], [x, y + height], [x, y + height - len]],
  ];
  for (const [p0, p1, p2] of corners) {
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Render the complete Annotate Studio document onto `canvas`.
 *
 * Options:
 *   showSelection   draw selection box + resize handles (false for exports)
 *   draftLayer      in-progress shape currently being drawn by pointer
 *   cropRect        active crop box while crop tool is open
 *   zoomScale       current display CSS scale so handles keep crisp screen size
 *   finds           private details to decide about: [{ boxes, on, color }]
 *   guides          lines a mark caught on while it is moved (src/editor/snap.js)
 *   bendable        an arrow that shows only the dot in its middle
 *   forceOpaqueWhite fill white behind transparent backdrop (for JPG / PDF)
 */
export function renderStudioCanvas(canvas, doc, assets, options = {}) {
  const {
    showSelection = false,
    hoverLayer = null,
    draftLayer = null,
    cropRect = null,
    zoomScale = 1,
    forceOpaqueWhite = false,
    finds = null,
    guides = null,
    bendable = null,
  } = options;

  const layout = computeCanvasLayout(doc);
  if (canvas.width !== layout.totalWidth || canvas.height !== layout.totalHeight) {
    canvas.width = layout.totalWidth;
    canvas.height = layout.totalHeight;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, layout.totalWidth, layout.totalHeight);

  const frame = doc.frame || {};
  const { cardRect, contentRect, radiusPx, baseDim } = layout;

  // 1. Canvas background
  drawBackground(ctx, layout.totalWidth, layout.totalHeight, frame, forceOpaqueWhite);

  // 2. Multi-pass studio drop shadow behind the card
  const shadowPct = (frame.shadow ?? 35) / 100;
  if (shadowPct > 0 && (doc.baseImages.length > 0 || doc.blankSize)) {
    ctx.save();
    const blur = baseDim * 0.08 * shadowPct;
    const offsetY = baseDim * 0.022 * shadowPct;
    const alpha = Math.min(0.54, 0.56 * shadowPct);
    ctx.shadowColor = `rgba(10, 14, 28, ${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY;
    roundedRectPath(ctx, cardRect.x, cardRect.y, cardRect.width, cardRect.height, radiusPx);
    ctx.fillStyle = frame.windowStyle === "glass" ? "rgba(255,255,255,0.45)" : "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  // 3. Window chrome outer shell (the glass bezel)
  if (frame.windowStyle === "glass") {
    drawWindowChrome(ctx, layout, frame);
  }

  // 4. Card body clipped cleanly
  const isBezelStyle = frame.windowStyle === "glass";
  const clipRect = isBezelStyle ? contentRect : cardRect;
  const clipRadius = isBezelStyle ? Math.max(4, radiusPx - Math.round(layout.bezel * 0.45)) : radiusPx;

  ctx.save();
  roundedRectPath(ctx, clipRect.x, clipRect.y, clipRect.width, clipRect.height, clipRadius);
  ctx.clip();

  // Fill backing inside card only when chrome/padding is active (preserves pure alpha PNGs in RAW_FRAME)
  const hasVisibleCardFill =
    frame.windowStyle !== "none" ||
    (frame.padding || 0) > 0 ||
    (frame.bgId && frame.bgId !== "transparent") ||
    !!doc.blankSize;
  if (hasVisibleCardFill) {
    ctx.fillStyle = frame.windowStyle === "macos-dark" ? "#11131a" : "#ffffff";
    ctx.fillRect(clipRect.x, clipRect.y, clipRect.width, clipRect.height);
  }

  // Draw top macOS / Browser chrome bar inside the card clip
  if (frame.windowStyle === "macos-light" || frame.windowStyle === "macos-dark" || frame.windowStyle === "browser") {
    drawWindowChrome(ctx, layout, frame);
  }

  // Draw base image(s) with non-destructive filters & transforms
  if (doc.baseImages.length > 0) {
    const fStr = buildFilterString(doc.filters || DEFAULT_FILTERS);
    ctx.save();
    for (const slot of layout.slots) {
      const meta = doc.baseImages[slot.index];
      const imgEl = assets.get(slot.assetId);
      if (!imgEl || !meta) continue;
      // One picture of several can have a tone of its own, under that of them all.
      const ownStr = meta.filters ? buildFilterString(meta.filters) : "none";
      ctx.filter = [ownStr, fStr].filter((f) => f !== "none").join(" ") || "none";
      drawTransformedImage(ctx, imgEl, meta, slot.x, slot.y, slot.width, slot.height, doc.transform, !!slot.cover);
    }
    ctx.restore();

    // Stitch dividers between side-by-side or stacked screenshots
    if (layout.dividers.length) {
      ctx.save();
      ctx.fillStyle = frame.windowStyle === "macos-dark" ? "rgba(255,255,255,0.16)" : "#d4d8dd";
      for (const d of layout.dividers) {
        ctx.fillRect(d.x, d.y, d.width, d.height);
      }
      ctx.restore();
    }

  }
  ctx.restore();

  // 5. Crisp inner hairline border so white screenshots separate cleanly from white backdrops
  if ((frame.border ?? 1) > 0 && frame.windowStyle !== "glass" && (doc.baseImages.length > 0 || doc.blankSize)) {
    ctx.save();
    roundedRectPath(ctx, cardRect.x, cardRect.y, cardRect.width, cardRect.height, radiusPx);
    ctx.lineWidth = Math.max(1, Math.round((frame.border || 1) * Math.max(1, baseDim * 0.0011)));
    ctx.strokeStyle = frame.windowStyle === "macos-dark" ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.09)";
    ctx.stroke();
    ctx.restore();
  }

  // 6. Spotlight focus overlay (if any spotlight layers exist)
  drawSpotlightOverlay(ctx, doc, layout.totalWidth, layout.totalHeight);

  // 7. Ordered layers (annotations + overlay images)
  const scene = { doc, layout, assets, canvas };
  for (const layer of doc.layers || []) {
    if (layer.type === "spotlight") continue;
    drawSingleLayer(ctx, layer, scene);
  }
  if (draftLayer) {
    if (draftLayer.type === "spotlight") {
      drawSpotlightOverlay(ctx, { layers: [draftLayer] }, layout.totalWidth, layout.totalHeight);
    } else {
      drawSingleLayer(ctx, draftLayer, scene);
    }
  }

  // 8. Selection & Hover chrome (live preview only)
  if (showSelection && !cropRect) {
    if (hoverLayer && hoverLayer.id !== doc.selectedLayerId) {
      drawHoverOutline(ctx, hoverLayer, zoomScale);
    }
    if (doc.selectedLayerId) {
      const selected = (doc.layers || []).find((l) => l.id === doc.selectedLayerId);
      if (selected) drawSelectionChrome(ctx, selected, zoomScale);
    }
  }

  // An arrow just drawn shows the dot that bends it, with no other tool.
  if (bendable) drawHandles(ctx, getResizeHandles(bendable).filter((h) => h.id === "bend"), 1 / Math.max(0.2, zoomScale));
  if (guides?.length) drawGuides(ctx, guides, zoomScale);
  if (finds) drawFinds(ctx, finds, zoomScale);

  // 9. Interactive crop reticle
  if (cropRect) {
    drawCropOverlay(ctx, cropRect, layout.totalWidth, layout.totalHeight, zoomScale);
  }

  return layout;
}
