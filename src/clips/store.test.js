import test from "node:test";
import assert from "node:assert/strict";
import { alike } from "./store.js";

const look = (paint, size = "640x400") => ({ size, at: Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) => paint(i >> 2, i & 3)) });
const grey = (point, part) => (part === 3 ? 255 : 90 + (point % 100));

test("a picture that comes back from the clipboard is known", () => {
  assert.ok(alike(look(grey), look((p, c) => grey(p, c) + (c < 3 ? 2 : 0))), "packed anew");
  assert.ok(!alike(look(grey), look(grey, "640x401")), "another size");
  const clear = (rgb) => look((p, c) => (p < 900 ? (c === 3 ? 0 : rgb) : grey(p, c)));
  assert.ok(alike(clear(0), clear(255)), "the colour of what is see-through does not count");
});

test("the noise of a JPG does not make it another, a changed letter does", () => {
  const noisy = look((p, c) => grey(p, c) + (c < 3 && p % 7 === 0 ? 9 : 0));
  assert.ok(alike(look(grey), noisy, { lossy: true }));
  assert.ok(!alike(look(grey), noisy), "of two that lose nothing it is a change");
  assert.ok(!alike(look(grey), look((p, c) => grey(p, c) + (c < 3 && p === 700 ? 60 : 0)), { lossy: true }));
});
