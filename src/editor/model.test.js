import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FILTERS,
  RAW_FRAME,
  TEMPLATES,
  createDocument,
  buildFilterString,
  isDefaultFilters,
  computeCanvasLayout,
  reanchorLayersForLayout,
  clampCropRect,
  addLayer,
  removeLayer,
  reorderLayer,
  duplicateLayer,
  toggleLayerVisibility,
  toggleLayerLock,
  hitTestLayers,
  getResizeHandles,
  hitTestHandle,
  applyHandleDrag,
  applyTemplateToDoc,
  createHistory,
  backdropFromPixels,
  moveLayerBy,
  getLayerBounds,
  alignLayer,
  autoTone,
} from "./model.js";

test("computeCanvasLayout handles single image, side-by-side stitch, stacked stitch, and 16:9 ratio", () => {
  const doc = createDocument();
  doc.baseImages.push({ assetId: "a1", name: "Shot 1", width: 1000, height: 600 });
  doc.frame.padding = 5;
  doc.frame.aspectRatio = "auto";

  const single = computeCanvasLayout(doc);
  assert.equal(single.slots.length, 1);
  assert.equal(single.contentRect.width, 1000);
  assert.equal(single.contentRect.height, 600);
  assert.equal(single.totalWidth, 1000 + single.padPx * 2);
  assert.equal(single.totalHeight, 600 + single.padPx * 2);

  // Add second image with different height -> side-by-side normalizes height to first image (600)
  doc.baseImages.push({ assetId: "a2", name: "Shot 2", width: 600, height: 1200 });
  doc.frame.stitchLayout = "side-by-side";
  const side = computeCanvasLayout(doc);
  assert.equal(side.slots.length, 2);
  assert.equal(side.slots[0].height, 600);
  assert.equal(side.slots[1].height, 600);
  assert.equal(side.slots[1].width, 300);
  assert.ok(side.contentRect.width > 1300);

  // Stacked layout normalizes width to first image (1000)
  doc.frame.stitchLayout = "stacked";
  const stacked = computeCanvasLayout(doc);
  assert.equal(stacked.slots[0].width, 1000);
  assert.equal(stacked.slots[1].width, 1000);
  assert.equal(stacked.slots[1].height, 2000);

  // Window chrome increases card height cleanly
  doc.frame.windowStyle = "macos-dark";
  const withChrome = computeCanvasLayout(doc);
  assert.ok(withChrome.chromeTop >= 28);
  assert.equal(withChrome.cardRect.height, withChrome.contentRect.height + withChrome.chromeTop);

  // Aspect ratio 16:9 expands outer canvas while keeping content centered
  doc.baseImages.pop();
  doc.frame.windowStyle = "none";
  doc.frame.aspectRatio = "16:9";
  const wide = computeCanvasLayout(doc);
  assert.ok(Math.abs(wide.totalWidth / wide.totalHeight - 16 / 9) < 0.02);
});

test("buildFilterString generates exact CSS filters and detects defaults", () => {
  assert.equal(buildFilterString(DEFAULT_FILTERS), "none");
  assert.equal(isDefaultFilters(DEFAULT_FILTERS), true);

  const custom = { ...DEFAULT_FILTERS, brightness: 112, contrast: 120, saturation: 80, grayscale: 50 };
  assert.equal(isDefaultFilters(custom), false);
  const str = buildFilterString(custom);
  assert.match(str, /brightness\(112%\)/);
  assert.match(str, /contrast\(120%\)/);
  assert.match(str, /saturate\(80%\)/);
  assert.match(str, /grayscale\(50%\)/);
  // Screenshot adjustments are tone only: no colour casts or blur
  assert.doesNotMatch(buildFilterString({ ...custom, warmth: 40, hue: 20, blur: 3 }), /sepia|hue-rotate|blur/);
});

