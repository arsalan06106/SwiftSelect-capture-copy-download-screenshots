/**
 * SwiftSelect service worker.
 *
 * Owns what a page cannot do for itself: snapshots of the tab, the offscreen
 * document, native downloads, the gallery database, and the toolbar icon
 * with its menus. Chrome stops it whenever it is idle, so nothing here is
 * relied on to outlive an event; what must last is in chrome.storage or
 * IndexedDB.
 */
import { answerForFiles } from "./src/fileEntry.js";
import { addCapture, addText, applyRetention, deleteCaptures, getCapture, getTextData, trashCaptures, updateText } from "./src/storage.js";
import { buildFilename, getSettings, normalizeTheme, normalizeSettings, wantsDownload } from "./src/settings.js";
import { peekList, peekChunk, peekMarks } from "./src/peekData.js";
import { REMEMBERS } from "./src/edition.js";
import { recordIssue } from "./src/issues.js";
import { chooseInMenu, imagePng, lendAddress, PLACE_MENU, saveWith, SMART_HANDLERS, syncSmart } from "./src/smart/worker.js";
import { fetching, videoHandlers } from "./src/video/worker.js";
import { MOMENT_HANDLERS, openMoment } from "./src/moment/worker.js";
import { watchVideos } from "./src/video/watch.js";
import { rememberIcon } from "./src/siteIcons.js";
import { changesPins, dropOldPins, forgetPin, PIN_HANDLERS, syncPins } from "./src/pins.js";
import { whyClosed } from "./src/usableTabs.js";
import { sanitizeDownloadFilename } from "./src/downloadFile.js";
import { isRestrictedUrl } from "./src/shared.js";
import { anyParts } from "./src/record/parts.js";
import { shortClock } from "./src/record/video.js";
import { isSecret } from "./src/clips/rules.js";
import { renewThumbs, tidyClips } from "./src/clips/store.js";
import { CLIP_HANDLERS, syncShelf, takeCopied, takeOutside, takePicture, takeWaiting, whatWaits } from "./src/clips/worker.js";
import { endWork, showWork } from "./src/workIcon.js";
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
// A click starts a selection, or opens the quick menu or the side panel if that
// was chosen in Settings. Pages Chrome protects get the menu, which explains
// why; the side panel opens there too.
// While a tab is recorded, every click opens the recording's controls: they
// are part of Chrome's own window, so they are never in the recording.

async function canReadFile(url) {
  if (!url.startsWith("file:")) return true;
  return chrome.extension.isAllowedFileSchemeAccess();
}

async function dressIcon(tab) {
  if (!tab?.id) return;
  const tabId = tab.id;
  const url = tab.url || "";
  const { recording } = await chrome.storage.session.get("recording");
  if (recording) {
    chrome.action.setPopup({ tabId, popup: `${POPUP}?view=recording` }).catch(quiet);
    chrome.action.setTitle({ tabId, title: "SwiftSelect is recording: click to pause or stop" }).catch(quiet);
    chrome.action.setBadgeText({ tabId, text: null }).catch(quiet); // the time, the same on every tab
    return;
  }
  const { actionClick, hideLive, hideOff } = await getSettings();
  let popup = actionClick === "menu" ? POPUP : "";
  let title = "SwiftSelect: click to capture";
  let text = "";
  if (actionClick === "side") title = "SwiftSelect: click for the side panel"; // it is beside any page, a protected one too
  else if (isRestrictedUrl(url)) {
    popup = `${POPUP}?view=restricted`;
    title = "SwiftSelect: Chrome protects this page";
  } else if (!(await canReadFile(url))) {
    popup = `${POPUP}?view=file-access`;
    title = "SwiftSelect: allow access to file URLs to capture this page";
    text = "FILE";
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#FBBC04" }).catch(quiet);
  }
  if (!text && !isRestrictedUrl(url) && hideLive && !hideOff.includes(URL.parse(url)?.hostname.replace(/^www\./, ""))) {
    text = "HIDE"; // seen at a glance before a screen is shared
    title += "\nPrivate details are hidden";
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#5B5CF0" }).catch(quiet);
  }
  chrome.action.setPopup({ tabId, popup }).catch(quiet);
  chrome.action.setTitle({ tabId, title }).catch(quiet);
  chrome.action.setBadgeText({ tabId, text }).catch(quiet);
}

