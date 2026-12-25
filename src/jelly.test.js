import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DAMPING, FLOW, JELLY, JELLY_BIG, SPRING, giveOf, springAt, springStep } from "./jelly.js";

const tokens = fs.readFileSync(new URL("../design/tokens.css", import.meta.url), "utf8");
const token = (name) => new RegExp(`${name}: ((?:linear|cubic-bezier)\\([^;]+\\));`).exec(tokens)?.[1];

test("the stylesheets move on the same curves as the scripts", () => {
  assert.equal(token("--ss-jelly"), JELLY);
  assert.equal(token("--ss-jelly-big"), JELLY_BIG);
  assert.equal(token("--ss-spring"), SPRING);
  assert.equal(token("--ss-flow"), FLOW);
});

test("a spring starts still, runs past, and ends where it should", () => {
  for (const [name, most] of [["jelly", 0.1], ["big", 0.05], ["spring", 0.02]]) {
    const at = Array.from({ length: 101 }, (_, i) => springAt(DAMPING[name], i / 100));
    assert.equal(at[0], 0);
    assert.equal(at[100], 1);
    const over = Math.max(...at) - 1;
    assert.ok(over > most * 0.5 && over < most, `${name} runs ${over} past`);
    assert.ok(Math.abs(at[97] - 1) < 0.01, `${name} is still at the end`);
  }
});

test("large and small give by about the same few pixels", () => {
  const card = giveOf(360, 480);
  const key = giveOf(40, 40);
  assert.ok(card.x * 360 <= 3.01 && key.x * 40 <= 3.01);
  assert.ok(key.x > card.x * 5);
  assert.ok(giveOf(4, 4).x <= 0.12); // and nothing is squeezed flat
});

test("a stepped spring comes to rest, whatever the frame rate", () => {
  for (const dt of [1 / 144, 1 / 60]) {
    let [value, speed] = [0, 0];
    for (let t = 0; t < 2; t += dt) for (let left = dt; left > 0; left -= 0.008) [value, speed] = springStep(value, speed, 1, Math.min(0.008, left));
    assert.ok(Math.abs(value - 1) < 0.01, `${value}`);
  }
});