test("layer stack supports add, reorder, visibility, lock, duplicate, hit-test, and delete", () => {
  const doc = createDocument();
  const l1 = addLayer(doc, { type: "rect", x: 100, y: 100, width: 200, height: 120, color: "#FF3333" });
  const l2 = addLayer(doc, { type: "arrow", x1: 50, y1: 50, x2: 250, y2: 50, color: "#007AFF", lineWidth: 6 });
  const l3 = addLayer(doc, { type: "counter", x: 150, y: 150, number: 1, color: "#10B981" });

  assert.equal(doc.layers.length, 3);
  assert.equal(doc.selectedLayerId, l3.id);
  assert.equal(doc.stepCounter, 2);

  // Hit-testing returns topmost visible unlocked layer
  assert.equal(hitTestLayers(doc, 150, 150)?.id, l3.id);
  toggleLayerVisibility(doc, l3.id);
  assert.equal(hitTestLayers(doc, 150, 150)?.id, l1.id);

  // Locking prevents hit-testing
  toggleLayerLock(doc, l1.id);
  assert.equal(hitTestLayers(doc, 150, 150), null);
  toggleLayerLock(doc, l1.id);

  // Resize handle hit-testing on box and arrow
  assert.equal(hitTestHandle(l1, 100, 100)?.id, "tl");
  assert.equal(hitTestHandle(l2, 250, 50)?.id, "end");

  // Reorder layer up/down/front/back
  assert.equal(reorderLayer(doc, l1.id, "front"), true);
  assert.equal(doc.layers[2].id, l1.id);
  assert.equal(reorderLayer(doc, l1.id, "back"), true);
  assert.equal(doc.layers[0].id, l1.id);

  // Duplicate increments step counter when duplicating counter
  const dup = duplicateLayer(doc, l3.id, 30);
  assert.ok(dup);
  assert.equal(dup.number, 2);
  assert.equal(doc.layers.length, 4);

  // Delete updates selection
  assert.equal(removeLayer(doc, dup.id), true);
  assert.equal(doc.layers.length, 3);
});

test("templates apply cleanly without erasing user annotations and history undoes/redoes with coalescing", () => {
  const doc = createDocument();
  doc.baseImages.push({ assetId: "b1", name: "Hero", width: 1200, height: 800 });
  const userLayer = addLayer(doc, { type: "rect", x: 40, y: 40, width: 100, height: 100 });

  const history = createHistory(doc);

  // A window template frames the page and adds nothing the user did not write
  doc.url = "https://www.example.com/pricing";
  assert.equal(applyTemplateToDoc(doc, "browser-window"), true);
  assert.equal(doc.frame.windowStyle, "browser");
  assert.equal(doc.frame.windowTitle, "example.com");
  assert.ok(doc.layers.some((l) => l.id === userLayer.id));
  assert.equal(doc.layers.some((l) => l.fromTemplate), false);
  history.push(doc, "template");

  // Switching template replaces previous template layers only
  assert.equal(applyTemplateToDoc(doc, "before-after"), true);
  assert.equal(doc.layers.filter((l) => l.fromTemplate).length, 2);
  assert.ok(doc.layers.some((l) => l.id === userLayer.id));
  history.push(doc, "template2");

  // Rapid slider edits with same coalesceKey collapse into one undo step
  doc.frame.padding = 12;
  history.push(doc, "frame:padding", 1000);
  doc.frame.padding = 15;
  history.push(doc, "frame:padding", 1200);
  doc.frame.padding = 18;
  history.push(doc, "frame:padding", 1350);

  assert.equal(history.depth, 3);
  const afterUndo = history.undo();
  assert.equal(afterUndo.frame.padding, 5); // back to the template default (5 %)
  const afterRedo = history.redo();
  assert.equal(afterRedo.frame.padding, 18);
  // No template recolours the screenshot or carries our name
  for (const t of TEMPLATES) {
    assert.equal(t.filters, undefined, `${t.id} must not apply filters`);
    assert.ok(!/swiftselect/i.test(JSON.stringify(t)), `${t.id} must not brand the image`);
  }
});

