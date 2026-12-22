/**
 * SwiftSelect service worker.
 *
 * Owns what a page cannot do for itself: snapshots of the tab, the offscreen
 * document, native downloads, the gallery database, and the toolbar icon
 * with its menus. Chrome stops it whenever it is idle, so nothing here is
 * relied on to outlive an event; what must last is in chrome.storage or
 * IndexedDB.
 */
import { addCapture, applyRetention } from "./src/storage.js";
import { getSettings, normalizeTheme, normalizeSettings } from "./src/settings.js";
import { peekList, peekChunk } from "./src/peekData.js";
import { recordIssue } from "./src/issues.js";
import { sanitizeDownloadFilename } from "./src/downloadFile.js";
import { isRestrictedUrl } from "./src/shared.js";
import { ACTIONS, MENU_CHOICES, MODES, actionForCommand } from "./src/actions.js";

const POPUP = "popup.html";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = () => {};

// ─── Pages of the extension ──────────────────────────────────────────

/** Focus the Gallery if it is open somewhere, or open it in a new tab. */
async function openGallery(hash = "") {
  const base = chrome.runtime.getURL("gallery.html");
  try {
    const [open] = await chrome.tabs.query({ url: `${base}*` });
    if (open?.id) {
      await chrome.tabs.update(open.id, { active: true, ...(hash ? { url: base + hash } : {}) });
      await chrome.windows.update(open.windowId, { focused: true });
      return;
    }
  } catch {}
  await chrome.tabs.create({ url: base + hash });
}

const idList = (ids) => (Array.isArray(ids) ? ids : [ids]).map(Number).filter((n) => n > 0).join(",");
const withIds = (view, ids) => (idList(ids) ? `#${view}/${idList(ids)}` : `#${view}`);

// ─── Toolbar icon ────────────────────────────────────────────────────
// A click starts a selection, or opens the quick menu if that was chosen in
// Settings. Pages Chrome protects always get the menu: it explains why.

async function canReadFile(url) {
  if (!url.startsWith("file:")) return true;
  return chrome.extension.isAllowedFileSchemeAccess();
}

async function dressIcon(tab) {
  if (!tab?.id) return;
  const tabId = tab.id;
  const url = tab.url || "";
  let popup = (await getSettings()).actionClick === "menu" ? POPUP : "";
  let title = "SwiftSelect: click to capture";
  let text = "";
  if (isRestrictedUrl(url)) {
    popup = `${POPUP}?view=restricted`;
    title = "SwiftSelect: Chrome protects this page";
  } else if (!(await canReadFile(url))) {
    popup = `${POPUP}?view=file-access`;
    title = "SwiftSelect: allow access to file URLs to capture this page";
    text = "FILE";
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#FBBC04" }).catch(quiet);
  }
  chrome.action.setPopup({ tabId, popup }).catch(quiet);
  chrome.action.setTitle({ tabId, title }).catch(quiet);
  chrome.action.setBadgeText({ tabId, text }).catch(quiet);
}

async function dressAllIcons() {
  const { actionClick } = await getSettings();
  await chrome.action.setPopup({ popup: actionClick === "menu" ? POPUP : "" }).catch(quiet);
  for (const tab of await chrome.tabs.query({})) dressIcon(tab);
}

chrome.action.onClicked.addListener((tab) => start(tab, "region"));

// ─── Last capturable tab ─────────────────────────────────────────────
// The Gallery and the popup can start a capture but cannot be captured
// themselves: the last normal tab of each window is where it goes.

function rememberTab(tab) {
  if (!tab?.id || isRestrictedUrl(tab.url || "")) return;
  chrome.storage.session.set({ [`lastTab:${tab.windowId}`]: tab.id, lastTab: tab.id }).catch(quiet);
}

async function findCaptureTarget(sender, explicitTabId) {
  const usable = async (id) => {
    if (typeof id !== "number") return null;
    const tab = await chrome.tabs.get(id).catch(() => null);
    return tab && !isRestrictedUrl(tab.url || "") ? tab : null;
  };
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const perWindow = `lastTab:${sender?.tab?.windowId ?? active?.windowId}`;
  const stored = await chrome.storage.session.get([perWindow, "lastTab"]);
  for (const id of [explicitTabId, active?.id, stored[perWindow], stored.lastTab]) {
    const tab = await usable(id);
    if (tab) return tab;
  }
  return null;
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  dressIcon(tab);
  rememberTab(tab);
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  // Titles and favicons also land here; only a new page matters.
  if (change.url || change.status === "loading") dressIcon(tab);
  if (tab.active && change.status === "complete") rememberTab(tab);
});

