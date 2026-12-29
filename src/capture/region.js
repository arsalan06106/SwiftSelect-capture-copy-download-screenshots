/**
 * Captures that fit in the window: an area, the same area again, and the
 * visible page.
 */
import { getOutputSettingsSync, reportIssue, visibleRect, writeTextToClipboard } from "./utils.js";
import { adjustKey, deliver, saveToGallery } from "./deliver.js";
import { openAnnotationEditor } from "./annotate.js";
import { pinPicture } from "../pin.js";
import { canvasToBlob, remember } from "../shared.js";
import { learnHabit, noteStep } from "../habit.js";
import { drawPointer, pointerNow } from "./pointer.js";
import { takeSnapshot, decodeImage, snapshotScale } from "./snapshot.js";
import { cropToCanvas, fitScale } from "./stitch.js";
import { readWindow, firstLine } from "./pageText.js";
import { cutWords, toPlainText, countWords } from "../words.js";
import { shelveText } from "../clips/send.js";
import { hideShelf } from "../clips/stage.js";
import { takenFrom } from "../clips/taken.js";
import { bead } from "../icons/index.js";
import { keepText, showText } from "./textView.js";
import { tie } from "../tie.js";

const ui = () => window.SwiftSelect.ui;

/**
 * Cut `rect` (CSS pixels) out of a snapshot (a data URL, or one already
 * decoded, which stays open): { canvas, words, k }. The words
 * are a function, for deliver() to call while the picture is encoded: they
 * must not hold it up. Without `read` they are read from the page as it is.
 * The pointer goes in as well, for whoever wants that.
 */
async function cutOut(source, rect, read = () => readWindow(rect), pointer = pointerNow()) {
  const image = typeof source === "string" ? await decodeImage(source) : source;
  const k = snapshotScale(image);
  const x = Math.max(0, Math.round(rect.x * k));
  const y = Math.max(0, Math.round(rect.y * k));
  const canvas = cropToCanvas(image, {
    x,
    y,
    width: Math.min(image.width - x, Math.round(rect.width * k)),
    height: Math.min(image.height - y, Math.round(rect.height * k)),
  });
  if (image !== source) image.close?.();
  if (pointer && getOutputSettingsSync().capturePointer) drawPointer(canvas.getContext("2d"), { ...pointer, x: pointer.x - x / k, y: pointer.y - y / k }, k);
  return { canvas, words: () => cutWords(read(), rect, k), k };
}

function captureFailed(title, err) {
  console.warn(`SwiftSelect: ${title.toLowerCase()}:`, err?.message || err);
  reportIssue(title, err);
  ui().setStatus("Capture failed", 3000, "error", false, { detail: "Details are in the Gallery" });
}

export function captureAfterTimer(seconds = 3) {
  ui().startTimedCountdown(seconds, () => captureVisible());
}

/** The page as it shows now. `type` names it in the Gallery and the file. */
export async function captureVisible({ type = "visible" } = {}) {
  try {
    await ui().hideUiForCapture();
    window.SwiftSelect.events.cleanup();
    ui().cleanup();
    await deliver({ ...(await cutOut(await takeSnapshot(), visibleRect())), type });
  } catch (err) {
    captureFailed("Visible capture failed", err);
  }
}

// ─── The last area, ready to be taken again ──────────────────────────
// Kept as numbers only, for this browser: { x, y, width, height } in CSS
// pixels. Handy for a chart that updates or the same corner of many pages.

const LAST_AREA = "lastArea";

/** An area from another time, in this window. */
function placed(a) {
  // A smaller window than last time: keep the size, slide it into view.
  const width = Math.min(a.width, window.innerWidth);
  const height = Math.min(a.height, window.innerHeight);
  return {
    x: Math.max(0, Math.min(a.x, window.innerWidth - width)),
    y: Math.max(0, Math.min(a.y, window.innerHeight - height)),
    width,
    height,
  };
}

async function lastArea() {
  try {
    const { [LAST_AREA]: a } = await chrome.storage.local.get(LAST_AREA);
    return a ? placed(a) : null;
  } catch {
    return null;
  }
}

