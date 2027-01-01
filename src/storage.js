/**
 * SwiftSelect gallery storage engine.
 *
 * IndexedDB database `swiftselect_db`, three object stores:
 *   screenshots  the captures; `collections` in one lists the ids of the
 *                collections it is in. A text kept by itself is one too:
 *                its type is "text" and its blob is the text
 *   collections  their names: { id, name, createdAt }
 *   texts        the words in them, under the same id: `plain` to search
 *                through and `data` (packText, src/words.js) as a Blob.
 *                `own` on that of a text: it is not words in a picture
 *
 * Every call is promise based and runs on IndexedDB's own task queue, so the
 * calling thread never blocks. Image payloads are stored as Blobs: Chrome
 * keeps them on disk and hands back lazy references, so listing a few hundred
 * captures does not pull their pixels into memory.
 *
 * IndexedDB is partitioned by origin. This module therefore only works in
 * extension contexts (service worker, gallery, settings, popup, annotate
 * page). Content scripts hand captures to the service worker instead.
 */

import { formatBytes } from "./shared.js";
import { unpackText, foldText } from "./words.js";

export { formatBytes };

export const DB_NAME = "swiftselect_db";
export const DB_VERSION = 3; // 2 added `texts`, 3 `collections`; captures are as they were
export const STORE = "screenshots";
export const TEXTS = "texts";
export const COLLECTIONS = "collections";
export const CHANNEL = "swiftselect-gallery";

const DAY_MS = 24 * 60 * 60 * 1000;

let _dbPromise = null;

function openDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("createdAt", "createdAt");
        store.createIndex("type", "type");
      }
      if (!db.objectStoreNames.contains(TEXTS)) db.createObjectStore(TEXTS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(COLLECTIONS)) db.createObjectStore(COLLECTIONS, { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another context upgraded or deleted the database: drop the handle.
      db.onversionchange = () => {
        db.close();
        _dbPromise = null;
      };
      db.onclose = () => {
        _dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      _dbPromise = null;
      reject(req.error || new Error("IndexedDB open failed"));
    };
    req.onblocked = () => {
      _dbPromise = null;
      reject(new Error("IndexedDB open blocked"));
    };
  });
  return _dbPromise;
}

/** The connection may have been closed behind our back: then once more, anew. */
async function begin(mode) {
  const stores = [STORE, TEXTS, COLLECTIONS];
  try {
    return (await openDb()).transaction(stores, mode);
  } catch (err) {
    if (err?.name !== "InvalidStateError") throw err;
    _dbPromise = null;
    return (await openDb()).transaction(stores, mode);
  }
}

/** One transaction over the stores: work(captures, done, texts, collections). */
function run(mode, work) {
  return begin(mode).then(
    (tx) =>
      new Promise((resolve, reject) => {
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
        const done = (value) => {
          result = value;
        };
        work(tx.objectStore(STORE), done, tx.objectStore(TEXTS), tx.objectStore(COLLECTIONS));
      }),
  );
}

let _channel = null;

function announce(change) {
  try {
    if (typeof BroadcastChannel === "undefined") return;
    if (!_channel) _channel = new BroadcastChannel(CHANNEL);
    _channel.postMessage(change);
  } catch {}
}

/** Subscribe to writes made by any extension context. Returns an unsubscribe function. */
export function onGalleryChange(listener) {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => listener(e.data);
  return () => ch.close();
}

function recordSize(record) {
  const under = Object.values(record.marks?.pictures || {});
  return [record.blob, record.thumb, ...under].reduce((sum, blob) => sum + (blob?.size || 0), 0);
}

function extFromMime(mime = "") {
  if (mime.includes("png")) return "png";
  if (mime.startsWith("text/")) return "txt";
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("icon") || mime.includes("ico")) return "ico";
  return /^image\/(webp|gif|avif|bmp)/.exec(mime)?.[1] || "jpg";
}

/**
 * Build a small WebP preview of the top-left of an image.
 * Works in documents and in the service worker (OffscreenCanvas).
 * Returns { thumb, width, height } where width/height describe the source.
 */
