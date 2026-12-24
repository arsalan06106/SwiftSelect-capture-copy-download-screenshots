import test from "node:test";
import assert from "node:assert/strict";
import { makeMarks, readMarks, toFlatten, wordsForPictures, worthKeeping } from "./keep.js";
import { addLayer, createDocument } from "./model.js";

const NO_TEXT = new Map();
function doc(...layers) {
  const d = createDocument({ rawFrame: true, title: "Page" });
  d.baseImages.push({ assetId: "shot", name: "Shot", width: 1000, height: 600, scale: 2 });
  for (const l of layers) addLayer(d, l);
  return d;
}
const RECT = { type: "rect", x: 20, y: 20, width: 100, height: 60, color: "#FF3333", lineWidth: 7 };
const BLUR = { type: "blur", x: 200, y: 200, width: 100, height: 60, fill: true };
const ring = Array.from({ length: 40 }, (_, i) => ({ x: 500 + 100 * Math.cos(i / 6), y: 300 + 100 * Math.sin(i / 6), p: 1 }));
const scribble = Array.from({ length: 30 }, (_, i) => ({ x: 400 + (i % 2) * 80, y: 200 + i * 3, p: 1 }));
const kinds = (list) => list.map((l) => l.type);

test("only marks that hide something are drawn into the picture", () => {
  assert.deepEqual(toFlatten(doc(RECT), NO_TEXT), { layers: [], all: false });
  assert.deepEqual(kinds(toFlatten(doc(RECT, BLUR), NO_TEXT).layers), ["blur"]);
  assert.deepEqual(kinds(toFlatten(doc({ type: "pen", points: ring, lineWidth: 7 }), NO_TEXT).layers), [], "a ring around something");
  assert.deepEqual(kinds(toFlatten(doc({ type: "pen", points: scribble, lineWidth: 14 }), NO_TEXT).layers), ["pen"], "a scribble over it");
  assert.deepEqual(kinds(toFlatten(doc({ type: "image", assetId: "face", x: 10, y: 10, width: 90, height: 90 }), NO_TEXT).layers), ["image"]);
  const words = new Map([["shot", { width: 1000, height: 600, words: [{ text: "secret", x: 405, y: 230, width: 60, height: 14 }] }]]);
  assert.deepEqual(kinds(toFlatten(doc({ type: "pen", points: [{ x: 400, y: 237 }, { x: 470, y: 238 }], lineWidth: 8 }), words).layers), ["pen"]);
  // A text under the blur is private too; one beside it is not.
  const over = doc({ type: "text", text: "pin 1234", x: 210, y: 210, fontSize: 20 }, { type: "text", text: "hello", x: 700, y: 500, fontSize: 20 }, BLUR);
  assert.deepEqual(toFlatten(over, NO_TEXT).layers.map((l) => l.text || l.type), ["pin 1234", "blur"]);
  const cut = doc(RECT);
  cut.baseImages[0].crop = { x: 100, y: 0, width: 900, height: 600 };
  assert.equal(toFlatten(cut, NO_TEXT).all, true, "what was cut away is gone too");
});

test("the uncovered picture is never among what is kept", async () => {
  const shot = new Blob(["the page with a secret"]);
  const drawn = [];
  const draw = async (d) => {
    drawn.push(d);
    return new Blob([`drawn ${drawn.length}`]);
  };
  const kept = await makeMarks({ doc: doc(RECT, BLUR), texts: NO_TEXT, blobs: new Map([["shot", shot]]), draw });
  assert.deepEqual(await Promise.all(Object.values(kept.pictures).map((b) => b.text())), ["drawn 1"]);
  assert.ok(!JSON.stringify(kept.doc).includes("shot"));
  assert.deepEqual(kinds(kept.doc.layers), ["rect"]);
  assert.deepEqual(kinds(drawn[0].layers), ["blur"]);
  assert.deepEqual([kept.doc.baseImages[0].width, kept.doc.baseImages[0].scale], [1000, 2]);

  const free = await makeMarks({ doc: doc(RECT), texts: NO_TEXT, blobs: new Map([["shot", shot]]), draw });
  assert.equal(free.pictures.shot, shot);
  assert.equal(drawn.length, 1, "nothing to draw");
  assert.equal(await makeMarks({ doc: doc(RECT), texts: NO_TEXT, blobs: new Map(), draw }), null, "a missing picture");
  assert.equal(worthKeeping(doc()), false);
});

test("kept marks are read back with new ids, and nonsense is left out", () => {
  const d = doc(RECT, { type: "arrow", x1: 1, y1: 2, x2: 300, y2: 200, bend: 0.3, color: "#00aa00" });
  const kept = JSON.parse(JSON.stringify(d));
  kept.layers.push({ type: "script" }, { type: "constructor" }, { type: "image", assetId: "gone" }, { type: "pen", points: "x" }, { type: "arrow", x1: "a", bend: 99, color: "red;}" });
  kept.frame.padding = "wide";
  kept.frame.evil = true;
  const back = readMarks(kept, (id) => id === "shot");
  assert.deepEqual(kinds(back.layers), ["rect", "arrow", "arrow"]);
  assert.equal(back.layers[1].bend, 0.3);
  assert.deepEqual([back.layers[2].x1, back.layers[2].bend, back.layers[2].color], [0, 1, "#FF3333"]);
  assert.ok(back.layers.every((l) => !kept.layers.some((k) => k.id === l.id)));
  assert.equal(back.frame.padding, 0);
  assert.ok(!("evil" in back.frame));
  assert.equal(readMarks(kept, () => false), null);
  assert.equal(readMarks(null, () => true), null);
});

test("the words of the finished picture go back to the picture they stand on", () => {
  const d = doc();
  const text = { width: 1000, height: 600, words: [{ text: "hi", x: 10, y: 20, width: 30, height: 10 }] };
  assert.deepEqual(wordsForPictures(d, text).get("shot").words[0], text.words[0]);
  assert.equal(wordsForPictures(d, { ...text, width: 900 }).size, 0);
});
