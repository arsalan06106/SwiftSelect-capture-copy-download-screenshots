/**
 * Full-page capture progress.
 *
 * Progress is shown in the status pill itself (ui.showProgressStatus), at
 * its usual size and place, so when the capture finishes the very same pill
 * turns into the result: it springs to its new width, the ring becomes the
 * outcome tile, and the result buttons pop in. No second element appears.
 *
 * The capture photographs the whole viewport, so the pill must never be in
 * a frame. The capture steps down the page in strides that skip a strip at
 * the bottom of the viewport, PROGRESS_BAND pixels tall, and only the part
 * above it is stitched. The status pill (76 px tall, 40 px from the bottom,
 * plus its shadow) sits entirely inside that strip. Its host is pinned with
 * the unroll's own --ss-shift-x / --ss-shift-y, so it stays on screen while
 * <html> is shifted (see pinStatusHost in status.js).
 */

export const PROGRESS_BAND = 132;

const ui = () => window.SwiftSelect?.ui;

let share = null; // 0 to 1, null while the number of parts is not known
let told = null;

/** How far along the capture is, for whoever else shows it. */
export const workShare = () => share;

/** `tell` is called at every step. Returns what stops that. */
export function onProgress(tell) {
  share = null;
  told = tell;
  return () => (told = null);
}

function step(to) {
  share = to;
  told?.();
}

/** Show the pill at 0 %. `total` is the number of frames, when known. */
export function showCaptureProgress({ title = "Capturing page", total = 0 } = {}) {
  ui()?.showProgressStatus?.({ title, total });
  step(total > 0 ? 0 : null);
}

/** Advance the pill. Safe to call when it is not showing. */
export function setCaptureProgress(done, total) {
  ui()?.updateProgressStatus?.(done, total);
  step(total > 0 ? Math.min(1, done / total) : null);
}

/** Frames are in; the image is being put together. */
export function setCaptureStitching() {
  ui()?.stitchingProgressStatus?.();
}
