import assert from "node:assert/strict";
import { test } from "node:test";
import { claimOf, colourOf, judge, over, weightAt } from "./tone.js";

const page = (isDark) => {
  const points = [];
  for (const fx of [0.04, 0.13, 0.27, 0.4, 0.52, 0.64, 0.76, 0.88, 0.96]) for (const fy of [0.05, 0.2, 0.38, 0.56, 0.74, 0.92]) points.push({ dark: isDark(fx, fy), weight: weightAt(fx, fy) });
  return points;
};

test("a part of the page that is dark does not make it dark", () => {
  assert.equal(judge(page((x) => x < 0.24)), false, "a sidebar");
  assert.equal(judge(page((x, y) => x < 0.24 || y < 0.14)), false, "a sidebar and a head");
  assert.equal(judge(page((x) => x < 0.24), 1), false, "even if it says it is dark");
  assert.equal(judge(page((x) => x > 0.24)), true, "a dark page with a light sidebar");
});
test("near the middle it stays as it was", () => {
  const half = page((x) => x < 0.5);
  assert.equal(judge(half, 0, true), judge(half, 0, true));
  assert.equal(judge([{ dark: true, weight: 1 }, { dark: false, weight: 1 }], 0, true), true);
  assert.equal(judge([{ dark: true, weight: 1 }, { dark: false, weight: 1 }], 0, false), false);
});
test("only words for the whole page are heard", () => {
  assert.equal(claimOf(["sidebar-dark", "navbar-dark", "sidebar-dark-primary"]), 0);
  assert.equal(claimOf(["dark"]), 1);
  assert.equal(claimOf(["theme-dark", "home"]), 1);
  assert.equal(claimOf(["light-mode"]), -1);
  assert.equal(claimOf(["dark", "light"]), 0);
});
test("colours", () => {
  assert.deepEqual(colourOf("rgba(10, 20, 30, 0.5)"), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(colourOf("rgb(1 2 3 / 50%)"), { r: 1, g: 2, b: 3, a: 0.5 });
  assert.equal(over({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 }).r, 127.5);
});
