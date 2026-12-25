import test from "node:test";
import assert from "node:assert/strict";
import { fitIn, whyNoScreen } from "./screen.js";

test("a window that changed its shape is all in the film, in the middle", () => {
  const film = { width: 1000, height: 700 };
  assert.deepEqual(fitIn(1000, 700, film), { x: 0, y: 0, width: 1000, height: 700 });
  assert.deepEqual(fitIn(600, 700, film), { x: 200, y: 0, width: 600, height: 700 });
  assert.deepEqual(fitIn(2000, 700, film), { x: 0, y: 175, width: 1000, height: 350 });
  assert.deepEqual(fitIn(500, 350, film), { x: 0, y: 0, width: 1000, height: 700 });
});

test("a closed picker is not a fault, a system that says no is one", () => {
  assert.equal(whyNoScreen({ name: "NotAllowedError", message: "Permission denied by user" }), "called-off");
  assert.equal(whyNoScreen({ name: "NotAllowedError", message: "Permission denied by system" }), "no-screen-system");
  assert.equal(whyNoScreen({ name: "NotReadableError", message: "" }), "no-screen");
  assert.equal(whyNoScreen(), "no-screen");
});
