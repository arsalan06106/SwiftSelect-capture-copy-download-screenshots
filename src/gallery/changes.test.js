import test from "node:test";
import assert from "node:assert/strict";
import { changedAreas, boxesOf } from "./changes.js";

const W = 160;
/** A page of stripes, no two rows of cells alike; `paint` changes it. */
function page(rows, paint = () => null) {
  const height = rows.length * 8;
  const data = new Uint8ClampedArray(W * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < W; x++) {
      const base = (rows[y >> 3] * 53 + (x >> 4) * 29) % 200;
      const v = paint(x, y) ?? base;
      data.set([v, v, v, 255], (y * W + x) * 4);
    }
  }
  return { data, height };
}
const rows = Array.from({ length: 20 }, (_, i) => i + 1);

test("the same picture has no changes, noise included", () => {
  assert.deepEqual(changedAreas(page(rows), page(rows), W), { a: [], b: [], count: 0, share: 0 });
  const noisy = page(rows);
  for (let i = 0; i < noisy.data.length; i++) if (i % 4 !== 3) noisy.data[i] += (i * 7) % 5;
  assert.deepEqual(changedAreas(page(rows), noisy, W).b, []);
});

test("two spots far apart are two areas, two near each other are one", () => {
  const spots = (x, y) => (((x >= 16 && x < 32) || (x >= 40 && x < 56) || (x >= 120 && x < 136)) && y >= 64 && y < 80 ? 250 : null);
  const { a, b } = changedAreas(page(rows), page(rows, spots), W);
  assert.deepEqual(b, [{ x: 16, y: 64, width: 40, height: 16 }, { x: 120, y: 64, width: 16, height: 16 }]);
  assert.deepEqual(a, b);
});

test("rows put in are marked on the new one alone, what moved down is not", () => {
  const more = [...rows.slice(0, 5), 101, 102, 103, ...rows.slice(5)];
  const { a, b } = changedAreas(page(rows), page(more), W);
  assert.deepEqual(a, []);
  assert.deepEqual(b, [{ x: 0, y: 40, width: W, height: 24 }]);
  const gone = changedAreas(page(more), page(rows), W);
  assert.deepEqual([gone.a.length, gone.b.length], [1, 0]);
});

test("a page that only grew at its end", () => {
  const { a, b } = changedAreas(page(rows), page([...rows, 101, 102]), W);
  assert.deepEqual(a, []);
  assert.deepEqual(b, [{ x: 0, y: 160, width: W, height: 16 }]);
});

test("boxes that end up over each other become one", () => {
  // An L and a cell in its corner: apart as cells, together as boxes.
  const cells = Uint8Array.from("1000010000100001111100000".split(""), Number);
  cells[4] = 1;
  assert.deepEqual(boxesOf(cells, 5, 5, 1), [{ l: 0, t: 0, r: 5, b: 4 }]);
});

test("a small change below what was put in is marked where it is on each", () => {
  const spot = (at) => (x, y) => (x >= 40 && x < 48 && y >= at && y < at + 8 ? 250 : null);
  const longer = [...rows.slice(0, 5), 101, 102, 103, ...rows.slice(5)];
  const { a, b, count } = changedAreas(page(rows), page(longer, spot(104)), W);
  assert.deepEqual(a, [{ x: 40, y: 80, width: 8, height: 8 }]);
  assert.deepEqual(b, [{ x: 0, y: 40, width: W, height: 24 }, { x: 40, y: 104, width: 8, height: 8 }]);
  assert.equal(count, 2);
});

test("noise that goes both ways is not a change, a pale letter is", () => {
  const noise = (x, y) => 200 + ((x + y) % 2 ? 14 : -14);
  assert.equal(changedAreas(page(rows, () => 200), page(rows, noise), W).count, 0);
  const letter = (x, y) => (x >= 32 && x < 36 && y >= 48 && y < 52 ? 188 : 200);
  assert.equal(changedAreas(page(rows, () => 200), page(rows, letter), W).count, 1);
});
