import test from "node:test";
import assert from "node:assert/strict";
import { BAR_KEYS, DEFAULT_BAR, LOCKED, MOST_KEYS, moveKey, normalizeBar } from "./barKeys.js";
import { addStep, habitOf } from "./habit.js";

test("whatever was stored, the bar can be shown", () => {
  assert.deepEqual(normalizeBar(undefined), [...DEFAULT_BAR]);
  assert.deepEqual(normalizeBar(["record", "nonsense", "record", LOCKED]), [LOCKED, "record"]);
  assert.deepEqual(normalizeBar([]), [LOCKED]);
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

test("a step done three times lately is a habit, by hand near enough", () => {
  const at = (x, y = 40) => ({ do: "picture", rect: { x, y, width: 300, height: 200 } });
  let steps = [];
  for (const step of [at(100), at(104), { do: "full" }]) steps = addStep(steps, step);
  assert.equal(habitOf(steps), null, "twice is not a habit");
  steps = addStep(steps, at(98));
  assert.deepEqual(habitOf(steps), at(98), "the newest of them");
  assert.equal(habitOf([at(100), at(100), { ...at(100), do: "words" }]), null, "another thing in the same spot");
  assert.equal(habitOf([at(100), at(160), at(220)]), null, "other spots");
  for (let i = 0; i < 4; i++) steps = addStep(steps, { do: ["full", "text", "visible", "panel"][i] });
  assert.equal(habitOf(steps), null, "and it is forgotten again");
});
