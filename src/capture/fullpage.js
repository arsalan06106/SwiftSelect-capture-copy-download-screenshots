/**
 * Full-page and full-width captures, and whole scrolling panels.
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
import { planCapture, createStitcher, fitScale, cropToCanvas, OVERLAP } from "./stitch.js";
import { measurePage, unrollPage, unrollPanel, openPanelRows, isHollow, shiftPage, restorePage, preloadPage, imagesInView } from "./unroll.js";
import { createReader, readWindow, PAGE_BUDGET } from "./pageText.js";
import { cutWords } from "../words.js";
import { showPins } from "../pin.js";
import { onProgress, workShare, showCaptureProgress, setCaptureProgress, setCaptureStitching, PROGRESS_BAND } from "./progress.js";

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
async function showPart(top, left, pace, { origin } = running.plan) {
  shiftPage(origin.y + top, origin.x + left);
  await sleep(pace.settle);
  await imagesInView(pace.images);
  await twoFrames();
}

/**
 * The words of the whole unrolled page, read while its last part shows: by
 * then everything that loads on approach is there. In short turns, so the
 * progress message keeps moving. Resolves to deliver()'s `words`.
 */
async function readPage(plan, { top, left }) {
  const k = plan.dpr * plan.scale;
  const c = plan.crop || { x: 0, y: 0, width: plan.width, height: plan.height };
  const rect = { x: c.x / plan.dpr - left, y: c.y / plan.dpr - top, width: c.width / plan.dpr, height: c.height / plan.dpr };
  const reader = createReader({ rect, covered: false });
  while (!reader.run(24) && reader.spent < PAGE_BUDGET && !running?.cancelled) await sleep(0);
  const words = cutWords(reader.words, rect, k);
  return () => words;
}

const lastPart = (plan) => ({ top: plan.ys.at(-1), left: plan.xs.at(-1) });

/** Lossless snapshots, evenly paced under Chrome's two-a-second limit. */
async function takeParts(plan, pace) {
  const stitcher = createStitcher(plan);
  let lastShot = 0;
  let words = null;
  for (let i = 0; i < plan.total; i++) {
    await showPart(plan.ys[Math.floor(i / plan.xs.length)], plan.xs[i % plan.xs.length], pace);
    if (i === plan.total - 1) words = await readPage(plan, lastPart(plan));
    const wait = pace.gap - (performance.now() - lastShot);
    if (lastShot && wait > 0) await sleep(wait);
    checkCancelled();
    const shot = await takeSnapshot();
    lastShot = performance.now();
    stitcher.add(i, await decodeImage(shot));
    setCaptureProgress(i + 1, plan.total);
  }
  return { canvas: stitcher.finish(), words, k: plan.dpr * plan.scale };
}

/**
 * A panel that only draws the rows in view: scroll it for real and put the
 * views together. Its height can change while it goes (rows are measured as
 * they appear), so every part is drawn where the panel says it is.
 */
async function scrollPanel(panel, pace) {
  const rows = openPanelRows(panel, { reserve: PROGRESS_BAND });
  const { view, height, background } = rows;
  const step = Math.floor(view.height) - OVERLAP;
  if (step < 60 || view.width < 40) return null;
  const dpr = window.devicePixelRatio || 1;
  const scale = fitScale(view.width * dpr, height * dpr);
  const k = dpr * scale;
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(view.width * k);
  canvas.height = Math.floor(height * k);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";

  const total = Math.max(1, Math.ceil((height - OVERLAP) / step));
  const words = [];
  let done = 0; // rows of content already in the picture
  let lastShot = 0;
  showCaptureProgress({ total });
  for (let i = 0; i < total * 2 && done < height - 1; i++) {
    const y = rows.show(Math.max(0, done - OVERLAP));
    await sleep(pace.settle);
    await imagesInView(pace.images);
    await twoFrames();
    const wait = pace.gap - (performance.now() - lastShot);
    if (lastShot && wait > 0) await sleep(wait);
    checkCancelled();
    const from = Math.max(done, y); // the row of content this part adds first
    const until = Math.min(height, y + view.height);
    if (until <= from) break; // it will not scroll any further
    const fresh = { x: view.left, y: view.top + (from - y), width: view.width, height: until - from };
    const block = words.length ? words.at(-1).block + 1 : 0;
    for (const w of cutWords(readWindow(fresh), fresh, k)) words.push({ ...w, y: w.y + from * k, block: w.block + block });
    const frame = await decodeImage(await takeSnapshot());
    lastShot = performance.now();
    const f = frame.width / window.innerWidth;
    ctx.drawImage(frame, fresh.x * f, fresh.y * f, fresh.width * f, fresh.height * f, 0, from * k, view.width * k, fresh.height * k);
    frame.close?.();
    done = until;
    setCaptureProgress(Math.min(i + 1, total), total);
  }
  const used = Math.round(done * k);
  return { canvas: used < canvas.height ? cropToCanvas(canvas, { x: 0, y: 0, width: canvas.width, height: used }, background) : canvas, words: () => words, k };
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
  return { blob: new Blob(parts, { type: settings.mime }), width: result.width, height: result.height, words: running.words, k: running.plan.dpr * running.plan.scale };
}

