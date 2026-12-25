/**
 * Delivery: the single place where a finished capture is handed out to the
 * clipboard, the downloads folder and the gallery, as the settings say, and
 * where the message about it is worded.
 */
import { getOutputSettings, getSmartFilename, reportIssue, writeImageBlobToClipboard, blobToDataUrl } from "./utils.js";
import { setLastBlob, saveLastBlob, downloadBlob } from "./download.js";
import { wantsCopy, wantsDownload } from "../settings.js";
import { sendMessage, canvasToBlob, toPng, stillHere } from "../shared.js";
import { packText } from "../words.js";
import { bead } from "../icons/index.js";
import { shelvePicture } from "../clips/send.js";

const CHUNK_CHARS = 8 * 1024 * 1024;
// A copy refused beyond this was too large; nobody blocked it.
const MOST_PIXELS = 60e6;
const MOST_BYTES = 45 * 1024 * 1024;

/**
 * Send a picture to the service worker as message `type`, with `meta`.
 * Runtime messages are JSON, so it travels as a data URL, split when it is
 * large enough to threaten the message size limit.
 */
export async function sendPicture(type, blob, meta) {
  const dataUrl = await blobToDataUrl(blob);
  const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const total = Math.ceil(dataUrl.length / CHUNK_CHARS);
  let resp = null;
  for (let index = 0; index < total; index++) {
    const chunk = dataUrl.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS);
    resp = await sendMessage({ type, key, index, total, chunk, ...(index === total - 1 && { meta }) });
    if (!resp.success) return resp;
  }
  return resp;
}

/**
 * Hand a capture to the service worker, which owns the gallery database.
 * `marks` are what the Studio needs to go on with it (src/editor/keep.js);
 * `replaces` is the capture this one is a better version of, which then goes
 * to the Trash. Resolves to its id, or false when it was not kept; never
 * throws. `refused` hears why the Gallery could not take it.
 */
export async function saveToGallery(blob, meta = {}, { force = false, refused = () => {} } = {}) {
  try {
    if (!blob) return false;
    const settings = await getOutputSettings();
    if (!force && !settings.saveToGallery) return false;
    const payload = {
      title: meta.title ?? document.title ?? "",
      url: meta.url ?? location.href,
      type: meta.type || "screenshot",
      width: meta.width || 0,
      height: meta.height || 0,
      scale: meta.scale || 0,
      areas: meta.areas || 0,
      replaces: meta.replaces || 0,
    };
    const text = settings.keepText && meta.text?.words.length ? packText(meta.text) : "";
    const marks = meta.marks;
    const pictures = Object.entries(marks?.pictures || {});
    // The pictures under the marks go first, so the capture is whole at once.
    for (const [name, picture] of pictures) {
      const { success, error } = await sendPicture("gallery-marks-picture", picture, { of: marks.doc.id, name });
      if (!success) throw new Error(error);
    }
    const { success, id, error } = await sendPicture("gallery-save", blob, { ...payload, text, ...(marks && { marks: { doc: marks.doc, count: pictures.length } }) });
    if (!success) throw new Error(error);
    return id || true;
  } catch (err) {
    console.warn("SwiftSelect: not kept in the Gallery:", err?.message || err);
    refused(err);
    return false;
  }
}

/**
 * What to tell the person, from what really happened.
 *   copy, save       what was asked for
 *   copied, saved    what worked
 *   kept             it goes to the Gallery
 *   long             a full page or full width
 *   large            too much for a clipboard, if it was not copied
 */
export function describeOutcome({ copy, save, copied, saved, kept, long = false, large = false }) {
  if (copied && saved) return { text: "Copied & Saved", type: "saved" };
  if (copied) return { text: save ? "Copied (Save Blocked)" : "Copied to Clipboard", type: "success" };
  if (saved) return { text: copy ? (large ? "Saved (Too Large to Copy)" : "Saved (Clipboard Blocked)") : long ? "Page Saved" : "Image Saved", type: "saved" };
  if (copy || save) return { text: kept ? "Kept in Gallery Only" : "Could not copy or save", type: kept ? "success" : "error" };
  return { text: kept ? "Saved to Gallery" : "Captured", type: "success" };
}

/** Captures are numbered as they are kept; some numbers are worth a word. */
export function milestone(id) {
  if (id === 1) return "Your very first capture";
  return [100, 250, 500, 1000, 2500, 5000].includes(id) || (id > 0 && id % 10000 === 0) ? `Your ${id.toLocaleString()}th capture` : "";
}

