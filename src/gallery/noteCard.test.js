import test from "node:test";
import assert from "node:assert/strict";
import { whichNote } from "./noteCard.js";

const DAY = 24 * 60 * 60 * 1000;
const now = 1_800_000_000_000;

test("somebody from before the tour hears of it once; a new person took it", () => {
  assert.equal(whichNote({ now, since: now - 90 * DAY, captures: 40 }), "tour");
  assert.equal(whichNote({ now, since: now, captures: 0 }), "", "not in an empty Gallery");
  assert.equal(whichNote({ now, since: now - DAY, captures: 40, tourSeen: true }), "");
});

test("a review is asked for once, after real use, and not on the heels of the tour", () => {
  const used = { now, since: now - 6 * DAY, captures: 12, tourSeen: true };
  assert.equal(whichNote(used), "review");
  assert.equal(whichNote({ ...used, captures: 11 }), "");
  assert.equal(whichNote({ ...used, since: now - 4 * DAY }), "");
  assert.equal(whichNote({ ...used, said: { review: 1 } }), "");
  assert.equal(whichNote({ ...used, tourSeen: false, said: { tour: now - DAY } }), "");
  assert.equal(whichNote({ ...used, tourSeen: false, said: { tour: now - 3 * DAY } }), "review");
});
