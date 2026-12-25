import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FACE, FACE_SHAPES, fillOf, normalizeFace, pathOf, placeIn, sharesAt } from "./blob.js";

const room = { width: 1000, height: 700 };

test("the face lies in its corner, whole, whatever its shape", () => {
  for (const shape of FACE_SHAPES)
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.3]]) {
      const box = placeIn({ ...DEFAULT_FACE, shape, x, y }, room);
      assert.ok(box.x >= box.gap && box.y >= box.gap, `${shape} ${x} ${y}`);
      assert.ok(box.x + box.width <= room.width - box.gap + 1 && box.y + box.height <= room.height - box.gap + 1, `${shape} ${x} ${y}`);
    }
});

test("a small area keeps room for what is recorded", () => {
  const box = placeIn(DEFAULT_FACE, { width: 320, height: 240 });
  assert.ok(box.width <= 240 * 0.42 && box.width >= 64, `${box.width}`);
});

test("where it is put is where it lies", () => {
  for (const [x, y] of [[40, 60], [500, 300], [700, 480]]) {
    const at = placeIn({ ...DEFAULT_FACE, ...sharesAt(DEFAULT_FACE, room, x, y) }, room);
    assert.deepEqual([at.x, at.y], [x, y]);
  }
});

test("nonsense in the settings becomes the usual", () => {
  assert.deepEqual(normalizeFace({ x: 9, y: "?", size: 0, shape: "star" }), { x: 1, y: 1, size: 0.1, shape: "round", mirror: true });
  assert.deepEqual(normalizeFace(undefined), DEFAULT_FACE);
});

test("a picture fills its shape from the middle, and every shape closes", () => {
  assert.deepEqual(fillOf(960, 720, { width: 200, height: 200 }), { x: 120, y: 0, width: 720, height: 720 });
  for (const shape of FACE_SHAPES) assert.match(pathOf(shape, 200, 200), /^M[^N]*Z$/);
});
