/**
 * Utility functions for capture operations
 */

import { blobToDataUrl } from "../sendPicture.js";
import { SETTING_KEYS, normalizeSettings, formatInfo, buildFilename } from "../settings.js";
import { sendMessage } from "../shared.js";
import { markOurs } from "../clips/ours.js";

export function getSmartFilename(type, ext = "jpg", meta = {}) {
  const rawTitle = meta.title !== undefined ? meta.title : typeof document !== "undefined" ? document.title : "";
  const rawUrl = meta.url !== undefined ? meta.url : typeof location !== "undefined" ? location.href : "";
  const safeUrl = /^chrome-extension:/i.test(rawUrl) ? "" : rawUrl;
  return buildFilename(_cachedSettings?.template, {
    title: rawTitle,
    url: safeUrl,
    type,
    ext,
  });
}

let _cachedSettings = null;

function toOutputSettings(raw) {
  const n = normalizeSettings(raw);
  const info = formatInfo(n.outputFormat);
  return {
    format: n.outputFormat, // png | jpg | webp
    ext: info.ext,
    mime: info.mime,
    quality: n.outputFormat === "png" ? 1 : n.outputQuality,
    destination: n.outputDestination, // both | clipboard | download | none
    saveToGallery: n.saveToGallery,
    keepText: n.keepText,
    delay: n.captureDelay,
    speed: n.captureSpeed,
    template: n.filenameTemplate,
    toolbarShortcuts: n.toolbarShortcuts,
    editorShortcuts: n.editorShortcuts,
    colour: n.uiColour,
    magnifier: n.magnifier,
    clipShelf: n.clipShelf,
    adjustFirst: n.adjustFirst,
    capturePointer: n.capturePointer,
    areaShape: n.areaShape,
    areaSize: n.areaSize,
    barKeys: n.barKeys,
  };
}

// ─── Toolbar look ────────────────────────────────────────────────────
// The in-page surfaces (capture toolbar, its panel, the editor, tooltips)
// wear one of the glass looks. On Colour: Dynamic the whole extension
// wears ONE colour at a time: the popup, the gallery, the toolbar and the
// studio all read the same shared choice (chrome.storage.local "ssLook"),
// which moves on to the next colour at most every LOOK_TTL. Before, every
// page and every toolbar picked its own at random, so the popup, the
// toolbar and the studio rarely matched. Calm and Plain keep the quiet
// "clear" look.
export const TOOLBAR_LOOKS = ["sunset", "ocean", "aurora"];
const LOOK_TTL = 30 * 60 * 1000;
let _look = null;
let _lookAt = 0;

function storeLook(name) {
  _look = name;
  _lookAt = Date.now();
  try {
    chrome?.storage?.local?.set?.({ ssLook: { name, at: _lookAt } });
  } catch {}
}

export function pickToolbarLook() {
  if ((getOutputSettingsSync().colour || "dynamic") !== "dynamic") {
    _look = "clear";
    return _look;
  }
  if (TOOLBAR_LOOKS.includes(_look) && Date.now() - _lookAt < LOOK_TTL) return _look;
  const choices = TOOLBAR_LOOKS.filter((l) => l !== _look);
  storeLook(choices[Math.floor(Math.random() * choices.length)]);
  return _look;
}

export function currentToolbarLook() {
  if ((getOutputSettingsSync().colour || "dynamic") !== "dynamic") return "clear";
  return TOOLBAR_LOOKS.includes(_look) ? _look : pickToolbarLook();
}

try {
  chrome?.storage?.local?.get?.(["ssLook"], (d) => {
    const v = d?.ssLook;
    if (v && TOOLBAR_LOOKS.includes(v.name) && !_lookAt) {
      _look = v.name;
      _lookAt = Number(v.at) || 0;
    }
  });
  chrome?.storage?.onChanged?.addListener?.((changes, area) => {
    const v = area === "local" && changes.ssLook?.newValue;
    if (v && TOOLBAR_LOOKS.includes(v.name)) {
      _look = v.name;
      _lookAt = Number(v.at) || Date.now();
    }
  });
} catch {}

let _rawSettings = {};

try {
  if (typeof chrome !== "undefined" && chrome?.storage?.local) {
    chrome.storage.local.get(SETTING_KEYS, (data) => {
      _rawSettings = data || {};
      _cachedSettings = toOutputSettings(_rawSettings);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      let touched = false;
      for (const key of SETTING_KEYS) {
        if (changes[key]) {
          _rawSettings[key] = changes[key].newValue;
          touched = true;
        }
      }
      if (touched) _cachedSettings = toOutputSettings(_rawSettings);
    });
  }
} catch {}