async function dressAllIcons() {
  const { actionClick } = await getSettings();
  // Chrome opens it by itself then: it wants the press, and that is over once a setting has been read.
  // While something is recorded the icon is for its controls.
  const { recording } = await chrome.storage.session.get("recording");
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: actionClick === "side" && !recording }).catch(quiet);
  await chrome.action.setPopup({ popup: actionClick === "menu" ? POPUP : "" }).catch(quiet);
  for (const tab of await chrome.tabs.query({})) dressIcon(tab);
}

// A tab the toolbar is pinned in, or no longer.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changesPins(changes)) syncPins().catch(quiet);
});
chrome.tabs.onRemoved.addListener((tabId) => forgetPin(tabId, "").catch(quiet));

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
  filmOn(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  // Titles and favicons also land here; only a new page matters.
  if (change.url || change.status === "loading") dressIcon(tab);
  if (change.status === "loading") endWork(tabId);
  if (change.url || change.status) forgetPin(tabId, tab.url).catch(quiet);
  if (change.status === "complete") {
    filmOn(tabId);
    drawOn(tab);
  }
  if (tab.active && change.status === "complete") rememberTab(tab);
});

/** The brushes stay with a tab from page to page until they are put away. */
async function drawOn(tab) {
  const { drawTabs = [] } = await chrome.storage.session.get("drawTabs");
  if (!drawTabs.includes(tab.id) || isRestrictedUrl(tab.url || "")) return;
  try {
    const here = await chrome.tabs.sendMessage(tab.id, { type: "ss-ping" }, { frameId: 0 }).catch(() => null);
    if (!here?.pong) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["contentScript.js"] });
    await chrome.tabs.sendMessage(tab.id, { type: "ss-draw" }, { frameId: 0 });
  } catch (err) {
    console.debug("SwiftSelect: no brushes on this page", err);
  }
}

// ─── Starting a capture on a page ────────────────────────────────────

/**
 * Tell the page's content script to capture, injecting it first when it is
 * not there. It stays on the page afterwards, so the next capture starts at
 * once.
 */
async function start(tab, mode) {
  if (!tab?.id || !MODES.includes(mode)) return;
  // The same key, or menu item, stops it: also from another tab.
  if (mode === "record") {
    const { state } = await recorderState();
    if (state === "choosing") return; // Chrome's picker is open
    if (state !== "idle") return stopRecording();
  }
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
    // No answer: the page was left in the middle of it.
    await ask({ type: "ss-run", mode }).catch(quiet);
  } catch (err) {
    console.warn("SwiftSelect: this page cannot be captured:", err?.message || err);
    // A page that has not loaded, or is closed to extensions, is no error: the
    // popup says so, and offers the pages that can be captured.
    if (whyClosed(err) === "other") recordIssue({ title: "SwiftSelect could not start on a page", detail: String(err?.message || err), source: url }).catch(quiet);
    // An error page, a reader, a page the organisation keeps closed: say it
    // here as well. The next page that loads gets its icon dressed anew.
    await chrome.action.setPopup({ tabId: tab.id, popup: `${POPUP}?view=refused` }).catch(quiet);
    await chrome.action.openPopup({ windowId: tab.windowId }).catch(quiet);
  }
}

/** The popup, opened on its explanation of why this page is off limits. */
async function showNotice(tab) {
  await dressIcon(tab);
  const own = (await getSettings()).actionClick === "side"; // then the icon has no popup of its own here
  try {
    if (own) await chrome.action.setPopup({ tabId: tab.id, popup: `${POPUP}?view=${isRestrictedUrl(tab.url || "") ? "restricted" : "file-access"}` });
    await chrome.action.openPopup({ windowId: tab.windowId });
  } catch {
    openGallery("#settings");
  }
  if (own) setTimeout(() => dressIcon(tab), 1000);
}

