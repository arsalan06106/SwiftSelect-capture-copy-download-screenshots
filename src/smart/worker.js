/**
 * The smart features, on the service worker's side: on which pages their
 * script is, what is saved for them, and what the right-click menu offers.
 * Turned off, nothing of them is on any page.
 */
import { addCapture } from "../storage.js";
import { addText } from "../clips/store.js";
import { getSettings, setSettings } from "../settings.js";
import { isRestrictedUrl } from "../shared.js";
import { findGifs } from "./gifFind.js";
import { gifName } from "./gifName.js";
import { deepImages } from "./imageDeep.js";
import { findImages } from "./imageFind.js";
import { lookHere, pngOf, saveHere } from "./imageHere.js";
import { SCRIPTS } from "../video/youtube.js";

const quiet = () => {};
const PAGE = "smartPage.js";
export const VOICE_SITES = ["*://*.facebook.com/*", "*://*.messenger.com/*", "*://*.instagram.com/*", "*://web.telegram.org/*"];
const NETFLIX = ["*://*.netflix.com/*"];

/** Which scripts are wanted where, as the settings say. */
function wanted({ hideLive, videoSpeed, voiceSave, gifCount, gifAuto, imageKey }) {
  const everywhere = hideLive || videoSpeed || gifCount || gifAuto || imageKey;
  return [
    (everywhere || voiceSave) && { id: "swiftselect-smart", js: [PAGE], matches: everywhere ? ["<all_urls>"] : VOICE_SITES, allFrames: true, matchOriginAsFallback: everywhere, runAt: "document_start" },
    voiceSave && { id: "swiftselect-voice", js: ["src/smart/voiceHook.js"], matches: VOICE_SITES, allFrames: true, runAt: "document_start", world: "MAIN" },
    videoSpeed && { id: "swiftselect-seek", js: ["src/smart/seekHook.js"], matches: NETFLIX, runAt: "document_start", world: "MAIN" },
    ...SCRIPTS,
  ].filter(Boolean);
}

let turn = Promise.resolve();
export function syncSmart({ now = false } = {}) {
  turn = turn.catch(quiet).then(() => sync(now));
  return turn;
}
async function sync(now) {
  const settings = await getSettings();
  const list = wanted(settings);
  const ids = ["swiftselect-smart", "swiftselect-voice", "swiftselect-seek", ...SCRIPTS.map((s) => s.id)];
  const there = (await chrome.scripting.getRegisteredContentScripts({ ids }).catch(() => [])).map((s) => s.id);
  if (there.length) await chrome.scripting.unregisterContentScripts({ ids: there });
  if (list.length) await chrome.scripting.registerContentScripts(list.map((s) => ({ ...s, persistAcrossSessions: true })));
  if (!now || !(settings.hideLive || settings.videoSpeed || settings.gifCount || settings.gifAuto || settings.imageKey)) return;
  // Pages that are open already do not have to be loaded again.
  for (const tab of await chrome.tabs.query({ discarded: false })) {
    if (tab.id && !isRestrictedUrl(tab.url || "")) chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: [PAGE], injectImmediately: true }).catch(quiet);
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ["hideLive", "videoSpeed", "voiceSave", "gifCount", "gifAuto", "imageKey"].some((k) => changes[k])) syncSmart({ now: true }).catch(quiet);
});

// ─── Saving ──────────────────────────────────────────────────────────

const EXT = { "audio/mp4": "m4a", "audio/x-m4a": "m4a", "video/mp4": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/ogg": "ogg", "application/ogg": "ogg", "audio/webm": "weba", "audio/wav": "wav" };

/** Save an address or a data URL into Downloads. `name` may hold folders. */
const framed = new Map(); // word → tab
let download = null;
export const saveWith = (does) => (download = does);

async function saveVoice({ url, name }) {
  const type = /^data:([^;,]+)/.exec(url)?.[1] || (await fetch(url, { method: "HEAD" }).then((r) => r.headers.get("content-type")?.split(";")[0]).catch(() => "")) || "";
  await download(url, `${name}.${EXT[type] || /\.(m4a|mp3|ogg|opus|aac|wav)(?:$|\?)/i.exec(url)?.[1] || "m4a"}`);
  return { success: true };
}

/** Made ready by the side panel, name and folder with it. */
const saveImage = async ({ url, name }) => {
  await download(url, name);
  return { success: true };
};

const saveFrame = async ({ url, name }) => {
  await download(url, `${name}.jpg`);
  return { success: true };
};

/** A frame the page could not read: what the screen shows where the video is. */
async function photographFrame({ name, box, across }, { tab }) {
  const shot = await (await fetch(await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }))).blob();
  const whole = await createImageBitmap(shot);
  const k = whole.width / across;
  const [x, y, w, h] = box.map((n) => Math.round(n * k));
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const canvas = new OffscreenCanvas(Math.min(whole.width, x + w) - left, Math.min(whole.height, y + h) - top);
  canvas.getContext("2d").drawImage(whole, -left, -top);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 })).arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return saveFrame({ url: `data:image/jpeg;base64,${btoa(text)}`, name });
}

