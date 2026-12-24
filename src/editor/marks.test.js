import test from "node:test";
import assert from "node:assert/strict";
import { arrowCurve, arrowPoints, beamLines, bendTo, edgeIn, lengthOf, lensLines, measureText, pixelsAt, placeLens, trimPoints } from "./marks.js";
import { snapBox, snapLines, snapPoint } from "./snap.js";
import { RAW_FRAME, applyHandleDrag, computeCanvasLayout, createDocument, getResizeHandles, moveLayerBy } from "./model.js";

const LINE = { x1: 0, y1: 0, x2: 100, y2: 0 };

test("an arrow bends to the point its middle is pulled to, and straightens near the line", () => {
  assert.equal(bendTo(LINE, 50, 2), 0);
  const bend = bendTo(LINE, 50, 30);
  const c = arrowCurve({ ...LINE, bend });
  assert.deepEqual([c.mx, c.my], [50, 30]);
  assert.equal(bendTo(LINE, 50, 900), 1, "no further than a half circle or so");
  assert.equal(arrowPoints(LINE).length, 2);
  const pts = arrowPoints({ ...LINE, bend });
  assert.deepEqual([pts[0], pts.at(-1)], [{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  assert.ok(Math.abs(pts[16].y - 30) < 0.001);
  assert.equal(bendTo({ x1: 5, y1: 5, x2: 5, y2: 5 }, 9, 9), 0);
});

test("a line is cut at both ends along its way", () => {
  assert.deepEqual(trimPoints(arrowPoints(LINE), 10, 20), [{ x: 10, y: 0 }, { x: 80, y: 0 }]);
  const bent = arrowPoints({ ...LINE, bend: 0.4 });
  assert.ok(Math.abs(lengthOf(bent) - lengthOf(trimPoints(bent, 12, 8)) - 20) < 0.5);
});

test("a measurement says CSS pixels, and the picture's own when they differ", () => {
  assert.equal(measureText({ x1: 0, y1: 0, x2: 30, y2: 40 }), "50 px");
  assert.equal(measureText({ x1: 0, y1: 0, x2: 200, y2: 0 }, { ratio: 1, scale: 1 }), "200 px");
  assert.equal(measureText({ x1: 0, y1: 0, x2: 200, y2: 0 }, { ratio: 1, scale: 2 }), "100 px · 200 real");
  const doc = createDocument({ rawFrame: true });
  doc.baseImages.push({ assetId: "a", width: 1000, height: 600, scale: 2 });
  assert.deepEqual(pixelsAt(doc, computeCanvasLayout(doc), 500, 300), { ratio: 1, scale: 2 });
  assert.deepEqual(pixelsAt(createDocument(), { slots: [] }, 1, 1), { ratio: 1, scale: 0 });
});

test("the hard edge nearby is found, a soft one is not", () => {
  const strip = (values) => Uint8ClampedArray.from(values.flatMap((v) => [v, v, v, 255]));
  assert.equal(edgeIn(strip([255, 255, 255, 255, 0, 0, 0, 0]), 3, 3), 4);
  assert.equal(edgeIn(strip([100, 104, 108, 112, 116, 120]), 3, 3), null);
});

test("the lens lies beside its place, inside the canvas, joined by two lines", () => {
  for (const from of [{ x: 40, y: 40, width: 120, height: 80 }, { x: 800, y: 500, width: 160, height: 90 }, { x: 400, y: 0, width: 200, height: 60 }]) {
    const lens = placeLens(from, 1000, 600);
    assert.ok(lens.x >= 0 && lens.y >= 0 && lens.x + lens.width <= 1000 && lens.y + lens.height <= 600);
    assert.ok(lens.x >= from.x + from.width || lens.x + lens.width <= from.x || lens.y >= from.y + from.height || lens.y + lens.height <= from.y, "not over it");
    assert.equal(lens.width / from.width, 2);
    assert.equal(lensLines(from, lens, false).length, 2);
    assert.equal(lensLines(from, lens, true).length, 2);
  }
  assert.deepEqual(lensLines({ x: 50, y: 50, width: 10, height: 10 }, { x: 0, y: 0, width: 200, height: 200 }, false), []);
});

test("moving a magnifier's lens leaves its place, moving the place leaves the lens", () => {
  const layer = { type: "magnify", x: 300, y: 100, width: 200, height: 160, from: { x: 50, y: 50, width: 100, height: 80 } };
  const moved = structuredClone(layer);
  moveLayerBy(moved, 10, 5, "lens");
  assert.deepEqual([moved.x, moved.y, moved.from.x, moved.from.y], [310, 105, 50, 50]);
  const place = structuredClone(layer);
  moveLayerBy(place, 10, 5, "from");
  assert.deepEqual([place.x, place.y, place.from.x, place.from.y], [300, 100, 60, 55]);
});

test("the round dot of an arrow bends it", () => {
  const layer = { type: "arrow", visible: true, ...LINE, bend: 0 };
  assert.ok(getResizeHandles(layer).some((h) => h.id === "bend"));
  applyHandleDrag(layer, { ...layer }, "bend", 50, 25, 0, 25);
  assert.equal(layer.bend, 0.25);
});

test("a mark catches on the edges and middles of others and of the picture", () => {
  const doc = createDocument({ rawFrame: true });
  doc.frame = { ...RAW_FRAME };
  doc.baseImages.push({ assetId: "a", width: 1000, height: 600 });
  doc.layers.push({ id: "r", type: "rect", visible: true, x: 200, y: 100, width: 100, height: 50 }, { id: "me", type: "rect", visible: true, x: 0, y: 0, width: 10, height: 10 });
  const lines = snapLines(doc, computeCanvasLayout(doc), "me");
  const s = snapBox({ x: 203, y: 300, width: 40, height: 40 }, lines, 6);
  assert.deepEqual([s.dx, s.guides.map((g) => [g.axis, g.at])], [-3, [["x", 200], ["y", 300]]]);
  assert.deepEqual([s.guides[0].from, s.guides[0].to], [100, 340], "the guide spans both");
  assert.equal(snapBox({ x: 477, y: 400, width: 40, height: 40 }, lines, 6).dx, 3, "the middle of the picture");
  assert.deepEqual(snapBox({ x: 230, y: 400, width: 5, height: 5 }, lines, 6), { dx: 0, dy: 0, guides: [] });
  assert.equal(snapPoint({ x: 298, y: 400 }, lines, 6).x, 300);
  assert.equal(snapPoint({ x: 298, y: 400 }, lines, 6, { x: false }).x, 298);
});

test("the beam of a box leaves from the side that faces its lens", () => {
  const from = { x: 100, y: 100, width: 100, height: 50 };
  const beside = beamLines(from, { x: 260, y: 60, width: 200, height: 100 }, false, 0);
  assert.deepEqual(beside, [[[200, 100], [260, 60]], [[200, 150], [260, 160]]]);
  const above = beamLines(from, { x: 60, y: -40, width: 200, height: 100 }, false, 0);
  assert.deepEqual(above, [[[100, 100], [60, 60]], [[200, 100], [260, 60]]]);
  assert.deepEqual(beamLines(from, { x: 120, y: 120, width: 200, height: 100 }, false), [], "none under a lens that lies on it");
});
