import test from "node:test";
import assert from "node:assert/strict";
import { RUNS, SEAL, findSeal, hasSeal, mapFrom } from "./seal.js";

/** A picture of a page with stripes and noise, and the strip at a place and scale in it. */
function picture(width, height, at, inks = [46, 167]) {
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, v) => data.set([v, v, v, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, (x * 7 + y * 13) % 31 < 9 ? 40 : 235);
  if (!at) return data;
  // Smooth edges, as a scaled screen has them.
  const shade = (px) => {
    let from = 0;
    for (const [i, run] of RUNS.entries()) {
      if (px < from + run) return inks[i % 2];
      from += run;
    }
    return inks[0];
  };
  for (let y = Math.ceil(at.y - 0.5); y + 0.5 < at.y + SEAL.height * at.k; y++)
    for (let x = Math.floor(at.x); x < at.x + SEAL.width * at.k; x++) {
      let sum = 0;
      for (let s = 0; s < 8; s++) sum += shade(Math.min(SEAL.width - 0.01, Math.max(0, (x + (s + 0.5) / 8 - at.x) / at.k)));
      put(x, y, sum / 8);
    }
  return data;
}

test("the strip is found at every scale a screen has", () => {
  for (const inks of [[46, 167], [236, 108]]) for (const k of [0.667, 0.8, 1, 1.25, 1.333, 1.5, 2, 3]) {
    const at = { x: 120.3, y: 60, k };
    const found = findSeal(picture(520, 160, at, inks), 520, 160);
    assert.ok(found, `at ${k}`);
    assert.ok(Math.abs(found.k - k) < 0.03 * Math.max(1, k), `its scale at ${k}: ${found.k}`);
    assert.ok(Math.abs(found.x - at.x) < 1.6 && Math.abs(found.y - at.y) < 1.6, `its place at ${k}: ${found.x} ${found.y}`);
  }
});

test("nothing else is taken for it", () => {
  assert.equal(findSeal(picture(520, 160, null), 520, 160), null);
});

for (const [name, inks] of [["as it is looked for", undefined], ["as a trace on light glass", [238, 218]], ["as a trace on dark glass", [84, 101]]]) test(`it is known in a picture of its own place, ${name}`, () => {
  const cut = (from) => {
    const all = picture(200, 60, { x: 40, y: 20, k: 1 }, inks);
    const out = new Uint8ClampedArray(SEAL.width * SEAL.height * 4);
    for (let y = 0; y < SEAL.height; y++) out.set(all.subarray(((from.y + y) * 200 + from.x) * 4, ((from.y + y) * 200 + from.x + SEAL.width) * 4), y * SEAL.width * 4);
    return out;
  };
  assert.equal(hasSeal(cut({ x: 40, y: 20 })), true);
  assert.equal(hasSeal(cut({ x: 47, y: 20 })), false);
  assert.equal(hasSeal(cut({ x: 40, y: 32 })), false);
});

test("a page is where its strip says, to the pixel, at its far corner as well", () => {
  for (const [k, film] of [[1, 1920], [1.25, 2400], [0.6667, 2560], [2, 2560]]) {
    const page = { x: 64, y: 40, width: film / k };
    const seal = { x: 300, y: 50 };
    const found = findSeal(picture(900, 260, { x: page.x + seal.x * k, y: page.y + seal.y * k, k }), 900, 260);
    const map = mapFrom(found, seal, [k, k * 1.08]);
    const far = Math.max(Math.abs(map.x + 1500 * map.k - page.x - 1500 * k), Math.abs(map.y + 900 * map.k - page.y - 900 * k));
    assert.ok(far < 1.5, `${k}: ${far} px off`);
  }
});
