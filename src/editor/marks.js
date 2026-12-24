/**
 * The geometry of the marks that are more than a box: arrows that bend, the
 * measuring line, and the magnifier with the place it enlarges.
 */

// ─── Arrows ──────────────────────────────────────────────────────────

/**
 * The curve of an arrow. `bend` is how far its middle stands off the
 * straight line, as a share of its length, so it survives moving, resizing
 * and turning. Gives the control point of a quadratic curve and its middle.
 */
export function arrowCurve({ x1, y1, x2, y2, bend = 0 }) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const nx = -(y2 - y1) * bend;
  const ny = (x2 - x1) * bend;
  return { cx: mx + nx * 2, cy: my + ny * 2, mx: mx + nx, my: my + ny };
}

const at = (l, c, t) => {
  const u = 1 - t;
  return { x: u * u * l.x1 + 2 * u * t * c.cx + t * t * l.x2, y: u * u * l.y1 + 2 * u * t * c.cy + t * t * l.y2 };
};

/** The arrow as points: two when it is straight, enough for a smooth curve when not. */
export function arrowPoints(layer) {
  if (!layer.bend) return [{ x: layer.x1, y: layer.y1 }, { x: layer.x2, y: layer.y2 }];
  const c = arrowCurve(layer);
  return Array.from({ length: 33 }, (_, i) => at(layer, c, i / 32));
}

/** The same points with `start` and `end` pixels cut off along the line. */
export function trimPoints(points, start, end) {
  const cut = (pts, by) => {
    let left = by;
    let i = 0;
    while (i < pts.length - 2) {
      const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      if (d > left) break;
      left -= d;
      i += 1;
    }
    const a = pts[i];
    const b = pts[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const t = Math.min(1, left / d);
    return [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ...pts.slice(i + 1)];
  };
  let out = start > 0 ? cut(points, start) : points;
  if (end > 0) out = cut([...out].reverse(), end).reverse();
  return out;
}

export const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);

/** The bend that puts the middle of the arrow at a point; nearly straight is straight. */
export function bendTo({ x1, y1, x2, y2 }, px, py) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (!len2) return 0;
  const off = ((px - (x1 + x2) / 2) * -dy + (py - (y1 + y2) / 2) * dx) / len2;
  return Math.abs(off) < 0.03 ? 0 : Math.max(-1, Math.min(1, off));
}

// ─── Measuring ───────────────────────────────────────────────────────

/**
 * What a measuring line says. `ratio` is picture pixels per canvas pixel
 * and `scale` picture pixels per CSS pixel (0 when it is not known: an
 * imported picture has only its own pixels).
 */
export function measureText({ x1, y1, x2, y2 }, { ratio = 1, scale = 0 } = {}) {
  const real = Math.hypot(x2 - x1, y2 - y1) * ratio;
  if (!scale || Math.abs(scale - 1) < 0.01) return `${Math.round(real)} px`;
  return `${Math.round(real / scale)} px · ${Math.round(real)} real`;
}

/** The picture under a point of the canvas: its ratio and scale for measureText(). */
export function pixelsAt(doc, layout, x, y) {
  const inside = (s) => x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height;
  const slot = layout.slots.find(inside) || layout.slots[0];
  const image = slot && doc.baseImages[slot.index];
  if (!image) return { ratio: 1, scale: 0 };
  const side = (doc.transform?.rotation || 0) % 180 !== 0;
  const w = image.crop?.width || image.width;
  const h = image.crop?.height || image.height;
  // A grid cell is filled by the picture; the others hold all of it.
  const ratios = [w / (side ? slot.height : slot.width), h / (side ? slot.width : slot.height)];
  return { ratio: slot.cover ? Math.min(...ratios) : ratios[0], scale: image.scale || 0 };
}

/**
 * The nearest hard edge in a strip of pixels: `data` is RGBA, one pixel
 * thick, `middle` the boundary to search from. Gives the boundary, or null.
 */