/** The page's own script of SwiftSelect, if it is not there yet. */
async function bring(tab) {
  const here = await chrome.tabs.sendMessage(tab.id, { type: "ss-ping" }, { frameId: 0 }).catch(() => null);
  if (!here?.pong) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["contentScript.js"] });
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "pause-recording") return pauseOrGoOn();
  // Chrome opens it only right after the press: before anything is waited for.
  if (command === "open-side-panel" || command === "find-images") {
    chrome.sidePanel.open({ windowId: tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT }).catch(quiet);
    if (command === "find-images") chrome.storage.session.set({ sideView: "media:image" });
    return;
  }
  if (command === "hide-private") return chrome.storage.local.set({ hideLive: !(await getSettings()).hideLive });
  const target = tab?.id ? tab : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (command === "clip-moment") return openMoment(target).catch(quiet);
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
    // Chrome counts it as there before it can answer.
    if (offscreenOpening || !(await chrome.offscreen.hasDocument())) {
      offscreenOpening ||= chrome.offscreen
        .createDocument({
          url: "offscreen.html",
          reasons: ["USER_MEDIA", "DISPLAY_MEDIA", "CLIPBOARD", "BLOBS"],
          justification: "Reads the tab's own picture for very long full-page captures and recordings, records the screen or window the person chooses, with their voice and camera if they turn those on, reads and writes the clipboard, and puts the pieces of a video the person saves together into one file.",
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
    offscreenTimer = setTimeout(async () => {
      const { state, looking } = await recorderState();
      if (!offscreenUsers && state === "idle" && !looking && !(await fetching())) chrome.offscreen.closeDocument().catch(quiet);
    }, 20000);
  }
}

const readClipboard = (how) => withOffscreen(() => chrome.runtime.sendMessage({ ...how, type: "offscreen-paste" }));

// ─── Recording ───────────────────────────────────────────────────────
// The offscreen document records (src/record/recorder.js) and says every
// second how it is going, which also keeps this worker awake.

const askRecorder = (does, more) => chrome.runtime.sendMessage({ ...more, type: "offscreen-record", does });

async function recorderState() {
  const idle = { state: "idle" };
  if (!(await chrome.offscreen.hasDocument())) return idle;
  return (await askRecorder("state").catch(quiet)) || idle;
}

const stopRecording = () => askRecorder("stop").catch(quiet);

/** What the page has to know of its recording: see src/capture/film.js. */
const tellPage = (tabId, message) => chrome.tabs.sendMessage(tabId, { type: "ss-filming", ...message }, { frameId: 0 });

/** Its keys, the person and the clicks go on with it, on whatever page is there now. */
async function filmOnTab(tab, { state, seconds, page, wide }) {
  if (isRestrictedUrl(tab.url || "")) return;
  const here = await chrome.tabs.sendMessage(tab.id, { type: "ss-ping" }, { frameId: 0 }).catch(() => null);
  if (!here?.pong) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["contentScript.js"] });
  await tellPage(tab.id, { state, seconds, ...page, wide });
}

/** Every page that has to know; once it is over, also those left behind. */
async function tellTabs(now) {
  const going = ["recording", "paused"].includes(now.state);
  const tabs = await chrome.tabs.query(going ? { active: true } : {});
  await Promise.all(tabs.map((tab) => (going ? filmOnTab(tab, { ...now, wide: true }) : tellPage(tab.id, { state: now.state })).catch(quiet)));
}

async function pauseOrGoOn() {
  const { state } = await recorderState();
  if (state === "paused") await askRecorder("resume");
  else if (state === "recording") await askRecorder("pause");
}

/** Chrome's own picker, then the film. `tabId`: the page it was started from. */
async function recordScreen(tabId, { sound, voice, camera, face, smooth, seconds, clicks }) {
  const done = await withOffscreen(() => askRecorder("screen", { tabId, sound, voice, camera, face, smooth, seconds, page: { clicks } }));
  if (!done.success && !["called-off", "busy"].includes(done.reason)) {
    recordIssue({ kind: "warn", title: "The screen could not be recorded", detail: done.error || "", source: "" }).catch(quiet);
  }
  return done;
}

/** The recorded tab shows another page, or another tab is in front of a recorded screen. */
async function filmOn(tabId) {
  const { recording } = await chrome.storage.session.get("recording");
  if (!recording || (!recording.wide && recording.tabId !== tabId)) return;
  const [tab, now] = await Promise.all([chrome.tabs.get(tabId).catch(() => null), recorderState()]);
  if (!tab || (recording.wide && !tab.active) || !["recording", "paused"].includes(now.state)) return;
  await filmOnTab(tab, now).catch(quiet);
}