const TYPES = { full: "fullpage", horizontal: "horizontal", panel: "panel" };

/**
 *   mode   "full" | "horizontal" | "panel"
 *   panel  the scrolling element, for "panel"
 */
/** Tell the icon now and every few seconds, for as long as it takes. */
function keepSaying() {
  const say = () => sendMessage({ type: "capture-work", working: true, share: workShare() });
  say();
  const timer = setInterval(say, 4000);
  const off = onProgress(say);
  return () => {
    clearInterval(timer);
    off();
    sendMessage({ type: "capture-work", working: false });
  };
}

async function captureLong(mode, panel = null) {
  if (running) return;
  const { ui, events } = window.SwiftSelect;
  const type = TYPES[mode];
  const unroll = () => (panel ? unrollPanel(panel) : unrollPage(mode));
  if (!panel) {
    const page = measurePage(mode);
    const fits = page.width <= window.innerWidth + 5 && (mode === "horizontal" || page.height <= window.innerHeight + 5);
    if (fits) return captureVisible({ type });
  }

  running = { cancelled: false, pace: null, plan: null, words: null };
  let stillWorking = null;
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    running.cancelled = true;
  };
  window.addEventListener("keydown", onKey, true);

  try {
    showPins(false);
    await ui.hideUiForCapture();
    events.cleanup();
    ui.cleanup();
    // The icon in Chrome's bar works along (src/workIcon.js).
    ui.updateBadge("");
    stillWorking = keepSaying();

    const settings = await getOutputSettings();
    const pace = CAPTURE_PACE[settings.speed] || CAPTURE_PACE.optimal;
    running.pace = pace;

    if (pace.preload && mode !== "horizontal") {
      showCaptureProgress({ title: panel ? "Loading the panel" : "Loading the page" });
      await preloadPage({ stopped: () => running.cancelled, ...(panel && { scroller: panel }) });
      checkCancelled();
    }

    const meta = unroll();
    const plan = (running.plan = planCapture(meta));
    if (meta.reserveBottom) showCaptureProgress({ total: plan.total });
    // Where no strip is kept free for it, the pill must leave every shot.
    else await ui.hideUiForCapture();
    await sleep(Math.max(60, pace.settle));

    let picture = null;
    if (panel && isHollow(panel)) {
      picture = await scrollPanel(panel, pace);
      if (!picture) unroll();
    } else if (!panel && pace.stream && plan.total > MAX_SNAPSHOTS) {
      restorePage();
      picture = await streamParts(mode, settings, pace);
      if (!picture) unrollPage(mode);
    }
    picture ||= await takeParts(plan, pace);
    restorePage();
    setCaptureStitching();
    await twoFrames();
    await deliver({ ...picture, type });
    ui.updateBadge("✓", "#10B981");
  } catch (err) {
    restorePage();
    if (err instanceof Cancelled || running.cancelled) {
      ui.setStatus("Canceled", 1800, "info", false, { icon: "close" });
      ui.updateBadge("");
    } else {
      console.warn("SwiftSelect: full-page capture stopped:", err?.message || err);
      reportIssue(panel ? "Panel capture failed" : "Full-page capture failed", err);
      ui.setStatus("Capture failed", 3500, "error", false, { detail: "Details are in the Gallery" });
      ui.updateBadge("!", "#EF4444");
    }
  } finally {
    running = null;
    stillWorking?.();
    showPins(true);
    window.removeEventListener("keydown", onKey, true);
    setTimeout(() => ui.updateBadge(""), 1800);
  }
}

export const captureFullPage = () => captureLong("full");
export const captureFullWidth = () => captureLong("horizontal");
export const capturePanel = (panel) => captureLong("panel", panel);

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
    if (data.done === data.total - 1) running.words = await readPage(running.plan, data);
    return running?.cancelled ? { cancelled: true } : { success: true };
  }
  return { success: false };
}