export function edgeIn(data, middle, reach) {
  const n = data.length / 4;
  let best = null;
  let most = 0;
  for (let i = Math.max(1, Math.floor(middle - reach)); i <= Math.min(n - 1, middle + reach); i++) {
    const p = i * 4;
    const step = Math.abs(data[p] - data[p - 4]) + Math.abs(data[p + 1] - data[p - 3]) + Math.abs(data[p + 2] - data[p - 2]);
    // A close edge beats a slightly harder one further off.
    const weight = step * (1 - (Math.abs(i - middle) / (reach + 1)) * 0.5);
    if (step > 36 && weight > most) {
      most = weight;
      best = i;
    }
  }
  return best;
}

// ─── Magnifier ───────────────────────────────────────────────────────

export const LENS_ZOOM = 2;

/**
 * Where the lens goes for the place `from` that was drawn around: beside
 * it, twice as large, inside the canvas and off its source when there is
 * room for that.
 */
export function placeLens(from, canvasW, canvasH) {
  const zoom = Math.max(1.2, Math.min(LENS_ZOOM, (canvasW * 0.6) / from.width, (canvasH * 0.6) / from.height));
  const width = Math.round(from.width * zoom);
  const height = Math.round(from.height * zoom);
  const gap = Math.round(Math.max(16, Math.min(canvasW, canvasH) * 0.05));
  const midX = from.x + from.width / 2 - width / 2;
  const midY = from.y + from.height / 2 - height / 2;
  const fit = (v, size, room) => Math.round(Math.max(gap / 2, Math.min(v, room - size - gap / 2)));
  const spots = [
    { x: from.x + from.width + gap, y: midY },
    { x: from.x - gap - width, y: midY },
    { x: midX, y: from.y + from.height + gap },
    { x: midX, y: from.y - gap - height },
  ].map((s) => ({ x: fit(s.x, width, canvasW), y: fit(s.y, height, canvasH), width, height }));
  const over = (b) =>
    Math.max(0, Math.min(b.x + width, from.x + from.width) - Math.max(b.x, from.x)) *
    Math.max(0, Math.min(b.y + height, from.y + from.height) - Math.max(b.y, from.y));
  return spots.reduce((best, s) => (over(s) < over(best) ? s : best));
}

/** Points on the edge of a box or, `round`, of the ellipse in it. */
function outline(b, round) {
  if (!round) return [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]];
  const rx = b.width / 2;
  const ry = b.height / 2;
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return [b.x + rx + Math.cos(a) * rx, b.y + ry + Math.sin(a) * ry];
  });
}

/**
 * The two straight lines that join a place and its lens on the outside, as
 * [[x, y] on the place, [x, y] on the lens] pairs. None when one lies in
 * the other.
 */
export function lensLines(from, lens, round) {
  const pts = [...outline(from, round).map((p) => [...p, 0]), ...outline(lens, round).map((p) => [...p, 1])];
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const hull = [];
    for (const p of list) {
      while (hull.length > 1 && cross(hull.at(-2), hull.at(-1), p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  const lines = [];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    if (a[2] !== b[2]) lines.push(a[2] ? [b.slice(0, 2), a.slice(0, 2)] : [a.slice(0, 2), b.slice(0, 2)]);
  });
  return lines.length === 2 ? lines : [];
}

/**
 * The same two lines for a beam of light: a box sends it from the side that
 * faces its lens, short of its round corners, so the place itself stays
 * clear; round ones are joined by their outsides.
 */
export function beamLines(from, lens, round, corner = 0.12) {
  if (round) return lensLines(from, lens, true);
  const right = lens.x - (from.x + from.width);
  const left = from.x - (lens.x + lens.width);
  const below = lens.y - (from.y + from.height);
  const above = from.y - (lens.y + lens.height);
  const gap = Math.max(right, left, below, above);
  if (gap <= 0) return []; // one lies over the other
  const inset = (b) => Math.min(b.width, b.height) * corner * 0.7;
  const [i, o] = [inset(from), inset(lens)];
  if (gap === right || gap === left) {
    const x = gap === right ? from.x + from.width : from.x;
    const to = gap === right ? lens.x : lens.x + lens.width;
    return [[[x, from.y + i], [to, lens.y + o]], [[x, from.y + from.height - i], [to, lens.y + lens.height - o]]];
  }
  const y = gap === below ? from.y + from.height : from.y;
  const to = gap === below ? lens.y : lens.y + lens.height;
  return [[[from.x + i, y], [lens.x + o, to]], [[from.x + from.width - i, y], [lens.x + lens.width - o, to]]];
}