/** Show on the icon, and on its page, what the recorder is doing. */
async function showRecording({ state, tabId, seconds, page, wide, left, anew, face, part }) {
  // "starting" is over in a moment. A page that heard of it would clear itself, and you with it.
  if (state === "choosing" || state === "starting") return;
  // Only while it counts down: later it would be in the film.
  if (state === "ready" && face === "lost" && tabId) tellPage(tabId, { faceless: true }).catch(quiet);
  const { recording } = await chrome.storage.session.get("recording");
  if (wide || recording?.wide) {
    if ((recording && recording.state !== state && state !== "ready") || anew) tellTabs({ state, seconds, page });
  } else if (tabId && (recording?.state !== state || anew)) tellPage(tabId, { state, seconds, ...page }).catch(quiet);
  if (state === "idle") {
    if (!recording) return;
    await chrome.storage.session.remove("recording");
    await chrome.action.setBadgeText({ text: "" }).catch(quiet);
    return dressAllIcons();
  }
  chrome.action.setBadgeText({ text: { ready: String(left || ""), paused: "II", saving: part ? `${Math.min(99, Math.round(part * 100))}%` : "…" }[state] || shortClock(seconds) }).catch(quiet);
  if (recording?.state === state) return;
  await chrome.storage.session.set({ recording: { state, tabId, page, wide: !!wide } });
  chrome.action.setBadgeTextColor({ color: "#FFFFFF" }).catch(quiet);
  chrome.action.setBadgeBackgroundColor({ color: ["recording", "ready"].includes(state) ? "#E5484D" : "#6E7480" }).catch(quiet);
  if (!recording) dressAllIcons();
}

/** What we hold as a file, into Downloads. Resolves once Chrome has all of it. */
async function saveFile(url, filename, { whole = false } = {}) {
  const name = wantName(url, filename, { whole });
  const downloadId = await chrome.downloads.download({ url, filename: name, conflictAction: "uniquify", saveAs: false });
  const ended = await new Promise((done) => {
    const look = async () => {
      const [item] = await chrome.downloads.search({ id: downloadId });
      if (item && item.state === "in_progress") return;
      chrome.downloads.onChanged.removeListener(look);
      done(item?.state);
    };
    chrome.downloads.onChanged.addListener(look);
    look();
  });
  return { success: ended === "complete", filename: name, id: downloadId };
}

/** Begins to download a file from its site: its number, or 0 when nothing comes. */
async function startFile(url, filename) {
  const id = await chrome.downloads.download({ url, filename: wantName(url, filename, { whole: true }), conflictAction: "uniquify", saveAs: false }).catch(() => 0);
  for (let i = 0; id && i < 40; i++) {
    const [item] = await chrome.downloads.search({ id });
    // Some sites answer with a page that says no: that is not the file, whatever it is called.
    const isPage = /^(?:text\/|application\/json)/.test(item?.mime || "");
    if (!isPage && (item?.state === "complete" || item?.bytesReceived > 0)) return id;
    if (isPage) {
      await chrome.downloads.cancel(id).catch(quiet);
      if (item.state === "complete") await chrome.downloads.removeFile(id).catch(quiet);
    }
    if (!item || isPage || item.state === "interrupted") {
      chrome.downloads.erase({ id }).catch(quiet);
      return 0;
    }
    await sleep(150);
  }
  return id;
}

/** A recording as a file in Downloads. Resolves once it is there. */
async function saveRecording(id) {
  const record = await getCapture(id);
  if (!record) throw new Error("The recording is gone");
  const { filenameTemplate } = await getSettings();
  const filename = buildFilename(filenameTemplate, { title: record.title, url: record.url, type: record.type, ext: record.format, date: new Date(record.createdAt) });
  return withOffscreen(async () => {
    const { url } = await askRecorder("link", { id });
    const { filename: name, success } = await saveFile(url, filename);
    await askRecorder("unlink").catch(quiet);
    if (!success) throw new Error("The download did not finish");
    return { success: true, filename: name };
  });
}

/**
 * Say on the page that it is saved; where that page is gone, on the one in
 * front. After a film of the screen, on the one in front to begin with.
 */