export async function makeThumbnail(blob, knownWidth = 0, knownHeight = 0) {
  const MAX_W = 640;
  let width = knownWidth;
  let height = knownHeight;

  try {
    if (!width || !height) {
      const probe = await createImageBitmap(blob);
      width = probe.width;
      height = probe.height;
      probe.close();
    }

    // Tall pages keep their top; what is wide is kept whole, and sharp enough
    // for its height.
    const sw = Math.max(1, width);
    const sh = Math.max(1, Math.min(height, Math.round(sw * 0.8)));
    const tw = Math.max(1, Math.min(Math.max(MAX_W, Math.min(1600, Math.round((240 * width) / height))), sw));
    const th = Math.max(1, Math.round((sh / sw) * tw));

    const bitmap = await createImageBitmap(blob, 0, 0, sw, sh, {
      resizeWidth: tw,
      resizeHeight: th,
      resizeQuality: "high",
    });

    let thumb = null;
    if (typeof OffscreenCanvas !== "undefined") {
      const canvas = new OffscreenCanvas(tw, th);
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      thumb = await canvas.convertToBlob({ type: "image/webp", quality: 0.82 });
    } else {
      const canvas = document.createElement("canvas");
      canvas.width = tw;
      canvas.height = th;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      thumb = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.82));
    }
    bitmap.close();
    return { thumb, width, height };
  } catch (err) {
    console.debug("SwiftSelect: thumbnail failed", err);
    return { thumb: null, width, height };
  }
}

/** What the texts store keeps for a capture, or null when there is nothing. */
function textRow(id, packed) {
  const words = packed ? unpackText(packed)?.words : null;
  if (!words?.length) return null;
  return { id, plain: foldText(words.map((w) => w.text).join(" ")), data: new Blob([packed]) };
}

/**
 * Store a capture. `blob` is required, everything else is optional metadata;
 * `text` is the words in it, packed. A recording brings its own `thumb` and
 * its `duration` in seconds.
 * Resolves with the stored record (including its new id).
 */
export async function addCapture({ blob, title = "", url = "", type = "screenshot", width = 0, height = 0, createdAt, scale = 0, areas = 0, marks = null, text = "", thumb, duration = 0 } = {}) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error("addCapture needs a non-empty Blob");

  const preview = thumb === undefined ? await makeThumbnail(blob, width, height) : { thumb, width, height };
  const record = {
    blob,
    thumb: preview.thumb,
    title: String(title || "").slice(0, 300),
    url: String(url || "").slice(0, 2000),
    type,
    format: extFromMime(blob.type),
    width: preview.width || width || 0,
    height: preview.height || height || 0,
    createdAt: createdAt || Date.now(),
  };
  record.favorite = false;
  record.deletedAt = 0;
  if (scale > 0) record.scale = scale; // pixels per CSS pixel of the page
  if (areas > 1) record.areas = areas; // put together from so many
  if (duration > 0) record.duration = duration;
  if (marks) record.marks = marks; // { doc, pictures }: src/editor/keep.js
  record.size = recordSize(record);

  const row = textRow(0, text);
  const id = await run("readwrite", (store, done, texts) => {
    const req = store.add(record);
    req.onsuccess = () => {
      done(req.result);
      if (row) texts.put({ ...row, id: req.result });
    };
  });
  record.id = id;
  announce({ kind: "add", id });
  return record;
}

/** Is it a text kept by itself, not a picture or a recording? */
export const isText = (record) => record?.type === "text";

/** What a text is in the store: enough to show it on a card without reading it. */
const EXCERPT = 700;
/** `html`: its form, tidied (src/rich), when there is more to it than words. */
function textFields(text, html = "") {
  const blob = new Blob([text], { type: "text/plain" });
  return { blob, html: String(html || ""), size: blob.size, excerpt: text.trim().slice(0, EXCERPT), wordCount: text.match(/\S+/g)?.length || 0 };
}
const ownRow = (id, text) => ({ id, own: true, plain: foldText(text), data: new Blob([]) });

/** Keep a text by itself. Resolves with its id. */
export async function addText({ text = "", html = "", title = "", url = "", createdAt } = {}) {
  if (!text.trim()) throw new Error("addText needs some text");
  const record = {
    ...textFields(text, html),
    thumb: null,
    title: String(title || "").slice(0, 300),
    url: String(url || "").slice(0, 2000),
    type: "text",
    format: "txt",
    width: 0,
    height: 0,
    createdAt: createdAt || Date.now(),
    favorite: false,
    deletedAt: 0,
  };
  const id = await run("readwrite", (store, done, texts) => {
    store.add(record).onsuccess = (e) => {
      done(e.target.result);
      texts.put(ownRow(e.target.result, text));
    };
  });
  announce({ kind: "add", id });
  return id;
}

/** Change a kept text. Resolves with whether it was still there. */
export async function updateText(id, text, html = "") {
  const key = Number(id);
  if (!text.trim()) throw new Error("updateText needs some text");
  const there = await run("readwrite", (store, done, texts) => {
    store.get(key).onsuccess = (e) => {
      const record = e.target.result;
      if (!isText(record)) return done(false);
      store.put({ ...record, ...textFields(text, html) });
      texts.put(ownRow(key, text));
      done(true);
    };
  });
  if (there) announce({ kind: "update", id: key });
  return there;
}

/** Older versions called every GIF, AVIF and BMP a "jpg": say what it is. */
function named(record) {
  if (record?.format === "jpg") record.format = extFromMime(record.blob?.type);
  return record;
}

