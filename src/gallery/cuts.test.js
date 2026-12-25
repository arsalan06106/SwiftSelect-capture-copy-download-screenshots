import test from "node:test";
import assert from "node:assert/strict";
import { cutAt, jumpFrom, lengthOf, partsOf, quietIn, tidy, toKept, toWhole } from "./cuts.js";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.03, `${msg || ""} ${a} | ${b}`);

test("gaps that touch are one, and one at an end is that end", () => {
  assert.deepEqual(tidy({ from: 0, to: 20, gaps: [[8, 9], [5, 6], [5.9, 7], [40, 41]] }), { from: 0, to: 20, gaps: [[5, 7], [8, 9]] });
  assert.deepEqual(tidy({ from: 0, to: 20, gaps: [[0.1, 2], [19, 19.9]] }), { from: 2, to: 19, gaps: [] });
});

test("what stays, and where a moment of it lies", () => {
  const cut = { from: 1, to: 10, gaps: [[3, 5], [7, 8]] };
  const parts = partsOf(cut);
  assert.deepEqual(parts, [[1, 3], [5, 7], [8, 10]]);
  assert.equal(lengthOf(parts), 6);
  assert.deepEqual([0, 2, 4, 6, 9, 12].map((t) => toKept(parts, t)), [0, 1, 2, 3, 5, 6]);
  assert.deepEqual([0, 1, 2, 3.5, 5].map((t) => toWhole(parts, t)), [1, 2, 5, 6.5, 9]);
  assert.deepEqual([2, 3.2, 7.5, 10].map((t) => jumpFrom(parts, t)), [null, 5, 8, Infinity]);
});

test("a new gap stays inside the part it is made in", () => {
  const whole = { from: 0, to: 10, gaps: [] };
  assert.deepEqual(cutAt(whole, 5), [5, 5.8]);
  const [a, b] = cutAt(whole, 10);
  assert.ok(a > 9 && b <= 10);
  assert.equal(cutAt({ from: 0, to: 10, gaps: [[4, 6]] }, 5), null);
});

test("silence is found, with a breath left at each side", () => {
  const levels = [];
  const say = (seconds, level) => {
    for (let i = 0; i < seconds * 50; i++) levels.push(level * (0.6 + 0.4 * Math.abs(Math.sin(i))));
  };
  say(1.5, 0.004);
  say(2, 0.5);
  say(0.5, 0.004); // only a breath
  say(2, 0.4);
  say(3, 0.004);
  say(1, 0.5);
  const quiet = quietIn(levels, 50);
  assert.equal(quiet.length, 2);
  near(quiet[0][0], 0);
  near(quiet[0][1], 1.28);
  near(quiet[1][0], 6.22);
  near(quiet[1][1], 8.78);
  assert.deepEqual(quietIn(new Float32Array(500), 50), [], "a film nobody speaks in is not cut to nothing");
});
