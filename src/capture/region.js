/**
 * Captures that fit in the window: an area, the same area again, and the
 * visible page.
 */
import { reportIssue, visibleRect } from "./utils.js";
import { deliver } from "./deliver.js";
import { takeSnapshot, decodeImage, snapshotScale } from "./snapshot.js";
import { cropToCanvas } from "./stitch.js";

const ui = () => window.SwiftSelect.ui;

/** Cut `rect` (CSS pixels) out of a snapshot. */
async function cutOut(dataUrl, rect) {
  const image = await decodeImage(dataUrl);
  const k = snapshotScale(image);
  const x = Math.max(0, Math.round(rect.x * k));
  const y = Math.max(0, Math.round(rect.y * k));
  const canvas = cropToCanvas(image, {
    x,
    y,
    width: Math.min(image.width - x, Math.round(rect.width * k)),
    height: Math.min(image.height - y, Math.round(rect.height * k)),
  });
  image.close?.();
  return canvas;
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
    await deliver({ canvas: await cutOut(await takeSnapshot(), visibleRect()), type });
  } catch (err) {
    captureFailed("Visible capture failed", err);
  }
}

// ─── The last area, ready to be taken again ──────────────────────────
// Kept as numbers only, for this browser: { x, y, width, height } in CSS
// pixels. Handy for a chart that updates or the same corner of many pages.

const LAST_AREA = "lastArea";

async function lastArea() {
  try {
    const { [LAST_AREA]: a } = await chrome.storage.local.get(LAST_AREA);
    if (!a) return null;
    // A smaller window than last time: keep the size, slide it into view.
    const width = Math.min(a.width, window.innerWidth);
    const height = Math.min(a.height, window.innerHeight);
    return {
      x: Math.max(0, Math.min(a.x, window.innerWidth - width)),
      y: Math.max(0, Math.min(a.y, window.innerHeight - height)),
      width,
      height,
    };
  } catch {
    return null;
  }
}

/**
 * An area of the window. The picture was taken the moment the toolbar
 * opened (ui.js holds it), so menus and hover states that closed since are
 * still in it.
 */
export async function captureArea(area, { flash = true } = {}) {
  const rect = { x: area.x ?? area.left, y: area.y ?? area.top, width: area.width, height: area.height };
  try {
    let frame = await ui().getFrozenFrame();
    if (!frame) {
      await ui().hideUiForCapture();
      frame = await takeSnapshot();
    }
    await deliver({
      canvas: await cutOut(frame, rect),
      type: "region",
      flash,
      flashRect: { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
    });
    chrome.storage.local.set({ [LAST_AREA]: rect });
  } catch (err) {
    captureFailed("Area capture failed", err);
  } finally {
    ui().releaseFreeze();
  }
}

/** Take the last area again; with none yet, start a selection instead. */
export async function captureLastArea() {
  const area = await lastArea();
  if (!area) {
    ui().ensureUi();
    window.SwiftSelect.events.addListeners();
    return;
  }
  await ui().hideUiForCapture();
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
  await captureArea(area);
}