// ─── Starting a capture on a page ────────────────────────────────────

/**
 * Tell the page's content script to capture, injecting it first when it is
 * not there. It stays on the page afterwards, so the next capture starts at
 * once.
 */
async function start(tab, mode) {
  if (!tab?.id || !MODES.includes(mode)) return;
  const url = tab.url || "";
  if (isRestrictedUrl(url) || !(await canReadFile(url))) {
    await showNotice(tab);
    return;
  }
  const target = { tabId: tab.id };
  const ask = (message) => chrome.tabs.sendMessage(tab.id, message, { frameId: 0 });
  try {
    const here = await ask({ type: "ss-ping" }).catch(() => null);
    if (!here?.pong) await chrome.scripting.executeScript({ target, files: ["contentScript.js"] });
    await ask({ type: "ss-run", mode });
  } catch (err) {
    console.warn("SwiftSelect: this page cannot be captured:", err?.message || err);
    recordIssue({
      kind: "warn",
      title: "This page could not be captured",
      detail: "Chrome did not let SwiftSelect run here. Some built-in pages and pages managed by your organisation are off limits.",
      source: url,
    }).catch(quiet);
  }
}

/** The popup, opened on its explanation of why this page is off limits. */
async function showNotice(tab) {
  await dressIcon(tab);
  try {
    await chrome.action.openPopup({ windowId: tab.windowId });
  } catch {
    openGallery("#settings");
  }
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  const target = tab?.id ? tab : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  start(target, actionForCommand(command)?.mode);
});

// ─── Snapshots ───────────────────────────────────────────────────────

/**
 * The visible part of a tab as a PNG data URL. Chrome allows two a second:
 * past that it refuses, so wait and ask again rather than fail.
 *
 * Chrome photographs whatever is in front in the window, so check that this
 * is still the tab that asked. Otherwise someone switching tabs mid-capture
 * would find another page in their picture.
 */
async function captureTab(tab) {
  if (!tab?.id) throw new Error("No tab to capture");
  for (let wait = 350; ; wait *= 1.6) {
    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      const { active } = await chrome.tabs.get(tab.id);
      if (!active) throw new Error("The tab was switched during the capture");
      return dataUrl;
    } catch (err) {
      if (!/MAX_CAPTURE/i.test(err?.message || "") || wait > 2000) throw err;
      await sleep(wait);
    }
  }
}

// ─── Offscreen document ──────────────────────────────────────────────
// Open while something uses it and for a short while after, then closed.

let offscreenUsers = 0;
let offscreenOpening = null;
let offscreenTimer = 0;

async function withOffscreen(work) {
  offscreenUsers++;
  clearTimeout(offscreenTimer);
  try {
    if (!(await chrome.offscreen.hasDocument())) {
      offscreenOpening ||= chrome.offscreen
        .createDocument({
          url: "offscreen.html",
          reasons: ["USER_MEDIA", "CLIPBOARD"],
          justification: "Reads the tab's own picture for very long full-page captures, and writes images to the clipboard.",
        })
        .finally(() => (offscreenOpening = null));
      await offscreenOpening;
    }
    return await work();
  } finally {
    offscreenUsers--;
    // Under the 30 idle seconds after which Chrome stops this worker, or
    // the timer would be gone before it fires.
    clearTimeout(offscreenTimer);
    offscreenTimer = setTimeout(() => {
      if (!offscreenUsers) chrome.offscreen.closeDocument().catch(quiet);
    }, 20000);
  }
}

// ─── Downloads ───────────────────────────────────────────────────────
// Chrome names a blob download "download" unless told otherwise at the last
// moment, so the names we want are kept until it asks.

const wantedNames = new Map(); // url -> { filename, until }

function wantName(url, filename) {
  const now = Date.now();
  for (const [key, v] of wantedNames) if (v.until < now) wantedNames.delete(key);
  const safe = sanitizeDownloadFilename(filename, "png");
  wantedNames.set(url, { filename: safe, until: now + 120000 });
  return safe;
}

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId && item.byExtensionId !== chrome.runtime.id) return;
  const url = [item.url, item.finalUrl].find((u) => wantedNames.has(u));
  if (!url) return;
  const { filename } = wantedNames.get(url);
  wantedNames.delete(url);
  suggest({ filename, conflictAction: "uniquify" });
});

