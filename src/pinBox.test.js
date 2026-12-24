import test from "node:test";
import assert from "node:assert/strict";
import { SMALLEST, keepInside, placePin, sizePin } from "./pinBox.js";

const ROOM = { width: 1200, height: 800 };
const shape = (b) => Math.round((b.height / b.width) * 100) / 100;

test("a pin starts as large as it was, in the top right, and never fills the page", () => {
  assert.deepEqual(placePin({ width: 300, height: 200 }, ROOM), { x: 1200 - 300 - 16, y: 16, width: 300, height: 200 });
  const big = placePin({ width: 1200, height: 800 }, ROOM);
  assert.ok(big.width <= 540 && big.height <= 480);
  assert.equal(shape(big), 0.67);
  const long = placePin({ width: 1200, height: 20000 }, ROOM);
  assert.deepEqual([long.width, long.height], [540, 480], "a long page keeps its width");
  const second = placePin({ width: 300, height: 200 }, ROOM, 1);
  assert.deepEqual([second.x, second.y], [1200 - 300 - 16 - 28, 44]);
});

test("pulling its corner keeps the shape, and ends at the smallest and the window", () => {
  const box = { x: 0, y: 0, width: 300, height: 200 };
  const picture = { width: 300, height: 200 };
  assert.deepEqual(sizePin(box, picture, { width: 450, height: 200 }, ROOM), { x: 0, y: 0, width: 450, height: 300 });
  assert.equal(sizePin(box, picture, { width: 1, height: 1 }, ROOM).width, SMALLEST);
  const most = sizePin(box, picture, { width: 9000, height: 9000 }, ROOM);
  assert.ok(most.width <= 1184 && most.height <= 784);
  const long = sizePin(box, { width: 100, height: 2000 }, { width: 200, height: 300 }, ROOM);
  assert.deepEqual([long.width, long.height], [200, 300]);
});

test("a pin cannot be lost outside the window", () => {
  const box = { x: 5000, y: -900, width: 300, height: 200 };
  assert.deepEqual(keepInside(box, ROOM), { ...box, x: 1140, y: 0 });
  assert.equal(keepInside({ ...box, x: -5000 }, ROOM).x, -240);
});
