import test from "node:test";
import assert from "node:assert/strict";
import { describeOutcome, milestone } from "./deliver.js";

const say = (o) => describeOutcome({ copy: false, save: false, copied: false, saved: false, kept: true, ...o });

test("the message says what happened, not what was asked for", () => {
  assert.equal(say({ copy: true, save: true, copied: true, saved: true }).text, "Copied & Saved");
  assert.equal(say({ copy: true, save: true, copied: true }).text, "Copied (Save Blocked)");
  assert.equal(say({ copy: true, saved: true }).text, "Saved (Clipboard Blocked)");
  assert.equal(say({ copy: true, saved: true, large: true }).text, "Saved (Too Large to Copy)");
  assert.equal(say({ save: true, saved: true, long: true }).text, "Page Saved");
  assert.equal(say({}).text, "Saved to Gallery");
});

test("only losing the picture altogether is an error", () => {
  assert.equal(say({ copy: true, save: true }).type, "success");
  assert.equal(say({ copy: true, save: true, kept: false }).type, "error");
});

test("the first capture and the round numbers get a word", () => {
  assert.equal(milestone(1), "Your very first capture");
  assert.equal(milestone(1000), "Your 1,000th capture");
  assert.equal(milestone(20000), "Your 20,000th capture");
  for (const id of [0, false, true, 2, 99, 101]) assert.equal(milestone(id), "");
});