// ─── Gallery ─────────────────────────────────────────────────────────

async function storeCapture(dataUrl, meta = {}, sender) {
  const blob = await (await fetch(dataUrl)).blob();
  const record = await addCapture({
    blob,
    title: meta.title || sender?.tab?.title || "",
    url: meta.url || sender?.tab?.url || "",
    type: meta.type || "screenshot",
    width: meta.width || 0,
    height: meta.height || 0,
  });
  scheduleRetention(4000);
  return { success: true, id: record.id };
}

/** Captures too large for one message arrive in order, in slices. */
const transfers = new Map();

async function storeSlice({ key, index, total, chunk, meta }, sender) {
  const parts = transfers.get(key) || new Array(total);
  transfers.set(key, parts);
  parts[index] = chunk;
  if (index < total - 1) {
    // An abandoned transfer must not hold on to its memory.
    if (index === 0) setTimeout(() => transfers.delete(key), 120000);
    return { success: true };
  }
  transfers.delete(key);
  if (parts.includes(undefined)) throw new Error("Incomplete transfer");
  return storeCapture(parts.join(""), meta, sender);
}

/** Old captures move to Trash, old trash goes: at start, after each capture. */
let retentionTimer = 0;
function scheduleRetention(delay = 1500) {
  clearTimeout(retentionTimer);
  retentionTimer = setTimeout(async () => {
    try {
      await applyRetention(await getSettings());
    } catch (err) {
      console.debug("SwiftSelect: retention skipped", err);
    }
  }, delay);
}

// ─── Messages ────────────────────────────────────────────────────────
// One entry per message. What a handler returns is the reply; what it
// throws becomes { success: false, error }.

const HANDLERS = {
  // Captures
  "capture-visible-tab": async (m, sender) => ({ success: true, dataUrl: await captureTab(sender.tab) }),

  "run-capture": async ({ mode, tabId }, sender) => {
    if (!MODES.includes(mode)) return { success: false, error: "Unknown capture mode" };
    const tab = await findCaptureTarget(sender, tabId);
    if (!tab) return { success: false, error: "no-target" };
    // Reply first: the popup closes on it, which gives the page its focus
    // back, and the clipboard needs that. Then let the tab paint.
    (async () => {
      if (!tab.active) await chrome.tabs.update(tab.id, { active: true }).catch(quiet);
      await sleep(180);
      start(tab, mode);
    })();
    return { success: true, tabId: tab.id };
  },

  "start-fullpage-capture": async ({ mode, frameInterval, format, quality }, sender) => {
    const tabId = sender.tab.id;
    let streamId;
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    } catch (err) {
      return { success: false, reason: "no-stream", error: err?.message };
    }
    return withOffscreen(() =>
      chrome.runtime.sendMessage({ type: "offscreen-capture", streamId, tabId, mode, frameInterval, format, quality }),
    );
  },

  // The offscreen document cannot message a tab itself.
  "offscreen-to-page": ({ tabId, action, data }) => chrome.tabs.sendMessage(tabId, { type: "ss-stream", action, data }, { frameId: 0 }),

  "write-image-to-clipboard": ({ dataUrl }) =>
    withOffscreen(() => chrome.runtime.sendMessage({ type: "offscreen-clipboard", dataUrl })),

  "update-badge": ({ text = "", color }, sender) => {
    const tabId = sender.tab?.id;
    chrome.action.setBadgeText({ tabId, text }).catch(quiet);
    if (!text) return;
    chrome.action.setBadgeTextColor({ tabId, color: "#FFFFFF" }).catch(quiet);
    if (color) chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(quiet);
  },

  // Files
  "register-download-name": ({ url, filename }) => ({ success: true, filename: wantName(url, filename) }),
  "download-file": async ({ url, filename }) => {
    const name = wantName(url, filename);
    const downloadId = await chrome.downloads.download({ url, filename: name, conflictAction: "uniquify", saveAs: false });
    return { success: true, downloadId, filename: name };
  },

  // Gallery
  "gallery-save": ({ dataUrl, meta }, sender) => storeCapture(dataUrl, meta, sender),
  "gallery-save-chunk": storeSlice,
  "gallery-peek": ({ limit }) => peekList(limit),
  "gallery-peek-chunk": ({ id, index }) => peekChunk(id, index),
  "record-issue": async ({ issue = {} }, sender) => {
    await recordIssue({ ...issue, source: issue.source || sender?.tab?.url || "" });
  },

  // Pages
  "open-gallery": ({ id }) => openGallery(Number(id) > 0 ? `#capture/${Number(id)}` : "#all"),
  "open-settings": ({ hash }) => openGallery(hash ? `#settings/${hash.replace(/^#/, "")}` : "#settings"),
  "open-convert": ({ ids }) => openGallery(withIds("convert", ids)),
  "open-annotate": ({ ids, id }) => openGallery(withIds("annotate", ids || id)),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = HANDLERS[message?.type];
  if (!handler) return false;
  (async () => {
    try {
      sendResponse((await handler(message, sender)) ?? { success: true });
    } catch (err) {
      console.debug(`SwiftSelect: ${message.type}:`, err?.message || err);
      sendResponse({ success: false, error: err?.message || String(err) });
    }
  })();
  return true;
});

