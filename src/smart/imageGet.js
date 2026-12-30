/**
 * Gets hold of a picture that was found on a page, as a file: from its site,
 * and where that refuses, as the page itself would get it. Then as another
 * kind of file, if that is wanted.
 */
import { send } from "../pageKit.js";

const picture = async (r) => {
  if (!r.ok) return null;
  const blob = await r.blob();
  return blob.size && !/^(?:text\/html|application\/json)/.test(blob.type) ? blob : null;
};
/** A site that answers nothing must not hold up all the others. */
const from = (url) => fetch(url, { credentials: "include", ...(/^http/.test(url) ? { signal: AbortSignal.timeout(45000) } : {}) }).then(picture).catch(() => null);

/** Some sites give their pictures only to their own pages; then we say which page asks. */
const lent = new Map(); // host → that it was arranged
export function lend(url, page) {
  const host = URL.parse(url)?.host;
  if (!host || !/^https?:/.test(url)) return Promise.resolve(false);
  if (!lent.has(host)) lent.set(host, send({ type: "smart-image-lend", host: host.split(":")[0], page }).then((r) => !!r?.success).catch(() => false).then((ok) => ok || (lent.delete(host), false)));
  return lent.get(host);
}

/** `it` from imageFind.js, with the `frame` it is in. → Blob, or null when nobody gives it. */
export async function getImage(it, { tabId, page }) {
  if (it.url.startsWith("data:")) return from(it.url);
  if (!it.url.startsWith("blob:")) {
    const got = (await from(it.url)) || ((await lend(it.url, page)) && (await from(it.url)));
    if (got) return got;
  }
  const said = await send({ type: "smart-image-read", tabId, frame: it.frame || 0, url: it.url }).catch(() => null);
  return said?.data ? from(said.data) : null;
}

const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
/** Drawn, at its own size; a drawing (SVG) without one gets a good one. */
export async function drawn(blob, most = Infinity) {
  const url = URL.createObjectURL(blob);
  try {
    const img = Object.assign(new Image(), { src: url });
    await img.decode();
    let [w, h] = [img.naturalWidth || 1024, img.naturalHeight || 1024];
    // A drawing has no size of its own: it is as sharp as it is drawn.
    const k = Math.min(most / Math.max(w, h), blob.type === "image/svg+xml" ? Math.max(1, 1024 / Math.max(w, h)) : 1);
    [w, h] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: most < 200 });
    return { canvas, ctx, img, w, h };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
export async function asType(blob, type) {
  const mime = MIME[type];
  if (!mime || blob.type === mime) return blob;
  const { canvas, ctx, img, w, h } = await drawn(blob);
  if (type === "jpg") {
    ctx.fillStyle = "#fff"; // JPG has no see-through
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.convertToBlob({ type: mime, quality: 0.94 });
}
