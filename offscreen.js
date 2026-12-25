/**
 * The offscreen document: the jobs that need a real page behind them.
 *
 *   1. Very long full-page captures, read from the tab's video stream.
 *   2. Writing an image or text to the clipboard when the page itself may not.
 *   3. Recording a tab (src/record/recorder.js).
 *
 * It only knows chrome.runtime, so the service worker relays what it asks of
 * the page being captured ("offscreen-to-page").
 */
import { sendMessage, canvasToBlob, toPng } from "./src/shared.js";
import { planCapture, createStitcher } from "./src/capture/stitch.js";
import { handleRecorder, handleStage } from "./src/record/recorder.js";

// A multiple of 3, so every slice is whole base64 on its own.
const SLICE_BYTES = 6 * 1024 * 1024;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The last finished capture, until the page has read it. */
let finished = null;

/** A capture that stopped for a reason the page should know by name. */
class Stopped extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

/** Readable text for anything thrown, DOMExceptions included. */
function describe(err) {
  const text = err?.message || String(err || "Unknown error");
  return err?.name && err.name !== "Error" && !text.startsWith(err.name) ? `${err.name}: ${text}` : text;
}

/** Ask the page for something; no answer means the tab is gone. */
async function askPage(tabId, action, data) {
  const reply = await Promise.race([
    sendMessage({ type: "offscreen-to-page", tabId, action, data }, null),
    sleep(12000).then(() => null),
  ]);
  if (!reply || reply.success === false) {
    throw new Stopped("tab-gone", "The tab was closed or left the page before the capture finished.");
  }
  if (reply.cancelled) throw new Stopped("cancelled", "The capture was cancelled.");
  return reply;
}

async function openStream(streamId, width, height) {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: streamId,
          minWidth: width,
          maxWidth: width,
          minHeight: height,
          maxHeight: height,
          maxFrameRate: 30,
        },
      },
    });
  } catch (err) {
    throw new Stopped("no-stream", `Could not open the tab's video stream: ${describe(err)}`);
  }
}

/**
 * Grabs frames and knows whether the page has repainted since the last one:
 * each frame is shrunk to 16 × 16 and compared with the one before.
 */
function createGrabber(track) {
  const capture = new ImageCapture(track);
  const canvas = new OffscreenCanvas(16, 16);
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  let before = null;
  const changed = (frame) => {
    ctx.drawImage(frame, 0, 0, 16, 16);
    const now = ctx.getImageData(0, 0, 16, 16).data;
    const same = before && now.every((v, i) => v === before[i]);
    before = now;
    return !same;
  };
  return async () => {
    for (let tries = 1; ; tries++) {
      const frame = await capture.grabFrame();
      // Two parts of a page can look alike, so give up waiting after a while.
      if (changed(frame) || tries >= 10) return frame;
      frame.close();
      await sleep(16);
    }
  };
}

async function capturePage({ streamId, tabId, mode, frameInterval, format, quality }) {
  finished = null;
  let stream = null;
  try {
    const meta = await askPage(tabId, "unroll", { mode });
    const plan = planCapture(meta);
    // Video frames have even sides.
    const even = (n) => Math.ceil(n / 2) * 2;
    stream = await openStream(streamId, even(meta.innerWidth * plan.dpr), even(meta.innerHeight * plan.dpr));
    const track = stream.getVideoTracks()[0];
    if ("contentHint" in track) track.contentHint = "detail";
    const grab = createGrabber(track);
    // The first frames can be lower resolution: let the stream settle.
    await sleep(100);

    const stitcher = createStitcher(plan);
    for (let i = 0; i < plan.total; i++) {
      await askPage(tabId, "show-part", {
        top: plan.ys[Math.floor(i / plan.xs.length)],
        left: plan.xs[i % plan.xs.length],
        done: i,
        total: plan.total,
      });
      await sleep(frameInterval);
      if (track.readyState === "ended") throw new Stopped("tab-gone", "The tab was closed before the capture finished.");
      stitcher.add(i, await grab());
    }
    const canvas = stitcher.finish();
    finished = await canvasToBlob(canvas, format, quality);
    return { success: true, width: canvas.width, height: canvas.height };
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    await askPage(tabId, "restore").catch(() => {});
  }
}

function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * A picture opened by itself, in a frame, is a document whose whole content
 * is that picture: the old command copies it as an image, focus or not.
 */
async function copyPicture(png) {
  const frame = document.createElement("iframe");
  const url = URL.createObjectURL(png);
  try {
    await new Promise((done, fail) => {
      frame.onload = done;
      frame.onerror = fail;
      frame.src = url;
      document.body.append(frame);
    });
    const image = frame.contentDocument?.images[0];
    if (!image?.naturalWidth) return false;
    const ok = frame.contentDocument.execCommand("copy");
    // Chrome hands the pixels over a moment later; the frame has to be there.
    await new Promise((r) => setTimeout(r, 250));
    return ok;
  } finally {
    frame.remove();
    URL.revokeObjectURL(url);
  }
}

// A page that is recorded, or about to be, holds a line to the recorder.
chrome.runtime.onConnect.addListener((port) => port.name === "stage" && handleStage(port));

const HANDLERS = {
  "offscreen-capture": capturePage,
  "offscreen-record": handleRecorder,

  async "offscreen-read"({ index }) {
    if (!finished) return { success: false, error: "The finished picture is gone" };
    const total = Math.max(1, Math.ceil(finished.size / SLICE_BYTES));
    const dataUrl = await toDataUrl(finished.slice(index * SLICE_BYTES, (index + 1) * SLICE_BYTES));
    if (index >= total - 1) finished = null;
    return { success: true, dataUrl, total };
  },

  /** What is on the clipboard: a picture, or else its text. */
  async "offscreen-paste"() {
    const field = document.createElement("div");
    field.contentEditable = "true";
    document.body.append(field);
    let picture = null;
    let text = "";
    field.addEventListener("paste", (e) => {
      e.preventDefault();
      picture = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"))?.getAsFile() || null;
      text = e.clipboardData.getData("text/plain");
    });
    field.focus();
    const ok = document.execCommand("paste");
    field.remove();
    return { success: ok, text, ...(picture && { size: picture.size, dataUrl: await toDataUrl(picture) }) };
  },

  async "offscreen-clipboard"({ dataUrl, text }) {
    if (text) {
      // This page never has the focus the clipboard API asks for; the old
      // command only needs a selection.
      const field = document.createElement("textarea");
      field.value = text;
      document.body.append(field);
      field.select();
      const ok = document.execCommand("copy");
      field.remove();
      return { success: ok };
    }
    return { success: await copyPicture(await toPng(await (await fetch(dataUrl)).blob())) };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = HANDLERS[message?.type];
  if (!handler) return false;
  handler(message).then(sendResponse, (err) => {
    // Reported to the caller, which says it to the person; a warning here,
    // not an error, so nothing lands in chrome://extensions.
    console.warn("SwiftSelect offscreen:", describe(err));
    sendResponse({ success: false, reason: err?.reason || "error", error: describe(err) });
  });
  return true;
});
