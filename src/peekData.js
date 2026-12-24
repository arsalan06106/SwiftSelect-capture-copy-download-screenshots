/**
 * Gallery peek: the data side of the tray that slides up when the pointer
 * rests on the Gallery button of the capture toolbar.
 *
 * Content scripts cannot open the extension's IndexedDB (it is partitioned
 * by origin), so the service worker answers for them:
 *
 *   gallery-peek        { limit }      → { success, enabled, more, items[] }
 *   gallery-peek-chunk  { id, index, picture }
 *                                      → { success, mime, size, total, index, data }
 *   gallery-text        { id }         → { text, scale, marks }
 *
 * Items carry a small preview as a data URL. The full image travels on
 * demand, in base64 slices, because a full-page capture can be larger than a
 * single runtime message may be.
 */
import { listRecentCaptures, getCapture, isText } from "./storage.js";
import { getSettings, buildFilename } from "./settings.js";

// 6 MiB of bytes per slice: a multiple of 3, so slices encode to base64
// independently and decode back to the exact original bytes.
export const PEEK_CHUNK_BYTES = 6 * 1024 * 1024;

export function bytesToBase64(bytes) {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || "image/png"};base64,${bytesToBase64(bytes)}`;
}

export async function peekList(limit = 12) {
  const settings = await getSettings();
  const { records, more } = await listRecentCaptures(Math.max(1, Math.min(30, limit)), (r) => !isText(r));
  const items = [];
  for (const r of records) {
    let thumb = "";
    try {
      // The stored preview is a small WebP; fall back to the image itself
      // only when it is small enough not to bloat the message.
      if (r.thumb) thumb = await blobToDataUrl(r.thumb);
      else if (r.blob && r.blob.size < 1.5 * 1024 * 1024) thumb = await blobToDataUrl(r.blob);
    } catch {}
    const ext = r.format || "png";
    items.push({
      id: r.id,
      title: r.title || "",
      url: r.url || "",
      type: r.type || "screenshot",
      width: r.width || 0,
      height: r.height || 0,
      size: r.blob?.size || r.size || 0,
      mime: r.blob?.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
      favorite: !!r.favorite,
      createdAt: r.createdAt || 0,
      duration: r.duration || 0,
      name: buildFilename(settings.filenameTemplate, {
        title: r.title,
        url: r.url,
        type: r.type,
        ext,
        date: new Date(r.createdAt || Date.now()),
      }),
      thumb,
    });
  }
  return { success: true, enabled: settings.saveToGallery !== false, more, items };
}

/** What the Studio needs besides the picture: its density and its marks. */
export async function peekMarks(id) {
  const r = await getCapture(id);
  return { scale: r?.scale || 0, marks: r?.marks ? { doc: r.marks.doc, names: Object.keys(r.marks.pictures) } : null };
}

/** A slice of a capture, or of the `picture` under its marks. */
export async function peekChunk(id, index = 0, picture = "") {
  const r = await getCapture(id);
  const blob = picture ? r?.marks?.pictures[picture] : r?.blob;
  if (!blob) return { success: false, error: "missing" };
  const size = blob.size;
  const total = Math.max(1, Math.ceil(size / PEEK_CHUNK_BYTES));
  const i = Math.max(0, Math.min(total - 1, Number(index) || 0));
  const slice = blob.slice(i * PEEK_CHUNK_BYTES, Math.min(size, (i + 1) * PEEK_CHUNK_BYTES));
  const data = bytesToBase64(new Uint8Array(await slice.arrayBuffer()));
  return { success: true, mime: blob.type || "image/png", size, total, index: i, data };
}
