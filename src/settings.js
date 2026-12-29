/**
 * SwiftSelect settings model.
 *
 * One schema, shared by the service worker, the extension pages and the
 * content bundle. Everything lives in chrome.storage.local so a change made
 * anywhere reaches every context through storage.onChanged.
 */

import { DEFAULT_FACE, normalizeFace } from "./record/blob.js";
import { SHAPES, parseSize } from "./area.js";
import { DEFAULT_BAR, normalizeBar } from "./barKeys.js";
import { SMART, normalizeSmart } from "./smart/settings.js";
import { REMEMBERS } from "./edition.js";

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
  actionClick: "region", // region | menu | side
  toolbarShortcuts: false, // single-key shortcuts while the capture toolbar is open
  editorShortcuts: false, // tool keys and Ctrl+C/S/G/D in the annotation editor (undo/redo always work)
  retentionDays: 90, // gallery auto-delete: 0 = keep forever, else 7 | 30 | 90
  trashDays: 30, // how long deleted captures stay recoverable: 7 | 30
  recordSound: true, // the tab's sound goes into a recording
  recordVoice: false, // the microphone goes into it too; only once Chrome was told so (microphone.html)
  recordCamera: false, // the person is in it, in a small round picture; only once Chrome allowed the camera (microphone.html)
  recordFace: DEFAULT_FACE, // where that is, how large and in what shape (record/blob.js)
  recordDock: { x: 0.5, y: 0 }, // where the keys lie on the page meanwhile, from 0 to 1
  pageInk: { tool: "pen", color: "#FF3333", width: 5, fade: false }, // the same without a recorder (src/capture/drawBar.js)
  recordInk: { tool: "pen", color: "#FF3333", width: 5, fade: true }, // drawing on the page meanwhile; `fade`: it goes away by itself
  recordCount: 3, // seconds counted down before it begins: 0 | 3 | 5
  recordSmooth: false, // 60 pictures a second in place of 30
  recordWay: "tab", // what was recorded last: "tab", "area" or "screen"
  recordClicks: true, // a ring shows in it where the pointer goes down
  uiColour: "dynamic", // dynamic | calm | plain (see COLOURS)
  magnifier: "off", // the lens beside the pointer, with the colour under it: on | off
  clipShelf: true, // the clipboard waits at the edge of every page
  clipClosed: false, // the person closed it: on no page until it is asked for
  clipAll: REMEMBERS, // it also remembers what is copied on pages (older installs: background.js)
  clipOutside: true, // …and what is copied in other programs, once Chrome may read the clipboard
  clipMost: 60, // how many it keeps: 30 | 60 | 120 | 200
  clipDays: 7, // and for how long: 1 | 7 | 30 | 90 days, 0 = until they are cleared
  clipFly: true, // what is copied flies over the page into it; off, it is just there
  adjustFirst: false, // letting go leaves handles; Enter captures
  capturePointer: false, // the mouse pointer is in a picture, where it was on the page (capture/pointer.js)
  areaShape: "free", // what a drag is held to: free | 1:1 | 4:3 | 16:9 | exact (see area.js)
  areaSize: "1280x720", // for exact, in the file's pixels
  barKeys: DEFAULT_BAR, // the capture toolbar's keys, in their order (see barKeys.js)
  ...SMART, // hiding details, video speed, voice messages, GIFs (smart/settings.js)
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

export const COUNT_CHOICES = [0, 3, 5];
export const INK_TOOLS = ["pen", "highlighter", "arrow", "rect", "ellipse", "counter", "text", "spotlight", "blur"];
const within = (v, or) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : or);

export const RETENTION_CHOICES = [0, 7, 30, 90];
export const TRASH_CHOICES = [7, 30];
export const CLIP_MOST_CHOICES = [30, 60, 120, 200];
export const CLIP_DAYS_CHOICES = [1, 7, 30, 90, 0];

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

const inkOf = (raw, tools, fades) => ({
  tool: tools.includes(raw?.tool) ? raw.tool : "pen",
  color: /^#[0-9a-f]{6}$/i.test(raw?.color) ? raw.color : "#FF3333",
  width: [3, 5, 9].includes(raw?.width) ? raw.width : 5,
  fade: typeof raw?.fade === "boolean" ? raw.fade : fades,
});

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
    actionClick: ["menu", "side"].includes(raw.actionClick) ? raw.actionClick : "region",
    toolbarShortcuts: raw.toolbarShortcuts === true,
    editorShortcuts: raw.editorShortcuts === true,
    magnifier: raw.magnifier === "on" ? "on" : "off",
    clipShelf: raw.clipShelf !== false,
    clipClosed: raw.clipClosed === true,
    clipAll: raw.clipShelf !== false && (typeof raw.clipAll === "boolean" ? raw.clipAll : REMEMBERS),
    clipOutside: raw.clipOutside !== false,
    clipMost: CLIP_MOST_CHOICES.includes(Number(raw.clipMost)) ? Number(raw.clipMost) : DEFAULTS.clipMost,
    clipDays: CLIP_DAYS_CHOICES.includes(Number(raw.clipDays ?? NaN)) ? Number(raw.clipDays) : DEFAULTS.clipDays,
    clipFly: raw.clipFly !== false,
    adjustFirst: raw.adjustFirst === true,
    capturePointer: raw.capturePointer === true,
    recordSound: raw.recordSound !== false,
    recordVoice: raw.recordVoice === true,
    recordCamera: raw.recordCamera === true,
    recordFace: normalizeFace(raw.recordFace),
    recordDock: { x: within(raw.recordDock?.x, 0.5), y: within(raw.recordDock?.y, 0) },
    recordInk: inkOf(raw.recordInk, INK_TOOLS, true),
    pageInk: inkOf(raw.pageInk, [...INK_TOOLS, "laser", "erase"], false),
    recordCount: COUNT_CHOICES.includes(raw.recordCount) ? raw.recordCount : DEFAULTS.recordCount,
    recordSmooth: raw.recordSmooth === true,
    recordClicks: raw.recordClicks !== false,
    recordWay: ["area", "screen"].includes(raw.recordWay) ? raw.recordWay : "tab",
    areaShape: SHAPES.some((s) => s.id === raw.areaShape) ? raw.areaShape : DEFAULTS.areaShape,
    areaSize: parseSize(raw.areaSize) ? raw.areaSize : DEFAULTS.areaSize,
    barKeys: normalizeBar(raw.barKeys),
    retentionDays: RETENTION_CHOICES.includes(Number(raw.retentionDays)) ? Number(raw.retentionDays) : 90,
    trashDays: TRASH_CHOICES.includes(Number(raw.trashDays)) ? Number(raw.trashDays) : 30,
    uiColour: COLOURS.includes(raw.uiColour) ? raw.uiColour : DEFAULTS.uiColour,
    ...normalizeSmart(raw),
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
