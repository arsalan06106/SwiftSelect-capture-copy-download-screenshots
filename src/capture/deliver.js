/**
 * Delivery: the single place where a finished capture is handed out to the
 * clipboard, the downloads folder and the gallery, as the settings say, and
 * where the message about it is worded.
 */
import { getOutputSettings, writeImageBlobToClipboard, blobToDataUrl } from "./utils.js";
import { setLastBlob, saveLastBlob } from "./download.js";
import { wantsCopy, wantsDownload } from "../settings.js";
import { sendMessage, canvasToBlob, toPng, formatBytes } from "../shared.js";

const CHUNK_CHARS = 8 * 1024 * 1024;

/**
 * Hand a capture to the service worker, which owns the gallery database.
 * Runtime messages are JSON, so the image travels as a data URL, split when
 * it is large enough to threaten the message size limit.
 * Resolves to whether it was kept; never throws.
 */
export async function saveToGallery(blob, meta = {}, { force = false } = {}) {
  try {
    if (!blob) return false;
    if (!force && !(await getOutputSettings()).saveToGallery) return false;
    const payload = {
      title: meta.title ?? document.title ?? "",
      url: meta.url ?? location.href,
      type: meta.type || "screenshot",
      width: meta.width || 0,
      height: meta.height || 0,
    };
    const dataUrl = await blobToDataUrl(blob);
    if (dataUrl.length <= CHUNK_CHARS) {
      return !!(await sendMessage({ type: "gallery-save", dataUrl, meta: payload })).success;
    }
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const total = Math.ceil(dataUrl.length / CHUNK_CHARS);
    for (let index = 0; index < total; index++) {
      const chunk = dataUrl.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS);
      const resp = await sendMessage({ type: "gallery-save-chunk", key, index, total, chunk, meta: payload });
      if (!resp.success) return false;
    }
    return true;
  } catch (err) {
    console.debug("SwiftSelect: gallery save skipped", err);
    return false;
  }
}

/**
 * What to tell the person, from what really happened.
 *   copy, save       what was asked for
 *   copied, saved    what worked
 *   kept             it goes to the Gallery
 *   long             a full page or full width
 */
export function describeOutcome({ copy, save, copied, saved, kept, long = false }) {
  if (copied && saved) return { text: "Copied & Saved", type: "saved" };
  if (copied) return { text: save ? "Copied (Save Blocked)" : "Copied to Clipboard", type: "success" };
  if (saved) return { text: copy ? "Saved (Clipboard Blocked)" : long ? "Page Saved" : "Image Saved", type: "saved" };
  if (copy || save) return { text: kept ? "Kept in Gallery Only" : "Could not copy or save", type: kept ? "success" : "error" };
  return { text: kept ? "Saved to Gallery" : "Captured", type: "success" };
}

/**
 * Deliver a finished capture.
 *   canvas | blob    the picture (a blob when it was encoded elsewhere)
 *   width, height    needed with a blob; a canvas knows its own
 *   type             region | visible | fullpage | horizontal
 *   flash, flashRect the shutter flash, and where (default: whole window)
 */
export async function deliver({ canvas = null, blob = null, width = 0, height = 0, type = "visible", flash = true, flashRect = null }) {
  const { ui } = window.SwiftSelect;
  const settings = await getOutputSettings();
  const { mime, quality, ext } = settings;
  // Long captures are always kept as files: they are the ones people lose.
  const long = type === "fullpage" || type === "horizontal";
  const copy = wantsCopy(settings.destination);
  const save = long || wantsDownload(settings.destination);
  const w = canvas?.width || width;
  const h = canvas?.height || height;

  // The shot is taken once the pixels are in the canvas: say so now, not
  // after encoding and the clipboard.
  if (flash && settings.flash) ui.triggerFlash(flashRect || undefined);

  // The file and the clipboard's PNG are encoded side by side, both off the
  // main thread and both from the original pixels.
  const fileP = blob ? Promise.resolve(blob) : canvasToBlob(canvas, mime, quality);
  const pngP = !copy ? null : mime === "image/png" ? fileP : canvas ? canvasToBlob(canvas, "image/png") : toPng(blob);

  let copied = false;
  if (pngP) {
    try {
      copied = await writeImageBlobToClipboard(await pngP);
    } catch {}
  }
  const file = await fileP;
  setLastBlob(file, ext, type);

  // Nothing may be lost: a copy that was refused becomes a file.
  const saved = save || (copy && !copied) ? await saveLastBlob() : false;
  const { text, type: tone } = describeOutcome({ copy, save, copied, saved, kept: settings.saveToGallery, long });

  ui.setStatus(text, 5000, tone, false, {
    sourceBlob: file,
    downloaded: saved,
    // A quiet second line, so a wrong size or format is noticed at a glance.
    detail: `${w.toLocaleString()} × ${h.toLocaleString()} · ${ext.toUpperCase()} · ${formatBytes(file.size)}`,
    offerPdf: long,
    pdfType: type,
  });

  // The gallery copy is a large message: it starts once the person already
  // has their result, so it never delays the status.
  const keep = () => saveToGallery(file, { type, width: w, height: h });
  if (typeof requestIdleCallback === "function") requestIdleCallback(keep, { timeout: 1200 });
  else setTimeout(keep, 60);
}