async function saveGif({ gif, page, once = false }) {
  const { gifFolder } = await getSettings();
  if (once && (await chrome.storage.local.get("gifSaved")).gifSaved?.some((g) => g.url === gif.url)) return { success: true };
  await download(gif.url, gifName(gif, page, gifFolder));
  const { gifSaved = [] } = await chrome.storage.local.get("gifSaved");
  await chrome.storage.local.set({ gifSaved: [{ ...gif, page, at: Date.now() }, ...gifSaved.filter((g) => g.url !== gif.url)].slice(0, 500) });
  return { success: true };
}

export async function gifsOf(tabId, { scroll = false } = {}) {
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: !scroll }, func: findGifs, args: [{ scroll }] });
  const all = new Map();
  for (const { result } of frames) for (const g of result?.gifs || []) all.set(g.url, g);
  return { success: true, gifs: [...all.values()], page: frames[0]?.result?.page || "", more: !!frames[0]?.result?.more };
}

/** Every frame has pictures; only the page itself is scrolled, put back, and goes on to its next page. */
async function imagesOf({ tabId, who, scroll = false, next = false, back = false }) {
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: !(scroll || next || back) }, func: findImages, args: [{ who, scroll, next, back }] });
  // Something new is there: its data may know more of it than is shown.
  if (!back && frames.some((f) => f.result?.all.length)) {
    const deep = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, world: "MAIN", func: deepImages }).catch(() => []);
    await Promise.all(deep.filter((d) => d.result?.length).map(async ({ frameId, result: told }) => {
      const [more] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: findImages, args: [{ who, told }] }).catch(() => []);
      const was = frames.find((f) => f.frameId === frameId);
      if (more?.result && was?.result) was.result.all.push(...more.result.all);
      else if (more?.result) frames.push(more);
    }));
  }
  const top = frames.find((f) => f.frameId === 0)?.result;
  const all = new Map();
  for (const { frameId, result } of frames) for (const it of result?.all || []) if ((all.get(it.url)?.frame ?? frameId) === frameId) all.set(it.url, { ...it, frame: frameId });
  return { success: true, page: top?.page || "", title: top?.title || "", all: [...all.values()], more: !!top?.more };
}
async function readImage({ tabId, frame = 0, url }) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [frame] }, func: findImages, args: [{ read: url }] });
  return { success: !!result?.data, data: result?.data || "" };
}
/**
 * Some sites give a picture only to their own pages. For what the side panel
 * asks of this one host, the request says which site it is seen on, as the
 * page's own would. Until Chrome is closed, and for our own requests only.
 */
export async function lendAddress({ host, page, origin = false }) {
  const from = URL.parse(page || "")?.origin;
  if (!/^[\w.-]+$/.test(host || "") || !/^https?:/.test(from || "")) return { success: false };
  // A place of its own for each host: two that share one would take it from each other.
  const all = (await chrome.declarativeNetRequest.getSessionRules()).filter((r) => r.id >= 1000 && r.id < 1500);
  const taken = new Set(all.map((r) => r.id));
  let id = all.find((r) => r.condition.requestDomains?.[0] === host)?.id;
  if (!id) for (id = 1000 + ([...host].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 500); taken.has(id) && taken.size < 500; ) id = id < 1499 ? id + 1 : 1000;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: [{
      id,
      action: { type: "modifyHeaders", requestHeaders: [{ header: "referer", operation: "set", value: `${from}/` }, ...(origin ? [{ header: "origin", operation: "set", value: from }] : [])] },
      condition: { initiatorDomains: [chrome.runtime.id], requestDomains: [host], resourceTypes: ["image", "media", "xmlhttprequest"] },
    }],
  });
  return { success: true };
}

/** The picture a message from a page is about, as a PNG for the clipboard. */
export const imagePng = (m, { tab, frameId }) => pngOf(m, { tabId: tab.id, frame: frameId, page: tab.url || "" }, { imagesOf, readImage, lend: lendAddress });