async function sayRecorded(tabId, message, wide = false) {
  const [front] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  for (const id of new Set(wide ? [front?.id, tabId] : [tabId, front?.id])) {
    const tab = await chrome.tabs.get(id).catch(() => null);
    if (!tab || isRestrictedUrl(tab.url || "")) continue;
    try {
      const here = await chrome.tabs.sendMessage(id, { type: "ss-ping" }, { frameId: 0 }).catch(() => null);
      if (!here?.pong) await chrome.scripting.executeScript({ target: { tabId: id }, files: ["contentScript.js"] });
      await chrome.tabs.sendMessage(id, { type: "ss-recorded", ...message }, { frameId: 0 });
      if (tab.active || wide) return;
    } catch {}
  }
}

/** Making its sound anew takes a second for every minute of it: of a long one, the page says how far it is. */
let finishing = null;
const sayFinishing = ({ tabId, part, wide }) => (finishing ||= sayRecorded(tabId, { part }, wide).finally(() => (finishing = null)));

async function recordingSaved({ tabId, saved, why, faceless, wide }) {
  const { saveToGallery, outputDestination } = await getSettings();
  await finishing; // or it would say so once more after this
  if (!saved.success) {
    recordIssue({ kind: "error", title: "A recording could not be saved", detail: saved.error || "", source: "" }).catch(quiet);
    return sayRecorded(tabId, { failed: true }, wide);
  }
  // A recording cannot be copied, so "Copy Only" keeps it in the Gallery.
  const file = !saveToGallery || wantsDownload(outputDestination);
  sayRecorded(tabId, { ...saved, file, kept: saveToGallery, why, faceless }, wide);
  scheduleRetention(4000);
  if (!file) return;
  try {
    await saveRecording(saved.id);
    if (!saveToGallery) await deleteCaptures([saved.id]);
  } catch (err) {
    // It stays in the Gallery, whatever the setting: nothing is lost.
    recordIssue({ kind: "warn", title: "A recording could not be saved to Downloads", detail: "It is in the Gallery.", source: "" }).catch(quiet);
    console.warn("SwiftSelect: recording not downloaded:", err?.message || err);
  }
}

/**
 * Voice or Camera was turned on. The recorder has no window Chrome could ask
 * in, so a small one of ours does it, once; it is off until then.
 */
async function allow(name, setting) {
  const { state } = await navigator.permissions.query({ name });
  if (state === "granted") return;
  await chrome.storage.local.set({ [setting]: false });
  const url = chrome.runtime.getURL(`microphone.html${name === "camera" ? "?for=camera" : ""}`);
  const [open] = await chrome.tabs.query({ url });
  if (open) return chrome.windows.update(open.windowId, { focused: true });
  await chrome.windows.create({ url, type: "popup", width: 460, height: 480 });
}

/** A recording that Chrome or the computer cut short: finish it. */
async function recoverRecording() {
  const now = await recorderState();
  await showRecording(now);
  if (now.state !== "idle" || !(await anyParts())) return { success: false };
  return withOffscreen(() => askRecorder("recover"));
}

// ─── Downloads ───────────────────────────────────────────────────────
// Chrome names a blob download "download" unless told otherwise at the last
// moment, so the names we want are kept until it asks.

const wantedNames = new Map(); // url -> { filename, until }
/** Chrome tells only the beginning of a long data URL. */
const keyOf = (url = "") => (url.startsWith("data:") ? url.slice(0, 900) : url);

/** `whole`: the name is ours and may have folders in it. */
function wantName(url, filename, { whole = false } = {}) {
  const now = Date.now();
  for (const [key, v] of wantedNames) if (v.until < now) wantedNames.delete(key);
  const safe = whole ? filename : sanitizeDownloadFilename(filename, "png");
  wantedNames.set(keyOf(url), { filename: safe, until: now + 120000 });
  return safe;
}

watchVideos();
saveWith((url, filename) => chrome.downloads.download({ url, filename: wantName(url, filename, { whole: true }), conflictAction: "uniquify", saveAs: false }));

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId && item.byExtensionId !== chrome.runtime.id) return;
  const url = [item.url, item.finalUrl].map(keyOf).find((u) => wantedNames.has(u));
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
    scale: meta.scale || 0,
    areas: meta.areas || 0,
    text: meta.text || "",
    marks: takeMarks(meta.marks),
  });
  // Chosen again a little differently: the first try goes to the Trash,
  // unless it was starred meanwhile.
  if (Number(meta.replaces) > 0 && !(await getCapture(Number(meta.replaces)))?.favorite) await trashCaptures([meta.replaces]);
  scheduleRetention(4000);
  rememberIcon(sender?.tab);
  return { success: true, id: record.id };
}