test("RAW_FRAME keeps native 1:1 dimensions, reanchorLayersForLayout tracks frame padding, and text/callout resize cleanly", () => {
  const doc = createDocument({ title: "Capture", rawFrame: true });
  assert.equal(doc.frame.padding, RAW_FRAME.padding);
  doc.baseImages.push({ assetId: "cap1", name: "Cap", width: 1280, height: 720 });
  const rawLayout = computeCanvasLayout(doc);
  assert.equal(rawLayout.totalWidth, 1280);
  assert.equal(rawLayout.totalHeight, 720);
  assert.equal(rawLayout.contentRect.x, 0);
  assert.equal(rawLayout.contentRect.y, 0);

  const pen = addLayer(doc, { type: "pen", points: [{ x: 100, y: 120 }, { x: 200, y: 180 }] });
  const note = addLayer(doc, { type: "callout", x: 300, y: 200, text: "Look here", fontSize: 24, measuredWidth: 120, measuredHeight: 30 });
  assert.equal(getResizeHandles(note).length, 4);

  // Switch to framed card: annotations shift to remain over the exact pixels of the screenshot
  doc.frame.padding = 10;
  doc.frame.windowStyle = "macos-dark";
  const framedLayout = computeCanvasLayout(doc);
  reanchorLayersForLayout(doc, rawLayout, framedLayout);
  assert.equal(pen.points[0].x, 100 + framedLayout.contentRect.x);
  assert.equal(pen.points[0].y, 120 + framedLayout.contentRect.y);
  assert.equal(note.x, 300 + framedLayout.contentRect.x);

  // Resize callout font via corner drag and clamp crop rectangles
  const snap = JSON.parse(JSON.stringify(note));
  applyHandleDrag(note, snap, "br", 0, 0, 60, 20);
  assert.equal(note.fontSize, 36);

  const clamped = clampCropRect({ x: -20, y: 50, width: 1400, height: 800 }, 1280, 720);
  assert.deepEqual(clamped, { x: 0, y: 0, width: 1280, height: 720 });
});

test("rotating or flipping the screenshot carries annotations with it", async () => {
  const { transformAnnotations } = await import("./model.js");
  const doc = createDocument({ rawFrame: true });
  doc.baseImages.push({ assetId: "a", name: "A", width: 400, height: 200 });
  const box = addLayer(doc, { type: "rect", x: 10, y: 20, width: 100, height: 40 });
  const pen = addLayer(doc, { type: "pen", points: [{ x: 0, y: 0 }, { x: 400, y: 200 }] });
  const snap = JSON.stringify(doc.layers);
  const turn = (op, mutate) => {
    const before = computeCanvasLayout(doc);
    mutate(doc.transform);
    transformAnnotations(doc, op, before, computeCanvasLayout(doc));
  };
  turn("cw", (t) => (t.rotation = 90));
  // 400×200 becomes 200×400; the box's top-left (10,20) lands at (200-20-40, 10)
  assert.deepEqual([box.x, box.y, box.width, box.height], [140, 10, 40, 100]);
  turn("ccw", (t) => (t.rotation = 0));
  assert.equal(JSON.stringify(doc.layers), snap, "a turn and back restores every mark exactly");
  turn("flipH", (t) => (t.flipH = true));
  assert.deepEqual([box.x, box.width], [290, 100]);
  assert.deepEqual(pen.points[0], { x: 400, y: 0 });
});

test("backdropFromPixels picks the image's hues, and a neutral pair for a colourless image", () => {
  const px = (rgbs) => {
    const out = [];
    for (const [r, g, b] of rgbs) out.push(r, g, b, 255);
    return out;
  };
  const isHex = (c) => /^#[0-9a-f]{6}$/.test(c);
  // Mostly blue with some orange, on white
  const colourful = px([
    ...Array(60).fill([40, 90, 230]),
    ...Array(25).fill([240, 140, 30]),
    ...Array(40).fill([255, 255, 255]),
  ]);
  const a = backdropFromPixels(colourful);
  assert.ok(isHex(a.c1) && isHex(a.c2));
  const blueish = (c) => parseInt(c.slice(5, 7), 16) > parseInt(c.slice(1, 3), 16);
  assert.ok(blueish(a.c1), `first colour follows the dominant blue (${a.c1})`);
  assert.notEqual(a.c1, a.c2);

  const grey = backdropFromPixels(px(Array(50).fill([235, 235, 238])));
  assert.deepEqual(grey, { c1: "#f1f3f8", c2: "#d9dee9", angle: 135 });
  const darkGrey = backdropFromPixels(px(Array(50).fill([20, 20, 24])));
  assert.equal(darkGrey.c2, "#11141c");
});

test("applying a template remembers it as the current look", () => {
  const doc = createDocument();
  doc.baseImages.push({ assetId: "a1", name: "Shot", width: 800, height: 500 });
  assert.equal(applyTemplateToDoc(doc, TEMPLATES[0].id), true);
  assert.equal(doc.frame.lookId, TEMPLATES[0].id);
});

