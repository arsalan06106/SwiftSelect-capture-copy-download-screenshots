/**
 * What is on the clipboard's shelf, in a database of its own. Only the
 * service worker opens it; pages ask through it (background.js).
 *
 * A clip is { id, kind: "text" | "picture", at, kept, hash, host } and
 *   text      the text
 *   picture   blob, width, height, scale, name, a small `thumb`, and its `look`
 *
 * Copying something that is on it already brings that back to the top. A
 * picture read back from the clipboard was packed anew on its way, so it is
 * known by its look, not by its bytes.
 */
import { outdated, LONGEST_TEXT } from "./rules.js";
import { getSettings } from "../settings.js";

const THUMB = { width: 640, height: 300 };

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
const alike = (a, b) => !!a && !!b && a.size === b.size && a.at.every((v, i) => Math.abs(v - b.at[i]) < 5);

/** The top of a long picture, small, as an address a page can carry. */
function thumbOf(image) {
  const k = Math.min(1, THUMB.width / image.width);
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
    const same = all.find((c) => c.hash === clip.hash || (copied && alike(c.look, clip.look)));
    if (same && copied && same.kind === "picture") clip = same; // the one that is here knows more
    const next = { kept: false, ...clip, ...(same && { id: same.id, kept: same.kept }), at: after(all) };
    const id = await ask(store.put(next));
    const rest = [{ ...next, id }, ...all.filter((c) => c.id !== id)].map(weigh);
    for (const old of outdated(rest, Date.now(), how)) store.delete(old);
    return id;
  });
}

export async function addText(text, { host = "" } = {}) {
  const kept = String(text || "").slice(0, LONGEST_TEXT);
  if (!kept.trim()) return null;
  return put({ kind: "text", text: kept, host, hash: await hashOf(new TextEncoder().encode(kept)) });
}

export async function addPicture(blob, { width = 0, height = 0, scale = 0, name = "", host = "", copied = false } = {}) {
  const image = await createImageBitmap(blob);
  try {
    const look = lookOf(image);
    const [hash, thumb] = await Promise.all([blob.arrayBuffer().then(hashOf), thumbOf(image)]);
    return await put({ kind: "picture", blob, width: width || image.width, height: height || image.height, scale, name, host, hash, thumb, look }, { copied });
  } finally {
    image.close();
  }
}

/** For showing: no picture, and only as much of a text as is looked at. */
export async function listClips() {
  return (await readAll()).map(({ id, kind, at, kept, host, text, width, height, scale, name, thumb, blob }) =>
    kind === "text" ? { id, kind, at, kept, host, text: text.slice(0, 600), length: text.length } : { id, kind, at, kept, host, width, height, scale, name, thumb, size: blob.size, mime: blob.type },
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