/** Pictures under the marks of a capture that is still to come: its id → { name: Blob }. */
const waiting = new Map();

async function keepPicture(dataUrl, { of, name }) {
  const pictures = waiting.get(of) || {};
  pictures[name] = await (await fetch(dataUrl)).blob();
  if (!waiting.has(of)) setTimeout(() => waiting.delete(of), 120000);
  waiting.set(of, pictures);
  return { success: true };
}

/** The marks of a capture with their pictures, or none when one went missing. */
function takeMarks(marks) {
  if (!marks?.doc) return null;
  const pictures = waiting.get(marks.doc.id) || {};
  waiting.delete(marks.doc.id);
  return Object.keys(pictures).length === marks.count ? { doc: marks.doc, pictures } : null;
}

/** Pictures arrive in order, in slices: one when it is small. */
const transfers = new Map();

async function storeSlice(store, { key, index, total, chunk, meta }, sender) {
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
  return store(parts.join(""), meta, sender);
}

/** Old captures move to Trash, old trash goes: at start, after each capture. */
let retentionTimer = 0;
function scheduleRetention(delay = 1500) {
  clearTimeout(retentionTimer);
  retentionTimer = setTimeout(async () => {
    try {
      await applyRetention(await getSettings());
      await tidyClips();
    } catch (err) {
      console.debug("SwiftSelect: retention skipped", err);
    }
  }, delay);
}

// ─── Messages ────────────────────────────────────────────────────────
// One entry per message. What a handler returns is the reply; what it
// throws becomes { success: false, error }.

