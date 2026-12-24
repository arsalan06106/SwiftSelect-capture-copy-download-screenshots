import test from "node:test";
import assert from "node:assert/strict";
import { cursor } from "./cursors.js";

const parts = (value) => /^url\("data:image\/svg\+xml,(.+)"\) (\d+) (\d+), ([a-z-]+)$/.exec(value);

test("every pointer is a picture with a point inside it, and one of Chrome's behind it", () => {
  for (const name of ["arrow", "cross", "text", "move", "grab", "grabbing", "ew-resize", "ns-resize", "nwse-resize", "nesw-resize"]) {
    const [, picture, x, y, or] = parts(cursor(name)) || assert.fail(name);
    const svg = decodeURIComponent(picture);
    assert.match(svg, /^<svg xmlns='http:\/\/www.w3.org\/2000\/svg' width='32' height='32'/);
    assert.ok(x < 32 && y < 32, name);
    assert.ok(or, name);
  }
  assert.ok(cursor("ew-resize").endsWith(", ew-resize"));
});

test("a brush is dipped in the colour in use, and its ring never outgrows what Chrome shows", () => {
  const svg = decodeURIComponent(parts(cursor("brush", { colour: "#12a55c", ring: 24 }))[1]);
  assert.ok(svg.includes("#12a55c") && svg.includes("r='12'"));
  for (const ring of [6, 40, 96]) {
    const [, picture, x, y] = parts(cursor("marker", { colour: "#ffcc00", ring }));
    const [, w, h] = /width='(\d+)' height='(\d+)'/.exec(decodeURIComponent(picture));
    assert.ok(w <= 128 && h <= 128 && +x < w && +y < h, `${ring}: ${w} by ${h}`);
  }
});

test("the step badge shows the number that comes next", () => {
  assert.match(decodeURIComponent(cursor("step", { colour: "#FFCC00", number: 12 })), />12<\/text>/);
  assert.notEqual(cursor("step", { colour: "#FFCC00", number: 1 }), cursor("step", { colour: "#FFCC00", number: 2 }));
});
