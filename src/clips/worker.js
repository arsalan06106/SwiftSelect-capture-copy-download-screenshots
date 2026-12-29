/**
 * The clipboard, on the service worker's side: what pages may ask for, and
 * on which pages its glass is.
 *
 * It is on the page where something was pinned, and, once the person wants
 * it there, on every page (the settings clipShelf and clipAll). Chrome then
 * puts one small script on each page as it loads; without that wish there
 * is none. Closed (clipClosed), it is on none until it is asked for.
 */
import { addPicture, addText, clearClips, getClip, hasPicture, hasText, isOneOf, keepClip, listClips, removeClip, thumbOf, touchClip } from "./store.js";
import { isSecret, looksLikePassword } from "./rules.js";
import { bytesToBase64, blobToDataUrl, PEEK_CHUNK_BYTES } from "../peekData.js";
import { captureOf } from "./read.js";
import { getCapture, listRecentCaptures } from "../storage.js";
import { getSettings } from "../settings.js";
import { isOwnPage, isRestrictedUrl } from "../shared.js";

const SCRIPT = "swiftselect-clipboard";
const FILE = "clipPage.js";
const quiet = () => {};
const hostOf = (tab) => {
  const url = URL.parse(tab?.url || "");
  if (url?.protocol === "file:") return "A file";
  if (url?.protocol === "chrome:") return "Chrome";
  return url?.hostname.replace(/^www\./, "") || "";
};
/** What stands in its place for something copied in another program. */
const ELSEWHERE = "Another app";

const isClosed = async () => (await chrome.storage.local.get("clipClosed")).clipClosed === true;

/**
 * Put its glass on a page, or tell the one there. Something that merely
 * arrives does not bring back what was closed; asking for it by name does.
 */
async function show(tab, { open = false, asked = open } = {}) {
  if (!tab?.id) return false;
  if (await isClosed()) {
    if (!asked) return false;
    await chrome.storage.local.set({ clipClosed: false });
  }
  if (!isOwnPage(tab.url)) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [FILE] });
  await chrome.tabs.sendMessage(tab.id, { type: "ss-clips", open }, { frameId: 0 });
  return true;
}

/** Every page has it, or none: as the settings say. */
export async function syncShelf({ now = false } = {}) {
  const { clipShelf, clipAll, capturePointer } = await getSettings();
  const [there] = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT] }).catch(() => []);
  // Closed, a page only needs it to hear what is copied, and to know where the
  // pointer is, for pictures with the pointer in them.
  if (!capturePointer && (!clipShelf || (!clipAll && (await isClosed())))) {
    if (there) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT] });
    return;
  }
  // What is copied inside a frame is copied too.
  const script = { id: SCRIPT, js: [FILE], matches: ["<all_urls>"], allFrames: clipAll, runAt: "document_idle", persistAcrossSessions: true };
  await (there ? chrome.scripting.updateContentScripts([script]) : chrome.scripting.registerContentScripts([script]));
  if (!now) return;
  // Pages that are open already do not have to be loaded again.
  for (const tab of await chrome.tabs.query({ discarded: false })) {
    if (tab.id && !isRestrictedUrl(tab.url || "")) chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: clipAll }, files: [FILE] }).catch(quiet);
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !(changes.clipShelf || changes.clipAll || changes.clipClosed || changes.capturePointer)) return;
  // Wanted on every page again, so it is not closed any more.
  if (changes.clipShelf?.newValue) chrome.storage.local.set({ clipClosed: false });
  syncShelf({ now: true }).catch(quiet);
});

// ─── Copied in some other way ────────────────────────────────────────
// Chrome's own "Copy image", a site's button, or another program. A page
// hears that something was copied, but not what. That takes reading the
// clipboard, a permission Chrome asks for when copies are to be remembered;
// without it, nothing.

const READ = { permissions: ["clipboardRead"] };
const mayRead = () => chrome.permissions.contains(READ);
const LARGEST = 40 * 1024 * 1024;
let earlier = ""; // what was on it when a menu opened

/** The mark of what was on the clipboard last, whoever put it there. */
const seen = async () => (await chrome.storage.session.get("clipSeen")).clipSeen || "";
const see = (mark) => chrome.storage.session.set({ clipSeen: mark });
const blobOf = async (dataUrl) => (await fetch(dataUrl)).blob();
const isPrivate = (text) => isSecret(text) || looksLikePassword(text);

/**
 * `paste` reads the clipboard: { mark, dataUrl, size } of a picture, or
 * { mark, text, html }. `instead` is what a page saw being copied, for where
 * reading is not allowed; there "Copy image" is known by the picture's own
 * address (`url`). `sure`: Chrome said that something was copied; else it
 * counts only when it is another than before the menu opened.
 */
