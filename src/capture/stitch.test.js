import test from "node:test";
import assert from "node:assert/strict";
import { MAX_AREA, MAX_SIDE, fitScale, partRect, planCapture } from "./stitch.js";

const page = (more = {}) => ({
  mode: "full",
  innerWidth: 1280,
  innerHeight: 800,
  clientWidth: 1265,
  contentWidth: 1265,
  contentHeight: 5000,
  dpr: 1,
  crop: null,
  reserveBottom: 0,
  ...more,
});

/** Every row and column of the finished picture is covered exactly once. */
function assertCovers(plan) {
  const parts = Array.from({ length: plan.total }, (_, i) => partRect(plan, i));
  assert.equal(parts.reduce((sum, r) => sum + r.width * r.height, 0), plan.width * plan.height);
  for (const r of parts) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= plan.width && r.y + r.height <= plan.height);
}

test("a long page is one column of parts without gaps or doubled rows", () => {
  const plan = planCapture(page());
  assert.equal(plan.xs.length, 1);
  assert.equal(plan.width, 1265);
  assert.equal(plan.height, 5000);
  assertCovers(plan);
});

test("parts still meet exactly at fractional pixel densities", () => {
  for (const dpr of [1.1, 1.25, 1.5, 1.75, 2, 2.625]) assertCovers(planCapture(page({ dpr, contentHeight: 4999 })));
});

test("no part is taller than what one snapshot can show", () => {
  for (const reserveBottom of [0, 96]) {
    const plan = planCapture(page({ reserveBottom, dpr: 1.5 }));
    for (let i = 0; i < plan.total; i++) assert.ok(partRect(plan, i).height <= (800 - reserveBottom) * 1.5 + 1);
  }
});

test("a wide page becomes a grid, and full width stays one row", () => {
  const grid = planCapture(page({ contentWidth: 3000 }));
  assert.ok(grid.xs.length > 1 && grid.ys.length > 1);
  assertCovers(grid);
  const row = planCapture(page({ mode: "horizontal", contentWidth: 3000 }));
  assert.deepEqual(row.ys, [0]);
  assert.equal(row.height, 800);
});

test("a page past the canvas limits is scaled to fit, never cut", () => {
  assert.equal(fitScale(1280, 5000), 1);
  for (const [w, h] of [[2560, 200000], [30000, 30000], [1280, 32768]]) {
    const k = fitScale(w, h);
    assert.ok(k < 1);
    assert.ok(w * k <= MAX_SIDE + 1e-6 && h * k <= MAX_SIDE + 1e-6 && w * k * h * k <= MAX_AREA * (1 + 1e-9));
  }
});
