import { test } from "node:test";
import assert from "node:assert/strict";
import { gapsIn } from "./gaps.js";

test("where sound is missing is found, and times that are only badly noted are not taken for it", () => {
  // As Chrome records: bits of 60 ms, noted 64 and 55 ms apart by turns.
  const times = Array.from({ length: 400 }, (_, i) => i * 0.06 + (i % 2) * 0.0045);
  assert.deepEqual(gapsIn(times), []);
  const slept = times.map((t, i) => t + (i >= 100 ? 7 : 0) + (i >= 300 ? 1.5 : 0));
  const gaps = gapsIn(slept);
  assert.equal(gaps.length, 2);
  for (const [i, [at, long]] of [[6, 7], [18, 1.5]].entries()) {
    assert.ok(Math.abs(gaps[i].at - at) < 0.06, `at ${gaps[i].at}`);
    assert.ok(Math.abs(gaps[i].long - long) < 0.01, `for ${gaps[i].long}`);
  }
  assert.deepEqual(gapsIn([]), []);
  assert.deepEqual(gapsIn([3]), []);
});
