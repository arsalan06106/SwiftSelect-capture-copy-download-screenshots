import test from "node:test";
import assert from "node:assert/strict";
import { BAR_KEYS, DEFAULT_BAR, LOCKED, MOST_KEYS, SETS, moveKey, normalizeBar } from "./barKeys.js";
import { addStep, habitOf } from "./habit.js";

test("whatever was stored, the bar can be shown", () => {
  assert.deepEqual(normalizeBar(undefined), [...DEFAULT_BAR]);
  assert.deepEqual(normalizeBar(["record", "nonsense", "record", LOCKED]), [LOCKED, "record"]);
  assert.deepEqual(normalizeBar([]), [LOCKED]);
  assert.deepEqual(normalizeBar(["capture-visible", "capture-text", "capture-full", "annotate", "convert", "gallery"]), [...DEFAULT_BAR], "the bar of before");
  assert.deepEqual(normalizeBar(["capture-visible", "capture-text", "capture-full", "convert", "gallery"]), [...DEFAULT_BAR], "and the one before that");
  assert.deepEqual(normalizeBar(["capture-visible", "capture-full", "capture-text", "annotate", "draw", "record"]), [...DEFAULT_BAR], "and the one with Draw on it");
  assert.equal(normalizeBar(BAR_KEYS.map((k) => k.id)).length, MOST_KEYS);
});

test("keys go to a place and off the bar, but for the locked one", () => {
  const bar = [LOCKED, "capture-text", "annotate"];
  assert.deepEqual(moveKey(bar, "annotate", 1), [LOCKED, "annotate", "capture-text"]);
  assert.deepEqual(moveKey(bar, "record", 0), [LOCKED, "record", "capture-text", "annotate"]);
  assert.deepEqual(moveKey(bar, "annotate", -1), [LOCKED, "capture-text"]);
  assert.deepEqual(moveKey(bar, LOCKED, -1), bar);
  const full = normalizeBar(BAR_KEYS.map((k) => k.id));
  assert.deepEqual(moveKey(full, "record", 2), full);
  assert.equal(moveKey(full, full[3], 1).length, MOST_KEYS);
});

test("the same spot twice in a row is offered, until something else is done", () => {
  const at = (x, y = 40) => ({ do: "picture", rect: { x, y, width: 300, height: 200 }, at: 1000 });
  const after = (...steps) => habitOf(steps.reduce(addStep, []), 2000);
  assert.equal(after(at(100)), null, "once is not again");
  assert.deepEqual(after(at(100), at(104)), at(104), "by hand near enough, the newest of them");
  assert.equal(after(at(100), { ...at(100), do: "words" }), null, "another thing in the same spot");
  assert.equal(after(at(100), at(160)), null, "another spot");
  assert.equal(after(at(100), at(100), { do: "full", at: 1000 }), null, "gone after any other step");
  assert.equal(after({ do: "full", at: 1000 }, { do: "full", at: 1000 }), null, "never a whole way to capture");
  assert.equal(habitOf([at(100), at(100)], 1000 + 31 * 60000), null, "and not for ever");
});

test("the ready-made bars can all be shown as they are", () => {
  assert.ok(SETS.length >= 4);
  for (const { bar } of SETS) assert.deepEqual(normalizeBar(bar), [...bar]);
  assert.equal(new Set(SETS.map(({ bar }) => String(bar))).size, SETS.length);
});
