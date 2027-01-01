import assert from "node:assert/strict";
import { test } from "node:test";
import { momentAt, pull, timeOf, viewOf } from "./span.js";
import { momentJob } from "../video/rules.js";

test("a press takes the ten seconds that were just seen", () => {
  assert.deepEqual(momentAt(60, 300), { from: 50, to: 60 });
  assert.deepEqual(momentAt(2, 300), { from: 0, to: 10 }, "at the start, the first ones");
  assert.deepEqual(momentAt(4, 6), { from: 0, to: 5.85 }, "a short film, nearly all of it");
  assert.equal(momentAt(300, 300).to, 299.85, "never its very end, where the next one begins");
});

test("the line has room on both sides, and ends where the film does", () => {
  assert.deepEqual(viewOf({ from: 50, to: 60 }, 300), { start: 40, wide: 30 });
  assert.equal(viewOf({ from: 0, to: 10 }, 300).start, 0);
  assert.equal(viewOf({ from: 285, to: 295 }, 300).start, 270);
  assert.deepEqual(viewOf({ from: 0, to: 8 }, 8), { start: 0, wide: 8 });
  assert.equal(viewOf({ from: 100, to: 200 }, 900).wide, 150);
});

test("an end is pulled only as far as it makes sense", () => {
  const m = { from: 50, to: 60 };
  assert.deepEqual(pull(m, "from", 70, 300), { from: 59.5, to: 60 });
  assert.deepEqual(pull(m, "to", 10, 300), { from: 50, to: 50.5 });
  assert.deepEqual(pull(m, "to", 999, 300), { from: 50, to: 299.85 });
  assert.deepEqual(pull({ from: 500, to: 510 }, "from", 0, 900), { from: 210, to: 510 });
  assert.deepEqual(pull(m, "both", -5, 300), { from: 0, to: 10 });
  assert.deepEqual(pull(m, "both", 298, 300), { from: 289.85, to: 299.85 });
});

test("times are said to a tenth", () => {
  assert.deepEqual([0, 9.96, 65.34, 3725].map(timeOf), ["0:00.0", "0:10.0", "1:05.3", "1:02:05.0"]);
});

test("its file says which video and when, and does not count as the video", () => {
  const job = { id: "a", kind: "hls", url: "u", sound: false, name: "Videos/A walk 1080p.mp4", title: "A walk", about: { of: "x", bytes: 9e6, seconds: 300, width: 1920 } };
  const gif = momentJob(job, { from: 75.4, to: 85.4, as: "gif" });
  assert.deepEqual([gif.name, gif.sound, gif.about.of, gif.about.seconds, gif.about.bytes], ["Videos/A walk 1m15s.gif", false, "", 10, 0]);
  assert.equal(momentJob(job, { from: 3800, to: 3810, as: "sound" }).name, "Videos/A walk 1h03m.m4a");
  assert.equal(momentJob({ ...job, name: "Videos/Shot in 2024.webm" }, { from: 1, to: 2 }).name, "Videos/Shot in 2024 0m01s.mp4");
});