/**
 * An area of the window. The picture was taken the moment the toolbar
 * opened (ui.js holds it), so menus and hover states that closed since are
 * still in it.
 */
const toRect = (area) => ({ x: area.x ?? area.left, y: area.y ?? area.top, width: area.width, height: area.height });

/**
 * The way back from what an area gave to the area itself, with its handles
 * out. The picture it was cut from is kept with it: as long as the page has
 * not moved since, the second try is cut from the very same one.
 */
function wayBack(rect, wanted) {
  const area = { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
  const where = tie(area);
  const [w, h] = [innerWidth, innerHeight];
  return (kept) => (replaces) => {
    const now = where();
    const still = now && Math.abs(now.left - area.left) + Math.abs(now.top - area.top) < 1 && innerWidth === w && innerHeight === h;
    window.SwiftSelect.events.adjustAgain({ area: now || area, kept: still && kept.frame ? kept : null, wanted, replaces });
  };
}

/**
 * `into` says where it goes: "" as the settings say, "annotate" straight
 * into the Studio, "pin" onto the page, exactly where it was. `replaces` is
 * what an earlier try at the same area became (see deliver).
 */
export async function captureArea(area, into = "", replaces = null) {
  const rect = toRect(area);
  try {
    const again = wayBack(rect, "picture");
    let image = await ui().getFrozenImage();
    let frame = await ui().getFrozenFrame();
    const words = image && ui().getFrozenWords();
    const pointer = image ? ui().getFrozenPointer() : pointerNow();
    if (!image) {
      await ui().hideUiForCapture();
      image = frame = await takeSnapshot();
    }
    const cut = await cutOut(image, rect, words ? () => words : undefined, pointer);
    takenFrom(rect);
    if (into) await handOver(cut, rect, into, replaces);
    else await deliver({ ...cut, type: "region", again: again({ frame, words, pointer }), replaces });
    remember({ [LAST_AREA]: rect });
    // A second try at an area is still the same step.
    if (!replaces) noteStep(into || "picture", rect);
  } catch (err) {
    captureFailed("Area capture failed", err);
  } finally {
    ui().releaseFreeze();
  }
}

async function handOver({ canvas, words, k }, rect, into, replaces) {
  const found = words();
  const blob = await canvasToBlob(canvas);
  const text = found.length ? { width: canvas.width, height: canvas.height, words: found, partial: !!found.partial } : null;
  if (into === "annotate") return openAnnotationEditor(blob, { text, scale: k });
  const pinned = await pinPicture(blob, { scale: k, name: document.title, at: rect });
  ui().setStatus(pinned ? "Pinned to the Page" : "Could not pin it", 2600, pinned ? "success" : "error", false, pinned ? { icon: "pin", detail: "Drag it to an edge to tuck it away" } : {});
  if (pinned) saveToGallery(blob, { type: "region", width: canvas.width, height: canvas.height, scale: k, text, replaces: (await replaces)?.capture });
}

// ─── Several areas, one picture ──────────────────────────────────────

/**
 * Cut one of several areas out now: the page may be scrolled before the
 * next one is chosen. The picture taken when the toolbar opened serves as
 * long as the page has not moved; after that a new one is taken, without
 * our own layers, and serves the areas that follow.
 */
export async function takePiece(area) {
  const rect = toRect(area);
  let frame = await ui().getFrozenImage();
  if (!frame) {
    await ui().hideUiForCapture();
    ui().freeze();
    frame = await ui().getFrozenImage();
    ui().showUiAgain();
  }
  if (!frame) throw new Error("The page could not be photographed");
  const { canvas, words, k } = await cutOut(frame, rect, () => ui().getFrozenWords() || [], ui().getFrozenPointer());
  return { canvas, words: words(), k };
}

/** Put the areas under one another, in the order they were chosen. `about` goes on to deliver(). */
export async function captureAreas(pieces, about = {}) {
  try {
    const gap = Math.round(12 * Math.max(...pieces.map((p) => p.k)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(...pieces.map((p) => p.canvas.width));
    const full = pieces.reduce((sum, p) => sum + p.canvas.height + gap, -gap);
    const scale = fitScale(canvas.width, full);
    canvas.width = Math.floor(canvas.width * scale);
    canvas.height = Math.floor(full * scale);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = pageBackground();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const words = [];
    let y = 0;
    for (const piece of pieces) {
      ctx.drawImage(piece.canvas, 0, y * scale, piece.canvas.width * scale, piece.canvas.height * scale);
      const block = words.length ? Math.max(...words.map((w) => w.block)) + 1 : 0;
      for (const w of piece.words) {
        words.push({ ...w, x: w.x * scale, y: (w.y + y) * scale, width: w.width * scale, height: w.height * scale, block: w.block + block });
      }
      if (piece.words.partial) words.partial = true;
      y += piece.canvas.height + gap;
    }
    await deliver({ canvas, words: () => words, k: Math.max(...pieces.map((p) => p.k)) * scale, type: "region", areas: pieces.length, ...about });
  } catch (err) {
    captureFailed("Several areas failed", err);
  } finally {
    ui().releaseFreeze();
  }
}

/** The page's own colour, for the space beside narrower areas. */
function pageBackground() {
  for (const el of [document.body, document.documentElement]) {
    const { backgroundColor } = getComputedStyle(el);
    if (backgroundColor && backgroundColor !== "transparent" && !/, 0\)$/.test(backgroundColor)) return backgroundColor;
  }
  return "#ffffff";
}

/**
 * The words in an area, copied as text. The picture is kept at hand for a
 * moment, for when it was wanted after all.
 */
export async function copyAreaText(area, into = "", replaces = null) {
  const rect = toRect(area);
  const again = wayBack(rect, "text");
  const all = ui().getFrozenWords() || readWindow(rect);
  const words = cutWords(all, rect);
  const frame = await ui().getFrozenFrame();
  ui().releaseFreeze();
  remember({ [LAST_AREA]: rect });
  if (!replaces) noteStep("words", rect);

  const asPicture = async () => {
    try {
      await ui().hideUiForCapture();
      await deliver({ ...(await cutOut(frame || (await takeSnapshot()), rect, () => all)), type: "region" });
    } catch (err) {
      captureFailed("Area capture failed", err);
    }
  };
  let became = () => {};
  const made = new Promise((resolve) => (became = resolve));
  const keys = [adjustKey(() => again({ frame, words: all })(made)), { label: "Take the picture instead", icon: bead("picture"), onClick: asPicture }];
  if (!words.length) {
    became({});
    ui().setStatus("No text here", 5000, "info", false, { icon: "words", detail: "Words inside an image cannot be copied", keys });
    return;
  }
  const text = toPlainText(words);
  const copied = await writeTextToClipboard(text);
  takenFrom(rect);
  const before = await replaces;
  const kept = getOutputSettingsSync().saveToGallery ? keepText(text, { id: before?.text, byItself: true }) : 0;
  keys.unshift({ label: "View & edit", icon: bead("words"), wide: true, onClick: async () => showText({ words, id: await kept }) });
  const shelved = copied ? shelveText(text, { replaces: before?.clip }) : 0;
  Promise.all([kept, shelved]).then(([id, clip]) => became({ text: id, clip }));
  if (copied) ui().setStatus(`Copied ${countWords(words)}`, 5000, "success", false, { detail: firstLine(words), keys });
  else ui().setStatus("The clipboard refused the text", 5000, "error", false, { detail: "Open it to copy it from there", keys });
}

/** Take the last area again; with none yet, start a selection instead. */
export async function captureLastArea() {
  const area = await lastArea();
  if (!area) {
    await Promise.all([hideShelf(), learnHabit()]);
    ui().ensureUi();
    window.SwiftSelect.events.addListeners();
    return;
  }
  await takeAgain({ do: "picture", rect: area });
}

/** A step of before once more (habit.js): the same area, and the same made of it. */
export async function takeAgain({ do: what, rect }) {
  const area = placed(rect);
  await ui().hideUiForCapture();
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
  if (what === "words") await copyAreaText(area);
  else await captureArea(area, what === "picture" ? "" : what);
}
