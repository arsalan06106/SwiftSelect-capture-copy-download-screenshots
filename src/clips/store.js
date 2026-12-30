/**
 * What is on the clipboard's shelf, in a database of its own. Only the
 * service worker opens it; pages ask through it (background.js).
 *
 * A clip is { id, kind: "text" | "picture", at, kept, hash, host } and
 *   text      the text, and its form as tidy `html` when it has one
 *   picture   blob, width, height, scale, name, a small `thumb`, and its `look`
 *
 * Copying something that is on it already brings that back to the top. A
 * picture read back from the clipboard was packed anew on its way, so it is
 * known by its look, not by its bytes.
 */
import { outdated, LONGEST_TEXT } from "./rules.js";
import { getSettings } from "../settings.js";

const THUMB = { width: 640, height: 480 };

let opened = null;
const db = () =>
  (opened ||= new Promise((resolve, reject) => {
    const req = indexedDB.open("swiftselect_clips", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("clips", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => {
      req.result.onclose = req.result.onversionchange = () => {
        req.result.close();
        opened = null;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      opened = null;
      reject(req.error);
    };
  }));

async function inStore(mode, work) {
  const tx = (await db()).transaction("clips", mode);
  const store = tx.objectStore("clips");
  const ask = (req) => new Promise((resolve, reject) => ((req.onsuccess = () => resolve(req.result)), (req.onerror = () => reject(req.error))));
  const result = await work(store, ask);
  if (mode === "readwrite") {
    await new Promise((resolve, reject) => ((tx.oncomplete = resolve), (tx.onerror = tx.onabort = () => reject(tx.error))));
    // Every page that shows the shelf listens for this.
    chrome.storage.local.set({ clipsAt: Date.now() });
  }
  return result;
}

const newestFirst = (all) => all.sort((a, b) => b.at - a.at);
/** Now, but later than all there is: two may come in one millisecond. */
const after = (all) => Math.max(Date.now(), (all[0]?.at || 0) + 1);
const readAll = () => inStore("readonly", async (store, ask) => newestFirst(await ask(store.getAll())));

async function hashOf(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...sum.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Its size and a 64 × 64 of it: enough to see one changed letter. */
const LOOK = 64;
function lookOf(image) {
  const canvas = new OffscreenCanvas(LOOK, LOOK);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "medium"; // each point an average of what it covers
  ctx.drawImage(image, 0, 0, LOOK, LOOK);
  return { size: `${image.width}x${image.height}`, at: ctx.getImageData(0, 0, LOOK, LOOK).data };
}
/**
 * What is see-through is taken as it looks on white: other programs drop the
 * colour of what nobody sees. `lossy`: one of the two is kept as JPG or WebP,
 * and its noise lies thin over all of it, where a changed letter is in one spot.
 */
export function alike(a, b, { lossy = false } = {}) {
  if (!a || !b || a.size !== b.size) return false;
  let sum = 0;
  let far = 0;
  const count = (a.at.length / 4) * 3;
  for (let i = 0; i < a.at.length; i += 4) {
    const [ka, kb] = [a.at[i + 3] / 255, b.at[i + 3] / 255];
    for (let c = 0; c < 3; c++) {
      const off = Math.abs(255 + (a.at[i + c] - 255) * ka - 255 - (b.at[i + c] - 255) * kb);
      if (off < 5) continue;
      if (!lossy || off > 18) return false;
      sum += off;
      far++;
    }
  }
  return !far || (sum / count < 3 && far / count < 0.25);
}
const isLossy = (blob) => /jpe?g|webp|avif/.test(blob?.type || "");

/**
 * A picture, small, as an address a page can carry: all of it, only of a very
 * long one just the top.
 */
export function thumbOf(image) {
  const k = Math.min(1, THUMB.width / image.width, Math.max(THUMB.height / image.height, 240 / image.width));
  const width = Math.max(1, Math.round(image.width * k));
  const height = Math.max(1, Math.min(THUMB.height, Math.round(image.height * k)));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, image.width, height / k, 0, 0, width, height);
  return canvas.convertToBlob({ type: "image/webp", quality: 0.82 });
}

const limits = async () => {
  const { clipMost: most, clipDays: days } = await getSettings();
  return { most, days };
};
const weigh = (c) => ({ id: c.id, at: c.at, kept: c.kept, bytes: c.blob?.size || c.text?.length || 0 });

/** What is too old, or too many by the settings as they are now, goes. */
export async function tidyClips() {
  const how = await limits();
  const old = outdated((await readAll()).map(weigh), Date.now(), how);
  if (old.length) await inStore("readwrite", (store) => old.forEach((id) => void store.delete(id)));
}

/** All in one go, so two that come at once are neither doubled nor swapped. */
async function put(clip, { copied = false } = {}) {
  const how = await limits();
  return inStore("readwrite", async (store, ask) => {
    const all = newestFirst(await ask(store.getAll()));
    const same = all.find((c) => c.hash === clip.hash || (copied && alike(c.look, clip.look, { lossy: isLossy(c.blob) || isLossy(clip.blob) })));
    if (same && copied && same.kind === "picture") clip = same; // the one that is here knows more
    const next = { kept: false, ...clip, ...(same && { id: same.id, kept: same.kept }), at: after(all) };
    const id = await ask(store.put(next));
    const rest = [{ ...next, id }, ...all.filter((c) => c.id !== id)].map(weigh);
    for (const old of outdated(rest, Date.now(), how)) store.delete(old);
    return id;
  });
}

const textHash = (text) => hashOf(new TextEncoder().encode(text));
const cut = (text) => String(text || "").slice(0, LONGEST_TEXT);

export async function addText(text, { host = "", html = "" } = {}) {
  const kept = cut(text);
  if (!kept.trim()) return null;
  return put({ kind: "text", text: kept, host, ...(html && kept.length === text.length && { html }), hash: await textHash(kept) });
}

/** Is this on it already? Its id, or 0. */
export async function hasText(text) {
  // The same words: the system's clipboard may give them back with other line
  // ends or spaces than the page showed.
  const plain = (t) => t.replace(/\s+/g, " ").trim();
  const words = plain(cut(text));
  return (await readAll()).find((c) => c.kind === "text" && plain(c.text) === words)?.id || 0;
}
export async function hasPicture(image) {
  const look = lookOf(image);
  return (await readAll()).find((c) => alike(c.look, look, { lossy: isLossy(c.blob) }))?.id || 0;
}
/** Is one of these pictures, kept elsewhere, the same? `blobs` of the same size only. */
export async function isOneOf(image, blobs) {
  const look = lookOf(image);
  for (const blob of blobs) {
    const other = await createImageBitmap(blob).catch(() => null);
    if (!other) continue;
    const same = alike(look, lookOf(other), { lossy: isLossy(blob) });
    other.close();
    if (same) return true;
  }
  return false;
}

export async function addPicture(blob, { width = 0, height = 0, scale = 0, name = "", host = "", copied = false } = {}) {
  const image = await createImageBitmap(blob);
  try {
    const look = lookOf(image);
    const [hash, thumb] = await Promise.all([blob.arrayBuffer().then(hashOf), thumbOf(image)]);
    return await put({ kind: "picture", blob, width: width || image.width, height: height || image.height, scale, name, host, hash, thumb, look, whole: true }, { copied });
  } finally {
    image.close();
  }
}

/** For showing: no picture, and only as much of a text as is looked at. */
export async function listClips() {
  return (await readAll()).map(({ id, kind, at, kept, host, text, html, width, height, scale, name, thumb, blob }) =>
    kind === "text" ? { id, kind, at, kept, host, text: text.slice(0, 600), length: text.length, rich: !!html, ...(html && html.length < 6000 && { html }) } : { id, kind, at, kept, host, width, height, scale, name, thumb, size: blob.size, mime: blob.type },
  );
}

export const getClip = (id) => inStore("readonly", (store, ask) => ask(store.get(Number(id))));
export const removeClip = (id) => inStore("readwrite", (store) => void store.delete(Number(id)));

export const keepClip = (id, kept) =>
  inStore("readwrite", async (store, ask) => {
    const clip = await ask(store.get(Number(id)));
    if (clip) store.put({ ...clip, kept: !!kept });
  });

/** Used again: it comes first. */
export const touchClip = (id) =>
  inStore("readwrite", async (store, ask) => {
    const clip = await ask(store.get(Number(id)));
    if (clip) store.put({ ...clip, at: after(newestFirst(await ask(store.getAll()))) });
  });

/** Empty it, except what was kept on purpose. */
export const clearClips = () =>
  inStore("readwrite", async (store, ask) => {
    for (const clip of await ask(store.getAll())) if (!clip.kept) store.delete(clip.id);
  });

/** Up to 4.6 only the top of a tall picture was kept small: those are made again, once. */
export async function renewThumbs() {
  for (const { id, kind, blob, width, height, whole } of await readAll()) {
    if (kind !== "picture" || whole || height / width < 0.45) continue;
    const image = await createImageBitmap(blob).catch(() => null);
    if (!image) continue;
    const thumb = await thumbOf(image);
    image.close();
    await inStore("readwrite", async (store, ask) => {
      const clip = await ask(store.get(id));
      if (clip) store.put({ ...clip, thumb, whole: true });
    });
  }
}
