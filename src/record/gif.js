/**
 * A moving picture as a GIF, for the places that take no film.
 *
 * All of it shares one table of 255 colours, made from pictures all along
 * it. Of every picture only the part that changed is written, and what did
 * not change in there is see-through, so a page that stands still costs
 * next to nothing.
 *
 *   const gif = createGif(width, height, makePalette(pictures));
 *   gif.add(rgba, seconds);  …  gif.finish() → Blob
 */
const BINS = 32768; // 5 bits of each colour
const binOf = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/**
 * The colours that stand for a list of pictures (RGBA): as bytes, three
 * each. Boxes of colours are halved where they are widest and fullest, until
 * there are enough of them; each gives its average.
 */
export function makePalette(pictures, most = 255) {
  const count = new Uint32Array(BINS);
  const sums = [new Float64Array(BINS), new Float64Array(BINS), new Float64Array(BINS)];
  for (const px of pictures) {
    for (let i = 0; i < px.length; i += 4) {
      const bin = binOf(px[i], px[i + 1], px[i + 2]);
      count[bin]++;
      for (let c = 0; c < 3; c++) sums[c][bin] += px[i + c];
    }
  }
  const used = [];
  for (let bin = 0; bin < BINS; bin++) if (count[bin]) used.push(bin);
  const part = (bin, c) => (bin >> (10 - c * 5)) & 31;
  const measure = (bins) => {
    let axis = 0;
    let wide = -1;
    for (let c = 0; c < 3; c++) {
      let low = 31;
      let high = 0;
      for (const bin of bins) {
        const v = part(bin, c);
        if (v < low) low = v;
        if (v > high) high = v;
      }
      if (high - low > wide) [axis, wide] = [c, high - low];
    }
    const weight = bins.reduce((n, bin) => n + count[bin], 0);
    // Large plain areas must not take all the colours: their count is damped.
    return { bins, axis, wide, weight, worth: wide * Math.sqrt(weight) };
  };
  const boxes = used.length ? [measure(used)] : [];
  while (boxes.length < most) {
    let at = -1;
    boxes.forEach((box, i) => {
      if (box.wide > 0 && (at < 0 || box.worth > boxes[at].worth)) at = i;
    });
    if (at < 0) break;
    const { bins, axis, weight } = boxes[at];
    bins.sort((a, b) => part(a, axis) - part(b, axis));
    let half = 0;
    let cut = 0;
    while (cut < bins.length - 1 && half + count[bins[cut]] <= weight / 2) half += count[bins[cut++]];
    cut = Math.max(1, cut);
    boxes.splice(at, 1, measure(bins.slice(0, cut)), measure(bins.slice(cut)));
  }
  const out = new Uint8Array(Math.max(1, boxes.length) * 3);
  boxes.forEach(({ bins, weight }, i) => {
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(bins.reduce((n, bin) => n + sums[c][bin], 0) / weight);
  });
  return out;
}

/** GIF's own packing of a list of numbers below 256, in blocks of 255 bytes. */
export function pack(pixels) {
  const out = [8];
  let block = [];
  let bits = 0;
  let held = 0;
  const HASH = 5003;
  const keys = new Int32Array(HASH);
  const codes = new Int16Array(HASH);
  const CLEAR = 256;
  let next = 0;
  let size = 0;
  const byte = (b) => {
    block.push(b);
    if (block.length < 255) return;
    out.push(255, ...block);
    block = [];
  };
  const write = (code) => {
    held |= code << bits;
    bits += size;
    while (bits >= 8) {
      byte(held & 255);
      held >>>= 8;
      bits -= 8;
    }
  };
  const fresh = () => {
    keys.fill(-1);
    next = CLEAR + 2;
    size = 9;
  };
  fresh();
  write(CLEAR);
  let run = pixels[0] ?? 0;
  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i];
    const key = (run << 8) | c;
    let h = ((c << 4) ^ run) % HASH;
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) % HASH;
    if (keys[h] === key) {
      run = codes[h];
      continue;
    }
    write(run);
    run = c;
    if (next > 4095) {
      write(CLEAR);
      fresh();
      continue;
    }
    keys[h] = key;
    codes[h] = next;
    if (next === 1 << size && size < 12) size++;
    next++;
  }
  write(run);
  write(CLEAR + 1);
  if (bits > 0) byte(held & 255);
  if (block.length) out.push(block.length, ...block);
  out.push(0);
  return new Uint8Array(out);
}

const two = (n) => [n & 255, (n >> 8) & 255];

export function createGif(width, height, palette) {
  const NONE = palette.length / 3; // the colour that lets the last picture show
  const colours = new Uint8Array(768);
  colours.set(palette);
  const parts = [
    new Uint8Array([...new TextEncoder().encode("GIF89a"), ...two(width), ...two(height), 0xf7, 0, 0]),
    colours,
    // Over and over.
    new Uint8Array([0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0]),
  ];
  const nearest = new Int16Array(BINS).fill(-1);
  const find = (r, g, b) => {
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < palette.length; i += 3) {
      const d = 2 * (palette[i] - r) ** 2 + 4 * (palette[i + 1] - g) ** 2 + 3 * (palette[i + 2] - b) ** 2;
      if (d < least) [best, least] = [i / 3, d];
    }
    return best;
  };
  let last = null; // what is showing, as numbers of colours
  let waiting = null; // the last change: { x, y, w, h, pixels, time }
  let owed = 0; // what rounding to hundredths left over
  const flush = () => {
    if (!waiting) return;
    const { x, y, w, h, pixels, time } = waiting;
    const hundredths = Math.max(2, Math.round((time + owed) * 100));
    owed += time - hundredths / 100;
    parts.push(new Uint8Array([0x21, 0xf9, 4, 0x05, ...two(hundredths), NONE, 0, 0x2c, ...two(x), ...two(y), ...two(w), ...two(h), 0]), pack(pixels));
    waiting = null;
  };
  return {
    add(rgba, seconds) {
      const now = new Uint8Array(width * height);
      for (let i = 0, p = 0; i < now.length; i++, p += 4) {
        const bin = binOf(rgba[p], rgba[p + 1], rgba[p + 2]);
        if (nearest[bin] < 0) nearest[bin] = find(rgba[p], rgba[p + 1], rgba[p + 2]);
        now[i] = nearest[bin];
      }
      let [left, top, right, bottom] = [width, height, -1, -1];
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i++) {
          if (last && last[i] === now[i]) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          bottom = y;
        }
      }
      if (right < 0) {
        waiting.time += seconds;
        return;
      }
      flush();
      const w = right - left + 1;
      const h = bottom - top + 1;
      const pixels = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (top + y) * width + left + x;
          pixels[y * w + x] = last && last[i] === now[i] ? NONE : now[i];
        }
      }
      waiting = { x: left, y: top, w, h, pixels, time: seconds };
      last = now;
    },
    finish() {
      flush();
      return new Blob([...parts, new Uint8Array([0x3b])], { type: "image/gif" });
    },
  };
}
