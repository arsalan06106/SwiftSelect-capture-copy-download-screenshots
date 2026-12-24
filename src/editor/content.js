/**
 * What is on the canvas: loading pictures, steps to undo, what is saved.
 */
import {
  addLayer,
  computeCanvasLayout,
  createDocument,
  deepClone,
  DEFAULT_FILTERS,
  DEFAULT_FRAME,
  DESIGN_DEFAULTS,
  nextLayerId,
  reanchorLayersForLayout,
  wordsOnCanvas,
} from "./model.js";
import { readMarks, wordsForPictures } from "./keep.js";
import { addressHolds } from "../private.js";
import { canvasToBlob } from "../shared.js";
import { studio } from "./state.js";
import { hasWorkspaceContent, notify } from "./base.js";
import { hideCropControls } from "./crop.js";
import { syncAllPanels } from "./panels.js";
import { chooseOpeningZoom, renderAll, renderCanvas } from "./stage.js";
import { selectTool, switchStyleKind } from "./style.js";

export function markSaved() {
  studio.savedSnapshotJson = JSON.stringify(studio.doc);
}

export function hasUnsavedChanges() {
  if (!hasWorkspaceContent()) return false;
  return JSON.stringify(studio.doc) !== studio.savedSnapshotJson;
}

// ─── Asset Loading ───────────────────────────────────────────────────────

function loadBlobAsImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = "async";
    // Decoded before it is drawn, so the first paint of the studio already
    // holds the whole picture instead of filling it in band by band.
    img.onload = () => {
      const done = () => resolve({ img, url, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}

export async function registerAssetFromItem(item) {
  let img;
  let url;
  let width;
  let height;
  let file = item.blob;

  if (item.img instanceof HTMLImageElement) {
    img = item.img;
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    try {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      c.getContext("2d").drawImage(img, 0, 0, width, height);
      file = await canvasToBlob(c, "image/png");
      url = URL.createObjectURL(file);
      studio.ownedUrls.add(url);
    } catch {
      url = img.src || "";
    }
  } else if (item.blob instanceof Blob) {
    const loaded = await loadBlobAsImage(item.blob);
    img = loaded.img;
    url = loaded.url;
    width = loaded.width;
    height = loaded.height;
    studio.ownedUrls.add(url);
  } else {
    throw new Error("Unsupported image source");
  }

  const assetId = nextLayerId("asset");
  studio.assets.set(assetId, img);
  studio.assetThumbs.set(assetId, url);
  if (file) studio.assetBlobs.set(assetId, file);
  if (item.text?.words?.length) studio.texts.set(assetId, textAtSize(item.text, width, height));
  const cleanName = String(item.name || "Image").replace(/\.[a-z0-9]{2,5}$/i, "") || "Image";
  return { assetId, name: cleanName, width, height, scale: item.scale || 0 };
}

/** An asset as a picture of the document. */
export const basePicture = ({ assetId, name, width, height, scale }) => ({ assetId, name, width, height, scale });

/** The words of a picture, placed in the pixels it really has. */
function textAtSize(text, width, height) {
  if (text.width === width && text.height === height) return text;
  const kx = width / text.width;
  const ky = height / text.height;
  return { ...text, width, height, words: text.words.map((w) => ({ ...w, x: w.x * kx, y: w.y * ky, width: w.width * kx, height: w.height * ky })) };
}

/** The pictures on the canvas, below and on top. */
export const picturesOnCanvas = () => [...studio.doc.baseImages, ...studio.doc.layers.filter((l) => l.type === "image" && l.visible)];

/** What can be read in the finished picture, or null. */
export function finishedText() {
  const kinds = new Set(picturesOnCanvas().flatMap((p) => (p.covers || []).map((c) => c.kind)));
  const text = wordsOnCanvas(studio.doc, studio.texts, (href) => !addressHolds(href, kinds));
  return text.words.length ? text : null;
}

function placeImageLayer(asset) {
  const layout = computeCanvasLayout(studio.doc);
  const maxW = Math.max(120, Math.round(layout.totalWidth * 0.42));
  const maxH = Math.max(120, Math.round(layout.totalHeight * 0.42));
  const scale = Math.min(1, maxW / asset.width, maxH / asset.height);
  const w = Math.max(48, Math.round(asset.width * scale));
  const h = Math.max(48, Math.round(asset.height * scale));
  const offset = (studio.doc.layers.filter((l) => l.type === "image").length % 5) * 28;
  const x = Math.round((layout.totalWidth - w) / 2 + offset);
  const y = Math.round((layout.totalHeight - h) / 2 + offset);

  addLayer(studio.doc, {
    type: "image",
    name: asset.name || "Image Layer",
    assetId: asset.assetId,
    x,
    y,
    width: w,
    height: h,
    radius: 12,
    shadow: 30,
    rotation: 0,
    opacity: 1,
    blendMode: "source-over",
    filters: { ...DEFAULT_FILTERS },
  });
}

/** Show the document that was just made: nothing to undo, nothing unsaved. */
function startFresh(tool) {
  studio.history.reset(studio.doc);
  markSaved();
  studio.hlPending = false;
  studio.draftLayer = null;
  studio.cropRect = null;
  studio.currentTool = tool;
  switchStyleKind("ink");
  renderAll({ refit: true });
  chooseOpeningZoom();
  syncAllPanels();
}

/** Go on with a saved capture where it was left: its marks are loose again. */
async function reopenMarks({ marks, text }) {
  const names = new Map();
  const kept = deepClone(marks.doc);
  for (const [name, blob] of Object.entries(marks.pictures)) names.set(name, (await registerAssetFromItem({ blob })).assetId);
  for (const holder of [...kept.baseImages, ...kept.layers]) if (names.has(holder.assetId)) holder.assetId = names.get(holder.assetId);
  const doc = readMarks(kept, (id) => studio.assets.has(id));
  if (!doc) return false;
  studio.doc = doc;
  for (const [id, words] of wordsForPictures(doc, text)) studio.texts.set(id, words);
  startFresh("select");
  studio.root?.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("active", b.dataset.tool === "select"));
  return true;
}

export async function ingestItems(items, mode = "open", { rawFrame = true } = {}) {
  if (!items?.length) return;
  if (items.length === 1 && items[0].marks && (mode === "open" || !hasWorkspaceContent())) {
    try {
      if (await reopenMarks(items[0])) return;
    } catch (err) {
      console.warn("SwiftSelect Annotate: the marks could not be read, opening the finished picture", err);
    }
  }
  const loaded = [];
  for (const item of items) {
    try {
      const asset = await registerAssetFromItem(item);
      loaded.push({ asset, url: item.url || "" });
    } catch (err) {
      console.warn("SwiftSelect Annotate: skipping unreadable image", err);
    }
  }
  if (!loaded.length) {
    notify("Could not load the selected image", "error");
    return;
  }

  const effectiveMode = mode === "layer" && !hasWorkspaceContent() ? "open" : mode;

  if (effectiveMode === "open") {
    const first = loaded[0];
    const multi = loaded.length > 1;
    studio.doc = createDocument({
      title: multi ? `${first.asset.name} + ${loaded.length - 1} more` : first.asset.name,
      url: first.url || "",
      rawFrame: multi ? false : rawFrame,
    });
    studio.doc.baseImages = loaded.map((x) => basePicture(x.asset));
    if (multi) {
      studio.doc.frame.stitchLayout = "side-by-side";
      studio.doc.frame.padding = DESIGN_DEFAULTS.padding;
    }
    startFresh("pen");
    if (multi) {
      notify(`Stitched ${loaded.length} images side by side`, "addImage");
    }
  } else if (effectiveMode === "stitch") {
    const beforeLayout = computeCanvasLayout(studio.doc);
    studio.doc.blankSize = null;
    for (const x of loaded) studio.doc.baseImages.push(basePicture(x.asset));
    const afterLayout = computeCanvasLayout(studio.doc);
    reanchorLayersForLayout(studio.doc, beforeLayout, afterLayout);
    studio.zoom = null;
    commit("stitch");
    chooseOpeningZoom();
    syncAllPanels();
    notify(loaded.length === 1 ? "Image stitched onto canvas" : `${loaded.length} images stitched`, "addImage");
  } else if (effectiveMode === "layer") {
    for (const x of loaded) {
      placeImageLayer(x.asset);
    }
    selectTool("select");
    studio.leftDrawer = "layers";
    commit();
    syncAllPanels();
    notify(loaded.length === 1 ? "Added image as layer" : `Added ${loaded.length} image layers`, "layers");
  }
}

export function startBlankCanvas(width, height, title) {
  studio.doc = createDocument({ title, rawFrame: false });
  studio.doc.blankSize = { width, height };
  studio.doc.frame = { ...DEFAULT_FRAME, bgId: "grad-lavender", padding: DESIGN_DEFAULTS.padding, radius: DESIGN_DEFAULTS.radius, shadow: 45 };
  startFresh("pen");
}

// ─── History & Layout-Preserving Mutations ───────────────────────────────

export function commit(coalesceKey = "") {
  studio.fitKey = "";
  studio.history.push(studio.doc, coalesceKey);
  updateHistoryUI();
  renderCanvas();
  syncAllPanels();
}

function restoreDoc(nextDoc) {
  if (!nextDoc) return;
  studio.doc = nextDoc;
  studio.fitKey = "";
  if (studio.currentTool === "crop") {
    studio.cropRect = null;
    hideCropControls();
    studio.currentTool = "select";
  }
  updateHistoryUI();
  renderAll();
  syncAllPanels();
}

export function handleUndo() {
  const prev = studio.history.undo();
  if (prev) restoreDoc(prev);
}

export function handleRedo() {
  const next = studio.history.redo();
  if (next) restoreDoc(next);
}

export function mutateFramePreservingAnnotations(mutator, coalesceKey = "") {
  const before = computeCanvasLayout(studio.doc);
  mutator();
  const after = computeCanvasLayout(studio.doc);
  reanchorLayersForLayout(studio.doc, before, after);
  commit(coalesceKey);
}

// ─── History UI Sync ─────────────────────────────────────────────────────

export function updateHistoryUI() {
  if (studio.undoBtn) studio.undoBtn.disabled = !studio.history.canUndo;
  if (studio.redoBtn) studio.redoBtn.disabled = !studio.history.canRedo;
  if (studio.clearBtn) {
    studio.clearBtn.disabled = !hasWorkspaceContent() || studio.doc.layers.length === 0;
  }
}