/** All captures, newest first. */
export async function listCaptures() {
  const all = await run("readonly", (store, done) => {
    const req = store.index("createdAt").getAll();
    req.onsuccess = () => done(req.result);
  });
  return all.reverse().map(named);
}

/**
 * The newest captures that are not in Trash, without walking the whole
 * store. Resolves with { records, more } where `more` says whether older
 * live captures exist beyond the limit. `wanted` may leave some out.
 */
export function listRecentCaptures(limit = 12, wanted = () => true) {
  return run("readonly", (store, done) => {
    const out = [];
    const req = store.index("createdAt").openCursor(null, "prev");
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return done({ records: out, more: false });
      const r = named(cursor.value);
      if (!r.deletedAt && wanted(r)) {
        if (out.length >= limit) return done({ records: out, more: true });
        out.push(r);
      }
      cursor.continue();
    };
  });
}

export function getCapture(id) {
  return run("readonly", (store, done) => {
    const req = store.get(Number(id));
    req.onsuccess = () => done(named(req.result) || null);
  });
}

/** Merge fields into one record (rename, favorite, trash state). */
export async function updateCapture(id, patch) {
  const key = Number(id);
  const updated = await run("readwrite", (store, done) => {
    const req = store.get(key);
    req.onsuccess = () => {
      if (!req.result) return done(null);
      const next = { ...req.result, ...patch, id: key };
      store.put(next);
      done(next);
    };
  });
  if (updated) announce({ kind: "update", id: key });
  return updated;
}

function updateMany(ids, mutate) {
  const keys = ids.map(Number);
  return run("readwrite", (store, done) => {
    keys.forEach((key) => {
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result) store.put(mutate(req.result));
      };
    });
    // Resolves on transaction complete, after every put.
    done(keys);
  }).then((result) => {
    announce({ kind: "update", ids: keys });
    return result;
  });
}

/** Soft delete: the capture moves to Trash and can be restored. */
export function trashCaptures(ids, now = Date.now()) {
  return updateMany(ids, (r) => ({ ...r, deletedAt: now }));
}

/** What comes back is counted as new by the clean-up, or an old one would be in the Trash again the same day. */
export function restoreCaptures(ids, now = Date.now()) {
  return updateMany(ids, (r) => ({ ...r, deletedAt: 0, restoredAt: now }));
}

export function setFavorite(ids, favorite) {
  return updateMany(ids, (r) => ({ ...r, favorite: !!favorite }));
}

/** Permanent delete. */
export async function deleteCaptures(ids) {
  const keys = ids.map(Number);
  await run("readwrite", (store, done, texts) => {
    for (const key of keys) {
      store.delete(key);
      texts.delete(key);
    }
  });
  announce({ kind: "delete", ids: keys });
}

export function deleteCapture(id) {
  return deleteCaptures([id]);
}

/** Permanently remove everything in Trash. Resolves with the count. */
export async function emptyTrash() {
  const n = await run("readwrite", (store, done, texts) => {
    let count = 0;
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return done(count);
      if (cursor.value.deletedAt) {
        cursor.delete();
        texts.delete(cursor.primaryKey);
        count += 1;
      }
      cursor.continue();
    };
  });
  if (n) announce({ kind: "delete" });
  return n;
}

/**
 * Apply the retention rules. Captures older than `retentionDays` move to
 * Trash (favorites are exempt), and Trash older than `trashDays` is removed
 * for good. Runs entirely on a cursor, so image data is never decoded.
 * Returns { trashed, purged }.
 */
export async function applyRetention({ retentionDays = 0, trashDays = 30 } = {}, now = Date.now()) {
  const DAY = 24 * 60 * 60 * 1000;
  const result = await run("readwrite", (store, done, texts) => {
    let trashed = 0;
    let purged = 0;
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return done({ trashed, purged });
      const r = cursor.value;
      if (r.deletedAt) {
        if (trashDays > 0 && now - r.deletedAt > trashDays * DAY) {
          cursor.delete();
          texts.delete(cursor.primaryKey);
          purged += 1;
        }
      } else if (retentionDays > 0 && !r.favorite && now - Math.max(r.createdAt || 0, r.restoredAt || 0) > retentionDays * DAY) {
        cursor.update({ ...r, deletedAt: now });
        trashed += 1;
      }
      cursor.continue();
    };
  });
  if (result.trashed || result.purged) announce({ kind: "retention", ...result });
  return result;
}

// ─── Collections ─────────────────────────────────────────────────────

