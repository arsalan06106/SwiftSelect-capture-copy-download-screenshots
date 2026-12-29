/**
 * Snapshots of the visible tab: the one way any page-side code asks for
 * one. Waiting out Chrome's two-a-second limit is the service worker's job
 * (background.js, captureTab), so callers just ask once.
 */
import { untilTaken } from "../clips/stage.js";
import { sendMessage } from "../shared.js";
import { setTabScreenshot } from "../theme.js";

const TIMEOUT = 9000;

/** A PNG data URL of what the tab shows now. Throws when Chrome refuses. */
export async function takeSnapshot() {
  let timer = 0;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ success: false, error: "Capture timed out" }), TIMEOUT);
  });
  const resp = await untilTaken(Promise.race([sendMessage({ type: "capture-visible-tab" }), late]));
  clearTimeout(timer);
  if (!resp?.success || !resp.dataUrl) throw new Error(resp?.error || "Capture failed");
  // The picture also tells the theme what the page really looks like.
  setTabScreenshot(resp.dataUrl);
  return resp.dataUrl;
}

/** Decode off the main thread where possible, so nothing on screen stalls. */
export async function decodeImage(src) {
  try {
    const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
    return await createImageBitmap(blob);
  } catch {
    const url = src instanceof Blob ? URL.createObjectURL(src) : src;
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      if (url !== src) URL.revokeObjectURL(url);
    }
  }
}

/**
 * Device pixels per CSS pixel, measured from the snapshot itself: browser
 * zoom, emulated displays and some capture paths hand back a picture whose
 * density differs from devicePixelRatio.
 */
export function snapshotScale(image) {
  const measured = image.width / window.innerWidth;
  return Number.isFinite(measured) && measured > 0 ? measured : window.devicePixelRatio || 1;
}
