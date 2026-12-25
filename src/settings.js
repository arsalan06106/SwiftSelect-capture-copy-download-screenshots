/**
 * SwiftSelect settings model.
 *
 * One schema, shared by the service worker, the extension pages and the
 * content bundle. Everything lives in chrome.storage.local so a change made
 * anywhere reaches every context through storage.onChanged.
 */

import { SHAPES, parseSize } from "./area.js";
import { DEFAULT_BAR, normalizeBar } from "./barKeys.js";

export const DEFAULTS = Object.freeze({
  userTheme: "system", // system | light | dark
  outputFormat: "jpg", // png | jpg | webp
  outputQuality: 0.92, // 0.5 – 1.0, ignored for png
  outputDestination: "both", // both | clipboard | download | none
  saveToGallery: true,
  keepText: true, // the words in a capture are kept with it, for search and PDF
  autoSaveConvertedToGallery: false, // auto-save finished Batch Converter files into Gallery
  captureDelay: 0, // seconds: 0 | 3 | 5
  captureSpeed: "optimal", // full-page pacing: fast | optimal | lazy (see CAPTURE_PACE)
  filenameTemplate: "{title} - {type} - {date}-{time}",
  actionClick: "region", // region | menu
  toolbarShortcuts: false, // single-key shortcuts while the capture toolbar is open
  editorShortcuts: false, // tool keys and Ctrl+C/S/G/D in the annotation editor (undo/redo always work)
  retentionDays: 90, // gallery auto-delete: 0 = keep forever, else 7 | 30 | 90
  trashDays: 30, // how long deleted captures stay recoverable: 7 | 30
  recordSound: true, // the tab's sound goes into a recording
  recordVoice: false, // the microphone goes into it too; only once Chrome was told so (microphone.html)
  recordWay: "tab", // what was recorded last: "tab", "area" or "screen"
  recordKeys: false, // a film of the screen keeps its keys on the page
  recordClicks: true, // a ring shows in it where the pointer goes down
  uiColour: "dynamic", // dynamic | calm | plain (see COLOURS)
  magnifier: "off", // the lens beside the pointer, with the colour under it: on | off
  clipShelf: false, // the clipboard waits at the edge of every page
  clipClosed: false, // the person closed it: on no page until it is asked for
  clipAll: false, // it also remembers what is copied on pages (asked for, never assumed)
  adjustFirst: false, // letting go leaves handles; Enter captures
  areaShape: "free", // what a drag is held to: free | 1:1 | 4:3 | 16:9 | exact (see area.js)
  areaSize: "1280x720", // for exact, in the file's pixels
  barKeys: DEFAULT_BAR, // the capture toolbar's keys, in their order (see barKeys.js)
});

/**
 * Colour is one choice; the extension works out the rest.
 *   dynamic  a different palette each time a page or the toolbar opens
 *   calm     one soft palette everywhere
 *   plain    no colour, plain glass
 */
export const COLOURS = ["dynamic", "calm", "plain"];

/**
 * How a full-page capture paces itself, per part of the page.
 *   settle   ms the page gets to repaint after each scroll before the shot
 *   gap      the least time between two shots (Chrome allows two a second;
 *            staying under that keeps the pace even instead of stalling)
 *   stream   ms per part when a very long page is read from the tab's video
 *            stream, which has no per-second limit; 0 = never. Video dulls
 *            strong colours a little, so only Fast makes that trade
 *   preload  scroll the whole page once first so lazy images start loading
 *   images   wait (up to this many ms) for images in view to finish
 */
export const CAPTURE_SPEEDS = ["fast", "optimal", "lazy"];
export const CAPTURE_PACE = Object.freeze({
  fast: { settle: 90, gap: 520, stream: 90, preload: false, images: 0 },
  optimal: { settle: 260, gap: 620, stream: 0, preload: false, images: 900 },
  lazy: { settle: 520, gap: 760, stream: 0, preload: true, images: 2400 },
});

export const RETENTION_CHOICES = [0, 7, 30, 90];
export const TRASH_CHOICES = [7, 30];

export const SETTING_KEYS = Object.freeze(Object.keys(DEFAULTS));

const FORMATS = {
  png: { ext: "png", mime: "image/png" },
  jpg: { ext: "jpg", mime: "image/jpeg" },
  webp: { ext: "webp", mime: "image/webp" },
};

/** Anything unknown, older names included, means System. */
export function normalizeTheme(value) {
  return value === "light" || value === "dark" ? value : "system";
}

