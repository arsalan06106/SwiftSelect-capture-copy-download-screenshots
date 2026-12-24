import test from "node:test";
import assert from "node:assert/strict";
import { layoutRows, rowsBetween } from "./cardWindow.js";

const isHead = (e) => e === "h";
const sizes = { cols: 3, card: 100, head: 30, gap: 10 };

test("headings take a row, cards fill rows, a new heading breaks one", () => {
  const { rows, height } = layoutRows(["h", 1, 2, 3, 4, "h", 5], isHead, sizes);
  assert.deepEqual(rows.map((r) => [r.from, r.to, r.top]), [[0, 1, 0], [1, 4, 40], [4, 5, 150], [5, 6, 260], [6, 7, 300]]);
  assert.equal(height, 400);
  assert.deepEqual(layoutRows([], isHead, sizes), { rows: [], height: 0 });
});

test("the rows on screen are found, edges included", () => {
  const { rows } = layoutRows(Array.from({ length: 300 }, (_, i) => i), isHead, sizes);
  assert.equal(rows.length, 100);
  assert.deepEqual(rowsBetween(rows, 0, 100), [0, 1]);
  assert.deepEqual(rowsBetween(rows, 99, 111), [0, 2]);
  assert.deepEqual(rowsBetween(rows, 105, 109), [1, 1], "the gap between two rows holds none");
  assert.deepEqual(rowsBetween(rows, -500, -1), [0, 0]);
  assert.deepEqual(rowsBetween(rows, 1e6, 2e6), [100, 100]);
  // Every stretch is covered: nothing on screen is ever missing.
  for (let top = 0; top < 10990; top += 37) {
    const [a, b] = rowsBetween(rows, top, top + 250);
    assert.ok(rows[a].top <= top + 110 && (b === 100 || rows[b].top >= top + 250));
  }
});