export const SMART_HANDLERS = {
  "smart-save": (m) => (m.kind === "voice" ? saveVoice(m) : m.kind === "frame" ? saveFrame(m) : m.kind === "image" ? saveImage(m) : saveGif(m)),
  "smart-frame": photographFrame,
  // The toolbar's panel frames media.html: a word for this tab, good for one time.
  "media-frame": async (_, { tab }) => {
    const token = crypto.randomUUID();
    framed.set(token, tab?.id);
    setTimeout(() => framed.delete(token), 20000);
    return { success: true, token };
  },
  "media-frame-open": async ({ token }, { tab }) => ({ success: !!tab && framed.get(token) === tab.id && framed.delete(token) }),
  "media-frame-show": async () => ({ success: true }), // for the frame, which hears it too
  "smart-gif-count": async ({ count }, { tab }) => {
    if (!tab?.id) return;
    const { gifCount, hideLive } = await getSettings();
    const now = await chrome.action.getBadgeText({ tabId: tab.id });
    if (hideLive || (now && !/^\d+$/.test(now))) return; // it says something else that matters more
    chrome.action.setBadgeText({ tabId: tab.id, text: gifCount && count ? String(count) : "" }).catch(quiet);
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#E0559A" }).catch(quiet);
  },
  // From a page's own panel: whichever frame knows an answer gives it.
  "smart-ask": async ({ does, to }, { tab }) => chrome.tabs.sendMessage(tab.id, { type: "ss-smart", does, to }).catch(() => null),
  "smart-images": imagesOf,
  "smart-image-read": readImage,
  "smart-image-size": (m, { tab, frameId }) => lookHere(m, { tabId: tab.id, frame: frameId, page: tab.url || "" }, { imagesOf, readImage, lend: lendAddress }),
  "smart-image-here": (m, { tab, frameId }) => saveHere(m, { tabId: tab.id, frame: frameId, page: tab.url || "" }, { imagesOf, readImage, lend: lendAddress, download: (...it) => download(...it) }),
  "smart-image-lend": lendAddress,
  "smart-gifs": ({ tabId, scroll }) => gifsOf(tabId, { scroll }),
};

// ─── The right-click menu ────────────────────────────────────────────

/** Only where they mean something; the captures come after them. */
export const PLACE_MENU = [
  { id: "smart:annotate", title: "Annotate This Image", contexts: ["image"] },
  { id: "smart:keep", title: "Add This Image to the Gallery", contexts: ["image"] },
  { id: "smart:convert", title: "Convert This Image", contexts: ["image"] },
  { id: "side:media:image", title: "Find All Images on This Page", contexts: ["page", "image"] },
  { id: "smart:moment", title: "Clip a Moment of This Video", contexts: ["video"] },
  { id: "side:media:video", title: "Find the Videos on This Page", contexts: ["page", "video"] },
  { id: "smart:gif", title: "Save This GIF", contexts: ["image", "video"], targetUrlPatterns: ["*://*/*.gif*", "*://*.giphy.com/*", "*://*.tenor.com/*"] },
  { id: "smart:markdown", title: "Copy as Markdown", contexts: ["selection"] },
  { id: "smart:clip", title: "Keep on the Clipboard", contexts: ["selection", "link"] },
  { id: "smart:hide", title: "Always Hide “%s”", contexts: ["selection"] },
  { id: "smart:voice", title: "Save This Voice Message", contexts: ["page", "link", "audio"], documentUrlPatterns: VOICE_SITES },
  { id: "smart:voices", title: "Save All Voice Messages in View", contexts: ["page"], documentUrlPatterns: VOICE_SITES },
];

/** A picture of the page as a file; what only the page can read is read there. */
async function pictureOf({ srcUrl, frameId = 0 }, tab) {
  const own = srcUrl.startsWith("blob:") ? null : await fetch(srcUrl).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  if (own?.type.startsWith("image/")) return own;
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [frameId] },
    args: [srcUrl],
    func: async (src) => {
      const blob = await (await fetch(src)).blob();
      return new Promise((done) => {
        const r = new FileReader();
        r.onload = () => done(r.result);
        r.readAsDataURL(blob);
      });
    },
  });
  return (await fetch(result)).blob();
}

/** The chosen part of a page as HTML, for its form. */
const chosenHtml = () => {
  const box = document.createElement("div");
  const s = getSelection();
  for (let i = 0; i < s.rangeCount; i++) box.append(s.getRangeAt(i).cloneContents());
  return box.innerHTML;
};

/** `on` has { openGallery(view), copyText(tab, text) }. */
export async function chooseInMenu(what, info, tab, on) {
  if (["annotate", "keep", "convert"].includes(what)) {
    const blob = await pictureOf(info, tab);
    const { id } = await addCapture({ blob, title: tab.title || "Image", url: info.pageUrl || tab.url || "", type: "imported" });
    on.kept?.(tab);
    if (what !== "keep") on.openGallery(`#${what}/${id}`);
  } else if (what === "gif") await saveGif({ gif: { url: info.srcUrl, kind: info.mediaType === "video" ? "loop" : "gif", alt: "" }, page: info.pageUrl });
  else if (what === "markdown") {
    const [{ result: html }] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [info.frameId || 0] }, func: chosenHtml });
    await chrome.tabs.sendMessage(tab.id, { type: "ss-smart-markdown", html, text: info.selectionText || "" }, { frameId: 0 });
  } else if (what === "clip") {
    await addText(info.selectionText || info.linkUrl || "", { host: new URL(tab.url).hostname.replace(/^www\./, "") });
    chrome.storage.local.set({ clipsAt: Date.now() });
  } else if (what === "hide") {
    const { hideWords } = await getSettings();
    await setSettings({ hideLive: true, hideWords: [...hideWords, info.selectionText.trim().slice(0, 120)] });
  } else if (what === "voice" || what === "voices") chrome.tabs.sendMessage(tab.id, { type: "ss-voice-save", all: what === "voices" }).catch(quiet);
}
