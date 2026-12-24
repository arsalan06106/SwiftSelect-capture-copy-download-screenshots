/**
 * What changed between two captures of the same thing. Works on RGBA bytes
 * and in cells of a few pixels, so the noise of JPEG files does not count.
 *
 * Pages grow and shrink: when the two are not equally tall, the taller one is
 * taken to have something put in at one place, and what lies below it to have
 * moved down.
 */
export const CELL = 8;
/**
 * The noise of a JPEG file lies around every letter and goes both ways, so it
 * is gone from an average; a change stays. Measured on captures saved at 60 to
 * 95 % quality: noise moves the light of a quarter cell by 2 to 6 and the
 * colour of a cell by 6 to 8, and the smallest letter in pale grey by 9.
 */
const LIGHT = 6;
const COLOUR = 10;
/** A fine pattern turned inside out keeps its average, yet every pixel is far off. */
const PIXELS = 40;
const HALF = CELL / 2;

const EMPTY = { a: [], b: [], count: 0, share: 0 };

function cellDiffers(a, b, width, x, ya, yb, w, h) {
  const light = [0, 0, 0, 0];
  let red = 0;
  let blue = 0;
  let far = 0;
  for (let row = 0; row < h; row++) {
    let i = ((ya + row) * width + x) * 4;
    let j = ((yb + row) * width + x) * 4;
    const half = row < HALF ? 0 : 2;
    for (let n = 0; n < w; n++, i += 4, j += 4) {
      const r = a[i] - b[j];
      const g = a[i + 1] - b[j + 1];
      const u = a[i + 2] - b[j + 2];
      if (!r && !g && !u) continue;
      const y = 0.299 * r + 0.587 * g + 0.114 * u;
      light[half + (n < HALF ? 0 : 1)] += y;
      red += r - y;
      blue += u - y;
      far += Math.max(Math.abs(r), Math.abs(g), Math.abs(u));
    }
  }
  const area = w * h;
  if (far > PIXELS * area || Math.max(Math.abs(red), Math.abs(blue)) > COLOUR * area) return true;
  for (let q = 0; q < 4; q++) {
    const wide = q & 1 ? w - HALF : Math.min(HALF, w);
    const tall = q & 2 ? h - HALF : Math.min(HALF, h);
    if (wide <= 0 || tall <= 0) continue;
    // Fewer pixels to average, more noise left.
    const n = wide * tall;
    if (Math.abs(light[q]) > LIGHT * n * Math.sqrt((HALF * HALF) / n)) return true;
  }
  return false;
}

/** Boxes around cells that touch, or nearly do: `reach` cells apart. */
export function boxesOf(cells, cols, rows, reach = 2) {
  const seen = new Uint8Array(cells.length);
  const boxes = [];
  for (let first = 0; first < cells.length; first++) {
    if (!cells[first] || seen[first]) continue;
    const box = { l: cols, t: rows, r: 0, b: 0 };
    const stack = [first];
    seen[first] = 1;
    while (stack.length) {
      const at = stack.pop();
      const x = at % cols;
      const y = (at - x) / cols;
      box.l = Math.min(box.l, x);
      box.t = Math.min(box.t, y);
      box.r = Math.max(box.r, x + 1);
      box.b = Math.max(box.b, y + 1);
      for (let ny = Math.max(0, y - reach); ny <= Math.min(rows - 1, y + reach); ny++) {
        for (let nx = Math.max(0, x - reach); nx <= Math.min(cols - 1, x + reach); nx++) {
          const n = ny * cols + nx;
          if (cells[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    boxes.push(box);
  }
  // Boxes that came to lie over each other are one.
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [p, q] = [boxes[i], boxes[j]];
      if (p.l > q.r || q.l > p.r || p.t > q.b || q.t > p.b) continue;
      boxes[i] = { l: Math.min(p.l, q.l), t: Math.min(p.t, q.t), r: Math.max(p.r, q.r), b: Math.max(p.b, q.b) };
      boxes.splice(j, 1);
      i = -1;
      break;
    }
  }
  return boxes;
}

/**
 * The row of the shorter picture where the taller one has `more` rows put in:
 * the cut that leaves the least difference, above it row for row and below it
 * moved down.
 */
function cutAt(short, tall, width, more) {
  const STEP = 12; // every third pixel says enough
  const line = width * 4;
  const apart = (y, by) => {
    let sum = 0;
    for (let i = y * line, j = (y + by) * line, end = i + line; i < end; i += STEP, j += STEP) {
      sum += Math.abs(short.data[i] - tall.data[j]) + Math.abs(short.data[i + 1] - tall.data[j + 1]) + Math.abs(short.data[i + 2] - tall.data[j + 2]);
    }
    return sum;
  };
  // Moving the cut down a row takes that row from "moved" to "in place".
  let cut = 0;
  let now = 0;
  let least = 0;
  for (let y = 0; y < short.height; y++) {
    now += apart(y, 0) - apart(y, more);
    if (now <= least) [least, cut] = [now, y + 1];
  }
  return cut;
}

/**
 * a, b: { data, height } of the same `width`. Gives the changed areas on
 * each, { x, y, width, height }, how many there are, the one that is `gone` from
 * the second, and the share of the picture that changed.
 */
export function changedAreas(a, b, width) {
  const cols = Math.ceil(width / CELL);
  const both = Math.min(a.height, b.height);
  if (!cols || !both) return EMPTY;
  const more = Math.abs(a.height - b.height);
  const cut = !more ? both : a.height < b.height ? cutAt(a, b, width, more) : cutAt(b, a, width, more);
  const [downA, downB] = a.height > b.height ? [more, 0] : [0, more];

  const out = { a: [], b: [], count: 0, share: 0 };
  const add = (from, to, byA, byB) => {
    const rows = Math.ceil((to - from) / CELL);
    const cells = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const y = from + r * CELL;
      const h = Math.min(CELL, to - y);
      for (let c = 0; c < cols; c++) {
        if (cellDiffers(a.data, b.data, width, c * CELL, y + byA, y + byB, Math.min(CELL, width - c * CELL), h)) cells[r * cols + c] = 1;
      }
    }
    for (const box of boxesOf(cells, cols, rows)) {
      const y = from + box.t * CELL;
      const area = { x: box.l * CELL, width: Math.min(width, box.r * CELL) - box.l * CELL, height: Math.min(to, from + box.b * CELL) - y };
      out.a.push({ ...area, y: y + byA });
      out.b.push({ ...area, y: y + byB });
      out.count++;
    }
  };
  add(0, cut, 0, 0);
  if (more) {
    const strip = { x: 0, y: cut, width, height: more };
    (a.height > b.height ? out.a : out.b).push(strip);
    if (a.height > b.height) out.gone = strip;
    out.count++;
    add(cut, both, downA, downB);
  }
  const size = (list) => list.reduce((n, r) => n + r.width * r.height, 0);
  out.share = Math.max(size(out.a) / (width * a.height), size(out.b) / (width * b.height));
  return out;
}