const HANDLERS = {
  ...PIN_HANDLERS,
  ...MOMENT_HANDLERS,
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
      const window = await chrome.windows.get(tab.windowId).catch(quiet);
      if (window && !window.focused) await chrome.windows.update(tab.windowId, { focused: true }).catch(quiet);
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

  // Recording
  /** May this tab be recorded? Chrome says so only to one who asks for the stream. */
  "record-may": async (_, { tab }) => {
    if ((await recorderState()).state !== "idle") return { success: false, reason: "busy" };
    try {
      await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      return { success: true };
    } catch (err) {
      return { success: false, reason: /invoked/i.test(err?.message) ? "no-access" : "no-stream", error: err?.message };
    }
  },
  "record-open": async ({ title, ...how }, { tab }) => {
    let streamId;
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    } catch (err) {
      // Chrome wants a click on the icon, a shortcut or a menu item first.
      return { success: false, reason: /invoked/i.test(err?.message) ? "no-access" : "no-stream", error: err?.message };
    }
    const { recordFace: face } = await getSettings();
    return withOffscreen(() => askRecorder("open", { ...how, face, streamId, tabId: tab.id, title: title || tab.title, url: tab.url }));
  },
  /** For a film of the screen that has no sound of its own. */
  "record-tab-sound": async ({ tabId }) => {
    try {
      return { success: true, streamId: await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }) };
    } catch (err) {
      return { success: false, error: err?.message };
    }
  },
  /** The screen, a window or a tab. Without a page: from the popup, with what was chosen last. */
  "record-screen": async (m, { tab }) => {
    const { recordFace: face, recordSound, recordVoice, recordCamera, recordClicks, recordCount, recordSmooth } = await getSettings();
    return recordScreen(tab?.id ?? m.tabId ?? 0, "sound" in m ? { ...m, face } : { face, sound: recordSound, voice: recordVoice, camera: recordCamera, clicks: recordClicks, seconds: recordCount, smooth: recordSmooth });
  },
  /** A page wants to show the person to themselves before it begins: the recorder has the camera. */
  "record-look": () => withOffscreen(async () => ({ success: true })),
  "record-looked": () => withOffscreen(async () => ({ success: true })),
  "record-begin": () => withOffscreen(() => askRecorder("begin")),
  "record-cancel": () => askRecorder("cancel"),
  "record-state": async (m) => {
    if (m.part) sayFinishing(m).catch(quiet);
    await showRecording(m);
    if (m.saved) await recordingSaved(m);
  },
  /** For the popup: what is going on, with the icon put right if it was wrong. */
  "recording-now": async () => {
    const now = await recorderState();
    await showRecording(now);
    return { success: true, ...now };
  },
  // A file is being dragged out onto this page: it may ask for the file's entry.
  "file-dragged": async (m, { tab, frameId = 0 }) => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, world: "MAIN", func: answerForFiles });
    return { success: true };
  },
  ...videoHandlers({ withOffscreen, saveFile: (url, name) => saveFile(url, name, { whole: true }), startFile, lendAddress }),
  "save-recording": ({ id }) => saveRecording(id),
  "recover-recording": recoverRecording,

  // The offscreen document cannot message a tab itself.
  "offscreen-to-page": ({ tabId, action, data }) => chrome.tabs.sendMessage(tabId, { type: "ss-stream", action, data }, { frameId: 0 }),

  "write-image-to-clipboard": ({ dataUrl }) =>
    withOffscreen(() => chrome.runtime.sendMessage({ type: "offscreen-clipboard", dataUrl })),

  "write-text-to-clipboard": ({ text, html }) => withOffscreen(() => chrome.runtime.sendMessage({ type: "offscreen-clipboard", text, html })),

  // A long capture: how far along it is, and null when it is over
  "capture-work": ({ working, share = null }, sender) => {
    if (!sender.tab?.id) return;
    if (working) showWork(sender.tab.id, share);
    else endWork(sender.tab.id);
  },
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
  "gallery-save": (message, sender) => storeSlice(storeCapture, message, sender),
  "gallery-marks-picture": (message, sender) => storeSlice(keepPicture, message, sender),
  "gallery-peek": ({ limit }) => peekList(limit),
  "gallery-peek-chunk": ({ id, index, picture }) => peekChunk(id, index, picture),
  "gallery-text": async ({ id }) => ({ success: true, text: await getTextData(id), ...(await peekMarks(id)) }),
  /**
   * Keep a text, or its changes. One that was only copied (`byItself`) is
   * left alone when it holds a password or a key, or comes from an incognito
   * window.
   */
  "text-save": async ({ id = 0, text = "", html = "", title, url, byItself = false }, { tab }) => {
    if (byItself && (tab?.incognito || isSecret(text))) return { success: false };
    if (Number(id) > 0 && (await updateText(id, text, html))) return { success: true, id: Number(id) };
    const made = await addText({ text, html, title: title || tab?.title, url: url || tab?.url });
    scheduleRetention(4000);
    rememberIcon(tab);
    return { success: true, id: made };
  },
  "draw-stays": async ({ on }, { tab }) => {
    if (!tab?.id) return;
    const { drawTabs = [] } = await chrome.storage.session.get("drawTabs");
    await chrome.storage.session.set({ drawTabs: [...drawTabs.filter((id) => id !== tab.id), ...(on ? [tab.id] : [])].slice(-20) });
  },
  "record-issue": async ({ issue = {} }, sender) => {
    await recordIssue({ ...issue, source: issue.source || sender?.tab?.url || "" });
  },

  // The clipboard
  ...SMART_HANDLERS,
  "smart-image-copy": async (m, sender) => {
    const dataUrl = await imagePng(m, sender);
    return dataUrl ? HANDLERS["write-image-to-clipboard"]({ dataUrl }) : { success: false };
  },
  // Chrome opens it only right after a press, so nothing is waited for first.
  "open-side-panel": (message, { tab }) => {
    chrome.sidePanel.open(tab?.id ? { tabId: tab.id } : { windowId: message.windowId }).catch(quiet);
    if (message.view) chrome.storage.session.set({ sideView: message.view });
  },
  ...CLIP_HANDLERS,
  "clips-into": (message, sender) =>
    CLIP_HANDLERS["clips-into"](message, sender, {
      // A draft: the Studio lets go of it once it has it.
      openStudio: async ({ capture, blob, title, scale }) => openGallery(withIds("annotate", capture || (await addCapture({ blob, title, scale, type: "annotate-draft" })))),
    }),
  "clips-add-picture": (message, sender) => storeSlice(takePicture, message, sender),
  "clips-copied": (message, sender) => takeCopied(message, sender, readClipboard),
  "clips-outside": (message, sender) => takeOutside(message, sender, readClipboard),
  "clips-waiting": (message, sender) => whatWaits(message, sender, readClipboard),
  "clips-paste": (message, sender) => takeWaiting(message, sender, readClipboard),

  // Pages
  "open-gallery": ({ id }) => openGallery(Number(id) > 0 ? `#capture/${Number(id)}` : "#all"),
  "open-settings": ({ hash }) => openGallery(hash ? `#settings/${hash.replace(/^#/, "")}` : "#settings"),
  "open-shortcuts": () => openGallery("#settings/shortcuts"),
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

  for (const item of PLACE_MENU) add(item);
  for (const { mode, command, menu, pageOnly } of ACTIONS) {
    // The shortcut as it is set now: people change them in Chrome.
    const keys = commands.find((c) => c.name === command)?.shortcut;
    add({ id: `run:${mode}`, title: keys ? `${menu} (${keys})` : menu, contexts: pageOnly ? ["page"] : EVERYWHERE });
  }
  add({ id: "sep-0", type: "separator" });
  add({ id: "side", title: "Open the Side Panel" });
  add({ id: "flip:hideLive", title: "Hide Private Details", type: "checkbox", checked: settings.hideLive });
  add({ id: "flip:videoSpeed", title: "Video Speed Keys", type: "checkbox", checked: settings.videoSpeed });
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
  if (kind === "side") {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(quiet);
    if (name) chrome.storage.session.set({ sideView: `${name}:${value}` });
    return;
  }
  if (kind === "flip") return chrome.storage.local.set({ [name]: info.checked });
  if (kind === "smart") {
    if (name === "moment") return openMoment(tab, { frame: info.frameId }).catch(quiet);
    if (name === "markdown") await bring(tab);
    return chooseInMenu(name, info, tab, { openGallery, kept: rememberIcon }).catch((err) => {
      console.warn("SwiftSelect: not done from the menu:", err?.message || err);
      recordIssue({ kind: "warn", title: "That could not be read from the page", detail: "The site keeps it to itself. A capture of it works.", raw: String(err?.message || err), source: tab?.url || "" }).catch(quiet);
    });
  }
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
  for (const key of ["hideLive", "videoSpeed"]) if (changes[key]) chrome.contextMenus.update(`flip:${key}`, { checked: !!changes[key].newValue }).catch(quiet);
  if (changes.actionClick || changes.hideLive) dressAllIcons();
  if (changes.recordVoice?.newValue) allow("microphone", "recordVoice").catch(quiet);
  if (changes.recordCamera?.newValue) allow("camera", "recordCamera").catch(quiet);
  if (changes.retentionDays || changes.trashDays || changes.clipMost || changes.clipDays) scheduleRetention(300);
});

