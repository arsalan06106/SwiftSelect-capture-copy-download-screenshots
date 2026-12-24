/**
 * Lining a mark up with the others: while it is moved or pulled, its edges
 * and middle catch on theirs, and on the edges and middle of the picture.
 */
import { getLayerBounds } from "./model.js";

/** The box a person sees, without the room for grabbing around thin marks. */
export function seenBox(layer) {
  if (typeof layer?.x1 === "number") {
    const x = Math.min(layer.x1, layer.x2);
    const y = Math.min(layer.y1, layer.y2);
    return { x, y, width: Math.abs(layer.x2 - layer.x1), height: Math.abs(layer.y2 - layer.y1) };
  }
  return getLayerBounds(layer);
}

/** Every line to catch on: { x: [{ at, from, to }], y: […] }. */
export function snapLines(doc, layout, skipId) {
  const lines = { x: [], y: [] };
  const add = (b, edges = [0, 0.5, 1]) => {
    for (const e of edges) {
      lines.x.push({ at: b.x + b.width * e, from: b.y, to: b.y + b.height });
      lines.y.push({ at: b.y + b.height * e, from: b.x, to: b.x + b.width });
    }
  };
  add(layout.contentRect);
  for (const layer of doc.layers) {
    if (layer.id === skipId || !layer.visible || layer.type === "pen" || layer.type === "highlighter") continue;
    const b = seenBox(layer);
    if (b && (b.width || b.height)) add(b);
  }
  return lines;
}

function nearest(places, lines, reach) {
  let best = null;
  for (const place of places) {
    for (const line of lines) {
      const by = line.at - place;
      if (Math.abs(by) <= reach && (!best || Math.abs(by) < Math.abs(best.by) - 0.01)) best = { by, line };
    }
  }
  return best;
}

/** The guide to draw for a line that caught: as long as both marks together. */
const guide = (axis, line, b) => {
  const [lo, size] = axis === "x" ? [b.y, b.height] : [b.x, b.width];
  return { axis, at: line.at, from: Math.min(line.from, lo), to: Math.max(line.to, lo + size) };
};

/** Move a box by up to `reach` so it lines up: { dx, dy, guides }. */
export function snapBox(b, lines, reach) {
  const x = nearest([b.x, b.x + b.width / 2, b.x + b.width], lines.x, reach);
  const y = nearest([b.y, b.y + b.height / 2, b.y + b.height], lines.y, reach);
  const dx = x?.by || 0;
  const dy = y?.by || 0;
  const moved = { ...b, x: b.x + dx, y: b.y + dy };
  return { dx, dy, guides: [x && guide("x", x.line, moved), y && guide("y", y.line, moved)].filter(Boolean) };
}

/** The same for one corner or edge that is being pulled. */
export function snapPoint(pt, lines, reach, { x: onX = true, y: onY = true } = {}) {
  const x = onX ? nearest([pt.x], lines.x, reach) : null;
  const y = onY ? nearest([pt.y], lines.y, reach) : null;
  const to = { x: pt.x + (x?.by || 0), y: pt.y + (y?.by || 0) };
  const spot = { ...to, width: 0, height: 0 };
  return { ...to, guides: [x && guide("x", x.line, spot), y && guide("y", y.line, spot)].filter(Boolean) };
}
