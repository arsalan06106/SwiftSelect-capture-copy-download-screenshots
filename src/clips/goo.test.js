import test from "node:test";
import assert from "node:assert/strict";
import { outline, rimOf } from "./goo.js";

const at = (d, more) => outline({ d, rx: 24, ry: 24, x: (u) => u, y: 100, turn: 1, ...more });
const pieces = (path) => path.split("M").length - 1;

test("the clipboard is one body at the side, lets go, and is round when free", () => {
  assert.equal(pieces(at(26)), 1, "the hill");
  assert.equal(pieces(at(45)), 1, "on its neck");
  assert.equal(pieces(at(56)), 2, "let go, and the side sinks back");
  assert.equal(pieces(at(120)), 1, "free");
  assert.equal(pieces(at(120, { swell: 13 })), 2, "the side comes to meet it");
});

test("the card grows out of the side as one body, and lets go before it is whole", () => {
  const card = (rx, ry) => outline({ d: 12 + rx, rx, ry, r: 28, off: 40, x: (u) => u, y: 300, turn: 1 });
  assert.equal(pieces(card(40, 90)), 1, "still on its neck");
  assert.equal(pieces(card(184, 250)), 1, "whole, and the side has sunk back");
  for (let rx = 22; rx <= 184; rx += 3) assert.doesNotMatch(card(rx, 45 + rx), /NaN|Infinity/);
});

test("at its longest rest it is one handle, as wide as its box", () => {
  const nap = at(6, { rx: 6, ry: 29, nap: 1 });
  assert.equal(pieces(nap), 1);
  assert.doesNotMatch(nap, /NaN|Infinity/);
  assert.equal(Math.max(...[...nap.matchAll(/(-?[\d.]+) -?[\d.]+/g)].map((m) => +m[1])), 12);
});

test("its outline has a number everywhere, at any size", () => {
  for (let d = 0; d < 140; d += 3) for (const rx of [0, 7, 24, 37]) assert.doesNotMatch(outline({ d, rx, ry: rx, swell: 9, x: (u) => 260 - u, y: 115, turn: 0 }), /NaN|Infinity/);
});

test("the rim is read from the shadow of the standard glass", () => {
  const rim = rimOf("rgba(255, 255, 255, 0.9) 1.8px 3px 0px -2px inset, rgba(0, 0, 0, 0.2) 0px 3px 4px -2px inset, rgba(0, 0, 0, 0.1) 0px 1px 5px 0px");
  assert.deepEqual(rim, [
    { color: "rgba(255, 255, 255, 0.9)", x: 1.8, y: 3, blur: 0, spread: -2 },
    { color: "rgba(0, 0, 0, 0.2)", x: 0, y: 3, blur: 4, spread: -2 },
  ]);
});