/** Back to the selection, for a second try that takes the place of the first. */
export const adjustKey = (onClick) => ({ label: "Adjust the area", icon: bead("adjust"), hint: "The new one takes its place", onClick });

/**
 * Deliver a finished capture.
 *   canvas | blob    the picture (a blob when it was encoded elsewhere)
 *   width, height    needed with a blob; a canvas knows its own
 *   k                pixels of the picture per CSS pixel of the page
 *   type             region | visible | fullpage | horizontal | panel
 *   words            a function that gives the words in the picture, placed
 *                    in its pixels. Asked for while the picture is encoded.
 *   areas            how many areas it was put together from, when several
 *   again            goes back to the selection: adds the Adjust key. It is
 *                    given what this capture became, for the next one to
 *                    replace: a promise of { capture, clip }, both ids.
 *   replaces         that promise, from the capture before
 */
export async function deliver({ canvas = null, blob = null, width = 0, height = 0, k = window.devicePixelRatio || 1, type = "visible", words = null, again = null, replaces = null, areas = 0 }) {
  const { ui } = window.SwiftSelect;
  const settings = await getOutputSettings();
  const { mime, quality, ext } = settings;
  // Long captures are always kept as files: they are the ones people lose.
  const long = type === "fullpage" || type === "horizontal";
  const copy = wantsCopy(settings.destination);
  const save = long || wantsDownload(settings.destination);
  const w = canvas?.width || width;
  const h = canvas?.height || height;

  // The file and the clipboard's PNG are encoded side by side, both off the
  // main thread and both from the original pixels.
  const fileP = blob ? Promise.resolve(blob) : canvasToBlob(canvas, mime, quality);
  const pngP = !copy ? null : mime === "image/png" ? fileP : canvas ? canvasToBlob(canvas, "image/png") : toPng(blob);

  // Encoding goes on in the background meanwhile.
  let text = null;
  try {
    const found = words?.() || [];
    if (found.length) text = { width: w, height: h, words: found, partial: !!found.partial };
  } catch (err) {
    console.debug("SwiftSelect: the text could not be read", err);
  }

  let copied = false;
  let large = w * h > MOST_PIXELS;
  if (pngP) {
    try {
      const png = await pngP;
      large ||= png.size > MOST_BYTES;
      copied = await writeImageBlobToClipboard(png);
    } catch {}
  }
  const file = await fileP;
  setLastBlob(file, ext, type);

  // Nothing may be lost: a copy that was refused becomes a file.
  const saved = save || (copy && !copied) ? await saveLastBlob() : false;
  const { text: message, type: tone } = describeOutcome({ copy, save, copied, saved, kept: settings.saveToGallery, long, large });

  let became;
  const made = new Promise((resolve) => (became = resolve));
  ui.setStatus(message, 5000, tone, false, {
    sourceBlob: file,
    pixels: w * h,
    keys: again ? [adjustKey(() => again(made))] : undefined,
    downloaded: saved,
    // A quiet second line, so a wrong size or format is noticed at a glance.
    detail: { width: w, height: h, format: ext, bytes: file.size },
    offerPdf: long || type === "panel",
    pdfType: type,
    text,
    scale: k,
  });

  // The gallery copy is a large message: it starts once the person already
  // has their result, so it never delays the status.
  const keep = async () => {
    const before = await replaces;
    const refused = async (err) => {
      if (!stillHere()) return; // that has been said
      reportIssue("A capture was not kept in the Gallery", err);
      // It may have been meant to be only there: then it becomes a file.
      const safe = copied || saved || (await downloadBlob(file, getSmartFilename(type, ext)));
      ui.setStatus("Not kept in the Gallery", 6000, "error", false, {
        detail: !safe ? "It could not be saved either" : saved || !copied ? "You have it in Downloads" : "You have it on your clipboard",
      });
    };
    const capture = await saveToGallery(file, { type, width: w, height: h, scale: k, text, areas, replaces: before?.capture }, { refused });
    const clip = copied ? await shelvePicture(file, { width: w, height: h, scale: k, name: document.title, replaces: before?.clip }) : 0;
    became({ capture, clip });
    if (milestone(capture)) ui.celebrate(milestone(capture));
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(keep, { timeout: 1200 });
  else setTimeout(keep, 60);
}