// ─── Right-click menu ────────────────────────────────────────────────
// Chrome keeps menus between runs of this worker, so they are built when the
// extension is installed or Chrome starts, not every time the worker wakes.

const EVERYWHERE = ["action", "page"];

async function buildMenus() {
  const [settings, commands] = await Promise.all([getSettings(), chrome.commands.getAll()]);
  await chrome.contextMenus.removeAll();
  const add = (item) => chrome.contextMenus.create({ contexts: EVERYWHERE, ...item }, () => void chrome.runtime.lastError);

  for (const { mode, command, menu, pageOnly } of ACTIONS) {
    // The shortcut as it is set now: people change them in Chrome.
    const keys = commands.find((c) => c.name === command)?.shortcut;
    add({ id: `run:${mode}`, title: keys ? `${menu} (${keys})` : menu, contexts: pageOnly ? ["page"] : EVERYWHERE });
  }
  add({ id: "sep-1", type: "separator" });
  for (const { key, title, options } of MENU_CHOICES) {
    add({ id: `set:${key}`, title });
    for (const [value, label] of options) {
      add({ id: `set:${key}:${value}`, parentId: `set:${key}`, title: label, type: "radio", checked: settings[key] === value });
    }
  }
  add({ id: "sep-2", type: "separator" });
  add({ id: "open:#all", title: "Open Gallery" });
  add({ id: "open:#settings/shortcuts", title: "Keyboard Shortcuts" });
  add({ id: "open:#settings", title: "Settings" });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const [kind, name, value] = String(info.menuItemId).split(":");
  if (kind === "run") start(tab || (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0], name);
  else if (kind === "set") chrome.storage.local.set({ [name]: value });
  else if (kind === "open") openGallery(name);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const { key, options } of MENU_CHOICES) {
    if (!changes[key]) continue;
    const now = normalizeSettings({ [key]: changes[key].newValue })[key];
    for (const [value] of options) chrome.contextMenus.update(`set:${key}:${value}`, { checked: value === now }).catch(quiet);
  }
  if (changes.actionClick) dressAllIcons();
  if (changes.retentionDays || changes.trashDays) scheduleRetention(300);
});

// ─── Install, update, start ──────────────────────────────────────────

/** Bring settings stored by older versions up to date, once. */
async function migrateSettings() {
  const data = await chrome.storage.local.get(["userTheme", "settingsSchema", "retentionDays"]);
  const schema = data.settingsSchema || 1;
  if (schema >= 7) return;
  const patch = { settingsSchema: 7 };
  // 2.1: one-click region capture is the default toolbar behaviour, and
  // single-key shortcuts are opt-in.
  if (schema < 3) Object.assign(patch, { actionClick: "region", toolbarShortcuts: false, editorShortcuts: false });
  // System became the default again in 2.4. A "light" stored before that is
  // almost always the older default, not a choice.
  const theme = normalizeTheme(data.userTheme);
  patch.userTheme = schema < 6 && theme === "light" ? "system" : theme;
  // 2.2: captures older than three months move to Trash by default.
  if (!Number(data.retentionDays) && schema < 6) patch.retentionDays = 90;
  await chrome.storage.local.set(patch);
}

async function settleIn() {
  await migrateSettings().catch(quiet);
  dressAllIcons();
  buildMenus();
  scheduleRetention();
}

chrome.runtime.onInstalled.addListener(settleIn);
chrome.runtime.onStartup.addListener(settleIn);