test("an image layer placed on top is hit, moved, resized at its ratio and undoable", () => {
  const doc = createDocument();
  doc.baseImages.push({ assetId: "base", name: "Shot", width: 800, height: 500 });
  const history = createHistory(doc);
  const img = addLayer(doc, { type: "image", assetId: "a2", x: 250, y: 150, width: 300, height: 200, filters: { ...DEFAULT_FILTERS } });
  history.push(doc);
  assert.equal(doc.selectedLayerId, img.id);
  assert.equal(hitTestLayers(doc, 400, 250)?.id, img.id, "click inside the image picks it");
  assert.equal(hitTestLayers(doc, 50, 50), null, "outside it nothing is picked");
  assert.equal(getResizeHandles(img).length, 8);

  moveLayerBy(img, -100, 40);
  assert.deepEqual(getLayerBounds(img), { x: 150, y: 190, width: 300, height: 200 });
  history.push(doc);

  const snap = { ...img };
  applyHandleDrag(img, snap, "br", 0, 0, 150, 0);
  assert.equal(img.width, 450);
  assert.equal(img.height, 300, "corner drag keeps the aspect ratio");

  const undone = history.undo();
  const back = undone.layers.find((l) => l.id === img.id);
  assert.deepEqual([back.x, back.y], [250, 150], "undo puts the image back where it was placed");
  assert.equal(history.undo().layers.some((l) => l.id === img.id), false, "a second undo removes it");
});

test("a look restyles but keeps the user's format; only a format look picked by hand reshapes", () => {
  const doc = createDocument();
  doc.baseImages.push({ assetId: "a1", name: "Shot", width: 1200, height: 800 });
  doc.frame.aspectRatio = "4:3";
  const glass = TEMPLATES.find((t) => t.id === "glass-showcase");
  assert.notEqual(glass.frame.aspectRatio, "4:3");

  // Shuffle (keepFormat) and a plain look click both keep 4:3 and the canvas shape
  const before = computeCanvasLayout(doc);
  assert.equal(applyTemplateToDoc(doc, "glass-showcase", { keepFormat: true }), true);
  assert.equal(doc.frame.aspectRatio, "4:3");
  assert.equal(doc.frame.windowStyle, "glass", "the style still changes");
  const after = computeCanvasLayout(doc);
  assert.ok(Math.abs(after.totalWidth / after.totalHeight - before.totalWidth / before.totalHeight) < 0.01);
  assert.equal(applyTemplateToDoc(doc, "macos-spotlight"), true);
  assert.equal(doc.frame.aspectRatio, "4:3");

  // Shuffle never applies Social Square's 1:1; picking it by hand does
  assert.equal(applyTemplateToDoc(doc, "social-square", { keepFormat: true }), true);
  assert.equal(doc.frame.aspectRatio, "4:3");
  assert.equal(applyTemplateToDoc(doc, "social-square"), true);
  assert.equal(doc.frame.aspectRatio, "1:1");
});

// ─── Words and covers on the canvas ──────────────────────────────────