/** Every collection, by name. */
export async function listCollections() {
  const all = await run("readonly", (store, done, texts, collections) => {
    const req = collections.getAll();
    req.onsuccess = () => done(req.result);
  });
  return all.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

const tidyName = (name) => String(name || "").replace(/\s+/g, " ").trim().slice(0, 60);

/** Make a collection, or find the one already called that. Gives its id. */
export async function addCollection(name) {
  const tidy = tidyName(name);
  if (!tidy) throw new Error("a collection needs a name");
  const id = await run("readwrite", (store, done, texts, collections) => {
    const all = collections.getAll();
    all.onsuccess = () => {
      const there = all.result.find((c) => c.name.toLowerCase() === tidy.toLowerCase());
      if (there) return done(there.id);
      const req = collections.add({ name: tidy, createdAt: Date.now() });
      req.onsuccess = () => done(req.result);
    };
  });
  announce({ kind: "collections" });
  return id;
}

export async function renameCollection(id, name) {
  const tidy = tidyName(name);
  if (!tidy) return;
  await run("readwrite", (store, done, texts, collections) => {
    const req = collections.get(id);
    req.onsuccess = () => req.result && collections.put({ ...req.result, name: tidy });
  });
  announce({ kind: "collections" });
}

/** Take a collection away. The captures in it stay in the Gallery. */
export async function deleteCollection(id) {
  await run("readwrite", (store, done, texts, collections) => {
    collections.delete(id);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const r = cursor.value;
      if (r.collections?.includes(id)) cursor.update({ ...r, collections: r.collections.filter((c) => c !== id) });
      cursor.continue();
    };
  });
  announce({ kind: "collections" });
}

/** Put captures in a collection, or take them out of it. */
export function setCollected(ids, collection, on = true) {
  return updateMany(ids, (r) => {
    const others = (r.collections || []).filter((c) => c !== collection);
    return { ...r, collections: on ? [...others, collection] : others };
  });
}

/**
 * Store captures as they were (a backup coming back): [{ record, text }].
 * For a text kept by itself, `text` is that text; else the packed words.
 */
export async function restoreRecords(rows) {
  await run("readwrite", (store, done, texts) => {
    for (const { record, text } of rows) {
      const own = isText(record);
      const row = own ? ownRow(0, text) : textRow(0, text);
      store.add({ ...record, ...(own ? textFields(text) : { size: recordSize(record) }) }).onsuccess = (e) => row && texts.put({ ...row, id: e.target.result });
    }
  });
  announce({ kind: "add" });
}

// ─── The words in captures ───────────────────────────────────────────

/** The packed words of a capture, or "". */
export async function getTextData(id) {
  const row = await run("readonly", (store, done, texts) => {
    const req = texts.get(Number(id));
    req.onsuccess = () => done(req.result);
  });
  return row ? row.data.text() : "";
}

/** { width, height, words } of a capture, or null. */
export async function getText(id) {
  return unpackText(await getTextData(id));
}

/** Replace the words of a capture; an empty text removes them. */
export async function setTextData(id, packed) {
  const key = Number(id);
  const row = textRow(key, packed);
  await run("readwrite", (store, done, texts) => {
    if (row) texts.put(row);
    else texts.delete(key);
  });
}

/**
 * Which captures say these terms (already folded, see searchTerms).
 * Resolves with a Map: id → the Set of terms found in its words.
 */
export async function searchTexts(terms) {
  const found = new Map();
  if (!terms.length) return found;
  const rows = await run("readonly", (store, done, texts) => {
    const req = texts.getAll();
    req.onsuccess = () => done(req.result);
  });
  for (const { id, plain } of rows) {
    const hits = terms.filter((t) => plain.includes(t));
    if (hits.length) found.set(id, new Set(hits));
  }
  return found;
}

/** How many pictures have their words kept with them. */
export function countTexts() {
  return run("readonly", (store, done, texts) => {
    const req = texts.getAll();
    req.onsuccess = () => done(req.result.filter((row) => !row.own).length);
  });
}

/** Forget the words of every picture. The pictures stay, and so do texts kept by themselves. */
export async function clearTexts() {
  await run("readwrite", (store, done, texts) => {
    texts.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      if (!cursor.value.own) cursor.delete();
      cursor.continue();
    };
  });
  announce({ kind: "texts" });
}

/** { count, bytes, trashCount, trashBytes } without touching image data. */
export function getStats() {
  return run("readonly", (store, done) => {
    const stats = { count: 0, bytes: 0, trashCount: 0, trashBytes: 0 };
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return done(stats);
      const r = cursor.value;
      const size = r.size || recordSize(r);
      if (r.deletedAt) {
        stats.trashCount += 1;
        stats.trashBytes += size;
      } else {
        stats.count += 1;
        stats.bytes += size;
      }
      cursor.continue();
    };
  });
}

export function isRecent(record, now = Date.now()) {
  return now - (record.createdAt || 0) < DAY_MS;
}

