import test from "node:test";
import assert from "node:assert/strict";
import { areaIn, clock, shortClock } from "./video.js";

test("an area of the page is found in its film", () => {
  const whole = { width: 2240, height: 1320 };
  const got = areaIn({ left: 100, top: 50, width: 301, height: 199 }, 2, whole);
  // Even sides: a film cannot have others.
  assert.equal(got.width % 2 + got.height % 2, 0);
  assert.ok(Math.abs(got.width - 602) <= 2 && Math.abs(got.height - 398) <= 2, JSON.stringify(got));
  const over = areaIn({ left: 1000, top: 600, width: 400, height: 400 }, 2, whole);
  const [x, y] = [over.x ?? over.left, over.y ?? over.top];
  assert.ok(x >= 0 && y >= 0 && x + over.width <= whole.width && y + over.height <= whole.height, `inside the film: ${JSON.stringify(over)}`);
});

test("the clock", () => {
  assert.deepEqual([clock(0), clock(65), clock(3725)], ["0:00", "1:05", "1:02:05"]);
  assert.ok(shortClock(599).length <= 4, "it fits on the icon");
});
