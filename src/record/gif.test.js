import test from "node:test";
import assert from "node:assert/strict";
import { createGif, makePalette, pack } from "./gif.js";

/** What pack() made, read back. */
function unpack(bytes) {
  const data = [];
  for (let at = 1; bytes[at]; at += bytes[at] + 1) data.push(...bytes.subarray(at + 1, at + 1 + bytes[at]));
  const out = [];
  let [bits, held, at, size] = [0, 0, 0, 9];
  let table = [];
  let last = null;
  const fresh = () => {
    table = Array.from({ length: 258 }, (_, i) => [i]);
    [size, last] = [9, null];
  };
  fresh();
  for (;;) {
    while (bits < size) {
      held |= data[at++] << bits;
      bits += 8;
    }
    const code = held & ((1 << size) - 1);
    held >>>= size;
    bits -= size;
    if (code === 257) return out;
    if (code === 256) {
      fresh();
      continue;
    }
    const run = table[code] || [...last, last[0]];
    out.push(...run);
    if (last && table.length < 4096) table.push([...last, run[0]]);
    if (table.length === 1 << size && size < 12) size++;
    last = run;
  }
}
const paint = (w, h, colour) => Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : colour((i >> 2) % w, Math.floor((i >> 2) / w))[i % 4]));

test("what is packed comes out the same", () => {
  const plain = new Uint8Array(5000).fill(7);
  let seed = 1;
  const noise = Uint8Array.from({ length: 60000 }, () => (seed = (seed * 48271) % 2147483647) & 255);
  for (const pixels of [new Uint8Array([3]), plain, noise]) assert.deepEqual(unpack(pack(pixels)), [...pixels]);
});

test("few colours are kept exactly, many are thinned out", () => {
  const flag = paint(40, 30, (x) => (x < 20 ? [255, 255, 255] : [230, 56, 68]));
  const two = [...makePalette([flag])];
  assert.equal(two.length, 6);
  assert.deepEqual([two.slice(0, 3), two.slice(3)].sort(), [[230, 56, 68], [255, 255, 255]]);
  const wide = paint(256, 256, (x, y) => [x, y, (x + y) >> 1]);
  assert.equal(makePalette([wide]).length, 765);
});

test("only what changed is written, and a still picture just lasts longer", async () => {
  const at = (n) => paint(60, 40, (x, y) => (x >= n && x < n + 5 && y >= 10 && y < 15 ? [20, 90, 220] : [255, 255, 255]));
  const gif = createGif(60, 40, makePalette([at(0)]));
  gif.add(at(0), 0.1);
  gif.add(at(0), 0.1);
  gif.add(at(8), 0.1);
  const bytes = new Uint8Array(await gif.finish().arrayBuffer());
  assert.equal(String.fromCharCode(...bytes.subarray(0, 6)), "GIF89a");
  const views = [];
  for (let i = 13 + 768; i < bytes.length - 12; i++) {
    if (bytes[i] !== 0x21 || bytes[i + 1] !== 0xf9 || bytes[i + 8] !== 0x2c) continue;
    const n = (k) => bytes[i + k] | (bytes[i + k + 1] << 8);
    views.push({ wait: n(4), x: n(9), y: n(11), w: n(13), h: n(15) });
  }
  assert.deepEqual(views, [
    { wait: 20, x: 0, y: 0, w: 60, h: 40 },
    { wait: 10, x: 0, y: 10, w: 13, h: 5 },
  ]);
  assert.equal(bytes.at(-1), 0x3b);
});
