/**
 * Liquid, drawn: round drops that pull a neck between them when they are
 * near, and run into one. Shapes only, as SVG path data, so they are tested
 * without a page. A drop is { x, y, r }.
 */
const at = (c, angle, r = c.r) => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
const n = (v) => v.toFixed(1);
const xy = (p) => `${n(p.x)} ${n(p.y)}`;

export const round = ({ x, y, r }) => (r > 0.3 ? `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z` : "");

/**
 * The neck between two drops; "" when they are too far apart for one, or one
 * lies in the other. `reach`: how far apart, in sums of their radii.
 */
export function neck(a, b, { reach = 1.9, full = 0.5 } = {}) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (a.r < 0.5 || b.r < 0.5 || d > (a.r + b.r) * reach || d <= Math.abs(a.r - b.r)) return "";
  // It thins as they part.
  const v = full * Math.min(1, 1.35 * (1 - d / ((a.r + b.r) * reach)) + 0.12);
  let u1 = 0;
  let u2 = 0;
  if (d < a.r + b.r) {
    u1 = Math.acos((a.r * a.r + d * d - b.r * b.r) / (2 * a.r * d));
    u2 = Math.acos((b.r * b.r + d * d - a.r * a.r) / (2 * b.r * d));
  }
  const to = Math.atan2(b.y - a.y, b.x - a.x);
  const lean = Math.acos((a.r - b.r) / d);
  const one = u1 + (lean - u1) * v;
  const two = Math.PI - u2 - (Math.PI - u2 - lean) * v;
  const p = [at(a, to + one), at(b, to + two), at(b, to - two), at(a, to - one)];
  const pull = Math.min(v * 2.4, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / (a.r + b.r)) * Math.min(1, (d * 2) / (a.r + b.r));
  const [h1, h2] = [a.r * pull, b.r * pull];
  const q = Math.PI / 2;
  const c = [at(p[0], to + one - q, h1), at(p[1], to + two + q, h2), at(p[2], to - two - q, h2), at(p[3], to - one + q, h1)];
  return `M${xy(p[0])}C${xy(c[0])} ${xy(c[1])} ${xy(p[1])}L${xy(p[2])}C${xy(c[2])} ${xy(c[3])} ${xy(p[3])}z`;
}

/** The way of something tossed from `a` to `b`: a point for each `t` in 0…1. */
export function toss(a, b, height = 0.24) {
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  const top = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y, (a.y + b.y) / 2 - far * height) };
  return (t) => {
    const s = 1 - t;
    return { x: s * s * a.x + 2 * s * t * top.x + t * t * b.x, y: s * s * a.y + 2 * s * t * top.y + t * t * b.y };
  };
}
