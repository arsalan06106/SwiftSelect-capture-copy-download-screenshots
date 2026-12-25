import test from "node:test";
import assert from "node:assert/strict";
import { keysBeside, drawArea, gripAt, moveArea, parseSize, placeArea, pullArea, besideArea } from "./area.js";

const win = { width: 1000, height: 700 };
const area = (left, top, width, height) => ({ left, top, width, height });

test("a drag gives the area between its ends, in any direction", () => {
  assert.deepEqual(drawArea({ x: 10, y: 20 }, { x: 110, y: 220 }, win), area(10, 20, 100, 200));
  assert.deepEqual(drawArea({ x: 110, y: 220 }, { x: 10, y: 20 }, win), area(10, 20, 100, 200));
});

test("an area stops at the window's edge", () => {
  assert.deepEqual(drawArea({ x: 50, y: 50 }, { x: -30, y: -30 }, win), area(0, 0, 50, 50));
  assert.deepEqual(drawArea({ x: 900, y: 600 }, { x: 1400, y: 900 }, win), area(900, 600, 100, 100));
});

test("a fixed shape keeps its shape, at the edge too", () => {
  assert.deepEqual(drawArea({ x: 0, y: 0 }, { x: 160, y: 10 }, win, 16 / 9), area(0, 0, 160, 90));
  assert.deepEqual(drawArea({ x: 0, y: 0 }, { x: 10, y: 90 }, win, 16 / 9), area(0, 0, 160, 90));
  assert.deepEqual(drawArea({ x: 900, y: 0 }, { x: 990, y: 600 }, win, 1), area(900, 0, 100, 100));
  assert.deepEqual(drawArea({ x: 500, y: 100 }, { x: 100, y: 90 }, win, 1), area(400, 0, 100, 100));
});

test("an exact size slides into the window", () => {
  assert.deepEqual(placeArea({ x: 950, y: 10 }, { width: 200, height: 100 }, win), area(800, 10, 200, 100));
  assert.deepEqual(placeArea({ x: 5, y: 5 }, { width: 2000, height: 100 }, win), area(0, 5, 1000, 100));
  assert.deepEqual(moveArea(area(10, 10, 50, 50), -30, 5, win), area(0, 15, 50, 50));
});

test("sizes that make no sense are refused", () => {
  assert.deepEqual(parseSize("1280x720"), { width: 1280, height: 720 });
  for (const bad of ["", "free", "0x10", "10x20", "99999x100", "1280*720"]) assert.equal(parseSize(bad), null);
});

test("a press takes the corner, the side, the middle or nothing", () => {
  const r = area(100, 100, 200, 100);
  assert.equal(gripAt(r, { x: 103, y: 98 }), "nw");
  assert.equal(gripAt(r, { x: 170, y: 102 }), "n");
  assert.equal(gripAt(r, { x: 302, y: 150 }), "e");
  assert.equal(gripAt(r, { x: 200, y: 150 }), "move");
  assert.equal(gripAt(r, { x: 400, y: 150 }), "");
});

test("pulling a handle leaves the other side where it was", () => {
  const r = area(100, 100, 200, 100);
  assert.deepEqual(pullArea(r, "se", { x: 350, y: 260 }, win), area(100, 100, 250, 160));
  assert.deepEqual(pullArea(r, "w", { x: 80, y: 0 }, win), area(80, 100, 220, 100));
  assert.deepEqual(pullArea(r, "w", { x: 900, y: 0 }, win), area(292, 100, 8, 100), "never inside out");
  assert.deepEqual(pullArea(r, "se", { x: 300, y: 500 }, win, 2), area(100, 100, 800, 400));
  assert.deepEqual(pullArea(r, "e", { x: 500, y: 0 }, win, 2), area(100, 100, 400, 200));
  const wide = pullArea(r, "e", { x: 1000, y: 0 }, { width: 1000, height: 300 }, 2);
  assert.deepEqual(wide, area(100, 100, 400, 200), "the shape holds at the window's foot");
});

// The keys of a recording, beside the area that is filmed.
const room = { width: 1200, height: 800 };
const box = { width: 160, height: 44 };
const over = (at, area) => at.left < area.left + area.width && at.left + box.width > area.left && at.top < area.top + area.height && at.top + box.height > area.top;

test("the keys never lie on what is filmed, while there is room", () => {
  for (const area of [
    { left: 300, top: 200, width: 400, height: 300 }, // in the middle
    { left: 300, top: 500, width: 400, height: 300 }, // down to the foot
    { left: 0, top: 0, width: 1000, height: 800 }, // all of the left
    { left: 200, top: 0, width: 1000, height: 800 }, // all of the right
    { left: 0, top: 60, width: 1200, height: 740 },
  ]) {
    const at = besideArea(area, box, room);
    assert.ok(at, JSON.stringify(area));
    assert.ok(!over(at, area), `${JSON.stringify(area)} → ${JSON.stringify(at)}`);
    assert.ok(at.left >= 0 && at.top >= 0 && at.left + box.width <= room.width && at.top + box.height <= room.height, `on screen: ${JSON.stringify(at)}`);
  }
});

test("an area as large as the window leaves them out", () => {
  assert.equal(besideArea({ left: 0, top: 0, width: 1200, height: 800 }, box, room), null);
});

test("small keys never lie on the edge of the area they belong to", () => {
  const box = { width: 84, height: 40 };
  const free = { left: 10, top: 76, right: 1190, bottom: 700 };
  const at = (area) => keysBeside(area, box, free);
  assert.deepEqual(at({ left: 200, top: 200, width: 400, height: 300 }), { left: 516, top: 514 }, "under it");
  assert.deepEqual(at({ left: 200, top: 200, width: 400, height: 490 }), { left: 614, top: 650 }, "beside it");
  assert.deepEqual(at({ left: 200, top: 200, width: 985, height: 490 }), { left: 1101, top: 146 }, "over it");
  for (const area of [{ left: 0, top: 0, width: 1200, height: 800 }, { left: 20, top: 90, width: 1160, height: 600 }]) {
    const { left, top } = at(area);
    const [r, b] = [area.left + area.width - left - box.width, area.top + area.height - top - box.height];
    assert.ok(r >= 14 && b >= 14, `inside, clear of the corner: ${r} ${b}`);
  }
});