// ─── Install, update, start ──────────────────────────────────────────

/** Bring settings stored by older versions up to date, once. */
async function migrateSettings() {
  const data = await chrome.storage.local.get(["userTheme", "settingsSchema", "retentionDays", "clipShelf", "clipAll", "clipAsked"]);
  const schema = data.settingsSchema || 1;
  if (schema >= 10) return;
  const patch = { settingsSchema: 10 };
  // 4.2: the clipboard is on every page for everybody, and remembers copies
  // (in Chrome's store only after a yes).
  // Off stays off only for who switched it off, or said "Not now": both also
  // set clipAsked, 4.1's own "off" for older installs did not.
  if (data.settingsSchema) {
    if (data.clipShelf === undefined || !data.clipAsked) patch.clipShelf = true;
    if (!data.clipAsked) patch.clipAll = REMEMBERS;
    else if (data.clipAll === undefined) patch.clipAll = false;
  }
  if (schema >= 7) return chrome.storage.local.set(patch);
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
  recoverRecording().catch(quiet);
  syncShelf({ now: true }).catch(quiet);
  syncSmart({ now: true }).catch(quiet);
  dropOldPins().catch(quiet);
  renewThumbs().catch(quiet);
  syncPins().catch(quiet);
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  settleIn();
  // A first look, once: a page of our own to try things on.
  if (reason !== chrome.runtime.OnInstalledReason.INSTALL) return;
  chrome.storage.local.set({ since: Date.now(), tourSeen: true });
  chrome.tabs.create({ url: "welcome.html#installed" }).catch(quiet);
});
chrome.runtime.onStartup.addListener(settleIn);