export function normalizeSettings(raw = {}) {
  const format = FORMATS[raw.outputFormat] ? raw.outputFormat : DEFAULTS.outputFormat;
  const q = Number(raw.outputQuality);
  const quality = Number.isFinite(q) ? Math.min(1, Math.max(0.5, q)) : DEFAULTS.outputQuality;
  const destination = ["both", "clipboard", "download", "none"].includes(raw.outputDestination)
    ? raw.outputDestination
    : DEFAULTS.outputDestination;
  const delay = [0, 3, 5].includes(Number(raw.captureDelay)) ? Number(raw.captureDelay) : 0;
  const template =
    typeof raw.filenameTemplate === "string" && raw.filenameTemplate.trim()
      ? raw.filenameTemplate.trim()
      : DEFAULTS.filenameTemplate;

  return {
    userTheme: normalizeTheme(raw.userTheme),
    outputFormat: format,
    outputQuality: quality,
    outputDestination: destination,
    saveToGallery: raw.saveToGallery !== false,
    keepText: raw.keepText !== false,
    autoSaveConvertedToGallery: raw.autoSaveConvertedToGallery === true,
    captureDelay: delay,
    captureSpeed: CAPTURE_SPEEDS.includes(raw.captureSpeed) ? raw.captureSpeed : DEFAULTS.captureSpeed,
    filenameTemplate: template,
    actionClick: raw.actionClick === "menu" ? "menu" : "region",
    toolbarShortcuts: raw.toolbarShortcuts === true,
    editorShortcuts: raw.editorShortcuts === true,
    magnifier: raw.magnifier === "on" ? "on" : "off",
    clipShelf: raw.clipShelf === true,
    clipClosed: raw.clipClosed === true,
    clipAll: raw.clipShelf === true && raw.clipAll === true,
    adjustFirst: raw.adjustFirst === true,
    recordSound: raw.recordSound !== false,
    recordVoice: raw.recordVoice === true,
    recordClicks: raw.recordClicks !== false,
    recordWay: ["area", "screen"].includes(raw.recordWay) ? raw.recordWay : "tab",
    recordKeys: raw.recordKeys === true,
    areaShape: SHAPES.some((s) => s.id === raw.areaShape) ? raw.areaShape : DEFAULTS.areaShape,
    areaSize: parseSize(raw.areaSize) ? raw.areaSize : DEFAULTS.areaSize,
    barKeys: normalizeBar(raw.barKeys),
    retentionDays: RETENTION_CHOICES.includes(Number(raw.retentionDays)) ? Number(raw.retentionDays) : 90,
    trashDays: TRASH_CHOICES.includes(Number(raw.trashDays)) ? Number(raw.trashDays) : 30,
    uiColour: COLOURS.includes(raw.uiColour) ? raw.uiColour : DEFAULTS.uiColour,
  };
}

export function getSettings() {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(SETTING_KEYS, (data) => {
        if (chrome.runtime.lastError) return resolve(normalizeSettings());
        resolve(normalizeSettings(data || {}));
      });
    } catch {
      resolve(normalizeSettings());
    }
  });
}

export function setSettings(patch) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.set(patch, () => resolve(!chrome.runtime.lastError));
    } catch {
      resolve(false);
    }
  });
}

export function formatInfo(format) {
  return FORMATS[format] || FORMATS.jpg;
}

export function wantsCopy(destination) {
  return destination === "both" || destination === "clipboard";
}

export function wantsDownload(destination) {
  return destination === "both" || destination === "download";
}

export function destinationFromToggles(copy, download) {
  if (copy && download) return "both";
  if (copy) return "clipboard";
  if (download) return "download";
  return "none";
}

const ILLEGAL = /[<>:"\/\\|?*\x00-\x1F]/g;

function clean(value, max = 100) {
  let s = String(value || "").replace(ILLEGAL, " ").replace(/\s+/g, " ").trim();
  if (s.length > max) s = s.substring(0, max).trim();
  return s;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/**
 * Expand a filename template. Tags: {date} {time} {title} {url} {type}.
 * Empty tags collapse cleanly, so "{title} - {type}" on an untitled page
 * becomes "fullpage" and not " - fullpage".
 */
export function buildFilename(template, { title = "", url = "", type = "screenshot", ext = "jpg", date = new Date() } = {}) {
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}

  const tags = {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`,
    title: clean(title),
    url: clean(host, 60),
    type: clean(type, 30),
  };

  let name = String(template || DEFAULTS.filenameTemplate).replace(
    /\{(date|time|title|url|type)\}/gi,
    (_, tag) => tags[tag.toLowerCase()],
  );

  name = name
    .replace(ILLEGAL, " ")
    .replace(/\s+/g, " ")
    .replace(/(\s[-_]\s)(?:[-_]\s)+/g, "$1")
    .replace(/_{2,}/g, "_")
    .replace(/-{2,}/g, "-")
    .replace(/^[\s\-_.]+|[\s\-_.]+$/g, "")
    .trim();

  if (!name) name = `${tags.type || "screenshot"} ${tags.date} ${tags.time}`;
  if (name.length > 180) name = name.substring(0, 180).trim();

  return `${name}.${String(ext || "jpg").replace(/^\./, "")}`;
}
