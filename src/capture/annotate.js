/**
 * Annotate on a web page.
 *
 * Opens the one editor SwiftSelect has (src/editor/unified.js, shipped as
 * unified-editor.js). It is large, so it is fetched only when it is needed,
 * together with its stylesheet. This module gives it a picture and connects
 * it to downloads, the clipboard and the Gallery.
 */
import { getSmartFilename, getOutputSettings, getOutputSettingsSync, currentToolbarLook, writeImageBlobToClipboard, visibleRect, reportIssue } from "./utils.js";
import { setLastBlob, downloadBlob } from "./download.js";
import { saveToGallery } from "./deliver.js";
import { readWindow } from "./pageText.js";
import { cutWords, unpackText } from "../words.js";
import { takeSnapshot, decodeImage, snapshotScale } from "./snapshot.js";
import { cropToCanvas } from "./stitch.js";
import { canvasToBlob, isGone, sendMessage, stillHere } from "../shared.js";
import * as theme from "../theme.js";

const ui = () => window.SwiftSelect.ui;

// ─── The editor and its stylesheet ───────────────────────────────────

let studio = null; // Promise<{ editor, cssText }>

function loadStudio() {
  studio ||= Promise.all([
    import(chrome.runtime.getURL("unified-editor.js")),
    fetch(chrome.runtime.getURL("studio.css")).then((r) => r.text()),
  ])
    .then(([editor, cssText]) => ({ editor, cssText }))
    .catch((err) => {
      studio = null; // let the next press try again
      throw err;
    });
  return studio;
}

/** Fetch the editor ahead of the click, when a pointer nears its key. */
export function warmStudio() {
  if (stillHere()) loadStudio().catch(() => {});
}

// ─── The Gallery, as the editor's picture tray sees it ───────────────

function galleryTray() {
  let items = [];
  return {
    async listGallery() {
      items = (await sendMessage({ type: "gallery-peek", limit: 30 })).items || [];
      return items.map((item) => ({ ...item, thumbUrl: item.thumb || "" }));
    },
    async loadGalleryItem(id) {
      const meta = items.find((item) => Number(item.id) === Number(id));
      const blob = await readPicture(id);
      return blob && { blob, title: meta?.title || "Capture", url: meta?.url || "", ...(await readKept(id)) };
    },
  };
}

/** A capture's picture from the Gallery, or the one named `picture` under its marks. */
async function readPicture(id, picture = "") {
  const parts = [];
  let mime = "image/png";
  for (let index = 0, total = 1; index < total; index++) {
    const chunk = await sendMessage({ type: "gallery-peek-chunk", id: Number(id), index, picture });
    if (!chunk?.success) return null;
    total = chunk.total || 1;
    mime = chunk.mime || mime;
    parts.push(Uint8Array.from(atob(chunk.data || ""), (c) => c.charCodeAt(0)));
  }
  return new Blob(parts, { type: mime });
}

/** What the Gallery keeps with a capture, for openAnnotationEditor(): { text, scale, marks }. */
export async function readKept(id) {
  const kept = await sendMessage({ type: "gallery-text", id: Number(id) }).catch(() => null);
  const out = { text: unpackText(kept?.text), scale: kept?.scale || 0, marks: null };
  if (!kept?.marks) return out;
  const pictures = {};
  for (const name of kept.marks.names) {
    pictures[name] = await readPicture(id, name);
    if (!pictures[name]) return out; // the finished picture will do
  }
  return { ...out, marks: { doc: kept.marks.doc, pictures } };
}

// ─── Opening ─────────────────────────────────────────────────────────

/** The page as it shows now: the frozen frame if there is one. */
async function pageFrame() {
  const frozen = await ui().getFrozenFrame();
  if (frozen) return frozen;
  await ui().hideUiForCapture();
  return takeSnapshot();
}

async function frameToPicture(frame, words) {
  const image = await decodeImage(frame);
  const k = snapshotScale(image);
  const r = visibleRect();
  const canvas = cropToCanvas(image, { x: r.x * k, y: r.y * k, width: r.width * k, height: r.height * k });
  image.close?.();
  const text = { width: canvas.width, height: canvas.height, words: cutWords(words, r, k) };
  text.partial = !!text.words.partial;
  return { blob: await canvasToBlob(canvas), text, scale: k };
}

/**
 * Open the editor on a capture (a Blob), or on the visible page.
 *   options  { title, url } of the capture, when it is not of this page;
 *            text, scale, marks: what is known of it (see readKept);
 *            empty: without any picture, on the card that says how to bring one
 */
export async function openAnnotationEditor(source = null, options = {}) {
  if (isGone()) return;
  const loading = loadStudio();
  loading.catch(() => {}); // reported below, once
  window.SwiftSelect.events.cleanup();

  let blob = source;
  let { text = null, scale = 0 } = options;
  let stageShot = null;
  try {
    if (!blob && !options.empty) {
      const words = ui().getFrozenWords();
      stageShot = await pageFrame();
      ({ blob, text, scale } = await frameToPicture(stageShot, words || readWindow()));
    }
    const { editor, cssText } = await loading;
    // The editor takes the whole window: everything else makes room.
    ui().cleanup();

    const meta = { title: options.title || (options.empty ? "Picture" : document.title) || "Screenshot", url: options.url || location.href };
    const tone = () => theme.currentUserTheme;
    await editor.openUnifiedEditor({
      mode: "open",
      title: meta.title,
      cssText,
      stageShot,
      look: currentToolbarLook(),
      getLook: currentToolbarLook,
      getOutputSettings,
      getOutputSettingsSync,
      // Light or Dark as chosen; System follows the page, as the toolbar does.
      applyElementTheme: (toolbar, crop) => {
        if (crop) theme.applyElementTheme(crop, tone());
        return theme.applyElementTheme(toolbar, tone());
      },
      getFilename: (type, ext, extra) => getSmartFilename(type, ext, { ...meta, ...extra }),
      downloadBlob: (out, filename, ext, type) => {
        setLastBlob(out, ext, type);
        return downloadBlob(out, filename);
      },
      saveToGallery: (out, extra) => saveToGallery(out, { ...meta, ...extra }, { force: true }),
      copyToClipboard: writeImageBlobToClipboard,
      ...galleryTray(),
      initialItems: options.empty ? [] : [{ blob, name: meta.title, url: meta.url, text, scale, marks: options.marks }],
    });
  } catch (err) {
    console.warn("SwiftSelect: Annotate could not open", err);
    reportIssue("Annotate could not open", err);
    ui().cleanup();
    ui().setStatus("Annotate could not open on this page", 2600, "error");
  }
}
