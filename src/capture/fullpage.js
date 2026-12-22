/**
 * Full-page and full-width captures.
 *
 * The page is unrolled (unroll.js), photographed part by part, put back, and
 * the parts are stitched (stitch.js). The parts are lossless snapshots taken
 * here. Only at the Fast pace do pages over a dozen parts go to the
 * offscreen document instead, which reads the tab as a video stream and has
 * no two-a-second limit. The finished picture leaves through deliver(), like
 * every other capture.
 */
import { getOutputSettings, reportIssue } from "./utils.js";
import { CAPTURE_PACE } from "../settings.js";
import { sendMessage } from "../shared.js";
import { deliver } from "./deliver.js";
import { captureVisible } from "./region.js";
import { takeSnapshot, decodeImage } from "./snapshot.js";
import { planCapture, createStitcher } from "./stitch.js";
import { measurePage, unrollPage, shiftPage, restorePage, preloadPage, imagesInView } from "./unroll.js";
import { showCaptureProgress, setCaptureProgress, setCaptureStitching } from "./progress.js";

/** At the Fast pace, more parts than this come from the tab stream. */
const MAX_SNAPSHOTS = 12;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

class Cancelled extends Error {}

/** The capture under way: { cancelled, pace }, or null. One at a time. */
let running = null;

function checkCancelled() {
  if (running?.cancelled) throw new Cancelled();
}

/** Bring one part of the page into view and wait until it is really there. */
async function showPart(top, left, pace) {
  shiftPage(top, left);
  await sleep(pace.settle);
  await imagesInView(pace.images);
  await twoFrames();
}

/** Lossless snapshots, evenly paced under Chrome's two-a-second limit. */
async function takeParts(plan, pace) {
  const stitcher = createStitcher(plan);
  let lastShot = 0;
  for (let i = 0; i < plan.total; i++) {
    await showPart(plan.ys[Math.floor(i / plan.xs.length)], plan.xs[i % plan.xs.length], pace);
    const wait = pace.gap - (performance.now() - lastShot);
    if (lastShot && wait > 0) await sleep(wait);
    checkCancelled();
    const shot = await takeSnapshot();
    lastShot = performance.now();
    stitcher.add(i, await decodeImage(shot));
    setCaptureProgress(i + 1, plan.total);
  }
  return stitcher;
}

/**
 * Very long pages at the Fast pace: the offscreen document takes and stitches the parts.
 * Resolves to null when Chrome will not hand over the tab's stream (it wants
 * a click or a shortcut on this very page first), so snapshots can step in.
 */
async function streamParts(mode, settings, pace) {
  const result = await sendMessage({
    type: "start-fullpage-capture",
    mode,
    frameInterval: pace.stream,
    format: settings.mime,
    quality: settings.quality,
  });
  checkCancelled();
  if (result.reason === "cancelled") throw new Cancelled();
  if (result.reason === "no-stream") return null;
  if (!result.success) throw new Error(result.error || "Full-page capture failed");
  // The picture can be larger than one message may be: read it in slices.
  const parts = [];
  for (let index = 0, total = 1; index < total; index++) {
    const slice = await sendMessage({ type: "offscreen-read", index });
    if (!slice.success) throw new Error(slice.error || "The finished picture could not be read");
    total = slice.total;
    parts.push(await (await fetch(slice.dataUrl)).blob());
  }
  return { blob: new Blob(parts, { type: settings.mime }), width: result.width, height: result.height };
}

async function captureLong(mode) {
  if (running) return;
  const { ui, events } = window.SwiftSelect;
  const type = mode === "horizontal" ? "horizontal" : "fullpage";
  const page = measurePage(mode);
  const fits = page.width <= window.innerWidth + 5 && (mode === "horizontal" || page.height <= window.innerHeight + 5);
  if (fits) return captureVisible({ type });

  running = { cancelled: false, pace: null };
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    running.cancelled = true;
  };
  window.addEventListener("keydown", onKey, true);

  try {
    await ui.hideUiForCapture();
    events.cleanup();
    ui.cleanup();
    // A quiet dot on the toolbar icon says a capture is running; the numbers
    // live in the progress message on the page.
    ui.updateBadge(" ", "#7B5CF5");

    const settings = await getOutputSettings();
    const pace = CAPTURE_PACE[settings.speed] || CAPTURE_PACE.optimal;
    running.pace = pace;

    if (pace.preload && mode !== "horizontal") {
      showCaptureProgress({ title: "Loading the page" });
      await preloadPage({ stopped: () => running.cancelled });
      checkCancelled();
    }

    const meta = unrollPage(mode);
    const plan = planCapture(meta);
    if (meta.reserveBottom) showCaptureProgress({ total: plan.total });
    // Where no strip is kept free for it, the pill must leave every shot.
    else await ui.hideUiForCapture();
    await sleep(Math.max(60, pace.settle));

    let picture = null;
    if (pace.stream && plan.total > MAX_SNAPSHOTS) {
      restorePage();
      picture = await streamParts(mode, settings, pace);
      if (!picture) unrollPage(mode);
    }
    if (!picture) {
      const stitcher = await takeParts(plan, pace);
      picture = { canvas: stitcher.finish() };
    }
    restorePage();
    setCaptureStitching();
    await twoFrames();
    await deliver({ ...picture, type, flash: false });
    ui.updateBadge("✓", "#10B981");
  } catch (err) {
    restorePage();
    if (err instanceof Cancelled || running.cancelled) {
      ui.setStatus("Capture cancelled", 1800, "info");
      ui.updateBadge("");
    } else {
      console.warn("SwiftSelect: full-page capture stopped:", err?.message || err);
      reportIssue("Full-page capture failed", err);
      ui.setStatus("Capture failed", 3500, "error", false, { detail: "Details are in the Gallery" });
      ui.updateBadge("!", "#EF4444");
    }
  } finally {
    running = null;
    window.removeEventListener("keydown", onKey, true);
    setTimeout(() => ui.updateBadge(""), 1800);
  }
}

export const captureFullPage = () => captureLong("full");
export const captureFullWidth = () => captureLong("horizontal");

// ─── What the offscreen document asks of the page ────────────────────

export async function handleStreamRequest(action, data = {}) {
  if (action === "unroll") return unrollPage(data.mode);
  if (action === "restore") {
    restorePage();
    return { success: true };
  }
  if (action === "show-part") {
    if (!running || running.cancelled) return { cancelled: true };
    setCaptureProgress(data.done, data.total);
    await showPart(data.top, data.left, { ...running.pace, settle: 0 });
    return running?.cancelled ? { cancelled: true } : { success: true };
  }
  return { success: false };
}
