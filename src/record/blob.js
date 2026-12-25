/**
 * The person's round picture: where it lies, how large it is and what shape it
 * has. The page (capture/stage.js) and the film (painter.js) both ask here, so
 * the one on the page and the one in the film are the same to the pixel.
 *
 *   face   { x, y, size, shape, mirror }: x and y from 0 to 1 are how far it is
 *          from one side to the other, size is its share of the shorter side
 */
export const FACE_SHAPES = ["round", "drop", "soft", "wide"];
export const FACE_SIZES = [0.17, 0.24, 0.36, 0.56];
export const DEFAULT_FACE = Object.freeze({ x: 1, y: 1, size: 0.24, shape: "round", mirror: true });

const share = (v, or, from = 0, to = 1) => (Number.isFinite(v) ? Math.min(to, Math.max(from, v)) : or);
export const normalizeFace = (raw) => ({
  x: share(raw?.x, DEFAULT_FACE.x),
  y: share(raw?.y, DEFAULT_FACE.y),
  size: share(raw?.size, DEFAULT_FACE.size, 0.1, 0.7),
  shape: FACE_SHAPES.includes(raw?.shape) ? raw.shape : DEFAULT_FACE.shape,
  mirror: raw?.mirror !== false,
});

/** How wide and high a shape is, as shares of its size. */
const SIDES = { wide: [1.42, 0.88] };

/** Where the face lies in a room (a window, an area, a film), and how far it can go. */
export function placeIn(face, { width, height }) {
  const short = Math.min(width, height);
  const size = Math.min(short * 0.7, Math.max(Math.min(72, short * 0.42), short * face.size));
  const gap = Math.round(short * 0.028);
  const [w, h] = (SIDES[face.shape] || [1, 1]).map((s) => Math.round(Math.min(size * s, width - 2 * gap)));
  const free = { x: Math.max(0, width - w - 2 * gap), y: Math.max(0, height - h - 2 * gap) };
  return { x: Math.round(gap + free.x * face.x), y: Math.round(gap + free.y * face.y), width: w, height: h, gap, free };
}

/** The other way round: the shares for a face that was put at a point. */
export function sharesAt(face, room, x, y) {
  const { gap, free } = placeIn(face, room);
  return { x: free.x ? share((x - gap) / free.x, 1) : 0.5, y: free.y ? share((y - gap) / free.y, 1) : 0.5 };
}

/** The white rim round it. */
export const rimOf = ({ width, height }) => Math.max(2, Math.round(Math.min(width, height) * 0.018));

const f = (v) => Number(v.toFixed(2));

/** A drop at rest: round, and nowhere quite the same. */
function drop(w, h) {
  const reach = [0.95, 1, 0.93, 0.98, 1, 0.94, 0.99, 0.95];
  const at = reach.map((r, i) => {
    const a = (i / reach.length) * 2 * Math.PI - 0.35;
    return [w / 2 + (w / 2) * r * Math.cos(a), h / 2 + (h / 2) * r * Math.sin(a)];
  });
  const n = at.length;
  const by = 0.177; // how far the curve reaches out from each point
  return `M${at[0].map(f).join(" ")}${at
    .map((p, i) => {
      const [before, next, after] = [at[(i + n - 1) % n], at[(i + 1) % n], at[(i + 2) % n]];
      const a = [p[0] + (next[0] - before[0]) * by, p[1] + (next[1] - before[1]) * by];
      const b = [next[0] - (after[0] - p[0]) * by, next[1] - (after[1] - p[1]) * by];
      return `C${[...a, ...b, ...next].map(f).join(" ")}`;
    })
    .join("")}Z`;
}

/** Soft corners that begin early, as on everything here. */
function soft(w, h, r) {
  const k = r * 0.34;
  return `M${f(r)} 0H${f(w - r)}C${f(w - k)} 0 ${f(w)} ${f(k)} ${f(w)} ${f(r)}V${f(h - r)}C${f(w)} ${f(h - k)} ${f(w - k)} ${f(h)} ${f(w - r)} ${f(h)}H${f(r)}C${f(k)} ${f(h)} 0 ${f(h - k)} 0 ${f(h - r)}V${f(r)}C0 ${f(k)} ${f(k)} 0 ${f(r)} 0Z`;
}

/** Its outline as an SVG path, for CSS and for a canvas. */
export function pathOf(shape, w, h) {
  if (shape === "drop") return drop(w, h);
  if (shape === "soft") return soft(w, h, Math.min(w, h) * 0.36);
  if (shape === "wide") return soft(w, h, Math.min(w, h) * 0.24);
  return `M0 ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 ${f(w)} ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 0 ${f(h / 2)}Z`;
}

/** The part of a picture that fills a box, from its middle. */
export function fillOf(width, height, box) {
  const scale = Math.max(box.width / width, box.height / height);
  const w = box.width / scale;
  const h = box.height / scale;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
