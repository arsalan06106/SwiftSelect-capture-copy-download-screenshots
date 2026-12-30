import test from "node:test";
import assert from "node:assert/strict";
import { createDocument, addLayer, getLayerBounds, picturesWithText, placeBox } from "./model.js";
import { edgesOf, frameOfLayer, isBare, pictureInLayer, redress, setEdge } from "./dress.js";
import { readMarks } from "./keep.js";

const own = { width: 1000, height: 500 };
const make = (more = {}) => {
  const doc = createDocument({ rawFrame: true });
  doc.baseImages = [{ assetId: "base", width: 2000, height: 1500 }];
  const layer = addLayer(doc, { type: "image", assetId: "top", x: 300, y: 200, width: 500, height: 250, radius: 12, shadow: 30, ...more });
  return { doc, layer };
};
const where = (layer) => {
  const { place, cx, cy } = pictureInLayer(layer, own);
  return [place.dw, place.dh, cx, cy].map((n) => Math.round(n));
};

test("a dressed picture stays where it is and as large as it is; its box grows round it", () => {
  for (const rotation of [0, 30, -90]) {
    const { layer } = make({ rotation });
    const was = where(layer);
    redress(layer, own, (l) => Object.assign(l.frame, { bgId: "solid-white", padding: 10, windowStyle: "browser" }));
    assert.deepEqual(where(layer), was);
    assert.ok(getLayerBounds(layer).width > 500 && getLayerBounds(layer).height > 250);
    redress(layer, own, (l) => Object.assign(l.frame, { bgId: "transparent", padding: 0, windowStyle: "none" }));
    assert.deepEqual(where(layer), was);
    assert.equal(Math.round(getLayerBounds(layer).width), 500);
  }
});

test("before anything is chosen it shows the layer as it lies there, and nothing is changed by looking", () => {
  const { layer } = make();
  const f = frameOfLayer(layer, own);
  assert.equal(f.shadow, 30);
  assert.equal(f.radius, 5); // 12 of 250 canvas pixels
  assert.ok(!layer.frame && isBare(layer));
});

test("corners and shadow of a bare one are its frame's, of one with a backdrop the layer's", () => {
  const { layer } = make();
  redress(layer, own, () => {});
  setEdge(layer, "radius", 20);
  assert.equal(edgesOf(layer).radius, 20);
  assert.equal(layer.radius, 12);
  redress(layer, own, (l) => Object.assign(l.frame, { bgId: "solid-white", padding: 5 }));
  setEdge(layer, "shadow", 60);
  assert.equal(layer.shadow, 60);
});

test("words of a dressed and turned layer are found where they are drawn", () => {
  const { doc, layer } = make();
  const texts = new Map([["top", { ...own, words: [] }]]);
  redress(layer, own, (l) => {
    l.transform.rotation = 90;
    Object.assign(l.frame, { bgId: "solid-white", padding: 10 });
  });
  const [{ place, cx, cy }] = picturesWithText(doc, texts);
  // The picture's top left corner is at its top right now.
  const box = placeBox({ x: 0, y: 0, width: 100, height: 50 }, place, cx, cy);
  assert.deepEqual([Math.round(box.width), Math.round(box.height)], [25, 50]);
  assert.ok(box.x > cx && box.y < cy);
});

test("it comes back from the Gallery as it was", () => {
  const { doc, layer } = make();
  redress(layer, own, (l) => Object.assign(l.frame, { bgId: "solid-white", padding: 8, windowStyle: "macos-dark" }));
  doc.baseImages[0].filters = { brightness: 120 };
  const back = readMarks(JSON.parse(JSON.stringify(doc)), () => true);
  assert.equal(back.layers[0].frame.windowStyle, "macos-dark");
  assert.deepEqual(back.layers[0].own, own);
  assert.equal(back.baseImages[0].filters.brightness, 120);
});
