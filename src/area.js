/**
 * The arithmetic of a selection: drawing it, giving it a fixed shape or
 * size, and pulling at its handles. Everything is in CSS pixels, measured
 * from the window's corner, and never leaves `bounds` ({ width, height },
 * the window): what is outside it is not in the picture either.
 *
 * An area is { left, top, width, height }.
 */

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The shapes a drag can be held to; `ratio` is width / height. */
export const SHAPES = Object.freeze([
  { id: "free", label: "Free", ratio: 0 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "exact", label: "Size", ratio: 0 },
]);

export const ratioOf = (id) => SHAPES.find((s) => s.id === id)?.ratio || 0;

/** "1280x720" → { width, height } in the file's pixels, or null. */
export function parseSize(text) {
  const [, w, h] = /^(\d{1,5})x(\d{1,5})$/.exec(String(text || "")) || [];
  const size = { width: Number(w), height: Number(h) };
  return size.width >= 16 && size.height >= 16 && size.width <= 16000 && size.height <= 16000 ? size : null;
}

/** The area between two points, held to `ratio` when there is one. */
export function drawArea(from, to, bounds, ratio = 0) {
  const x = clamp(to.x, 0, bounds.width);
  const y = clamp(to.y, 0, bounds.height);
  const start = { x: clamp(from.x, 0, bounds.width), y: clamp(from.y, 0, bounds.height) };
  let width = Math.abs(x - start.x);
  let height = Math.abs(y - start.y);
  const left = to.x < start.x;
  const up = to.y < start.y;
  if (ratio) {
    // As large as the pointer asks for, and as the window has room for.
    width = Math.min(Math.max(width, height * ratio), left ? start.x : bounds.width - start.x);
    width = Math.min(width, (up ? start.y : bounds.height - start.y) * ratio);
    height = width / ratio;
  }
  return { left: left ? start.x - width : start.x, top: up ? start.y - height : start.y, width, height };
}

/** An area of a set size with its corner at a point, slid into the window. */
export function placeArea(at, size, bounds) {
  const width = Math.min(size.width, bounds.width);
  const height = Math.min(size.height, bounds.height);
  return { left: clamp(at.x, 0, bounds.width - width), top: clamp(at.y, 0, bounds.height - height), width, height };
}

export const moveArea = (r, dx, dy, bounds) => placeArea({ x: r.left + dx, y: r.top + dy }, r, bounds);

/** Corners first: where two reach a point, the corner is what was meant. */
export const HANDLES = Object.freeze(["nw", "ne", "se", "sw", "n", "e", "s", "w"]);

export function handleSpot(r, id) {
  return {
    x: r.left + (id.includes("w") ? 0 : id.includes("e") ? r.width : r.width / 2),
    y: r.top + (id.includes("n") ? 0 : id.includes("s") ? r.height : r.height / 2),
  };
}

/** What a press at a point takes hold of: a handle, "move", or "". */
export function gripAt(r, { x, y }, reach = 12) {
  for (const id of HANDLES) {
    const spot = handleSpot(r, id);
    // The whole side can be pulled, not just the dot in the middle of it.
    const near = id.length === 2 ? Math.hypot(x - spot.x, y - spot.y) <= reach : false;
    const along = id === "n" || id === "s" ? x > r.left && x < r.left + r.width : y > r.top && y < r.top + r.height;
    const across = Math.abs(id === "n" || id === "s" ? y - spot.y : x - spot.x) <= reach / 2;
    if (near || (id.length === 1 && along && across)) return id;
  }
  return x > r.left && x < r.left + r.width && y > r.top && y < r.top + r.height ? "move" : "";
}

const SMALLEST = 8;

/** Pull a handle to a point; the opposite side or corner stays put. */
export function pullArea(r, id, to, bounds, ratio = 0) {
  const right = r.left + r.width;
  const bottom = r.top + r.height;
  if (ratio && id.length === 2) {
    const fixed = { x: id.includes("w") ? right : r.left, y: id.includes("n") ? bottom : r.top };
    const point = {
      x: id.includes("w") ? Math.min(to.x, fixed.x - SMALLEST) : Math.max(to.x, fixed.x + SMALLEST),
      y: id.includes("n") ? Math.min(to.y, fixed.y - SMALLEST) : Math.max(to.y, fixed.y + SMALLEST),
    };
    return drawArea(fixed, point, bounds, ratio);
  }
  const left = id.includes("w") ? clamp(to.x, 0, right - SMALLEST) : r.left;
  const top = id.includes("n") ? clamp(to.y, 0, bottom - SMALLEST) : r.top;
  const newRight = id.includes("e") ? clamp(to.x, r.left + SMALLEST, bounds.width) : right;
  const newBottom = id.includes("s") ? clamp(to.y, r.top + SMALLEST, bounds.height) : bottom;
  const next = { left, top, width: newRight - left, height: newBottom - top };
  if (!ratio) return next;
  // A side pulled on a fixed shape: the other direction follows.
  if (id === "e" || id === "w") next.height = next.width / ratio;
  else next.width = next.height * ratio;
  const fit = Math.min(1, (bounds.width - next.left) / next.width, (bounds.height - next.top) / next.height);
  if (fit < 1) return drawArea({ x: left, y: top }, { x: left + next.width * fit, y: top + next.height * fit }, bounds, ratio);
  return next;
}

/**
 * Where the keys of a recording stand: under, over, right or left of the
 * area, a little closer when it is tight. null when there is no room at all.
 */
export function besideArea(area, box, room) {
  const right = area.left + area.width;
  const bottom = area.top + area.height;
  const fit = (at, size, most) => Math.max(8, Math.min(most - size - 8, at));
  const left = fit(area.left + (area.width - box.width) / 2, box.width, room.width);
  const top = fit(area.top + (area.height - box.height) / 2, box.height, room.height);
  for (const gap of [14, 7]) {
    if (bottom + gap + box.height <= room.height - 6) return { left, top: bottom + gap };
    if (area.top - gap - box.height >= 6) return { left, top: area.top - gap - box.height };
    if (right + gap + box.width <= room.width - 6) return { left: right + gap, top };
    if (area.left - gap - box.width >= 6) return { left: area.left - gap - box.width, top };
  }
  return null;
}

/**
 * Where a few small keys lie that belong to an area's lower right corner:
 * under it, beside it or over it, and inside it only when all of that is
 * taken. Never on its edge: there are the handles. `free` is where they may
 * be: { left, top, right, bottom }.
 */
export function keysBeside(area, box, free, gap = 14) {
  const right = area.left + area.width;
  const bottom = area.top + area.height;
  const x = clamp(right - box.width, free.left, free.right - box.width);
  const y = clamp(bottom - box.height, free.top, free.bottom - box.height);
  if (bottom + gap + box.height <= free.bottom) return { left: x, top: Math.max(free.top, bottom + gap) };
  if (right + gap + box.width <= free.right) return { left: Math.max(free.left, right + gap), top: y };
  if (area.top - gap - box.height >= free.top) return { left: x, top: Math.min(area.top - gap, free.bottom) - box.height };
  if (area.left - gap - box.width >= free.left) return { left: Math.min(area.left - gap, free.right) - box.width, top: y };
  const inset = gap + 8;
  return { left: clamp(Math.min(right, free.right) - inset - box.width, free.left, free.right - box.width), top: clamp(Math.min(bottom, free.bottom) - inset - box.height, free.top, free.bottom - box.height) };
}