export function getOutputSettingsSync() {
  return _cachedSettings || toOutputSettings({});
}

export async function getOutputSettings() {
  if (_cachedSettings) return _cachedSettings;
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(SETTING_KEYS, (data) => {
        _rawSettings = data || {};
        _cachedSettings = toOutputSettings(_rawSettings);
        resolve(_cachedSettings);
      });
    } catch {
      resolve(toOutputSettings({}));
    }
  });
}

export { blobToDataUrl };

export async function writeImageBlobToClipboard(blob) {
  markOurs();
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    markOurs();
    return true;
  } catch (err) {
    console.debug("SwiftSelect: clipboard refused here, trying the worker", err);
  }
  try {
    // The page has no focus, or its own rules forbid it: the service worker
    // writes through the offscreen document instead.
    const resp = await sendMessage({ type: "write-image-to-clipboard", dataUrl: await blobToDataUrl(blob) });
    markOurs();
    return !!resp.success;
  } catch {
    return false;
  }
}

/** `html` is the same text with its form, for whatever can take that. */
export async function writeTextToClipboard(text, html = "") {
  markOurs();
  try {
    if (html) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.debug("SwiftSelect: clipboard refused here, trying the worker", err);
  }
  return !!(await sendMessage({ type: "write-text-to-clipboard", text, html })).success;
}

/**
 * The rectangle of the image or video on a page that is nothing but that
 * (a picture opened on its own), or null when there is nothing to trim.
 * Chrome draws grey margins around such media; captures leave them out.
 */
export function standaloneMediaRect() {
  if (!document.body) return null;
  const isMedia = (el) => /^(IMG|SVG|VIDEO|CANVAS)$/i.test(el?.tagName || "");
  const shown = [...document.body.children].filter((el) => {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || el.classList.contains("qs-shadow-host")) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  });
  let media = shown.length === 1 && isMedia(shown[0]) ? shown[0] : null;
  if (!media && /^(image|video)\//.test(document.contentType || "")) {
    media = document.querySelector("body > img, body > video, body > svg, body > canvas") || document.querySelector("img, video, svg, canvas");
  }
  if (!media) return null;
  const r = media.getBoundingClientRect();
  const x = Math.max(0, Math.round(r.left));
  const y = Math.max(0, Math.round(r.top));
  const width = Math.round(r.width);
  const height = Math.round(r.height);
  const fills = x <= 1 && y <= 1 && width >= window.innerWidth - 2 && height >= window.innerHeight - 2;
  return fills ? null : { x, y, width, height };
}

/** The part of the window worth keeping, in CSS pixels, without scrollbars. */
export function visibleRect() {
  const media = standaloneMediaRect();
  const { clientWidth, clientHeight } = document.documentElement;
  if (!media) return { x: 0, y: 0, width: clientWidth || innerWidth, height: clientHeight || innerHeight };
  return {
    x: media.x,
    y: media.y,
    width: Math.max(1, Math.min(media.width, innerWidth - media.x)),
    height: Math.max(1, Math.min(media.height, innerHeight - media.y)),
  };
}

/** What it says, in plain words, and what kind of notice it is; without a kind it is an error of ours. */
const FRIENDLY = [
  [/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i, "Chrome allows only a couple of captures per second. Wait a moment and try again.", "info"],
  [/tab was switched/i, "You moved to another tab while the picture was being taken, so it was dropped. Stay on the page until the capture is done.", "info"],
  [/timed out/i, "The browser took too long to hand over the picture. Try again; if it keeps happening, reload the page."],
  [/cannot access|cannot be scripted|chrome:\/\/|webstore/i, "Chrome does not let extensions capture this kind of page.", "info"],
  [/quota|disk|no space/i, "The disk is full, or nearly. Make some room, or empty the Trash of the Gallery.", "warn"],
  [/Extension context invalidated/i, "SwiftSelect was updated or reloaded. Reload the page, then capture again.", "info"],
];

/** Plain words for the errors people actually meet. */
export function friendlyError(err) {
  const raw = err ? err.message || String(err) : "";
  const hit = FRIENDLY.find(([re]) => re.test(raw));
  return hit ? hit[1] : raw;
}

/** Keep a capture failure for the Gallery's notices (never throws). */
export function reportIssue(title, err, kind = "") {
  const raw = err ? err.stack || err.message || String(err) : "";
  const known = FRIENDLY.find(([re]) => re.test(raw))?.[2];
  sendMessage({ type: "record-issue", issue: { kind: kind || known || "error", title, detail: friendlyError(err), raw, source: location.href } });
}
