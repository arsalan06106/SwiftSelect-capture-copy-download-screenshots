import test from "node:test";
import assert from "node:assert/strict";
import { neck, round, toss } from "./liquid.js";

const numbers = (path) => path.match(/-?\d+(\.\d+)?/g).map(Number);

test("a neck joins two drops that are near, and lets go of those that are far", () => {
  const a = { x: 0, y: 0, r: 20 };
  assert.ok(neck(a, { x: 34, y: 0, r: 14 }), "close enough");
  assert.equal(neck(a, { x: 400, y: 0, r: 14 }), "", "too far");
  assert.equal(neck(a, { x: 2, y: 0, r: 8 }), "", "one inside the other needs none");
  assert.equal(neck(a, { x: 30, y: 0, r: 0 }), "", "nothing to join");
});

test("paths hold only real numbers", () => {
  for (const path of [round({ x: 5, y: 6, r: 7 }), neck({ x: 0, y: 0, r: 20 }, { x: 25, y: 25, r: 12 })]) assert.ok(numbers(path).every(Number.isFinite), path);
  assert.doesNotMatch(neck({ x: 0, y: 0, r: 20 }, { x: 25, y: 25, r: 12 }), /NaN/);
});

test("a toss starts here, ends there, and goes over the top on the way", () => {
  const way = toss({ x: 0, y: 100 }, { x: 200, y: 80 }, 60);
  assert.deepEqual([way(0).x, way(0).y], [0, 100]);
  assert.ok(Math.abs(way(1).x - 200) < 1e-6 && Math.abs(way(1).y - 80) < 1e-6);
  assert.ok(way(0.5).y < 80);
});