test("covers and words stay together through crop, turn, flip, frame and stitch", async () => {
  const { picturesWithText, placeBox, wordsOnCanvas, addLayer: add } = await import("./model.js");
  const words = [
    { text: "keep", x: 100, y: 100, width: 80, height: 20, block: 1, href: "https://a.example/" },
    { text: "secret", x: 200, y: 100, width: 80, height: 20, block: 1 },
    { text: "away", x: 900, y: 700, width: 80, height: 20, block: 2 },
  ];
  const texts = new Map([["a", { width: 1000, height: 800, words }], ["b", { width: 1000, height: 800, words }]]);
  const cover = { x: 196, y: 98, width: 88, height: 24, color: "#ffffff", kind: "key" };
  const picture = (assetId) => ({ assetId, name: assetId, width: 1000, height: 800, covers: [cover] });
  const shapes = {
    plain: () => {},
    cropped: (d) => (d.baseImages[0].crop = { x: 50, y: 60, width: 500, height: 300 }),
    turned: (d) => (d.transform.rotation = 90),
    flipped: (d) => Object.assign(d.transform, { flipH: true, rotation: 270 }),
    framed: (d) => Object.assign(d.frame, { padding: 12, windowStyle: "browser", aspectRatio: "16:9" }),
    stitched: (d) => d.baseImages.push(picture("b")),
    grid: (d) => {
      d.baseImages.push(picture("b"), picture("a"));
      d.frame.stitchLayout = "grid";
    },
  };
  for (const [name, change] of Object.entries(shapes)) {
    const doc = createDocument({ rawFrame: true });
    doc.baseImages.push(picture("a"));
    change(doc);
    const shown = wordsOnCanvas(doc, texts);
    assert.ok(shown.words.some((w) => w.text === "keep" && w.href), name);
    assert.ok(!shown.words.some((w) => w.text === "secret"), name);
    assert.equal(shown.words.some((w) => w.text === "away"), name !== "cropped", name);
    for (const w of shown.words) assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.width <= shown.width + 0.01 && w.y + w.height <= shown.height + 0.01, name);
    for (const { text, place, cx, cy } of picturesWithText(doc, texts)) {
      const box = placeBox(cover, place, cx, cy);
      const word = placeBox(text.words[1], place, cx, cy);
      assert.ok(box.x <= word.x && box.y <= word.y && box.x + box.width >= word.x + word.width && box.y + box.height >= word.y + word.height, name);
    }
  }
  const doc = createDocument({ rawFrame: true });
  doc.baseImages.push({ ...picture("a"), covers: [] });
  assert.equal(wordsOnCanvas(doc, texts, () => false).words.some((w) => w.href), false);
  // By hand: a mosaic over one word, a filled box over another, an empty one over the third.
  add(doc, { type: "blur", x: 190, y: 90, width: 60, height: 40 });
  add(doc, { type: "rect", fill: true, x: 890, y: 690, width: 100, height: 40 });
  add(doc, { type: "rect", x: 90, y: 90, width: 100, height: 40 });
  assert.deepEqual(wordsOnCanvas(doc, texts).words.map((w) => w.text), ["keep"]);
  add(doc, { type: "pen", lineWidth: 12, points: [{ x: 95, y: 110 }, { x: 140, y: 112 }, { x: 185, y: 109 }] });
  assert.deepEqual(wordsOnCanvas(doc, texts).words, []);
});

test("a mark is put against a side or the middle of the picture", () => {
  const doc = createDocument([{ width: 800, height: 600 }]);
  const mark = addLayer(doc, { type: "rect", x: 300, y: 200, width: 100, height: 50, color: "#FF3333" });
  const { contentRect: r } = computeCanvasLayout(doc);
  const at = () => getLayerBounds(mark);
  assert.equal(alignLayer(doc, mark.id, "left"), true);
  assert.ok(Math.abs(at().x - r.x) < 0.5);
  assert.equal(alignLayer(doc, mark.id, "left"), false, "it is there already");
  alignLayer(doc, mark.id, "bottom");
  assert.ok(Math.abs(at().y + at().height - (r.y + r.height)) < 0.5);
  alignLayer(doc, mark.id, "center");
  alignLayer(doc, mark.id, "middle");
  assert.ok(Math.abs(at().x + at().width / 2 - (r.x + r.width / 2)) < 0.5);
  assert.ok(Math.abs(at().y + at().height / 2 - (r.y + r.height / 2)) < 0.5);
  mark.locked = true;
  assert.equal(alignLayer(doc, mark.id, "top"), false, "a locked one stays");
});

test("Auto uses the whole range from black to white, and leaves alone what has it", () => {
  const grey = (values) => Uint8ClampedArray.from(values.flatMap((v) => [v, v, v, 255]));
  const ramp = (lo, hi) => grey(Array.from({ length: 500 }, (_, i) => Math.round(lo + ((hi - lo) * i) / 499)));
  assert.equal(autoTone(ramp(0, 255)), null);
  assert.equal(autoTone(grey(new Array(500).fill(120))), null, "one flat colour");
  assert.equal(autoTone(new Uint8ClampedArray(400)), null, "nothing to see");
  const { brightness, contrast } = autoTone(ramp(60, 190));
  const out = (v) => (((v / 255) * brightness) / 100 - 0.5) * (contrast / 100) + 0.5;
  assert.ok(out(60) < 60 / 255 && out(190) > 190 / 255, `darker dark, lighter light: ${out(60)}, ${out(190)}`);
});

test("Night turns light into dark and counts as a change", () => {
  assert.equal(isDefaultFilters({ ...DEFAULT_FILTERS, night: 1 }), false);
  assert.match(buildFilterString({ ...DEFAULT_FILTERS, night: 1 }), /invert\(92%\) hue-rotate\(180deg\)/);
  assert.doesNotMatch(buildFilterString(DEFAULT_FILTERS) || "", /invert/);
});