export async function takeCopied({ picture = false, before = false, name = "", menu = false, sure = false, url = "", instead = null }, sender = {}, paste) {
  const { tab } = sender;
  if (tab?.incognito || !(await getSettings()).clipAll) return { success: false };
  const reads = await mayRead();
  if (!reads && picture && url) return takeFrom({ url, name }, sender);
  if (!reads && !instead) return { success: false };
  const got = reads ? await paste() : null;
  if (before) {
    earlier = got?.mark || "";
    return { success: true };
  }
  if (got?.mark) await see(got.mark);
  const host = hostOf(tab);
  if (picture) {
    if (!got?.dataUrl && url) return takeFrom({ url, name }, sender);
    if (!got?.dataUrl || got.size > LARGEST || (!sure && got.mark === earlier)) return { success: false };
    earlier = got.mark;
    const blob = await blobOf(got.dataUrl);
    if (!menu && (await inPicture(blob, hasPicture))) return { success: false, known: true };
    return { success: true, id: await addPicture(blob, { name, host, copied: true }) };
  }
  const { text, html } = got?.text?.trim() ? got : instead || {};
  // Chosen on the page it is no password, whatever it looks like.
  if (!text?.trim() || isSecret(text) || (text !== instead?.text && looksLikePassword(text))) return { success: false };
  // No page saw a copy, only Chrome that the clipboard was written: a paste
  // from the system's own history does that too. What is here stays where it is.
  if (!instead && (await hasText(text))) return { success: false, known: true };
  return { success: true, id: await addText(text, { host, html }) };
}

// What was copied in a private window is nobody's business, also once
// another window is used again.
let hidden = false;
chrome.windows.onFocusChanged.addListener(async (id) => {
  if (id === chrome.windows.WINDOW_ID_NONE) return;
  const win = await chrome.windows.get(id).catch(() => null);
  if (win?.incognito) chrome.storage.session.set({ clipHidden: (hidden = true) });
});

/** One at a time: two pages may both think they were used first. */
let looking = Promise.resolve();
const inTurn = (work) => (looking = looking.catch(quiet).then(work));

/**
 * Something was perhaps copied in another program. Only what is new, is a
 * picture or a text, and is no secret comes in.
 */
export const takeOutside = (message, { tab } = {}, paste) =>
  inTurn(async () => {
    const { clipAll, clipOutside } = await getSettings();
    if (tab?.incognito || !clipAll || !clipOutside || !(await mayRead())) return { success: false };
    const known = await seen();
    const got = await paste({ known });
    if (!got?.mark || got.same) return { success: false };
    await see(got.mark);
    const { clipHidden } = await chrome.storage.session.get("clipHidden");
    if (hidden || clipHidden) {
      hidden = false;
      await chrome.storage.session.remove("clipHidden");
      return { success: false, private: true };
    }
    return keepRead(got);
  });

/** What was read from the clipboard goes on the shelf, unless it is there. */
async function keepRead(got, { asked = false } = {}) {
  if (got.dataUrl) {
    if (got.size > LARGEST) return { success: false, why: "It is too large" };
    const blob = await blobOf(got.dataUrl);
    if (!asked && (await inPicture(blob, hasPicture))) return { success: false, known: true };
    return { success: true, id: await addPicture(blob, { host: ELSEWHERE, copied: true }) };
  }
  if (!got.text?.trim()) return { success: false, why: "Only pictures and text are kept" };
  if (isPrivate(got.text)) return { success: false, private: true, why: "It looks like a password or a key" };
  if (!asked && (await hasText(got.text))) return { success: false, known: true };
  return { success: true, id: await addText(got.text, { host: ELSEWHERE, html: got.html }) };
}
async function inPicture(blob, work) {
  const image = await createImageBitmap(blob);
  try {
    return await work(image);
  } finally {
    image.close();
  }
}

