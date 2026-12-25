/**
 * The clipboard, on the service worker's side: what pages may ask for, and
 * on which pages its glass is.
 *
 * It is on the page where something was pinned, and, once the person wants
 * it there, on every page (the settings clipShelf and clipAll). Chrome then
 * puts one small script on each page as it loads; without that wish there
 * is none. Closed (clipClosed), it is on none until it is asked for.
 */
import { addPicture, addText, clearClips, getClip, keepClip, listClips, removeClip, touchClip } from "./store.js";
import { isSecret, looksLikePassword } from "./rules.js";
import { bytesToBase64, blobToDataUrl, PEEK_CHUNK_BYTES } from "../peekData.js";
import { captureOf } from "./read.js";
import { getCapture } from "../storage.js";
import { getSettings } from "../settings.js";
import { isOwnPage, isRestrictedUrl } from "../shared.js";

const SCRIPT = "swiftselect-clipboard";
const FILE = "clipPage.js";
const quiet = () => {};
const hostOf = (tab) => {
  try {
    return new URL(tab?.url || "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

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
  const { clipShelf, clipAll } = await getSettings();
  const [there] = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT] }).catch(() => []);
  // Closed, a page only needs it to hear what is copied.
  if (!clipShelf || (!clipAll && (await isClosed()))) {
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
  if (area !== "local" || !(changes.clipShelf || changes.clipAll || changes.clipClosed)) return;
  // Wanted on every page again, so it is not closed any more.
  if (changes.clipShelf?.newValue) chrome.storage.local.set({ clipClosed: false });
  syncShelf({ now: true }).catch(quiet);
});

// ─── Copied in some other way ────────────────────────────────────────
// Chrome's own "Copy image", or a site's button. A page hears that something
// was copied, but not what. That takes reading the clipboard, a permission
// Chrome asks for when copies are to be remembered; without it, nothing.

const READ = { permissions: ["clipboardRead"] };
const mayRead = () => chrome.permissions.contains(READ);
const LARGEST = 40 * 1024 * 1024;
let earlier = ""; // what was on it when a menu opened

/** `paste` reads the clipboard: { dataUrl, size } of a picture, or { text }. */
export async function takeCopied({ picture = false, before = false, name = "" }, { tab } = {}, paste) {
  if (tab?.incognito || !(await getSettings()).clipAll || !(await mayRead())) return { success: false };
  const got = await paste();
  const mark = got?.dataUrl ? `${got.size} ${got.dataUrl.slice(-400)}` : "";
  if (before) {
    earlier = mark;
    return { success: true };
  }
  const host = hostOf(tab);
  if (picture) {
    if (!got?.dataUrl || got.size > LARGEST || mark === earlier) return { success: false };
    earlier = "";
    const blob = await (await fetch(got.dataUrl)).blob();
    return { success: true, id: await addPicture(blob, { name, host, copied: true }) };
  }
  const text = got?.text || "";
  if (!text.trim() || isSecret(text) || looksLikePassword(text)) return { success: false };
  return { success: true, id: await addText(text, { host }) };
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
  "clips-add-text": async ({ text, shown, asked, replaces }, { tab }) => {
    if (tab?.incognito || isSecret(text)) return { success: false };
    const id = await addText(text, { host: hostOf(tab) });
    await makeRoom(replaces, id);
    if (shown && id) await show(tab, { asked }).catch(quiet);
    return { success: !!id, id };
  },
  // First of all: Chrome only asks while the press that led here is fresh.
  "clips-allow": async () => ({ success: true, granted: await chrome.permissions.request(READ).catch(() => false) }),
  "clips-text": async ({ id }) => ({ success: true, text: (await getClip(id))?.text || "" }),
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
  const id = await addPicture(blob, { ...meta, host: hostOf(sender?.tab) });
  await makeRoom(meta.replaces, id);
  if (meta.shown) await show(sender.tab, { asked: meta.asked }).catch(quiet);
  return { success: true, id };
}