/** Is this picture here already: an entry, or one of the Gallery's newest, that are listed beside them? */
async function isHere(image) {
  if (await hasPicture(image)) return true;
  const { records } = await listRecentCaptures(60).catch(() => ({ records: [] }));
  return isOneOf(image, records.filter((r) => r.width === image.width && r.height === image.height && /^image\//.test(r.blob?.type || "")).map((r) => r.blob));
}

/** What is on the clipboard and not on the shelf, for the key that puts it there. */
export const whatWaits = (message, { tab } = {}, paste) =>
  inTurn(async () => {
    if (tab?.incognito || !(await mayRead())) return { success: true, waits: null };
    const got = await paste();
    if (got?.dataUrl && got.size <= LARGEST) {
      const blob = await blobOf(got.dataUrl);
      const waits = await inPicture(blob, async (image) => !(await isHere(image)) && { kind: "picture", width: image.width, height: image.height, thumb: await blobToDataUrl(await thumbOf(image)) });
      return { success: true, waits: waits || null };
    }
    const text = got?.text || "";
    if (!text.trim() || isPrivate(text) || (await hasText(text))) return { success: true, waits: null };
    return { success: true, waits: { kind: "text", text: text.trim().slice(0, 160) } };
  });
export const takeWaiting = (message, sender, paste) =>
  inTurn(async () => {
    const got = await paste();
    if (got?.mark) await see(got.mark);
    return got?.mark ? keepRead(got, { asked: true }) : { success: false, why: "There is nothing on it" };
  });

/** A picture that was dragged in from a page: only its address came with it. */
async function takeFrom({ url, name = "" }, { tab } = {}) {
  if (tab?.incognito || !/^(?:https?|data):/i.test(url)) return { success: false };
  const res = await fetch(url, { credentials: "include" });
  const blob = await res.blob();
  if (!res.ok || !/^image\//.test(blob.type) || blob.size > LARGEST) return { success: false };
  return { success: true, id: await addPicture(blob, { name, host: hostOf(tab), copied: true }) };
}

/** An entry that was made anew goes, unless the person has kept it. */
async function makeRoom(old, id) {
  if (!old || !id || old === id) return;
  const clip = await getClip(old);
  if (clip && !clip.kept) await removeClip(old);
}

/** An entry, or a capture of the Gallery that is listed beside them. */
async function find(id) {
  const capture = captureOf(id) && (await getCapture(captureOf(id)));
  return capture ? { blob: capture.blob, name: capture.title, scale: capture.scale } : getClip(id);
}

export const CLIP_HANDLERS = {
  "clips-show": async ({ open = true }, { tab }) => ({ success: await show(tab, { open }) }),
  "clips-list": async (m, { tab }) => ({
    success: true,
    reads: await mayRead(),
    filming: (await chrome.storage.session.get("recording")).recording?.tabId === tab?.id,
    clips: await Promise.all((await listClips()).map(async (c) => (c.thumb ? { ...c, thumb: await blobToDataUrl(c.thumb) } : c))),
  }),
  "clips-add-text": async ({ text, html, shown, asked, replaces }, { tab }) => {
    if (tab?.incognito) return { success: false };
    if (isSecret(text)) return { success: false, private: true, why: "It looks like a password or a key" };
    const id = await addText(text, { host: hostOf(tab), html });
    await makeRoom(replaces, id);
    if (shown && id) await show(tab, { asked }).catch(quiet);
    return { success: !!id, id };
  },
  // First of all: Chrome only asks while the press that led here is fresh.
  "clips-allow": async () => ({ success: true, granted: await chrome.permissions.request(READ).catch(() => false) }),
  "clips-text": async ({ id }) => {
    const { text = "", html = "" } = (await getClip(id)) || {};
    return { success: true, text, html };
  },
  "clips-from": takeFrom,
  "clips-chunk": async ({ id, index = 0 }) => {
    const blob = (await getClip(id))?.blob;
    if (!blob) return { success: false, error: "missing" };
    const slice = blob.slice(index * PEEK_CHUNK_BYTES, (index + 1) * PEEK_CHUNK_BYTES);
    return { success: true, mime: blob.type, total: Math.max(1, Math.ceil(blob.size / PEEK_CHUNK_BYTES)), data: bytesToBase64(new Uint8Array(await slice.arrayBuffer())) };
  },
  /**
   * Pin it on the page it is asked from, or open it there: in the Studio, or
   * as a text. Asked from SwiftSelect's own menu or window, a picture opens
   * in the Studio of the Gallery.
   */
  "clips-into": async ({ id, into }, { tab, url }, { openStudio } = {}) => {
    if (!tab?.id || isRestrictedUrl(tab.url || url)) {
      if (captureOf(id)) return openStudio({ capture: captureOf(id) });
      const { blob, name, scale } = (await getClip(id)) || {};
      if (!blob) return { success: false };
      await touchClip(id);
      return openStudio({ blob, title: name || "From the clipboard", scale });
    }
    const here = await chrome.tabs.sendMessage(tab.id, { type: "ss-ping" }, { frameId: 0 }).catch(() => null);
    if (!here?.pong) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["contentScript.js"] });
    const { name, scale, text } = await find(id);
    await chrome.tabs.sendMessage(tab.id, { type: "ss-clip", id, into, name, scale, text }, { frameId: 0 });
  },
  "clips-used": ({ id }) => (captureOf(id) ? null : touchClip(id)),
  "clips-keep": ({ id, kept }) => keepClip(id, kept),
  "clips-remove": ({ id }) => removeClip(id),
  "clips-clear": () => clearClips(),
};

/** A whole picture has arrived from a page, as a data URL. */
export async function takePicture(dataUrl, meta = {}, sender) {
  if (sender?.tab?.incognito) return { success: false };
  const blob = await (await fetch(dataUrl)).blob();
  const id = await addPicture(blob, { ...meta, host: hostOf(sender?.tab) || meta.host || "" });
  await makeRoom(meta.replaces, id);
  if (meta.shown) await show(sender.tab, { asked: meta.asked }).catch(quiet);
  return { success: true, id };
}
