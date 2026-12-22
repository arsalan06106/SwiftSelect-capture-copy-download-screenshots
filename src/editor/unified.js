/**
 * SwiftSelect Unified Annotate Editor
 *
 * One single source of truth used everywhere in SwiftSelect:
 *   - In-page / Peek / Context-menu editor (`src/capture/annotate.js`)
 *   - Swift Gallery inline overlay (`gallery.js` -> `#annotate-view`)
 *
 * Restores the authentic Liquid Glass Floating Annotate Bar (`.qs-annotate-toolbar`,
 * SVG micro-animated icons, grip drag handle, Style popover, Split Download format
 * popover, Crop bar, Stage Caption & Zoom pills) and attaches the matching Liquid
 * Glass Left & Right Wings + collapsible Drawers (Layers, Add from Device, Add from
 * Gallery, Design (looks and frame), Adjust).
 */

import {
  ASPECT_RATIOS,
  BACKGROUNDS,
  DEFAULT_FILTERS,
  DEFAULT_FRAME,
  DESIGN_DEFAULTS,
  DEFAULT_TRANSFORM,
  FILTER_PRESETS,
  STITCH_LAYOUTS,
  TEMPLATES,
  TEXT_FONTS,
  TOOL_PALETTE,
  WINDOW_FRAMES,
  addLayer,
  applyHandleDrag,
  applyTemplateToDoc,
  backdropFromPixels,
  clamp,
  clampCropRect,
  computeCanvasLayout,
  createDocument,
  createHistory,
  deepClone,
  duplicateLayer,
  findLayer,
  getLayerBounds,
  reorderLayer,
  hitTestHandle,
  hitTestLayers,
  isDefaultFilters,
  moveLayerBy,
  nextLayerId,
  reanchorLayersForLayout,
  transformAnnotations,
  removeLayer,
  toggleLayerLock,
  toggleLayerVisibility,
} from "./model.js";
import { renderStudioCanvas, luminance } from "./renderer.js";
import { canvasToBlob, formatBytes, wireRangeFill, slidePill, revealTip, concealTip, tipClock, placePopover } from "../shared.js";
import { encodePngToIco, ICO_MAX_EDGE } from "../converter/rules.js";
import { imageToPdf } from "../pdf.js";
import { showToast } from "../toastKit.js";

const IMAGE_TYPES = /^image\/(png|jpe?g|webp|gif|bmp|avif|svg\+xml)$/i;
const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
const STYLE_PREFS_KEY = "annotateStyle";

const STYLE_DEFAULTS = {
  ink: { lineWidth: 7, opacity: 1 },
  marker: { lineWidth: 24, opacity: 0.45 },
};

const STROKE_WIDTHS = {
  ink: { min: 1, max: 60, presets: [2, 4, 7, 12] },
  marker: { min: 6, max: 80, presets: [12, 18, 24, 36] },
};

const COLOR_NAMES = {
  "#FF3333": "Vivid Red",
  "#FF9500": "Bright Orange",
  "#FFCC00": "Vivid Yellow",
  "#10B981": "Emerald Green",
  "#007AFF": "Electric Blue",
  "#8B5CF6": "Purple",
  "#FFFFFF": "Pure White",
  "#16171D": "Ink Black",
};

const TOOL_NAMES = {
  select: "Selection",
  pen: "Pen",
  highlighter: "Highlighter",
  arrow: "Arrow",
  rect: "Rectangle",
  ellipse: "Ellipse",
  spotlight: "Spotlight",
  counter: "Step counter",
  blur: "Redact",
  text: "Text",
  callout: "Callout",
  crop: "Crop",
};

const TOOLS = [
  {
    id: "select",
    name: "Select & Move",
    key: "V",
    svg: '<svg class="tool-icon-select" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="cursor-arrow" d="M4 4l7.07 17 2.51-7.39L21 11.1 4 4z"/></svg>',
  },
  {
    id: "pen",
    name: "Pen",
    key: "P",
    svg: '<svg class="tool-icon-brush" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg>',
  },
  {
    id: "highlighter",
    name: "Highlighter",
    desc: "Drag along text: it stays level and fits the line. Or click, then click again. Alt draws freehand.",
    key: "H",
    svg: '<svg class="tool-icon-highlighter" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg>',
  },
  {
    id: "arrow",
    name: "Arrow",
    key: "A",
    svg: '<svg class="tool-icon-arrow" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line class="arrow-shaft" x1="5" y1="19" x2="19" y2="5"/><polyline class="arrow-head" points="9 5 19 5 19 15"/></svg>',
  },
  {
    id: "rect",
    name: "Rectangle",
    key: "R",
    svg: '<svg class="tool-icon-rect" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect class="rect-box" x="3" y="4" width="18" height="16" rx="4"/></svg>',
  },
  {
    id: "ellipse",
    name: "Ellipse / Circle",
    key: "O",
    svg: '<svg class="tool-icon-ellipse" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse class="rect-box" cx="12" cy="12" rx="9" ry="8"/></svg>',
  },
  {
    id: "spotlight",
    name: "Spotlight Focus",
    desc: "Highlight an area and dim everything around it.",
    key: "L",
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19.5V22M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg>',
  },
  {
    id: "counter",
    name: "Step Counter",
    key: "S",
    svg: '<svg class="tool-icon-counter" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle class="counter-ring" cx="12" cy="12" r="9"/><text class="counter-num" x="12" y="16" text-anchor="middle" font-size="11" font-weight="800" font-family="-apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif" fill="currentColor" stroke="none">1</text></svg>',
  },
  {
    id: "blur",
    name: "Blur / Redact",
    key: "B",
    svg: '<svg class="tool-icon-blur" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect class="blur-b1" x="3" y="3" width="5.5" height="5.5" rx="1.5" fill="currentColor"/><rect x="9.25" y="3" width="5.5" height="5.5" rx="1.5" fill="currentColor" opacity="0.4"/><rect class="blur-b2" x="15.5" y="3" width="5.5" height="5.5" rx="1.5" fill="currentColor"/><rect x="3" y="9.25" width="5.5" height="5.5" rx="1.5" fill="currentColor" opacity="0.4"/><rect class="blur-b3" x="9.25" y="9.25" width="5.5" height="5.5" rx="1.5" fill="currentColor"/><rect x="15.5" y="9.25" width="5.5" height="5.5" rx="1.5" fill="currentColor" opacity="0.4"/><rect class="blur-b4" x="3" y="15.5" width="5.5" height="5.5" rx="1.5" fill="currentColor"/><rect x="9.25" y="15.5" width="5.5" height="5.5" rx="1.5" fill="currentColor" opacity="0.4"/><rect class="blur-b5" x="15.5" y="15.5" width="5.5" height="5.5" rx="1.5" fill="currentColor"/></svg>',
  },
  {
    id: "text",
    name: "Text",
    key: "T",
    svg: '<svg class="tool-icon-text" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="text-cap" d="M4 6V4h16v2"/><line class="text-stem" x1="12" y1="4" x2="12" y2="20"/><line class="text-base" x1="8" y1="20" x2="16" y2="20"/></svg>',
  },
  {
    id: "callout",
    name: "Callout Bubble",
    key: "Q",
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z"/><path d="M8.5 9h7M8.5 12.5h4.5"/></svg>',
  },
];

const DOWNLOAD_FORMATS = [
  { id: "png", label: "PNG", desc: "Lossless · transparency" },
  { id: "jpg", label: "JPG", desc: "Compact photo · white bg" },
  { id: "webp", label: "WebP", desc: "Smallest size · alpha" },
  { id: "ico", label: "ICO", desc: "Favicon / icon · ≤256 px" },
  { id: "pdf", label: "PDF", desc: "Paged A4 document" },
];

const CROP_RATIOS = [
  { id: "free", label: "Free", ratio: null },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "3:2", label: "3:2", ratio: 3 / 2 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

const LAYER_SVGS = {
  image: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.5"/><path d="m4.5 17 4.5-4.5 3.2 3.2 2.8-2.8 4.5 4.1"/></svg>',
  pen: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 20H21"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  highlighter: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 4.5 5 5-9.5 9.5H5v-5z"/><path d="M4 20h16"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M9 5h10v10"/></svg>',
  rect: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5.5" width="16" height="13" rx="2.5"/></svg>',
  ellipse: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="12" rx="8.5" ry="6.5"/></svg>',
  spotlight: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19.5V22M2.5 12H5M19 12h2.5"/></svg>',
  counter: '<svg viewBox="0 0 24 24" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><path d="M10.7 9.5 12.2 8v8"/></svg>',
  blur: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/></svg>',
  text: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/></svg>',
  callout: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z"/></svg>',
  frame: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="3"/><rect x="7" y="7.5" width="10" height="9" rx="1.5"/></svg>',
};

const MINI_SVGS = {
  grip: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="9" cy="7" r="1.5"/><circle cx="15" cy="7" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="17" r="1.5"/><circle cx="15" cy="17" r="1.5"/></svg>',
  up: '<svg viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 14 5-5 5 5"/></svg>',
  down: '<svg viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 10 5 5 5-5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  dup: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/></svg>',
  eye: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 4"/><path d="M6.6 6.6C4 8.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.5 0 2.9-.4 4.1-1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2"/><path d="M6.5 7l.8 11.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8L17.5 7"/></svg>',
  close: '<svg viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
};

// ─── Editor Runtime State ─────────────────────────────────────────────

let _root = null;
let _inlineHost = null;
let _toolbarEl = null;
let _viewportEl = null;
let _canvasWrapEl = null;
let _canvasEl = null;
let _infoEl = null;
let _zoomEl = null;
let _cropControlsEl = null;
let _strokePopoverEl = null;
let _dlPopoverEl = null;
let _addPopoverEl = null;
// Where an added image goes once something is open: on top as a layer,
// beside it (stitched), or as a new canvas. Drop and paste follow it too.
let _addPlace = "layer";
let _leftWingEl = null;
let _rightWingEl = null;
let _leftDrawerEl = null;
let _rightDrawerEl = null;
let _emptyCardEl = null;
let _stageFrameEl = null;
let _fileInputEl = null;
let _dropVeilEl = null;
let _inlineStatusEl = null;
let _pickerModalEl = null;
let _textInputOverlay = null;

let _adapter = null;
let _closing = false;
let _standalone = false;
let _stageShot = null;
let _closeArmed = false;
let _closeArmTimer = 0;
let _inlineStatusTimer = 0;

let _doc = createDocument({ rawFrame: true });
const _history = createHistory(_doc);
let _savedSnapshotJson = JSON.stringify(_doc);

// Runtime image assets: assetId -> HTMLImageElement, plus objectURLs to revoke on close
const _assets = new Map();
const _assetThumbs = new Map();
const _ownedUrls = new Set();

// Active tool & style state
let _currentTool = "pen";
let _currentColor = "#FF3333";
let _currentLineWidth = STYLE_DEFAULTS.ink.lineWidth;
let _currentOpacity = STYLE_DEFAULTS.ink.opacity;
let _styleByKind = { ink: { ...STYLE_DEFAULTS.ink }, marker: { ...STYLE_DEFAULTS.marker } };
let _activeKind = "ink";
let _currentDash = "solid";
const _dashByTool = { pen: "solid", arrow: "solid", rect: "solid", ellipse: "solid" };
let _currentHead = "end";
let _textFont = "sans";
let _textBold = true;
let _textItalic = false;
let _fillEnabled = false;
let _stylePrefs = null;
let _stylePrefsTimer = 0;

// Zoom state (_zoom === null means fit-to-stage)
let _zoom = null;
let _lastZoomScale = 1;
let _lastLayout = null;

// Wing / Drawer state
let _leftDrawer = null; // null | "layers"
let _rightDrawer = null; // null | "frame" (Design: looks + frame) | "filters"
let _pendingFileMode = "open"; // open | stitch | layer

// Pointer / Drawing / Crop state
let _pointerState = null;
let _draftLayer = null;
let _hoverLayerId = null;
let _hlPending = false;
let _cropRect = null;
let _cropStart = ""; // the crop box as it opened; a crop is only applied once it moved
let _cropFloatEl = null; // Apply / Cancel pinned to the crop box
let _selFloatEl = null; // quick actions pinned above the selected mark
let _cropAspectKey = "free";
let _cropAspectRatio = null;

// Offscreen cache for smart highlighter line detection
let _fitCanvas = null;
let _fitCtx = null;
let _fitKey = "";

// Gallery Picker modal state
let _pickerState = {
  open: false,
  mode: "open",
  filter: "all",
  query: "",
  records: [],
  selected: new Set(),
  urls: new Map(),
};

// Listeners & observers cleaned up on close
let _cleanupCallbacks = [];
let _tooltipCleanup = null;

// ─── Small Helpers ────────────────────────────────────────────────────

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

function hasWorkspaceContent() {
  return _doc.baseImages.length > 0 || !!_doc.blankSize;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isRecentRecord(r) {
  return Date.now() - (r?.createdAt || 0) < 24 * 60 * 60 * 1000;
}

function nextPaintFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

// Show a shortcut in a tooltip only where it works: always in the Gallery's
// own editor, and on web pages when Settings › Editor shortcuts is on.
function keyHint(key) {
  try {
    return _inlineHost || _adapter?.getOutputSettingsSync?.()?.editorShortcuts ? key : "";
  } catch {
    return "";
  }
}

function getToolCursor(tool = _currentTool) {
  if (tool === "select") return "default";
  if (tool === "pen" || tool === "highlighter") return brushCursor(tool);
  if (tool === "text" || tool === "callout") return "text";
  return "crosshair";
}

function brushCursor(tool) {
  const c = _canvasEl;
  const scale = c && c.width ? c.getBoundingClientRect().width / c.width : 1;
  const lw = tool === "highlighter" ? Math.max(18, _currentLineWidth * 3.2) : _currentLineWidth;
  const d = Math.round(Math.max(6, Math.min(120, lw * scale)));
  const size = d + 4;
  const ctr = size / 2;
  const svg =
    tool === "highlighter"
      ? `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><rect x='${ctr - d / 2}' y='${ctr - d / 6}' width='${d}' height='${Math.max(4, d / 3)}' rx='2' fill='none' stroke='white' stroke-width='3' opacity='.9'/><rect x='${ctr - d / 2}' y='${ctr - d / 6}' width='${d}' height='${Math.max(4, d / 3)}' rx='2' fill='none' stroke='black' stroke-width='1'/></svg>`
      : `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><circle cx='${ctr}' cy='${ctr}' r='${d / 2}' fill='none' stroke='white' stroke-width='3' opacity='.9'/><circle cx='${ctr}' cy='${ctr}' r='${d / 2}' fill='none' stroke='black' stroke-width='1'/><circle cx='${ctr}' cy='${ctr}' r='1' fill='black'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(ctr)} ${Math.round(ctr)}, crosshair`;
}

// ─── Built-in Liquid Glass Tooltip (fallback when ui.js is absent) ────

function createTooltipHelper() {
  if (_adapter?.tooltip) {
    return _adapter.tooltip;
  }
  let tipEl = null;
  let timer = 0;
  let guardFn = null;

  // Leaving a control fades its tip and keeps the clock warm, so the next
  // control's tip follows at once and the bubble glides there; pressing a
  // control or anything programmatic drops it straight away.
  const hide = (immediate = true) => {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (tipEl) concealTip(tipEl, immediate === true);
  };

  const show = (btn, title, desc = "", key = "", host = null) => {
    if (!btn || !btn.isConnected) return;
    try {
      if (guardFn && guardFn(btn) === false) return;
    } catch {}
    const parent = host || _root;
    if (!parent) return;

    if (!tipEl || !tipEl.isConnected || tipEl.parentNode !== parent) {
      tipEl?.remove();
      tipEl = document.createElement("div");
      tipEl.className = "qs-custom-tooltip";
      tipEl.setAttribute("role", "tooltip");
      parent.appendChild(tipEl);
    }

    const isCompact = !desc;
    tipEl.classList.toggle("qs-tooltip-compact", isCompact);
    tipEl.innerHTML = `
      <div class="qs-tooltip-header">
        <span class="qs-tooltip-title">${escapeHtml(title)}</span>
        ${key ? `<span class="qs-tooltip-key">${escapeHtml(key)}</span>` : ""}
      </div>
      ${desc ? `<div class="qs-tooltip-desc">${escapeHtml(desc)}</div>` : ""}`;

    const isDark = _root?.dataset?.tone === "dark";
    tipEl.classList.remove("qs-theme-glass", "qs-theme-glass-dark");
    tipEl.classList.add("qs-theme-glass");
    if (isDark) tipEl.classList.add("qs-theme-glass-dark");
    tipEl.dataset.look = _root?.dataset?.look || "clear";

    // Drawers, popovers and the picker are added to the root after the
    // tooltip and share its (clamped) z-index; revealTip moves the tooltip
    // back to the top of the root each time it shows.
    revealTip(tipEl, parent, btn.getBoundingClientRect());
  };

  const attach = (btn, title, desc = "", key = "", delayMs = 350, host = null) => {
    // The tooltip's title is also the button's name for assistive tech;
    // icon-only buttons had none.
    if (btn && title && !btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", key ? `${title} (${key})` : title);
    if (!btn) return;
    btn.addEventListener("pointerenter", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = 0;
        show(btn, title, desc, key, host);
      }, tipClock.delay(Math.max(delayMs, 450)));
    });
    btn.addEventListener("pointerleave", () => hide(false));
    btn.addEventListener("pointerdown", () => hide(true));
    btn.addEventListener("click", () => hide(true));
  };

  const setGuard = (fn) => {
    guardFn = typeof fn === "function" ? fn : null;
    if (guardFn) hide();
  };

  _tooltipCleanup = () => {
    hide();
    tipEl?.remove();
    tipEl = null;
    guardFn = null;
  };

  return { attach, hide, setGuard };
}

let _tip = null;

/**
 * The studio's messages are the extension's one toast (src/toastKit.js):
 * the same glass, tile, glyph motion and countdown ring as the gallery and
 * web pages. They stack at the foot of the studio, above the canvas.
 */
function notify(message, type = "success", detail = "") {
  if (_adapter?.notify && !_inlineHost) {
    _adapter.notify(message, type, detail);
    return;
  }
  if (!_root) return;
  showToast({
    message,
    detail,
    type,
    root: _root,
    dark: _root.dataset.tone === "dark",
    duration: type === "error" ? 3200 : 2600,
  });
}

// ─── Remembered Style Prefs ───────────────────────────────────────────

try {
  chrome?.storage?.local?.get?.([STYLE_PREFS_KEY], (d) => {
    if (!chrome.runtime?.lastError && d?.[STYLE_PREFS_KEY] && typeof d[STYLE_PREFS_KEY] === "object") {
      _stylePrefs = d[STYLE_PREFS_KEY];
    }
  });
} catch {}

const styleKind = (tool) => (tool === "highlighter" ? "marker" : "ink");

function switchStyleKind(kind) {
  if (kind === _activeKind) return;
  _styleByKind[_activeKind] = { lineWidth: _currentLineWidth, opacity: _currentOpacity };
  _currentLineWidth = _styleByKind[kind].lineWidth;
  _currentOpacity = _styleByKind[kind].opacity;
  _activeKind = kind;
}

function applyStylePrefs() {
  const p = _stylePrefs || {};
  const num = (v, lo, hi, fallback) =>
    Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Number(v))) : fallback;
  _currentColor = /^#[0-9a-f]{6}$/i.test(p.color || "") ? p.color : "#FF3333";
  _styleByKind = {
    ink: {
      lineWidth: num(p.ink?.lineWidth, STROKE_WIDTHS.ink.min, STROKE_WIDTHS.ink.max, STYLE_DEFAULTS.ink.lineWidth),
      opacity: num(p.ink?.opacity, 0.1, 1, STYLE_DEFAULTS.ink.opacity),
    },
    marker: {
      lineWidth: num(p.marker?.lineWidth, STROKE_WIDTHS.marker.min, STROKE_WIDTHS.marker.max, STYLE_DEFAULTS.marker.lineWidth),
      opacity: num(p.marker?.opacity, 0.1, 1, STYLE_DEFAULTS.marker.opacity),
    },
  };
  _activeKind = "ink";
  _currentLineWidth = _styleByKind.ink.lineWidth;
  _currentOpacity = _styleByKind.ink.opacity;
  _currentHead = ["end", "both", "none"].includes(p.head) ? p.head : "end";
  _textFont = TEXT_FONTS[p.font] ? p.font : "sans";
  _textBold = p.bold !== false;
  _textItalic = p.italic === true;
}

function rememberStyle() {
  clearTimeout(_stylePrefsTimer);
  _stylePrefsTimer = setTimeout(() => {
    const kinds = { ..._styleByKind, [_activeKind]: { lineWidth: _currentLineWidth, opacity: _currentOpacity } };
    _stylePrefs = {
      color: _currentColor,
      ink: kinds.ink,
      marker: kinds.marker,
      head: _currentHead,
      font: _textFont,
      bold: _textBold,
      italic: _textItalic,
    };
    try {
      chrome?.storage?.local?.set?.({ [STYLE_PREFS_KEY]: _stylePrefs }, () => void chrome.runtime?.lastError);
    } catch {}
  }, 400);
}

// ─── Saved State Tracking ─────────────────────────────────────────────

function markSaved() {
  _savedSnapshotJson = JSON.stringify(_doc);
}

function hasUnsavedChanges() {
  if (!hasWorkspaceContent()) return false;
  return JSON.stringify(_doc) !== _savedSnapshotJson;
}

// ─── Asset Loading ────────────────────────────────────────────────────

function loadBlobAsImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = "async";
    // Decoded before it is drawn, so the first paint of the studio already
    // holds the whole picture instead of filling it in band by band.
    img.onload = () => {
      const done = () => resolve({ img, url, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}

async function registerAssetFromItem(item) {
  let img;
  let url;
  let width;
  let height;

  if (item.img instanceof HTMLImageElement) {
    img = item.img;
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    try {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      c.getContext("2d").drawImage(img, 0, 0, width, height);
      const b = await canvasToBlob(c, "image/png");
      url = URL.createObjectURL(b);
      _ownedUrls.add(url);
    } catch {
      url = img.src || "";
    }
  } else if (item.blob instanceof Blob) {
    const loaded = await loadBlobAsImage(item.blob);
    img = loaded.img;
    url = loaded.url;
    width = loaded.width;
    height = loaded.height;
    _ownedUrls.add(url);
  } else {
    throw new Error("Unsupported image source");
  }

  const assetId = nextLayerId("asset");
  _assets.set(assetId, img);
  _assetThumbs.set(assetId, url);
  const cleanName = String(item.name || "Image").replace(/\.[a-z0-9]{2,5}$/i, "") || "Image";
  return { assetId, name: cleanName, width, height };
}

function placeImageLayer(asset) {
  const layout = computeCanvasLayout(_doc);
  const maxW = Math.max(120, Math.round(layout.totalWidth * 0.42));
  const maxH = Math.max(120, Math.round(layout.totalHeight * 0.42));
  const scale = Math.min(1, maxW / asset.width, maxH / asset.height);
  const w = Math.max(48, Math.round(asset.width * scale));
  const h = Math.max(48, Math.round(asset.height * scale));
  const offset = (_doc.layers.filter((l) => l.type === "image").length % 5) * 28;
  const x = Math.round((layout.totalWidth - w) / 2 + offset);
  const y = Math.round((layout.totalHeight - h) / 2 + offset);

  addLayer(_doc, {
    type: "image",
    name: asset.name || "Image Layer",
    assetId: asset.assetId,
    x,
    y,
    width: w,
    height: h,
    radius: 12,
    shadow: 30,
    rotation: 0,
    opacity: 1,
    blendMode: "source-over",
    filters: { ...DEFAULT_FILTERS },
  });
}

async function ingestItems(items, mode = "open", { rawFrame = true } = {}) {
  if (!items?.length) return;
  const loaded = [];
  for (const item of items) {
    try {
      const asset = await registerAssetFromItem(item);
      loaded.push({ asset, url: item.url || "" });
    } catch (err) {
      console.warn("SwiftSelect Annotate: skipping unreadable image", err);
    }
  }
  if (!loaded.length) {
    notify("Could not load the selected image", "error");
    return;
  }

  const effectiveMode = mode === "layer" && !hasWorkspaceContent() ? "open" : mode;

  if (effectiveMode === "open") {
    const first = loaded[0];
    const multi = loaded.length > 1;
    _doc = createDocument({
      title: multi ? `${first.asset.name} + ${loaded.length - 1} more` : first.asset.name,
      url: first.url || "",
      rawFrame: multi ? false : rawFrame,
    });
    _doc.baseImages = loaded.map((x) => ({
      assetId: x.asset.assetId,
      name: x.asset.name,
      width: x.asset.width,
      height: x.asset.height,
    }));
    if (multi) {
      _doc.frame.stitchLayout = "side-by-side";
      _doc.frame.padding = DESIGN_DEFAULTS.padding;
    }
    _history.reset(_doc);
    markSaved();
    _hlPending = false;
    _draftLayer = null;
    _cropRect = null;
    _currentTool = "pen";
    switchStyleKind("ink");
    renderAll({ refit: true });
    chooseOpeningZoom();
    syncAllPanels();
    if (multi) {
      notify(`Stitched ${loaded.length} images side by side`);
    }
  } else if (effectiveMode === "stitch") {
    const beforeLayout = computeCanvasLayout(_doc);
    _doc.blankSize = null;
    for (const x of loaded) {
      _doc.baseImages.push({
        assetId: x.asset.assetId,
        name: x.asset.name,
        width: x.asset.width,
        height: x.asset.height,
      });
    }
    const afterLayout = computeCanvasLayout(_doc);
    reanchorLayersForLayout(_doc, beforeLayout, afterLayout);
    _zoom = null;
    commit("stitch");
    chooseOpeningZoom();
    syncAllPanels();
    notify(loaded.length === 1 ? "Image stitched onto canvas" : `${loaded.length} images stitched`);
  } else if (effectiveMode === "layer") {
    for (const x of loaded) {
      placeImageLayer(x.asset);
    }
    selectTool("select");
    _leftDrawer = "layers";
    commit();
    syncAllPanels();
    notify(loaded.length === 1 ? "Added image as layer" : `Added ${loaded.length} image layers`);
  }
}

function startBlankCanvas(width, height, title) {
  _doc = createDocument({ title, rawFrame: false });
  _doc.blankSize = { width, height };
  _doc.frame = { ...DEFAULT_FRAME, bgId: "grad-lavender", padding: DESIGN_DEFAULTS.padding, radius: DESIGN_DEFAULTS.radius, shadow: 45 };
  _history.reset(_doc);
  markSaved();
  _cropRect = null;
  _currentTool = "pen";
  switchStyleKind("ink");
  renderAll({ refit: true });
  chooseOpeningZoom();
  syncAllPanels();
}

// ─── History & Layout-Preserving Mutations ────────────────────────────

function commit(coalesceKey = "") {
  _fitKey = "";
  _history.push(_doc, coalesceKey);
  updateHistoryUI();
  renderCanvas();
  syncAllPanels();
}

function restoreDoc(nextDoc) {
  if (!nextDoc) return;
  _doc = nextDoc;
  _fitKey = "";
  if (_currentTool === "crop") {
    _cropRect = null;
    hideCropControls();
    _currentTool = "select";
  }
  updateHistoryUI();
  renderAll();
  syncAllPanels();
}

function handleUndo() {
  const prev = _history.undo();
  if (prev) restoreDoc(prev);
}

function handleRedo() {
  const next = _history.redo();
  if (next) restoreDoc(next);
}

function mutateFramePreservingAnnotations(mutator, coalesceKey = "") {
  const before = computeCanvasLayout(_doc);
  mutator();
  const after = computeCanvasLayout(_doc);
  reanchorLayersForLayout(_doc, before, after);
  commit(coalesceKey);
}

// ─── Zoom & Viewport Fitting ──────────────────────────────────────────

/**
 * The room for a fitted picture: the stage minus its padding, and minus the
 * size label under the picture (32) with its gap (14). The zoom keys sit
 * beside that label, so they never cover the picture.
 */
function stageRoom() {
  const cs = _viewportEl && getComputedStyle(_viewportEl);
  const pad = (side) => parseFloat(cs?.[`padding${side}`]) || 0;
  const width = _viewportEl?.clientWidth || window.innerWidth;
  const height = _viewportEl?.clientHeight || window.innerHeight;
  return {
    w: Math.max(120, width - pad("Left") - pad("Right")),
    h: Math.max(120, height - pad("Top") - pad("Bottom") - 46),
  };
}

function fitScale() {
  if (!_canvasEl || !_canvasEl.width || !_canvasEl.height) return 1;
  const room = stageRoom();
  return Math.min(1, room.w / _canvasEl.width, room.h / _canvasEl.height);
}

function widthScale() {
  if (!_canvasEl || !_canvasEl.width) return 1;
  return Math.min(1, (stageRoom().w - 18) / _canvasEl.width);
}

function currentScale() {
  return _zoom ?? fitScale();
}

function applyZoom() {
  const c = _canvasEl;
  if (!c) return;
  if (_zoom == null) {
    c.style.width = "";
    c.style.height = "";
    const room = stageRoom();
    c.style.maxWidth = `${room.w}px`;
    c.style.maxHeight = `${room.h}px`;
  } else {
    c.style.maxWidth = "none";
    c.style.maxHeight = "none";
    c.style.width = `${Math.max(1, Math.round(c.width * _zoom))}px`;
    c.style.height = `${Math.max(1, Math.round(c.height * _zoom))}px`;
  }
  _lastZoomScale = currentScale();
  _root?.classList.toggle("qs-zoomed", _zoom != null);
  updateZoomUi();
  positionCropFloat();
  positionSelectionFloat();
  if (!_pointerState && (_currentTool === "pen" || _currentTool === "highlighter")) {
    c.style.cursor = getToolCursor(_currentTool);
  }
}

function setZoom(next, anchor = null) {
  const c = _canvasEl;
  const vp = _viewportEl;
  if (!c || !vp) return;
  if (_textInputOverlay) _textInputOverlay.blur();
  const before = c.getBoundingClientRect();
  const ax = anchor ? anchor.x : window.innerWidth / 2;
  const ay = anchor ? anchor.y : window.innerHeight / 2;
  const fx = before.width ? Math.max(0, Math.min(1, (ax - before.left) / before.width)) : 0.5;
  const fy = before.height ? Math.max(0, Math.min(1, (ay - before.top) / before.height)) : 0.5;

  const fit = fitScale();
  if (next == null || Math.abs(next - fit) / fit < 0.03) {
    _zoom = null;
  } else {
    _zoom = Math.max(Math.min(fit, 0.1), Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], next));
  }
  applyZoom();
  const after = c.getBoundingClientRect();
  vp.scrollLeft += after.left + fx * after.width - ax;
  vp.scrollTop += after.top + fy * after.height - ay;
}

function stepZoom(dir, anchor = null) {
  const cur = currentScale();
  const fit = fitScale();
  const steps = [...new Set([...ZOOM_STEPS, fit])].sort((a, b) => a - b);
  const next = dir > 0 ? steps.find((v) => v > cur * 1.02) : [...steps].reverse().find((v) => v < cur * 0.98);
  if (next) setZoom(next, anchor);
}

function updateZoomUi() {
  if (!_zoomEl) return;
  const cur = currentScale();
  const fit = fitScale();
  const val = _zoomEl.querySelector(".qs-zoom-val");
  if (val) val.textContent = `${Math.round(cur * 100)}%`;
  _zoomEl.dataset.fit = _zoom == null ? "1" : "0";
  const out = _zoomEl.querySelector('[data-z="out"]');
  const inn = _zoomEl.querySelector('[data-z="in"]');
  if (out) out.disabled = cur <= Math.min(fit, 0.1) * 1.02;
  if (inn) inn.disabled = cur >= ZOOM_STEPS[ZOOM_STEPS.length - 1] * 0.98;
}

function chooseOpeningZoom() {
  _zoom = null;
  const fit = fitScale();
  const wide = widthScale();
  if (fit < wide * 0.5) _zoom = wide;
  applyZoom();
  if (_viewportEl) {
    _viewportEl.scrollTop = 0;
    _viewportEl.scrollLeft = 0;
  }
}

// ─── Canvas Rendering ─────────────────────────────────────────────────

function renderCanvas() {
  if (!_canvasEl || !hasWorkspaceContent()) return;
  const prevW = _canvasEl.width;
  const prevH = _canvasEl.height;

  const layout = computeCanvasLayout(_doc);
  const scale = currentScale();
  const hoverLayer =
    _hoverLayerId && _hoverLayerId !== _doc.selectedLayerId ? findLayer(_doc, _hoverLayerId) : null;

  _lastLayout = renderStudioCanvas(_canvasEl, _doc, _assets, {
    showSelection: _currentTool === "select",
    hoverLayer,
    draftLayer: _draftLayer,
    cropRect: _currentTool === "crop" ? _cropRect : null,
    zoomScale: scale,
  });

  if (prevW !== _canvasEl.width || prevH !== _canvasEl.height) {
    chooseOpeningZoom();
  } else {
    applyZoom();
  }

  const isTransparent = (_doc.frame.customMode || "preset") === "preset" && _doc.frame.bgId === "transparent";
  _canvasWrapEl?.classList.toggle("is-checker", isTransparent);
  updateStageInfo(layout);
  positionCropFloat();
  positionSelectionFloat();
}

function renderAll({ refit = false } = {}) {
  if (!_root) return;
  const active = hasWorkspaceContent();
  if (_emptyCardEl) _emptyCardEl.hidden = active;
  if (_stageFrameEl) _stageFrameEl.hidden = !active;
  if (_zoomEl) _zoomEl.hidden = !active;

  if (active) {
    if (refit) _zoom = null;
    renderCanvas();
  }
  syncToolButtons();
  syncStylePopover();
  syncCropBar();
  updateHistoryUI();
}

function updateStageInfo(layout = computeCanvasLayout(_doc)) {
  if (!_infoEl) return;
  const titleInput = _infoEl.querySelector(".qs-stage-title-input");
  if (titleInput && document.activeElement !== titleInput) {
    titleInput.value = _doc.title || "Screenshot";
    titleInput.size = clamp((titleInput.value || "Screenshot").length + 1, 8, 28);
  }
  const dimsEl = _infoEl.querySelector(".qs-stage-dims");
  if (dimsEl) {
    dimsEl.textContent = `${layout.totalWidth.toLocaleString()} × ${layout.totalHeight.toLocaleString()}`;
  }
  const hostEl = _infoEl.querySelector(".qs-stage-host");
  const dotEl = _infoEl.querySelector(".qs-stage-dot");
  let hostLabel = "";
  if (_doc.baseImages.length > 1) {
    hostLabel = `${_doc.baseImages.length} stitched`;
  } else if (_doc.url) {
    try {
      hostLabel = new URL(_doc.url).hostname.replace(/^www\./, "");
    } catch {}
  } else if (_doc.blankSize) {
    hostLabel = "blank canvas";
  }
  if (hostEl && dotEl) {
    hostEl.textContent = hostLabel;
    hostEl.hidden = !hostLabel;
    dotEl.hidden = !hostLabel;
  }
}

// ─── Highlighter Smart Line Detection ─────────────────────────────────

function ensureBaseSampleCanvas() {
  const key = JSON.stringify({
    b: _doc.baseImages,
    f: _doc.frame,
    t: _doc.transform,
    fl: _doc.filters,
    bl: _doc.blankSize,
  });
  if (_fitKey === key && _fitCanvas) return _fitCanvas;
  if (!_fitCanvas) _fitCanvas = document.createElement("canvas");
  const baseOnlyDoc = { ..._doc, layers: [], selectedLayerId: null };
  renderStudioCanvas(_fitCanvas, baseOnlyDoc, _assets, { showSelection: false });
  _fitCtx = _fitCanvas.getContext("2d", { willReadFrequently: true });
  _fitKey = key;
  return _fitCanvas;
}

function fitTextLine(x, y) {
  try {
    const sample = ensureBaseSampleCanvas();
    if (!sample || !_fitCtx) return null;
    const iw = sample.width;
    const ih = sample.height;
    const reach = Math.round(Math.max(90, Math.min(220, iw / 12)));
    const bw = Math.min(iw, reach * 2);
    const bx = Math.round(Math.max(0, Math.min(iw - bw, x - bw / 2)));
    const by = Math.round(Math.max(0, y - reach));
    const bh = Math.min(ih - by, Math.round(y + reach) - by);
    if (bw < 8 || bh < 8) return null;
    const data = _fitCtx.getImageData(bx, by, bw, bh).data;

    const luma = new Uint8Array(bw * bh);
    const hist = new Uint32Array(32);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const l = (data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19) >> 8;
      luma[j] = l;
      hist[l >> 3]++;
    }
    let mode = 0;
    for (let i = 1; i < 32; i++) if (hist[i] > hist[mode]) mode = i;
    const bg = mode * 8 + 4;

    const ink = new Uint8Array(bh);
    const need = Math.max(2, Math.round(bw * 0.012));
    for (let r = 0; r < bh; r++) {
      let n = 0;
      for (let c = 0, o = r * bw; c < bw; c++) if (Math.abs(luma[o + c] - bg) > 42) n++;
      ink[r] = n >= need ? 1 : 0;
    }

    let row = Math.round(y - by);
    if (!ink[row]) {
      let found = -1;
      for (let d = 1; d <= 10 && found < 0; d++) {
        if (ink[row - d]) found = row - d;
        else if (ink[row + d]) found = row + d;
      }
      if (found < 0) return null;
      row = found;
    }
    const GAP = 2;
    let top = row;
    for (let r = row - 1, gap = 0; r >= 0; r--) {
      if (ink[r]) {
        top = r;
        gap = 0;
      } else if (++gap > GAP) break;
    }
    let bottom = row;
    for (let r = row + 1, gap = 0; r < bh; r++) {
      if (ink[r]) {
        bottom = r;
        gap = 0;
      } else if (++gap > GAP) break;
    }
    const h = bottom - top + 1;
    if (h < 6 || top <= 1 || bottom >= bh - 2 || h > reach * 1.2) return null;
    return { cy: by + (top + bottom) / 2, h };
  } catch {
    return null;
  }
}

function fitWidth(h) {
  return Math.round(Math.max(10, Math.min(200, h * 1.34 + 4)));
}

function sampleHighlighterBlend(x, y) {
  try {
    ensureBaseSampleCanvas();
    if (!_fitCtx) return "multiply";
    const sx = clamp(Math.round(x), 0, Math.max(0, _fitCanvas.width - 1));
    const sy = clamp(Math.round(y), 0, Math.max(0, _fitCanvas.height - 1));
    const px = _fitCtx.getImageData(sx, sy, 1, 1).data;
    return (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255 < 0.35 ? "screen" : "multiply";
  } catch {
    return "multiply";
  }
}

function constrainPoint(x1, y1, x2, y2, kind) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (kind === "line") {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.max(10, Math.round(Math.hypot(dx, dy) / 10) * 10);
    return { x: Math.round(x1 + Math.cos(angle) * len), y: Math.round(y1 + Math.sin(angle) * len) };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: x1 + (dx < 0 ? -side : side), y: y1 + (dy < 0 ? -side : side) };
}

function cancelPendingHighlight() {
  if (!_hlPending) return false;
  _hlPending = false;
  _draftLayer = null;
  renderCanvas();
  return true;
}

// ─── Tool & Style Management ──────────────────────────────────────────

function getActiveStyleTarget() {
  if (_currentTool === "select" && _doc.selectedLayerId) {
    const sel = findLayer(_doc, _doc.selectedLayerId);
    if (sel && sel.type !== "image") return sel;
  }
  return null;
}

function styleScope(tool, layer) {
  const t = layer ? layer.type : tool;
  return {
    tool: t,
    color: t !== "blur",
    size: t !== "blur" && t !== "crop" && t !== "image" && t !== "spotlight",
    opacity: t !== "blur" && t !== "crop",
    fill: t === "rect" || t === "ellipse" || t === "blur" || t === "text" || t === "select",
    fillLabels: t === "blur" ? ["Mosaic", "Solid"] : t === "text" ? ["Plain", "Pill"] : ["Outline", "Filled"],
    sizeLabel: t === "text" || t === "callout" ? "Text size" : t === "counter" ? "Badge size" : "Thickness",
    line: t === "pen" || t === "arrow" || t === "rect" || t === "ellipse",
    arrow: t === "arrow",
    text: t === "text" || t === "callout",
  };
}

function adoptSelectedStyle(layer) {
  if (!layer || layer.type === "image") return;
  if (layer.color) _currentColor = layer.color;
  if (["rect", "ellipse", "blur", "text"].includes(layer.type)) {
    _fillEnabled = !!layer.fill;
  }
  switchStyleKind(layer.type === "highlighter" || (layer.blendMode && layer.blendMode !== "source-over") ? "marker" : "ink");
  if (layer.dash) _currentDash = layer.dash;
  if (layer.head) _currentHead = layer.head;
  if (layer.type === "text" || layer.type === "callout") {
    _textFont = layer.font || "sans";
    _textBold = layer.bold !== false;
    _textItalic = !!layer.italic;
    if (layer.fontSize) _currentLineWidth = clamp(Math.round((layer.fontSize - 14) / 3.5), 1, 60);
  } else if (typeof layer.lineWidth === "number") {
    _currentLineWidth = layer.lineWidth;
  }
  if (typeof layer.opacity === "number" && layer.type !== "blur") {
    _currentOpacity = layer.opacity;
  }
  syncStylePopover();
}

function selectTool(toolId) {
  if (toolId !== "crop" && cropIsPending()) {
    // Keep the crop the user set up, then carry on to the chosen tool.
    applyCrop().then(() => {
      // A crop too small to apply is dropped rather than retried.
      if (_currentTool === "crop") _cropStart = JSON.stringify(_cropRect);
      if (toolId !== "select" || _currentTool === "crop") selectTool(toolId);
    });
    return;
  }
  if (_hlPending) cancelPendingHighlight();
  if (_textInputOverlay) _textInputOverlay.blur();

  if (toolId === "crop" && !hasWorkspaceContent()) return;

  switchStyleKind(styleKind(toolId));
  if (_currentTool in _dashByTool) _dashByTool[_currentTool] = _currentDash;
  if (toolId in _dashByTool) _currentDash = _dashByTool[toolId];

  if (toolId !== "select" && _doc.selectedLayerId) {
    _doc.selectedLayerId = null;
  }
  _currentTool = toolId;
  _hoverLayerId = null;

  if (toolId === "crop") {
    // Cropping needs the whole picture in view: drawers and popovers step aside.
    if (_leftDrawer || _rightDrawer) {
      _leftDrawer = null;
      _rightDrawer = null;
      syncWingsAndDrawers();
    }
    closePopovers();
    initCropRect();
  } else {
    _cropRect = null;
    hideCropControls();
  }

  _root?.classList.toggle("qs-cropping", _currentTool === "crop");
  if (_canvasEl) {
    _canvasEl.style.cursor = getToolCursor(_currentTool);
  }
  syncToolButtons();
  syncStylePopover();
  syncCropBar();
  updateHistoryUI();
  renderCanvas();
  syncLayersPane();
}

function syncToolButtons() {
  if (!_toolbarEl) return;
  _toolbarEl.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tool === _currentTool);
  });
}

function toggleFill() {
  const sel = getActiveStyleTarget();
  const fillable = sel && ["rect", "ellipse", "blur", "text"].includes(sel.type);
  if (fillable) {
    sel.fill = !sel.fill;
    _fillEnabled = !!sel.fill;
    commit("fill");
  } else {
    _fillEnabled = !_fillEnabled;
    syncStylePopover();
  }
}

// ─── Flash Done Micro-Animation on Action Buttons ─────────────────────

function flashDone(btn, ok) {
  if (!btn || !ok) return;
  if (btn._doneTimers) btn._doneTimers.forEach((id) => clearTimeout(id));
  if (btn._doneRaf) {
    cancelAnimationFrame(btn._doneRaf);
    btn._doneRaf = 0;
  }
  btn._doneTimers = [];

  let overlay = btn.querySelector(":scope > .qs-morph-check");
  if (!overlay) {
    overlay = document.createElement("span");
    overlay.className = "qs-morph-check";
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML =
      '<svg class="qs-morph-svg" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline class="qs-morph-path" points="20 6 9 17 4 12"/></svg>';
    btn.appendChild(overlay);
  }

  btn.classList.remove("is-done-flash");
  void overlay.offsetWidth;
  btn._doneRaf = requestAnimationFrame(() => {
    btn._doneRaf = 0;
    btn.classList.add("is-done-flash");
  });
  btn._doneTimers.push(
    setTimeout(() => {
      btn.classList.remove("is-done-flash");
      btn._doneTimers = null;
    }, 1150),
  );
}

// ─── Crop Workflow ────────────────────────────────────────────────────

function initCropRect() {
  if (!hasWorkspaceContent()) return;
  const layout = computeCanvasLayout(_doc);
  const margin = Math.min(40, Math.round(Math.min(layout.totalWidth, layout.totalHeight) * 0.08));
  _cropRect = {
    x: margin,
    y: margin,
    width: Math.max(40, layout.totalWidth - margin * 2),
    height: Math.max(40, layout.totalHeight - margin * 2),
  };
  _cropAspectKey = "free";
  _cropAspectRatio = null;
  _cropStart = JSON.stringify(_cropRect);
  showCropControls();
}

/** The crop box was moved or resized since the crop tool opened. */
function cropIsPending() {
  return _currentTool === "crop" && !!_cropRect && JSON.stringify(_cropRect) !== _cropStart;
}

/**
 * A crop you set up is not lost by moving on: picking another tool, saving,
 * copying or closing applies it first. Cancel (or Esc) still throws it away.
 */
async function commitPendingCrop() {
  if (cropIsPending()) await applyCrop();
}

/**
 * Quick actions for the selected mark, right above it: duplicate, bring
 * forward, send back, delete. The same things live in Layers and on keys,
 * but this is where the eye already is.
 */
function positionSelectionFloat() {
  const sel = _currentTool === "select" && !_pointerState && _doc.selectedLayerId ? findLayer(_doc, _doc.selectedLayerId) : null;
  const b = sel && !sel.locked ? getLayerBounds(sel) : null;
  if (!b || !_canvasEl || b.width <= 0 || b.height <= 0) {
    if (_selFloatEl) _selFloatEl.hidden = true;
    return;
  }
  if (!_selFloatEl) {
    _selFloatEl = document.createElement("div");
    _selFloatEl.className = "qs-crop-float qs-sel-float";
    _selFloatEl.innerHTML = [
      ["dup", MINI_SVGS.dup, "Duplicate", "Ctrl+D"],
      ["up", MINI_SVGS.up, "Bring forward", ""],
      ["down", MINI_SVGS.down, "Send backward", ""],
      ["del", MINI_SVGS.trash, "Delete", "Del"],
    ]
      .map(([id, svg]) => `<button type="button" class="qs-crop-float-btn${id === "del" ? " is-danger" : ""}" data-sel-act="${id}">${svg}</button>`)
      .join("");
    _selFloatEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    const tips = { dup: ["Duplicate", "Ctrl+D"], up: ["Bring forward", ""], down: ["Send backward", ""], del: ["Delete", "Del"] };
    _selFloatEl.querySelectorAll("[data-sel-act]").forEach((btn) => {
      const [t, k] = tips[btn.dataset.selAct];
      _tip?.attach(btn, t, "", k, 300, _root);
      btn.setAttribute("aria-label", t);
    });
    _selFloatEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sel-act]");
      const id = _doc.selectedLayerId;
      if (!btn || !id) return;
      e.stopPropagation();
      _tip?.hide();
      const act = btn.dataset.selAct;
      let changed = false;
      if (act === "dup") changed = !!duplicateLayer(_doc, id);
      else if (act === "up") changed = reorderLayer(_doc, id, "up");
      else if (act === "down") changed = reorderLayer(_doc, id, "down");
      else if (act === "del") changed = removeLayer(_doc, id);
      if (changed) commit();
    });
    _root.appendChild(_selFloatEl);
  }
  _selFloatEl.classList.toggle("qs-theme-glass-dark", _root?.dataset.tone === "dark");
  _selFloatEl.hidden = false;
  const box = _canvasEl.getBoundingClientRect();
  const k = box.width / Math.max(1, _canvasEl.width);
  const w = _selFloatEl.offsetWidth || 150;
  const h = _selFloatEl.offsetHeight || 40;
  const cx = box.left + (b.x + b.width / 2) * k;
  let y = box.top + b.y * k - h - 12;
  if (y < 72) y = box.top + (b.y + b.height) * k + 12;
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2));
  y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
  _selFloatEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

/** Apply and Cancel ride on the crop box's corner, where the eye already is. */
function positionCropFloat() {
  if (_currentTool !== "crop" || !_cropRect || !_canvasEl) {
    _cropFloatEl?.remove();
    _cropFloatEl = null;
    return;
  }
  if (!_cropFloatEl) {
    _cropFloatEl = document.createElement("div");
    _cropFloatEl.className = "qs-crop-float qs-theme-glass";
    if (_root?.dataset.tone === "dark") _cropFloatEl.classList.add("qs-theme-glass-dark");
    _cropFloatEl.innerHTML = `
      <button type="button" class="qs-crop-float-btn is-apply" aria-label="Apply crop"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>
      <button type="button" class="qs-crop-float-btn" aria-label="Cancel crop"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>`;
    _cropFloatEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    const [apply, cancel] = _cropFloatEl.querySelectorAll("button");
    _tip?.attach(apply, "Apply crop", "Or double-click inside, or press Enter", "Enter", 250, _root);
    _tip?.attach(cancel, "Cancel crop", "", "Esc", 250, _root);
    apply.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip?.hide();
      applyCrop();
    });
    cancel.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip?.hide();
      _cropStart = JSON.stringify(_cropRect);
      selectTool("select");
    });
    _root.appendChild(_cropFloatEl);
  }
  const box = _canvasEl.getBoundingClientRect();
  const k = box.width / Math.max(1, _canvasEl.width);
  const right = box.left + (_cropRect.x + _cropRect.width) * k;
  const bottom = box.top + (_cropRect.y + _cropRect.height) * k;
  const w = _cropFloatEl.offsetWidth || 84;
  const h = _cropFloatEl.offsetHeight || 40;
  // Under the box's bottom-right corner; inside it when there is no room.
  let x = right - w;
  let y = bottom + 10;
  if (y + h > window.innerHeight - 96) y = bottom - h - 10;
  x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
  y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
  _cropFloatEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function setCropRatio(ratioKey) {
  const found = CROP_RATIOS.find((r) => r.id === ratioKey);
  _cropAspectKey = ratioKey;
  _cropAspectRatio = found?.ratio ?? null;
  if (_cropAspectRatio && _canvasEl && _cropRect) {
    const cw = _canvasEl.width;
    const ch = _canvasEl.height;
    let tw = Math.min(_cropRect.width, cw * 0.94);
    let th = tw / _cropAspectRatio;
    if (th > ch * 0.94) {
      th = ch * 0.94;
      tw = th * _cropAspectRatio;
    }
    const cx = _cropRect.x + _cropRect.width / 2;
    const cy = _cropRect.y + _cropRect.height / 2;
    _cropRect = clampCropRect(
      { x: Math.round(cx - tw / 2), y: Math.round(cy - th / 2), width: Math.round(tw), height: Math.round(th) },
      cw,
      ch,
      20,
    );
    renderCanvas();
  }
  syncCropBar();
}

function showCropControls() {
  if (!_root || !_cropRect) return;
  if (!_cropControlsEl) {
    _cropControlsEl = document.createElement("div");
    _cropControlsEl.className = "qs-guide qs-annotate-toolbar qs-crop-controls qs-theme-glass";
    _cropControlsEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    _cropControlsEl.innerHTML = `
      <div class="qs-crop-meta">
        <span class="qs-crop-dim">
          <svg class="qs-crop-meta-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6.5 2v14a1.5 1.5 0 0 0 1.5 1.5H22"/>
            <path d="M17.5 22V8a1.5 1.5 0 0 0-1.5-1.5H2"/>
          </svg>
          <span class="qs-crop-dim-val"></span>
          <span class="qs-crop-unit">PX</span>
        </span>
      </div>
      <div class="qs-crop-ratios">
        ${CROP_RATIOS.map((r) => `<button type="button" class="qs-guide-btn pill qs-crop-ratio-btn" data-ratio="${r.id}">${r.label}</button>`).join("")}
      </div>
      <div class="qs-crop-actions">
        <button type="button" class="qs-guide-btn pill qs-crop-apply-btn">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          <span>Apply</span>
        </button>
        <button type="button" class="qs-guide-btn pill qs-crop-cancel-btn">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          <span>Cancel</span>
        </button>
      </div>`;

    const applyBtn = _cropControlsEl.querySelector(".qs-crop-apply-btn");
    const cancelBtn = _cropControlsEl.querySelector(".qs-crop-cancel-btn");
    _tip?.attach(applyBtn, "Apply Crop", "", "Enter", 250, _root);
    _tip?.attach(cancelBtn, "Cancel Crop", "", "Esc", 250, _root);

    _cropControlsEl.querySelectorAll(".qs-crop-ratio-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        setCropRatio(b.dataset.ratio);
      });
    });
    applyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip?.hide();
      applyCrop();
    });
    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip?.hide();
      _cropStart = JSON.stringify(_cropRect);
      selectTool("select");
    });
    _root.appendChild(_cropControlsEl);
    syncTheme();
  }
  syncCropBar();
}

function hideCropControls() {
  if (_cropControlsEl) {
    _cropControlsEl.remove();
    _cropControlsEl = null;
  }
  _cropFloatEl?.remove();
  _cropFloatEl = null;
  _cropAspectKey = "free";
  _cropAspectRatio = null;
}

function syncCropBar() {
  if (!_cropControlsEl || !_cropRect) return;
  const dimVal = _cropControlsEl.querySelector(".qs-crop-dim-val");
  if (dimVal) dimVal.textContent = `${Math.round(_cropRect.width)} × ${Math.round(_cropRect.height)}`;
  _cropControlsEl.querySelectorAll(".qs-crop-ratio-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.ratio === _cropAspectKey);
  });
}

async function applyCrop() {
  if (!_cropRect || !_canvasEl || !hasWorkspaceContent()) return;
  const r = clampCropRect(_cropRect, _canvasEl.width, _canvasEl.height, 20);
  if (!r || r.width < 20 || r.height < 20) return;

  const isSimpleSingle =
    _doc.baseImages.length === 1 &&
    !_doc.blankSize &&
    (_doc.frame.padding || 0) === 0 &&
    (_doc.frame.windowStyle || "none") === "none" &&
    (_doc.frame.aspectRatio || "auto") === "auto" &&
    (_doc.transform.rotation || 0) === 0 &&
    !_doc.transform.flipH &&
    !_doc.transform.flipV;

  if (isSimpleSingle) {
    const baseImg = _doc.baseImages[0];
    const origCrop = baseImg.crop || { x: 0, y: 0, width: baseImg.width, height: baseImg.height };
    baseImg.crop = {
      x: Math.round(origCrop.x + r.x),
      y: Math.round(origCrop.y + r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
    for (const l of _doc.layers) {
      moveLayerBy(l, -r.x, -r.y);
    }
  } else {
    const full = document.createElement("canvas");
    renderStudioCanvas(full, _doc, _assets, { showSelection: false });
    const cropped = document.createElement("canvas");
    cropped.width = r.width;
    cropped.height = r.height;
    cropped.getContext("2d").drawImage(full, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
    const blob = await canvasToBlob(cropped, "image/png");
    const asset = await registerAssetFromItem({ blob, name: _doc.title || "Cropped" });
    _doc.baseImages = [{ assetId: asset.assetId, name: asset.name, width: asset.width, height: asset.height }];
    _doc.blankSize = null;
    _doc.layers = [];
    _doc.selectedLayerId = null;
    _doc.transform = { ...DEFAULT_TRANSFORM };
    _doc.filters = { ...DEFAULT_FILTERS };
    _doc.frame = { ..._doc.frame, padding: 0, radius: 0, shadow: 0, border: 0, windowStyle: "none", aspectRatio: "auto", bgId: "transparent", customMode: "preset" };
  }

  _cropRect = null;
  hideCropControls();
  _currentTool = "select";
  _zoom = null;
  commit("crop");
  chooseOpeningZoom();
  syncToolButtons();
  notify(`Cropped to ${r.width} × ${r.height}`);
}

function hitTestCrop(x, y) {
  if (!_cropRect || _currentTool !== "crop") return null;
  const { x: cx, y: cy, width: cw, height: ch } = _cropRect;
  const hitR = 16 / Math.max(0.2, currentScale());
  if (Math.hypot(x - cx, y - cy) <= hitR) return "crop-tl";
  if (Math.hypot(x - (cx + cw), y - cy) <= hitR) return "crop-tr";
  if (Math.hypot(x - (cx + cw), y - (cy + ch)) <= hitR) return "crop-br";
  if (Math.hypot(x - cx, y - (cy + ch)) <= hitR) return "crop-bl";
  if (Math.hypot(x - (cx + cw / 2), y - cy) <= hitR) return "crop-t";
  if (Math.hypot(x - (cx + cw), y - (cy + ch / 2)) <= hitR) return "crop-r";
  if (Math.hypot(x - (cx + cw / 2), y - (cy + ch)) <= hitR) return "crop-b";
  if (Math.hypot(x - cx, y - (cy + ch / 2)) <= hitR) return "crop-l";
  if (x >= cx && x <= cx + cw && y >= cy && y <= cy + ch) return "crop-move";
  return null;
}

// ─── Inline Text / Callout Editor ─────────────────────────────────────

function getScreenCoords(canvasX, canvasY) {
  const rect = _canvasEl.getBoundingClientRect();
  return {
    x: Math.round(rect.left + canvasX * (rect.width / Math.max(1, _canvasEl.width))),
    y: Math.round(rect.top + canvasY * (rect.height / Math.max(1, _canvasEl.height))),
  };
}

function spawnInlineTextInput(canvasX, canvasY, existingLayer = null) {
  if (_textInputOverlay) {
    _textInputOverlay.remove();
    _textInputOverlay = null;
  }
  const targetX = existingLayer ? existingLayer.x : canvasX;
  const targetY = existingLayer ? existingLayer.y : canvasY;
  const pos = getScreenCoords(targetX, targetY);
  const scale = currentScale();
  const baseFontSize = existingLayer
    ? existingLayer.fontSize || 28
    : Math.round(14 + _currentLineWidth * 3.5);
  const fontSpec = existingLayer || { font: _textFont, bold: _textBold, italic: _textItalic };
  const color = existingLayer ? existingLayer.color : _currentColor;
  const isCallout = existingLayer ? existingLayer.type === "callout" : _currentTool === "callout";
  const screenFontSize = Math.max(14, Math.round(baseFontSize * scale));

  const inkIsLight = luminance(color) > 0.55;
  const glassFill = inkIsLight ? "rgba(22, 23, 31, 0.82)" : "rgba(252, 252, 255, 0.86)";
  const inkOnGlass = inkIsLight ? "#fff" : "#141522";
  const glassEdge = inkIsLight
    ? "inset 0 1px 0 rgba(255,255,255,0.22), inset 0 0 0 1px rgba(255,255,255,0.14), 0 0 0 1px rgba(0,0,0,0.35), 0 14px 30px -12px rgba(0,0,0,0.6)"
    : "inset 0 1px 0 rgba(255,255,255,0.9), inset 0 0 0 1px rgba(20,24,50,0.1), 0 0 0 1px rgba(20,24,50,0.06), 0 14px 30px -12px rgba(20,24,50,0.4)";

  const input = document.createElement("textarea");
  input.rows = 1;
  input.placeholder = isCallout ? "Type callout..." : "Type text...";
  if (existingLayer) input.value = existingLayer.text || "";
  input.style.cssText = `
    position: fixed;
    left: ${clamp(pos.x - 6, 12, window.innerWidth - 180)}px;
    top: ${clamp(pos.y - 4, 12, window.innerHeight - 60)}px;
    z-index: 2147483652;
    font-family: ${TEXT_FONTS[fontSpec.font] || TEXT_FONTS.sans};
    font-size: ${screenFontSize}px;
    font-weight: ${fontSpec.bold === false ? 500 : 700};
    font-style: ${fontSpec.italic ? "italic" : "normal"};
    line-height: 1.25;
    color: ${color};
    caret-color: ${inkOnGlass};
    background: ${glassFill};
    backdrop-filter: blur(18px) saturate(170%);
    -webkit-backdrop-filter: blur(18px) saturate(170%);
    border: none;
    border-radius: 12px;
    padding: 4px 11px;
    outline: none;
    box-shadow: ${glassEdge};
    min-width: 150px;
    max-width: min(440px, 90vw);
    resize: none;
    overflow: hidden;
  `;
  _root.appendChild(input);
  _textInputOverlay = input;

  const autoSize = () => {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  };
  autoSize();
  input.addEventListener("input", autoSize);

  let settled = false;
  const finish = (save) => {
    if (settled) return;
    settled = true;
    const val = input.value.trim();
    input.remove();
    if (_textInputOverlay === input) _textInputOverlay = null;
    if (!save) return;
    if (!val) {
      if (existingLayer) {
        removeLayer(_doc, existingLayer.id);
        commit("text-delete");
      }
      return;
    }
    if (existingLayer) {
      existingLayer.text = val;
      existingLayer.name = val.split("\n")[0].slice(0, 26) || existingLayer.name;
      commit("text-edit");
    } else {
      addLayer(_doc, {
        type: isCallout ? "callout" : "text",
        name: val.split("\n")[0].slice(0, 26),
        x: targetX,
        y: targetY,
        text: val,
        color: _currentColor,
        fontSize: baseFontSize,
        opacity: _currentOpacity,
        fill: isCallout ? true : _fillEnabled,
        font: _textFont,
        bold: _textBold,
        italic: _textItalic,
        align: "left",
      });
      selectTool("select");
      commit();
    }
  };

  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("pointerdown", (e) => e.stopPropagation());

  setTimeout(() => {
    input.focus();
    if (existingLayer) input.select();
  }, 20);
}

// ─── Canvas Pointer Handlers ──────────────────────────────────────────

function clientToCanvas(e) {
  const rect = _canvasEl.getBoundingClientRect();
  return {
    x: Math.round((e.clientX - rect.left) * (_canvasEl.width / Math.max(1, rect.width))),
    y: Math.round((e.clientY - rect.top) * (_canvasEl.height / Math.max(1, rect.height))),
  };
}

function onCanvasPointerDown(e) {
  if (e.button !== 0 || !hasWorkspaceContent()) return;
  closePopovers();
  if (_textInputOverlay) {
    _textInputOverlay.blur();
    return;
  }

  const pt = clientToCanvas(e);
  const inv = 1 / Math.max(0.2, currentScale());

  // Second click of click-to-click highlighter
  if (_hlPending && _draftLayer) {
    const pts = _draftLayer.points;
    const end = pts[pts.length - 1];
    if (Math.hypot(end.x - pts[0].x, end.y - pts[0].y) < 4) {
      cancelPendingHighlight();
    } else {
      const finished = { ..._draftLayer };
      delete finished._raw;
      delete finished._free;
      delete finished._userLw;
      delete finished._cy;
      delete finished._sy;
      _draftLayer = null;
      _hlPending = false;
      addLayer(_doc, finished);
      _doc.selectedLayerId = null;
      // Every new shape is its own undo step (no coalescing key).
      commit();
    }
    return;
  }

  // Crop mode
  if (_currentTool === "crop" && _cropRect) {
    const action = hitTestCrop(pt.x, pt.y);
    if (action) {
      _pointerState = { kind: "crop", mode: action, start: pt, orig: { ..._cropRect } };
    } else {
      _cropRect = { x: pt.x, y: pt.y, width: 0, height: 0 };
      _pointerState = { kind: "crop", mode: "crop-new", start: pt, orig: { ..._cropRect } };
    }
    _canvasEl.setPointerCapture(e.pointerId);
    return;
  }

  // Handles on selected layer
  const selected = _doc.selectedLayerId ? findLayer(_doc, _doc.selectedLayerId) : null;
  const isFree = _currentTool === "pen" || _currentTool === "highlighter";
  if (selected && !selected.locked && !isFree) {
    const h = hitTestHandle(selected, pt.x, pt.y, 14 * inv);
    if (h) {
      _pointerState = {
        kind: "resize",
        layerId: selected.id,
        handleId: h.id,
        start: pt,
        orig: deepClone(selected),
        moved: false,
      };
      _canvasEl.setPointerCapture(e.pointerId);
      return;
    }
  }

  const hit = hitTestLayers(_doc, pt.x, pt.y, 12 * inv);

  if (_currentTool === "select") {
    _doc.selectedLayerId = hit ? hit.id : null;
    if (hit) adoptSelectedStyle(hit);
    renderCanvas();
    updateHistoryUI();
    syncLayersPane();
    if (hit && !hit.locked) {
      _pointerState = { kind: "move", layerId: hit.id, last: pt, moved: false };
      _canvasEl.setPointerCapture(e.pointerId);
    }
    return;
  }

  // If drawing tool armed and user grabs the currently selected non-freehand layer, allow moving it directly
  if (hit && hit.id === _doc.selectedLayerId && !isFree && !hit.locked) {
    _pointerState = { kind: "move", layerId: hit.id, last: pt, moved: false };
    _canvasEl.setPointerCapture(e.pointerId);
    return;
  }

  _doc.selectedLayerId = null;

  // Click-place tools
  if (_currentTool === "counter") {
    const baseDim = _lastLayout?.baseDim || 1000;
    const radius = Math.max(15, Math.round((11 + _currentLineWidth) * Math.max(1, baseDim / 1100)));
    addLayer(_doc, {
      type: "counter",
      x: pt.x,
      y: pt.y,
      radius,
      lineWidth: _currentLineWidth,
      color: _currentColor,
      number: _doc.stepCounter,
      opacity: _currentOpacity,
    });
    commit("counter");
    return;
  }

  if (_currentTool === "text" || _currentTool === "callout") {
    spawnInlineTextInput(pt.x, pt.y);
    return;
  }

  // Drag-draw tools
  if (_currentTool === "pen") {
    _draftLayer = {
      id: nextLayerId("pen"),
      type: "pen",
      visible: true,
      locked: false,
      color: _currentColor,
      lineWidth: _currentLineWidth,
      opacity: _currentOpacity,
      blendMode: "source-over",
      pressure: _currentDash === "solid",
      dash: _currentDash,
      points: [{ x: pt.x, y: pt.y, p: 1 }],
    };
  } else if (_currentTool === "highlighter") {
    const blend = sampleHighlighterBlend(pt.x, pt.y);
    const fit = e.altKey ? null : fitTextLine(pt.x, pt.y);
    const cy = fit ? fit.cy : pt.y;
    _draftLayer = {
      id: nextLayerId("highlighter"),
      type: "highlighter",
      visible: true,
      locked: false,
      color: _currentColor,
      lineWidth: fit ? fitWidth(fit.h) : _currentLineWidth,
      opacity: _currentOpacity,
      blendMode: blend,
      points: [{ x: pt.x, y: cy }],
      _raw: [{ x: pt.x, y: pt.y }],
      _free: !!e.altKey,
      _userLw: _currentLineWidth,
      _cy: cy,
      _sy: pt.y,
    };
  } else if (_currentTool === "arrow") {
    _draftLayer = {
      id: nextLayerId("arrow"),
      type: "arrow",
      visible: true,
      locked: false,
      color: _currentColor,
      lineWidth: _currentLineWidth,
      opacity: _currentOpacity,
      dash: _currentDash,
      head: _currentHead,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    };
  } else {
    _draftLayer = {
      id: nextLayerId(_currentTool),
      type: _currentTool,
      visible: true,
      locked: false,
      color: _currentTool === "spotlight" ? "#ffffff" : _currentColor,
      lineWidth: _currentLineWidth,
      opacity: _currentTool === "blur" ? 1 : _currentOpacity,
      fill: _fillEnabled,
      dash: _currentDash,
      x: pt.x,
      y: pt.y,
      width: 0,
      height: 0,
    };
  }
  _pointerState = { kind: "draw", start: pt, startTime: Date.now() };
  _canvasEl.setPointerCapture(e.pointerId);
  renderCanvas();
}

function onCanvasPointerMove(e) {
  if (!_root || !hasWorkspaceContent() || !_canvasEl) return;
  const pt = clientToCanvas(e);
  const inv = 1 / Math.max(0.2, currentScale());

  if (!_pointerState) {
    // Click-to-click highlight preview
    if (_hlPending && _draftLayer) {
      const start = _draftLayer.points[0];
      const tol = Math.max(12, _draftLayer.lineWidth * 0.8);
      let end;
      if (e.shiftKey) end = constrainPoint(start.x, start.y, pt.x, pt.y, "line");
      else if (!e.altKey && Math.abs(pt.y - _draftLayer._sy) <= tol) end = { x: pt.x, y: start.y };
      else end = { x: pt.x, y: pt.y };
      _draftLayer.points = [start, end];
      renderCanvas();
      return;
    }

    if (e.target !== _canvasEl) {
      if (_hoverLayerId) {
        _hoverLayerId = null;
        renderCanvas();
      }
      return;
    }

    if (_currentTool === "crop") {
      const act = hitTestCrop(pt.x, pt.y);
      const map = {
        "crop-tl": "nwse-resize",
        "crop-br": "nwse-resize",
        "crop-tr": "nesw-resize",
        "crop-bl": "nesw-resize",
        "crop-t": "ns-resize",
        "crop-b": "ns-resize",
        "crop-l": "ew-resize",
        "crop-r": "ew-resize",
        "crop-move": "move",
      };
      _canvasEl.style.cursor = map[act] || "crosshair";
      return;
    }

    if (_currentTool === "select") {
      const sel = _doc.selectedLayerId ? findLayer(_doc, _doc.selectedLayerId) : null;
      const h = sel && !sel.locked ? hitTestHandle(sel, pt.x, pt.y, 14 * inv) : null;
      if (h) {
        _canvasEl.style.cursor = h.cursor;
        if (_hoverLayerId) {
          _hoverLayerId = null;
          renderCanvas();
        }
      } else {
        const hit = hitTestLayers(_doc, pt.x, pt.y, 12 * inv);
        _canvasEl.style.cursor = hit ? "move" : "default";
        const nextHover = hit && hit.id !== _doc.selectedLayerId ? hit.id : null;
        if (nextHover !== _hoverLayerId) {
          _hoverLayerId = nextHover;
          renderCanvas();
        }
      }
    } else {
      _canvasEl.style.cursor = getToolCursor(_currentTool);
    }
    return;
  }

  // Active crop drag
  if (_pointerState.kind === "crop" && _cropRect) {
    const cw = _canvasEl.width;
    const ch = _canvasEl.height;
    const dx = pt.x - _pointerState.start.x;
    const dy = pt.y - _pointerState.start.y;
    const o = _pointerState.orig;
    const minSize = 20;

    if (_pointerState.mode === "crop-move") {
      _cropRect = {
        x: clamp(o.x + dx, 0, cw - o.width),
        y: clamp(o.y + dy, 0, ch - o.height),
        width: o.width,
        height: o.height,
      };
    } else if (_pointerState.mode === "crop-new") {
      let x = clamp(Math.min(_pointerState.start.x, pt.x), 0, cw);
      let y = clamp(Math.min(_pointerState.start.y, pt.y), 0, ch);
      let w = Math.max(minSize, Math.min(cw - x, Math.abs(pt.x - _pointerState.start.x)));
      let h = Math.max(minSize, Math.min(ch - y, Math.abs(pt.y - _pointerState.start.y)));
      if (_cropAspectRatio) {
        h = Math.max(minSize, Math.round(w / _cropAspectRatio));
        if (y + h > ch) {
          h = ch - y;
          w = Math.round(h * _cropAspectRatio);
        }
      }
      _cropRect = { x, y, width: w, height: h };
    } else {
      let l = o.x;
      let t = o.y;
      let r = o.x + o.width;
      let b = o.y + o.height;
      const m = _pointerState.mode;
      if (m.includes("l")) l = clamp(o.x + dx, 0, r - minSize);
      if (m.includes("r")) r = clamp(o.x + o.width + dx, l + minSize, cw);
      if (m.includes("t")) t = clamp(o.y + dy, 0, b - minSize);
      if (m.includes("b")) b = clamp(o.y + o.height + dy, t + minSize, ch);
      if (m === "crop-t" || m === "crop-b" || m === "crop-l" || m === "crop-r") {
        _cropAspectKey = "free";
        _cropAspectRatio = null;
      } else if (_cropAspectRatio) {
        const nw = r - l;
        const nh = Math.max(minSize, Math.round(nw / _cropAspectRatio));
        if (m.includes("t")) t = clamp(b - nh, 0, b - minSize);
        else b = clamp(t + nh, t + minSize, ch);
      }
      _cropRect = { x: l, y: t, width: r - l, height: b - t };
    }
    syncCropBar();
    renderCanvas();
    return;
  }

  // Active layer move
  if (_pointerState.kind === "move") {
    const layer = findLayer(_doc, _pointerState.layerId);
    if (!layer) return;
    const dx = pt.x - _pointerState.last.x;
    const dy = pt.y - _pointerState.last.y;
    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
      moveLayerBy(layer, dx, dy);
      _pointerState.last = pt;
      _pointerState.moved = true;
      renderCanvas();
    }
    return;
  }

  // Active layer handle resize
  if (_pointerState.kind === "resize") {
    const layer = findLayer(_doc, _pointerState.layerId);
    if (!layer) return;
    const dx = pt.x - _pointerState.start.x;
    const dy = pt.y - _pointerState.start.y;
    applyHandleDrag(layer, _pointerState.orig, _pointerState.handleId, pt.x, pt.y, dx, dy, e.shiftKey);
    _pointerState.moved = true;
    renderCanvas();
    return;
  }

  // Active drawing
  if (_pointerState.kind === "draw" && _draftLayer) {
    if (_draftLayer.type === "pen") {
      const pts = _draftLayer.points;
      const last = pts[pts.length - 1];
      const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
      if (dist >= 2.2) {
        // Gentle velocity-based pressure simulation (0.55 .. 1.15)
        const p = clamp(1.12 - dist / 42, 0.52, 1.15);
        pts.push({ x: pt.x, y: pt.y, p });
      }
    } else if (_draftLayer.type === "highlighter") {
      _draftLayer._raw.push({ x: pt.x, y: pt.y });
      const start = _draftLayer.points[0];
      const tol = Math.max(12, _draftLayer.lineWidth * 0.85);
      if (!e.altKey && !_draftLayer._free && Math.abs(pt.y - _draftLayer._sy) <= tol) {
        _draftLayer.points = [start, { x: pt.x, y: _draftLayer._cy }];
      } else {
        _draftLayer._free = true;
        _draftLayer.lineWidth = _draftLayer._userLw;
        const pts = _draftLayer._raw;
        const last = _draftLayer.points[_draftLayer.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
          _draftLayer.points = pts.map((p) => ({ x: p.x, y: p.y }));
        }
      }
    } else if (_draftLayer.type === "arrow") {
      if (e.shiftKey) {
        const snapped = constrainPoint(_draftLayer.x1, _draftLayer.y1, pt.x, pt.y, "line");
        _draftLayer.x2 = snapped.x;
        _draftLayer.y2 = snapped.y;
      } else {
        _draftLayer.x2 = pt.x;
        _draftLayer.y2 = pt.y;
      }
    } else {
      let w = pt.x - _pointerState.start.x;
      let h = pt.y - _pointerState.start.y;
      if (e.shiftKey) {
        const s = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * s;
        h = Math.sign(h || 1) * s;
      }
      _draftLayer.x = w < 0 ? _pointerState.start.x + w : _pointerState.start.x;
      _draftLayer.y = h < 0 ? _pointerState.start.y + h : _pointerState.start.y;
      _draftLayer.width = Math.abs(w);
      _draftLayer.height = Math.abs(h);
    }
    renderCanvas();
  }
}

function onCanvasPointerUp(e) {
  if (!_pointerState) return;
  try {
    _canvasEl?.releasePointerCapture(e.pointerId);
  } catch {}
  const st = _pointerState;
  _pointerState = null;

  if (st.kind === "move" || st.kind === "resize") {
    if (st.moved) commit(st.kind);
    return;
  }

  if (st.kind === "draw" && _draftLayer) {
    const finished = _draftLayer;
    // Click-to-click highlight mode: quick click (< 240ms and < 6px drag) drops anchor
    if (finished.type === "highlighter" && !e.altKey) {
      const start = finished._raw[0];
      const end = finished._raw[finished._raw.length - 1];
      const moved = Math.hypot(end.x - start.x, end.y - start.y);
      if (moved < 6 && Date.now() - st.startTime < 260) {
        _hlPending = true;
        finished.points = [{ x: start.x, y: finished._cy }, { x: start.x, y: finished._cy }];
        renderCanvas();
        return;
      }
    }

    _draftLayer = null;
    delete finished._raw;
    delete finished._free;
    delete finished._userLw;
    delete finished._cy;
    delete finished._sy;

    const valid =
      finished.type === "pen" || finished.type === "highlighter"
        ? finished.points.length >= 2
        : finished.type === "arrow"
          ? Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) >= 8
          : Math.abs(finished.width) >= 6 && Math.abs(finished.height) >= 6;

    if (valid) {
      addLayer(_doc, finished);
      if (finished.type === "pen" || finished.type === "highlighter") {
        _doc.selectedLayerId = null;
      }
      // Every new shape is its own undo step: a coalescing key would merge
      // two shapes drawn within 600 ms into one.
      commit();
    } else {
      renderCanvas();
    }
  }
}

function onCanvasDoubleClick(e) {
  if (!hasWorkspaceContent() || !_canvasEl) return;
  const pt = clientToCanvas(e);
  if (_currentTool === "crop" && _cropRect && hitTestCrop(pt.x, pt.y) === "crop-move") {
    applyCrop();
    return;
  }
  const inv = 1 / Math.max(0.2, currentScale());
  const hit = hitTestLayers(_doc, pt.x, pt.y, 12 * inv);
  if (hit && (hit.type === "text" || hit.type === "callout") && !hit.locked) {
    _doc.selectedLayerId = hit.id;
    selectTool("select");
    spawnInlineTextInput(pt.x, pt.y, hit);
  }
}

// ─── Export, Copy, Share & Save to Gallery ────────────────────────────

async function renderCleanExportCanvas(forceOpaqueWhite = false) {
  await commitPendingCrop();
  const out = document.createElement("canvas");
  renderStudioCanvas(out, _doc, _assets, { showSelection: false, forceOpaqueWhite });
  return out;
}

async function handleCopyAnnotated(triggerBtn = null) {
  if (!hasWorkspaceContent()) return false;
  const out = await renderCleanExportCanvas(false);
  const blob = await canvasToBlob(out, "image/png");
  let ok = false;
  if (_adapter?.copyToClipboard) {
    ok = await _adapter.copyToClipboard(blob);
  } else {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      ok = true;
    } catch {
      ok = false;
    }
  }
  if (ok) {
    markSaved();
    if (triggerBtn) flashDone(triggerBtn, true);
    notify("Copied to clipboard", "success");
  } else {
    notify("Clipboard blocked", "error");
  }
  return ok;
}

async function handleSaveAnnotatedFormat(formatId, onProgress = () => {}) {
  if (!hasWorkspaceContent()) return { ok: false, bytes: 0 };
  const settings = (await _adapter?.getOutputSettings?.()) || { ext: "png", quality: 0.92 };
  const fmt = String(formatId || settings.ext || "png").toLowerCase();
  const quality = fmt === "png" || fmt === "ico" ? 1 : clamp(settings.quality || 0.92, 0.5, 0.96);

  onProgress(22);
  await nextPaintFrame();

  const out = await renderCleanExportCanvas(fmt === "jpg" || fmt === "pdf");
  onProgress(52);
  await nextPaintFrame();

  let blob = null;
  let ext = fmt;

  if (fmt === "ico") {
    let w = out.width;
    let h = out.height;
    let icoCanvas = out;
    if (w > ICO_MAX_EDGE || h > ICO_MAX_EDGE) {
      const ratio = Math.min(ICO_MAX_EDGE / w, ICO_MAX_EDGE / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
      icoCanvas = document.createElement("canvas");
      icoCanvas.width = w;
      icoCanvas.height = h;
      const ctx = icoCanvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(out, 0, 0, w, h);
    }
    const pngBlob = await canvasToBlob(icoCanvas, "image/png", 1);
    onProgress(76);
    await nextPaintFrame();
    const icoBytes = encodePngToIco(new Uint8Array(await pngBlob.arrayBuffer()), w, h);
    blob = new Blob([icoBytes], { type: "image/x-icon" });
  } else if (fmt === "pdf") {
    blob = await imageToPdf(out, {
      title: _doc.title || "Screenshot",
      onProgress: (done, total) => onProgress(52 + (done / total) * 36),
    });
    ext = "pdf";
  } else {
    const mime = fmt === "jpg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png";
    ext = fmt === "jpg" ? "jpg" : fmt === "webp" ? "webp" : "png";
    blob = await canvasToBlob(out, mime, quality ?? 0.92);
  }

  if (!blob) return { ok: false, bytes: 0 };
  onProgress(90);
  await nextPaintFrame();

  const filename = _adapter?.getFilename
    ? _adapter.getFilename("annotated", ext, { title: _doc.title, url: _doc.url })
    : `${(_doc.title || "SwiftSelect-annotated").replace(/[^a-z0-9-_]+/gi, "-")}.${ext}`;

  const ok = await (_adapter?.downloadBlob ? _adapter.downloadBlob(blob, filename, ext, "annotated") : false);
  if (ok) markSaved();
  notify(ok ? `Saved as ${ext.toUpperCase()} (${formatBytes(blob.size)})` : "Download failed", ok ? "saved" : "error");
  return { ok, bytes: blob.size, ext };
}

async function handleSaveToGallery(triggerBtn = null) {
  if (!hasWorkspaceContent()) return false;
  const settings = (await _adapter?.getOutputSettings?.()) || { mime: "image/png", quality: 0.92 };
  const out = await renderCleanExportCanvas(settings.mime === "image/jpeg");
  const blob = await canvasToBlob(out, settings.mime || "image/png", settings.quality ?? 0.92);
  const ok = await (_adapter?.saveToGallery?.(blob, {
    type: "annotated",
    width: out.width,
    height: out.height,
    title: (_doc.title || "Annotated Capture").trim(),
    url: _doc.url || "",
  }) ?? false);
  if (ok) {
    markSaved();
    if (triggerBtn) flashDone(triggerBtn, true);
    _adapter?.onSaved?.();
  }
  notify(ok ? "Saved to Gallery" : "Gallery save failed", ok ? "saved" : "error");
  return ok;
}

// ─── Popovers (Style, Download, Add Image) ────────────────────────────

let _setStrokePopoverOpen = () => {};
let _setDownloadPopoverOpen = () => {};
let _setAddPopoverOpen = () => {};

function closePopovers(except = "") {
  if (except !== "style") _setStrokePopoverOpen(false);
  if (except !== "dl") _setDownloadPopoverOpen(false);
  if (except !== "add") _setAddPopoverOpen(false);
}

// ─── Left & Right Liquid Glass Drawers + Wings ────────────────────────

function syncWingsAndDrawers() {
  if (!_root) return;
  const layerCount = _doc.layers.length;
  const badge = _leftWingEl?.querySelector(".qs-wing-badge");
  if (badge) {
    badge.hidden = layerCount === 0;
    badge.textContent = layerCount > 99 ? "99+" : String(layerCount);
  }
  const layersButton = _leftWingEl?.querySelector('[data-wing-left="layers"]');
  if (layersButton) {
    const active = _leftDrawer === "layers";
    layersButton.classList.toggle("active", active);
    layersButton.setAttribute("aria-expanded", String(active));
  }

  _rightWingEl?.querySelectorAll("[data-wing-right]").forEach((btn) => {
    const active = btn.dataset.wingRight === _rightDrawer;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-expanded", String(active));
  });

  if (_leftDrawerEl) {
    const open = _leftDrawer === "layers";
    _leftDrawerEl.classList.toggle("is-open", open);
    _leftDrawerEl.setAttribute("aria-hidden", String(!open));
  }
  if (_rightDrawerEl) {
    const open = !!_rightDrawer;
    _rightDrawerEl.classList.toggle("is-open", open);
    _rightDrawerEl.setAttribute("aria-hidden", String(!open));
    const titles = { frame: "Design", filters: "Adjust" };
    const titleEl = _rightDrawerEl.querySelector(".qs-drawer-title");
    if (titleEl && _rightDrawer) titleEl.textContent = titles[_rightDrawer] || "Studio";
    _rightDrawerEl.querySelectorAll("[data-pane]").forEach((pane) => {
      pane.hidden = pane.dataset.pane !== _rightDrawer;
    });
  }
}

function toggleLeftDrawer(name) {
  closePopovers();
  _leftDrawer = _leftDrawer === name ? null : name;
  if (_leftDrawer) _rightDrawer = null;
  syncWingsAndDrawers();
}

function toggleRightDrawer(name) {
  closePopovers();
  _rightDrawer = _rightDrawer === name ? null : name;
  if (_rightDrawer) _leftDrawer = null;
  syncWingsAndDrawers();
}

function syncAllPanels() {
  syncWingsAndDrawers();
  syncLayersPane();
  syncFramePane();
  syncFiltersPane();
  updateHistoryUI();
  // Panels set slider values directly; repaint every groove to match, and
  // glide each segmented control's key to its current option.
  if (_root) {
    wireRangeFill(_root);
    _root.querySelectorAll(".qs-seg").forEach((g) => slidePill(g, g.querySelector(":scope > button.is-active")));
  }
}

function syncLayersPane() {
  if (!_leftDrawerEl) return;
  const countEl = _leftDrawerEl.querySelector("#qs-layer-count");
  if (countEl) countEl.textContent = `${_doc.layers.length} layer${_doc.layers.length === 1 ? "" : "s"}`;

  const list = _leftDrawerEl.querySelector("#qs-layer-list");
  if (list) {
    const frag = document.createDocumentFragment();
    if (_doc.layers.length === 0) {
      const empty = document.createElement("div");
      empty.className = "qs-empty-mini";
      empty.textContent = hasWorkspaceContent()
        ? "No marks yet. Draw with the tools above, or use Add image to place a picture."
        : "Open an image or start a blank canvas before adding layers.";
      frag.appendChild(empty);
    } else {
      for (let i = _doc.layers.length - 1; i >= 0; i--) {
        const l = _doc.layers[i];
        const row = document.createElement("div");
        row.className = `qs-stack-row${l.id === _doc.selectedLayerId ? " is-selected" : ""}${!l.visible ? " is-hidden-layer" : ""}${l.locked ? " is-locked" : ""}`;
        row.dataset.layerId = l.id;
        row.draggable = true;

        const thumbUrl = l.type === "image" ? _assetThumbs.get(l.assetId) : "";
        const lead = thumbUrl
          ? `<img class="qs-stack-thumb" src="${thumbUrl}" alt="" />`
          : `<span class="qs-stack-glyph" style="${l.color ? `--lc:${escapeHtml(l.color)}` : ""}">${LAYER_SVGS[l.type] || LAYER_SVGS.rect}</span>`;

        // A row is: grip (drag to reorder), what it is, its name (double-click
        // to rename), then the one control people use constantly (show/hide).
        // Lock, duplicate and delete appear on hover or when selected; lock
        // stays visible while a layer is locked so its state is never hidden.
        row.innerHTML = `
          <span class="qs-stack-grip" aria-hidden="true">${MINI_SVGS.grip}</span>
          ${lead}
          <span class="qs-stack-name" title="Double-click to rename"></span>
          <span class="qs-stack-ctrls">
            <button type="button" class="qs-mini-btn qs-stack-more" data-act="dup" aria-label="Duplicate" title="Duplicate">${MINI_SVGS.dup}</button>
            <button type="button" class="qs-mini-btn qs-stack-more is-danger" data-act="del" aria-label="Delete" title="Delete">${MINI_SVGS.trash}</button>
            <button type="button" class="qs-mini-btn qs-stack-lock" data-act="lock" aria-pressed="${l.locked}" aria-label="${l.locked ? "Unlock" : "Lock"}" title="${l.locked ? "Unlock" : "Lock"}">${l.locked ? MINI_SVGS.lock : MINI_SVGS.unlock}</button>
            <button type="button" class="qs-mini-btn qs-stack-eye" data-act="vis" aria-pressed="${!l.visible}" aria-label="${l.visible ? "Hide" : "Show"}" title="${l.visible ? "Hide" : "Show"}">${l.visible ? MINI_SVGS.eye : MINI_SVGS.eyeOff}</button>
          </span>`;
        row.querySelector(".qs-stack-name").textContent = l.name || l.type;
        frag.appendChild(row);
      }
    }

    const baseRow = document.createElement("div");
    baseRow.className = "qs-stack-row is-base";
    baseRow.innerHTML = `
      <span class="qs-stack-grip" aria-hidden="true"></span>
      <span class="qs-stack-glyph">${LAYER_SVGS.frame}</span>
      <span class="qs-stack-name">${_doc.baseImages.length > 1 ? `Screenshots · ${_doc.baseImages.length}` : _doc.baseImages.length ? "Screenshot" : _doc.blankSize ? "Blank canvas" : "Empty"}</span>
      <span class="qs-stack-ctrls"><span class="qs-mini-btn qs-stack-lock is-static" aria-label="Background is locked" title="The background stays put">${MINI_SVGS.lock}</span></span>`;
    frag.appendChild(baseRow);
    list.replaceChildren(frag);
  }

  const props = _leftDrawerEl.querySelector("#qs-layer-props");
  const sel = _doc.selectedLayerId ? findLayer(_doc, _doc.selectedLayerId) : null;
  if (props) {
    props.hidden = !sel;
    if (sel) {
      const opPct = Math.round((sel.opacity ?? 1) * 100);
      props.querySelector("#qs-lp-opacity").value = String(opPct);
      props.querySelector("#qs-lp-opacity-out").textContent = `${opPct}%`;

      const imgOnly = props.querySelector("#qs-lp-image-only");
      const isImg = sel.type === "image";
      imgOnly.hidden = !isImg;
      if (isImg) {
        props.querySelector("#qs-lp-rot").value = String(sel.rotation || 0);
        props.querySelector("#qs-lp-rot-out").textContent = `${sel.rotation || 0}°`;
        props.querySelector("#qs-lp-radius").value = String(sel.radius || 0);
        props.querySelector("#qs-lp-radius-out").textContent = `${sel.radius || 0}px`;
        props.querySelector("#qs-lp-shadow").value = String(sel.shadow || 0);
        props.querySelector("#qs-lp-shadow-out").textContent = `${sel.shadow || 0}%`;
      }
    }
  }
}

function syncFramePane() {
  if (!_rightDrawerEl) return;
  const f = _doc.frame;
  _rightDrawerEl.querySelectorAll("[data-template-id]").forEach((b) => {
    const on = b.dataset.templateId === f.lookId;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  _rightDrawerEl.querySelector("#qs-look-match")?.classList.toggle("is-active", f.lookId === "match");
  const plain = _rightDrawerEl.querySelector("#qs-look-plain");
  plain?.classList.toggle("is-active", f.lookId === "plain");
  plain?.setAttribute("aria-pressed", String(f.lookId === "plain"));
  // One image needs no list; two or more can be ordered and stitched.
  const imagesSec = _rightDrawerEl.querySelector(".qs-images-sec");
  if (imagesSec) imagesSec.hidden = (_doc.baseImages?.length || 0) < 2;
  const baseList = _rightDrawerEl.querySelector("#qs-base-list");
  if (baseList) {
    if (_doc.baseImages.length === 0) {
      baseList.innerHTML = `<div class="qs-empty-mini">${_doc.blankSize ? `Blank canvas · ${_doc.blankSize.width} × ${_doc.blankSize.height}` : "No base images yet"}</div>`;
    } else {
      baseList.replaceChildren(
        ..._doc.baseImages.map((img, i) => {
          const row = document.createElement("div");
          row.className = "qs-stack-row qs-base-row";
          const thumb = _assetThumbs.get(img.assetId) || "";
          row.innerHTML = `
            ${thumb ? `<img class="qs-stack-thumb" src="${thumb}" alt="" />` : `<span class="qs-stack-glyph">${LAYER_SVGS.image}</span>`}
            <span class="qs-stack-meta">
              <span class="qs-stack-name"></span>
              <span class="qs-stack-sub">${img.width.toLocaleString()} × ${img.height.toLocaleString()}</span>
            </span>
            <span class="qs-stack-ctrls">
              ${i > 0 ? `<button type="button" class="qs-mini-btn" data-base-move="left" data-idx="${i}" title="Move earlier">${MINI_SVGS.prev}</button>` : ""}
              ${i < _doc.baseImages.length - 1 ? `<button type="button" class="qs-mini-btn" data-base-move="right" data-idx="${i}" title="Move later">${MINI_SVGS.next}</button>` : ""}
              <button type="button" class="qs-mini-btn is-danger" data-base-remove="${i}" title="Remove">${MINI_SVGS.close}</button>
            </span>`;
          row.querySelector(".qs-stack-name").textContent = img.name || `Image ${i + 1}`;
          return row;
        }),
      );
    }
  }

  const stitchCtrl = _rightDrawerEl.querySelector("#qs-stitch-controls");
  if (stitchCtrl) stitchCtrl.hidden = _doc.baseImages.length < 2;
  _rightDrawerEl.querySelectorAll("[data-stitch-layout]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.stitchLayout === f.stitchLayout);
  });
  const gapSlider = _rightDrawerEl.querySelector("#qs-stitch-gap");
  if (gapSlider) {
    gapSlider.value = String(f.stitchGap ?? 0.4);
    _rightDrawerEl.querySelector("#qs-stitch-gap-out").textContent = `${Number(f.stitchGap ?? 0.4).toFixed(1)}%`;
  }
  const divSwitch = _rightDrawerEl.querySelector("#qs-stitch-divider");
  if (divSwitch) divSwitch.setAttribute("aria-checked", String(!!f.stitchDivider));

  _rightDrawerEl.querySelectorAll("[data-win-style]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.winStyle === f.windowStyle);
  });
  const winTitleWrap = _rightDrawerEl.querySelector("#qs-win-title-wrap");
  const supportsTitle = ["macos-light", "macos-dark", "browser"].includes(f.windowStyle);
  if (winTitleWrap) winTitleWrap.hidden = !supportsTitle;
  const winTitleIn = _rightDrawerEl.querySelector("#qs-win-title");
  if (winTitleIn && document.activeElement !== winTitleIn) {
    winTitleIn.value = f.windowTitle || "";
    winTitleIn.placeholder = "Window title (defaults to the page's address)";
  }

  const bgMode = f.customMode || "preset";
  _rightDrawerEl.querySelectorAll("[data-bg-mode]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.bgMode === bgMode);
  });
  _rightDrawerEl.querySelectorAll("[data-bg-id]").forEach((b) => {
    b.classList.toggle("is-active", bgMode === "preset" && b.dataset.bgId === f.bgId);
  });
  _rightDrawerEl.querySelector("#qs-bg-custom").hidden = bgMode === "preset";
  _rightDrawerEl.querySelector("#qs-bg-grad-only").hidden = bgMode !== "linear";
  _rightDrawerEl.querySelector("#qs-bg-c1").value = f.customColor || "#3b82f6";
  _rightDrawerEl.querySelector("#qs-bg-c2").value = f.customColor2 || "#8b5cf6";
  _rightDrawerEl.querySelector("#qs-bg-angle").value = String(f.customAngle ?? 135);
  _rightDrawerEl.querySelector("#qs-bg-angle-out").textContent = `${f.customAngle ?? 135}°`;

  _rightDrawerEl.querySelectorAll("[data-aspect]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.aspect === f.aspectRatio);
  });

  const setSlider = (id, val, suffix) => {
    const el = _rightDrawerEl.querySelector(`#${id}`);
    const out = _rightDrawerEl.querySelector(`#${id}-out`);
    if (el) el.value = String(val);
    if (out) out.textContent = `${val}${suffix}`;
  };
  setSlider("qs-padding", Number(f.padding ?? 0).toFixed(1), "%");
  setSlider("qs-radius", Number(f.radius ?? 0).toFixed(1), "%");
  setSlider("qs-shadow", Math.round(f.shadow ?? 0), "%");
  setSlider("qs-border", Number(f.border ?? 0), "px");
}

function getFilterTarget() {
  const sel = _doc.selectedLayerId ? findLayer(_doc, _doc.selectedLayerId) : null;
  if (sel && sel.type === "image") {
    if (!sel.filters) sel.filters = { ...DEFAULT_FILTERS };
    return { kind: "layer", layer: sel, filters: sel.filters, label: sel.name || "Image Layer" };
  }
  return { kind: "base", layer: null, filters: _doc.filters, label: "Base Canvas" };
}

function syncFiltersPane() {
  if (!_rightDrawerEl) return;
  const target = getFilterTarget();
  const f = target.filters;
  const badge = _rightDrawerEl.querySelector("#qs-filter-target");
  if (badge) {
    badge.innerHTML =
      target.kind === "layer"
        ? `<span>Target: <b></b></span><button type="button" class="qs-sec-link" id="qs-target-base">Switch to Base</button>`
        : `<span>Target: <b>Base Canvas</b></span>`;
    if (target.kind === "layer") {
      badge.querySelector("b").textContent = target.label;
      badge.querySelector("#qs-target-base")?.addEventListener("click", () => {
        _doc.selectedLayerId = null;
        renderCanvas();
        syncAllPanels();
      });
    }
  }
  const transformSec = _rightDrawerEl.querySelector("#qs-transform-sec");
  if (transformSec) transformSec.hidden = target.kind === "layer";

  _rightDrawerEl.querySelectorAll("[data-filter-preset]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.filterPreset === (f.preset || "original"));
  });

  const bindVal = (key, suffix = "%") => {
    const el = _rightDrawerEl.querySelector(`#qs-f-${key}`);
    const out = _rightDrawerEl.querySelector(`#qs-f-${key}-out`);
    const v = f[key] ?? DEFAULT_FILTERS[key];
    if (el) el.value = String(v);
    if (out) out.textContent = `${v}${suffix}`;
  };
  bindVal("brightness", "%");
  bindVal("contrast", "%");
  bindVal("saturation", "%");
  bindVal("grayscale", "%");

  const resetBtn = _rightDrawerEl.querySelector("#qs-filter-reset");
  if (resetBtn) resetBtn.disabled = isDefaultFilters(f);
}

// ─── Gallery Picker Modal ─────────────────────────────────────────────

function cleanupPickerUrls() {
  for (const url of _pickerState.urls.values()) URL.revokeObjectURL(url);
  _pickerState.urls.clear();
}

const _calm = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function closeGalleryPicker() {
  if (!_pickerModalEl) return;
  const el = _pickerModalEl;
  const wasOpen = _pickerState.open && !el.hidden;
  _pickerState.open = false;
  const done = () => {
    if (_pickerState.open) return;
    el.hidden = true;
    cleanupPickerUrls();
  };
  if (!wasOpen || _calm() || _closing) {
    done();
    return;
  }
  // The sheet sinks back and the veil clears, then it is put away.
  const modal = el.querySelector(".qs-gp-modal");
  modal?.animate(
    [{ opacity: 1, scale: "1", translate: "0 0" }, { opacity: 0, scale: "0.97", translate: "0 10px" }],
    { duration: 180, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
  );
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" })
    .finished.then(done, done)
    .finally(() => {
      el.getAnimations({ subtree: true }).forEach((anim) => anim.cancel());
    });
}

function syncPickerModeUI() {
  if (!_pickerModalEl) return;
  const hasDoc = hasWorkspaceContent();
  _pickerModalEl.querySelectorAll("[data-gp-mode]").forEach((b) => {
    const mode = b.dataset.gpMode;
    b.disabled = !hasDoc && mode !== "open";
    b.classList.toggle("is-active", mode === _pickerState.mode);
  });
}

function renderPickerGrid() {
  if (!_pickerModalEl) return;
  const grid = _pickerModalEl.querySelector("#qs-gp-grid");
  const empty = _pickerModalEl.querySelector("#qs-gp-empty");
  const q = _pickerState.query.trim().toLowerCase();

  const filtered = _pickerState.records.filter((r) => {
    if (r.deletedAt) return false;
    if (_pickerState.filter === "favorites" && !r.favorite) return false;
    if (_pickerState.filter === "recent" && !isRecentRecord(r)) return false;
    if (q) {
      const hay = `${r.title || ""} ${r.url || ""} ${r.type || ""}`.toLowerCase();
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  grid.hidden = filtered.length === 0;
  empty.hidden = filtered.length !== 0;

  const frag = document.createDocumentFragment();
  for (const r of filtered) {
    let url = _pickerState.urls.get(r.id);
    if (!url) {
      if (r.thumbUrl) url = r.thumbUrl;
      else if (r.thumb || r.blob) {
        url = URL.createObjectURL(r.thumb || r.blob);
        _pickerState.urls.set(r.id, url);
      }
    }
    const sel = _pickerState.selected.has(r.id);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `qs-gp-card${sel ? " is-selected" : ""}`;
    card.dataset.id = String(r.id);
    card.setAttribute("aria-pressed", String(sel));
    const meta = [r.width && r.height ? `${r.width} × ${r.height}` : "", r.type ? String(r.type).replace(/-/g, " ") : ""].filter(Boolean).join(" · ");
    card.innerHTML = `
      <span class="qs-gp-thumb">${url ? `<img src="${url}" alt="" loading="lazy" />` : ""}</span>
      <span class="qs-gp-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5l4.2 4.2L18.5 7.5"/></svg></span>
      <span class="qs-gp-text"><span class="qs-gp-name"></span><span class="qs-gp-meta"></span></span>`;
    card.querySelector(".qs-gp-name").textContent = r.title || "Capture";
    card.querySelector(".qs-gp-meta").textContent = meta;
    frag.appendChild(card);
  }
  grid.replaceChildren(frag);

  const count = _pickerState.selected.size;
  const confirmBtn = _pickerModalEl.querySelector("#qs-gp-confirm");
  const countTxt = _pickerModalEl.querySelector("#qs-gp-count");
  confirmBtn.disabled = count === 0;
  confirmBtn.textContent =
    _pickerState.mode === "stitch"
      ? count > 1
        ? `Stitch ${count} Images`
        : "Stitch Image"
      : _pickerState.mode === "layer"
        ? count > 1
          ? `Add ${count} Layers`
          : "Add as Layer"
        : count > 1
          ? `Open & Stitch (${count})`
          : "Open in Annotate";
  countTxt.textContent = count ? `${count} selected` : "Select one or more captures";
}

async function confirmGalleryPickerIds(ids, mode) {
  if (!ids?.length || !_adapter?.loadGalleryItem) return;
  const items = [];
  for (const id of ids) {
    try {
      const loaded = await _adapter.loadGalleryItem(id);
      if (loaded?.blob) {
        items.push({ blob: loaded.blob, name: loaded.title || `Capture ${id}`, url: loaded.url || "" });
      }
    } catch {}
  }
  if (!items.length) {
    notify("Could not load capture from Gallery", "error");
    return;
  }
  await ingestItems(items, mode, { rawFrame: true });
}

async function openGalleryPicker(mode = "open") {
  closePopovers();
  _leftDrawer = null;
  _rightDrawer = null;
  syncWingsAndDrawers();
  if (!_pickerModalEl) buildGalleryPickerModal();
  _pickerState.mode = !hasWorkspaceContent() ? "open" : mode;
  _pickerState.filter = "all";
  _pickerState.query = "";
  _pickerState.selected.clear();
  cleanupPickerUrls();

  syncPickerModeUI();
  _pickerModalEl.querySelector("#qs-gp-search").value = "";
  _pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.gpFilter === "all");
  });

  try {
    _pickerState.records = (await _adapter?.listGallery?.()) || [];
  } catch {
    _pickerState.records = [];
  }

  _pickerState.open = true;
  _pickerModalEl.getAnimations({ subtree: true }).forEach((anim) => anim.cancel());
  _pickerModalEl.hidden = false;
  renderPickerGrid();
  if (!_calm()) {
    // The veil settles over the studio and the sheet rises into place on
    // the spring.
    _pickerModalEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    _pickerModalEl.querySelector(".qs-gp-modal")?.animate(
      [
        { opacity: 0, scale: "0.96", translate: "0 14px" },
        { opacity: 1, scale: "1", translate: "0 0" },
      ],
      { duration: 460, easing: "cubic-bezier(0.34, 1.3, 0.64, 1)" },
    );
  }
  requestAnimationFrame(() => _pickerModalEl?.querySelector("#qs-gp-search")?.focus());
}

function buildGalleryPickerModal() {
  _pickerModalEl = document.createElement("div");
  _pickerModalEl.className = "qs-gp-backdrop";
  _pickerModalEl.hidden = true;
  _pickerModalEl.innerHTML = `
    <div class="qs-gp-modal" role="dialog" aria-modal="true" aria-label="Choose from Swift Gallery">
      <div class="qs-gp-head">
        <h3>Choose from Swift Gallery</h3>
        <button type="button" class="qs-drawer-close" id="qs-gp-close" aria-label="Close gallery picker">${MINI_SVGS.close}</button>
      </div>
      <div class="qs-gp-controls">
        <input type="search" class="qs-gp-search" id="qs-gp-search" placeholder="Search captures…" autocomplete="off" />
        <div class="qs-seg" role="group" aria-label="Filter captures" style="min-width:210px">
          <button type="button" class="is-active" data-gp-filter="all">All</button>
          <button type="button" data-gp-filter="favorites">Favorites</button>
          <button type="button" data-gp-filter="recent">Recent</button>
        </div>
      </div>
      <div class="qs-gp-grid" id="qs-gp-grid"></div>
      <div class="qs-gp-empty" id="qs-gp-empty" hidden>
        No matching captures in Gallery.
        <div style="margin-top:10px">
          <button type="button" class="qs-studio-btn is-primary" id="qs-gp-fallback-device">Add from Device instead</button>
        </div>
      </div>
      <div class="qs-gp-foot">
        <div class="qs-seg" role="group" aria-label="Import mode" style="width:230px">
          <button type="button" class="is-active" data-gp-mode="open">Open</button>
          <button type="button" data-gp-mode="stitch">Stitch</button>
          <button type="button" data-gp-mode="layer">Add Layer</button>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span id="qs-gp-count" style="font-size:11.5px;opacity:0.7"></span>
          <button type="button" class="qs-studio-btn" id="qs-gp-cancel">Cancel</button>
          <button type="button" class="qs-studio-btn is-primary" id="qs-gp-confirm" disabled>Open in Annotate</button>
        </div>
      </div>
    </div>`;

  _pickerModalEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.target === _pickerModalEl) closeGalleryPicker();
  });
  _pickerModalEl.querySelector("#qs-gp-close").addEventListener("click", closeGalleryPicker);
  _pickerModalEl.querySelector("#qs-gp-cancel").addEventListener("click", closeGalleryPicker);
  _pickerModalEl.querySelector("#qs-gp-search").addEventListener("input", (e) => {
    _pickerState.query = e.target.value;
    renderPickerGrid();
  });
  _pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((b) => {
    b.addEventListener("click", () => {
      _pickerState.filter = b.dataset.gpFilter;
      _pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((x) => x.classList.toggle("is-active", x === b));
      renderPickerGrid();
    });
  });
  _pickerModalEl.querySelectorAll("[data-gp-mode]").forEach((b) => {
    b.addEventListener("click", () => {
      if (b.disabled) return;
      _pickerState.mode = b.dataset.gpMode;
      syncPickerModeUI();
      renderPickerGrid();
    });
  });
  _pickerModalEl.querySelector("#qs-gp-grid").addEventListener("click", (e) => {
    const card = e.target.closest(".qs-gp-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    if (_pickerState.selected.has(id)) _pickerState.selected.delete(id);
    else _pickerState.selected.add(id);
    renderPickerGrid();
  });
  _pickerModalEl.querySelector("#qs-gp-grid").addEventListener("dblclick", async (e) => {
    const card = e.target.closest(".qs-gp-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    const mode = _pickerState.mode;
    closeGalleryPicker();
    await confirmGalleryPickerIds([id], mode);
  });
  _pickerModalEl.querySelector("#qs-gp-confirm").addEventListener("click", async () => {
    const ids = [..._pickerState.selected];
    const mode = _pickerState.mode;
    closeGalleryPicker();
    if (ids.length) await confirmGalleryPickerIds(ids, mode);
  });
  _pickerModalEl.querySelector("#qs-gp-fallback-device").addEventListener("click", () => {
    const mode = _pickerState.mode;
    closeGalleryPicker();
    triggerFilePicker(mode);
  });
  _root.appendChild(_pickerModalEl);
}

function triggerFilePicker(mode = "open") {
  closePopovers();
  _leftDrawer = null;
  _rightDrawer = null;
  syncWingsAndDrawers();
  _pendingFileMode = hasWorkspaceContent() ? mode : "open";
  if (_fileInputEl) {
    _fileInputEl.value = "";
    _fileInputEl.click();
  }
}

// ─── Layout & Theme Sync ──────────────────────────────────────────────

function syncTheme() {
  if (!_root || !_toolbarEl) return;
  const stageDark = _adapter?.applyElementTheme
    ? !!_adapter.applyElementTheme(_toolbarEl, _cropControlsEl)
    : (() => {
        const dark =
          document.documentElement?.dataset?.theme === "dark" ||
          (document.documentElement?.dataset?.theme !== "light" &&
            window.matchMedia?.("(prefers-color-scheme: dark)").matches);
        _toolbarEl.classList.remove("qs-theme-glass-dark");
        _toolbarEl.classList.add("qs-theme-glass");
        if (dark) _toolbarEl.classList.add("qs-theme-glass-dark");
        if (_cropControlsEl) {
          _cropControlsEl.classList.remove("qs-theme-glass-dark");
          _cropControlsEl.classList.add("qs-theme-glass");
          if (dark) _cropControlsEl.classList.add("qs-theme-glass-dark");
        }
        return dark;
      })();

  _root.dataset.tone = stageDark ? "dark" : "light";
  const look = typeof _adapter?.getLook === "function" ? _adapter.getLook() : _adapter?.look || "clear";
  _root.dataset.look = look;
  _root.style.setProperty("color-scheme", stageDark ? "dark" : "light");

  if (!_inlineHost) {
    const tint = stageDark ? "rgba(11, 12, 17, 0.82)" : "rgba(244, 245, 249, 0.8)";
    // The blurred backdrop is rebuilt only when it would look different.
    // Rebuilding it on every theme sync made the browser re-rasterise a
    // full-screen blur while the studio was arriving, which showed as a
    // tinted band sweeping down over the picture.
    const bgKey = `${stageDark ? "d" : "l"}|${_stageShot ? _stageShot.length + ":" + _stageShot.slice(-48) : "-"}`;
    if (_root.dataset.bgKey === bgKey) return;
    _root.dataset.bgKey = bgKey;
    _root.querySelector(":scope > .qs-stage-bg")?.remove();
    if (_stageShot) {
      _root.style.setProperty("background", stageDark ? "#0b0c11" : "#f4f5f9", "important");
      _root.style.setProperty("backdrop-filter", "none", "important");
      _root.style.setProperty("-webkit-backdrop-filter", "none", "important");
      const bg = document.createElement("div");
      bg.className = "qs-stage-bg";
      bg.style.cssText = `
        all: initial;
        position: fixed;
        inset: -64px;
        z-index: -1;
        pointer-events: none;
        background:
          linear-gradient(${tint}, ${tint}),
          url("${_stageShot}") center / calc(100% - 128px) calc(100% - 128px) no-repeat;
        filter: blur(28px) saturate(140%);`;
      _root.prepend(bg);
    } else {
      _root.style.setProperty("background", tint, "important");
      _root.style.setProperty("backdrop-filter", "blur(28px) saturate(140%)", "important");
      _root.style.setProperty("-webkit-backdrop-filter", "blur(28px) saturate(140%)", "important");
    }
  }
}

function fitToolbarAndWings() {
  if (!_toolbarEl || !_toolbarEl.isConnected || !_root) return;
  _toolbarEl.style.zoom = "";
  let minL = Infinity;
  let maxR = -Infinity;
  for (const child of _toolbarEl.children) {
    if (!child.offsetWidth) continue;
    minL = Math.min(minL, child.offsetLeft);
    maxR = Math.max(maxR, child.offsetLeft + child.offsetWidth);
  }
  if (Number.isFinite(minL)) {
    const cs = getComputedStyle(_toolbarEl);
    const need = maxR - minL + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const avail = window.innerWidth - 16;
    if (need > avail && need > 0) {
      _toolbarEl.style.zoom = String(Math.max(0.5, avail / need).toFixed(3));
    }
  }

  // Wrap Left/Right wings onto second row if they would collide with the centered toolbar
  const tbRect = _toolbarEl.getBoundingClientRect();
  const lwW = _leftWingEl?.offsetWidth || 0;
  const rwW = _rightWingEl?.offsetWidth || 0;
  const collides = 20 + lwW + 14 > tbRect.left || window.innerWidth - 20 - rwW - 14 < tbRect.right || window.innerWidth <= 720;
  if (collides === _root.classList.contains("qs-wings-wrapped")) return;
  _root.classList.toggle("qs-wings-wrapped", collides);
  if (_zoom == null) applyZoom(); // the stage has more or less room now
}

// ─── History UI Sync ──────────────────────────────────────────────────

let _undoBtn = null;
let _redoBtn = null;
let _clearBtn = null;

function updateHistoryUI() {
  if (_undoBtn) _undoBtn.disabled = !_history.canUndo;
  if (_redoBtn) _redoBtn.disabled = !_history.canRedo;
  if (_clearBtn) {
    _clearBtn.disabled = !hasWorkspaceContent() || _doc.layers.length === 0;
  }
}

// ─── Style Popover Sync (called from buildToolbar) ────────────────────

let syncStylePopover = () => {};

// ─── Build UI ─────────────────────────────────────────────────────────

function buildUI() {
  // Content scripts can survive an extension reload while the editor module
  // is re-imported from a new URL. Clear any stale editor root before making
  // another one, otherwise its floating controls remain visible underneath.
  document.querySelectorAll("#swiftselect-annotate-root").forEach((existingRoot) => {
    if (!_inlineHost?.contains(existingRoot)) existingRoot.remove();
  });

  _root = document.createElement("div");
  _root.id = "swiftselect-annotate-root";
  _root.className = _inlineHost ? "qs-annotate-root qs-inline" : "qs-annotate-root";
  _root.dataset.look = typeof _adapter?.getLook === "function" ? _adapter.getLook() : _adapter?.look || "clear";

  if (!_inlineHost) {
    _root.style.cssText = `
      all: initial;
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      user-select: none;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SS Inter', 'Inter', 'Segoe UI Variable Text', 'Segoe UI', system-ui, Roboto, sans-serif;
      opacity: 0;
      transition: opacity 0.16s cubic-bezier(0.16, 1, 0.3, 1);`;

    if (_adapter?.cssText) {
      const styleTag = document.createElement("style");
      styleTag.id = "qs-annotate-styles";
      styleTag.textContent = _adapter.cssText;
      _root.appendChild(styleTag);
    }
  }

  _tip = createTooltipHelper();

  // Hidden file input for Add from Device
  _fileInputEl = document.createElement("input");
  _fileInputEl.type = "file";
  _fileInputEl.accept = "image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.svg,.bmp,.avif";
  _fileInputEl.multiple = true;
  _fileInputEl.hidden = true;
  _fileInputEl.addEventListener("change", async () => {
    const files = [...(_fileInputEl.files || [])].filter(
      (f) => f && (IMAGE_TYPES.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name || "")),
    );
    _fileInputEl.value = "";
    if (!files.length) return;
    await ingestItems(
      files.map((f) => ({ blob: f, name: f.name || "Image", url: "" })),
      _pendingFileMode,
      { rawFrame: true },
    );
  });
  _root.appendChild(_fileInputEl);

  // ── 1. Exact Original Liquid Glass Annotate Bar ──────────────────────
  const toolbar = document.createElement("div");
  toolbar.className = "qs-guide qs-annotate-toolbar qs-theme-glass";
  toolbar.addEventListener("pointerdown", (e) => e.stopPropagation());
  _toolbarEl = toolbar;

  // Drag grip
  const grip = document.createElement("div");
  grip.className = "qs-annotate-grip";
  grip.innerHTML =
    '<svg viewBox="0 0 10 18" width="10" height="18" fill="currentColor"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="9" r="1.4"/><circle cx="7.5" cy="9" r="1.4"/><circle cx="2.5" cy="15" r="1.4"/><circle cx="7.5" cy="15" r="1.4"/></svg>';
  _tip.attach(grip, "Drag to Move", "", "Double-click resets", 500, _root);
  let gripDrag = null;
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    _tip.hide();
    closePopovers();
    const r = toolbar.getBoundingClientRect();
    gripDrag = { dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - r.top, w: r.width, h: r.height };
    grip.setPointerCapture(e.pointerId);
    toolbar.classList.add("qs-dragging");
  });
  grip.addEventListener("pointermove", (e) => {
    if (!gripDrag) return;
    e.stopPropagation();
    const half = gripDrag.w / 2;
    const cx = clamp(e.clientX - gripDrag.dx, half + 6, window.innerWidth - half - 6);
    const top = clamp(e.clientY - gripDrag.dy, 6, window.innerHeight - gripDrag.h - 6);
    toolbar.style.setProperty("left", `${Math.round(cx)}px`, "important");
    toolbar.style.setProperty("top", `${Math.round(top)}px`, "important");
    toolbar.classList.toggle("qs-popover-up", top > window.innerHeight / 2);
  });
  const endGrip = (e) => {
    if (!gripDrag) return;
    gripDrag = null;
    toolbar.classList.remove("qs-dragging");
    try {
      grip.releasePointerCapture(e.pointerId);
    } catch {}
  };
  grip.addEventListener("pointerup", endGrip);
  grip.addEventListener("pointercancel", endGrip);
  grip.addEventListener("dblclick", () => {
    toolbar.style.removeProperty("left");
    toolbar.style.removeProperty("top");
    toolbar.classList.remove("qs-popover-up");
  });
  toolbar.appendChild(grip);

  // Tools Group
  const toolsGroup = document.createElement("div");
  toolsGroup.className = "qs-annotate-tools";
  for (const t of TOOLS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.tool = t.id;
    btn.innerHTML = t.svg;
    btn.className = `qs-guide-btn circle${t.id === _currentTool ? " active" : ""}`;
    _tip.attach(btn, t.name, t.desc || "", keyHint(t.key), 200, _root);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip.hide();
      selectTool(t.id);
    });
    toolsGroup.appendChild(btn);
  }
  toolbar.appendChild(toolsGroup);

  // Crop is one of the tools: it sits in the tools' well, chosen like them.
  const cropBtn = document.createElement("button");
  cropBtn.type = "button";
  cropBtn.dataset.tool = "crop";
  cropBtn.className = `qs-guide-btn circle${_currentTool === "crop" ? " active" : ""}`;
  cropBtn.innerHTML =
    '<svg class="tool-icon-crop" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="crop-bracket-1" d="M6.5 2v14a1.5 1.5 0 0 0 1.5 1.5H22"/><path class="crop-bracket-2" d="M17.5 22V8a1.5 1.5 0 0 0-1.5-1.5H2"/></svg>';
  _tip.attach(cropBtn, "Crop Image", "", keyHint("C, X"), 200, _root);
  cropBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    selectTool(_currentTool === "crop" ? "select" : "crop");
  });
  toolsGroup.appendChild(cropBtn);

  const sep2 = document.createElement("span");
  sep2.className = "qs-annotate-sep";
  toolbar.appendChild(sep2);

  // Style Chip + Detached Style Popover
  const styleChip = document.createElement("button");
  styleChip.type = "button";
  styleChip.className = "qs-guide-btn circle qs-style-chip qs-stroke-tune-btn";
  styleChip.innerHTML =
    '<span class="qs-style-swatch"><i></i></span><span class="qs-style-lines" aria-hidden="true"><i></i><i></i><i></i></span><svg class="qs-style-caret" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5l3 3 3-3"/></svg>';
  _tip.attach(styleChip, "Style", "Colour, thickness, line, fill, opacity and type", keyHint("[ ]"), 200, _root);
  toolbar.appendChild(styleChip);

  const strokePop = document.createElement("div");
  strokePop.className = "qs-stroke-popover";
  strokePop.setAttribute("aria-hidden", "true");
  ["pointerdown", "pointermove", "pointerup", "mousedown", "click"].forEach((ev) =>
    strokePop.addEventListener(ev, (e) => e.stopPropagation()),
  );
  const swatchesHtml = TOOL_PALETTE.map(
    (c) => `<button type="button" class="qs-pop-swatch" data-color="${c}" style="--sw:${c}" aria-label="${COLOR_NAMES[c] || c}" title="${COLOR_NAMES[c] || c}"></button>`,
  ).join("");
  strokePop.innerHTML = `
    <div class="qs-pop-head">
      <span class="qs-pop-title">Style</span>
      <span class="qs-pop-tool"></span>
    </div>
    <div class="qs-pop-preview">
      <svg viewBox="0 0 220 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs><pattern id="qs-pop-mosaic" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#9aa3b5"/><rect width="6" height="6" fill="#c9cfdb"/><rect x="6" y="6" width="6" height="6" fill="#7d879b"/></pattern></defs>
        <g class="qs-pop-preview-art"></g>
      </svg>
    </div>
    <div class="qs-pop-sec" data-sec="color">
      <div class="qs-pop-swatches">
        ${swatchesHtml}
        <label class="qs-pop-swatch qs-pop-custom" title="Custom colour" aria-label="Custom colour"><input type="color" value="${_currentColor}"></label>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="fill">
      <div class="qs-pop-seg" role="radiogroup">
        <button type="button" role="radio" data-fill="0"><span class="qs-pop-seg-ic is-outline"></span><b>Outline</b></button>
        <button type="button" role="radio" data-fill="1"><span class="qs-pop-seg-ic is-filled"></span><b>Filled</b></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="line">
      <div class="qs-pop-opts" data-opt="dash" style="--n:3">
        <button type="button" data-v="solid" title="Solid"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
        <button type="button" data-v="dashed" title="Dashed"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="6 5"/></svg></button>
        <button type="button" data-v="dotted" title="Dotted"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="0.1 5"/></svg></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="arrow">
      <div class="qs-pop-opts" data-opt="head" style="--n:3">
        <button type="button" data-v="end" title="Arrow at the end"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h21M19 2l5 4-5 4"/></svg></button>
        <button type="button" data-v="both" title="Arrows at both ends"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h20M19 2l5 4-5 4M9 2L4 6l5 4"/></svg></button>
        <button type="button" data-v="none" title="Plain line"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 6h22"/></svg></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="text">
      <div class="qs-pop-opts qs-pop-fonts" data-opt="font" style="--n:4">
        <button type="button" data-v="sans" title="Sans" style="font-family:${TEXT_FONTS.sans}">Aa</button>
        <button type="button" data-v="serif" title="Serif" style="font-family:${TEXT_FONTS.serif}">Aa</button>
        <button type="button" data-v="mono" title="Mono" style="font-family:${TEXT_FONTS.mono}">Aa</button>
        <button type="button" data-v="hand" title="Handwriting" style="font-family:${TEXT_FONTS.hand}">Aa</button>
      </div>
      <div class="qs-pop-toggles">
        <button type="button" data-toggle="bold" title="Bold"><b>B</b></button>
        <button type="button" data-toggle="italic" title="Italic"><i>I</i></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="size">
      <div class="qs-pop-label"><span class="qs-pop-size-label">Thickness</span><span class="qs-pop-chip qs-popover-width-val"></span></div>
      <div class="qs-pop-presets"></div>
      <div class="qs-pop-slider">
        <div class="qs-pop-track qs-pop-track-width"></div>
        <input type="range" class="qs-popover-slider-width" step="1" aria-label="Thickness">
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="opacity">
      <div class="qs-pop-label"><span>Opacity</span><span class="qs-pop-chip qs-popover-opacity-val"></span></div>
      <div class="qs-pop-slider">
        <div class="qs-pop-track qs-pop-track-opacity"><i></i></div>
        <input type="range" class="qs-popover-slider-opacity" min="10" max="100" step="5" aria-label="Opacity">
      </div>
    </div>`;
  _root.appendChild(strokePop);
  _strokePopoverEl = strokePop;

  const $p = (sel) => strokePop.querySelector(sel);
  const widthValEl = $p(".qs-popover-width-val");
  const widthSlider = $p(".qs-popover-slider-width");
  const previewArt = $p(".qs-pop-preview-art");
  const widthTrack = $p(".qs-pop-track-width");
  const opacityTrack = $p(".qs-pop-track-opacity");
  const opacityValEl = $p(".qs-popover-opacity-val");
  const opacitySlider = $p(".qs-popover-slider-opacity");
  const presetsEl = $p(".qs-pop-presets");
  const customInput = $p(".qs-pop-custom input");
  const swatchEl = styleChip.querySelector(".qs-style-swatch");
  let presetsFor = "";

  function previewMarkup(tool, col, w) {
    const op = _currentOpacity;
    const esc = (v) => String(v).replace(/"/g, "&quot;");
    const sw = Math.max(1.5, Math.min(tool === "highlighter" ? 20 : 14, tool === "highlighter" ? w * 0.6 : w * 0.85));
    const dash = (width, kind) =>
      kind === "dashed" ? `stroke-dasharray="${width * 2.6} ${width * 1.9}"` : kind === "dotted" ? `stroke-dasharray="0.01 ${width * 2}"` : "";
    const squiggle = "M20 38 C 52 8, 88 8, 112 28 S 172 50, 200 18";

    if (tool === "pen" || tool === "select") {
      return `<path d="${squiggle}" fill="none" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ${dash(sw, _currentDash)}/>`;
    }
    if (tool === "highlighter") {
      return `<path d="${squiggle}" fill="none" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="butt" stroke-linejoin="round"/>`;
    }
    if (tool === "arrow") {
      const lw = Math.max(1.5, Math.min(10, w * 0.75));
      const hl = Math.max(11, lw * 3.8);
      const head = (tx, dir) => {
        const a = Math.PI / 6.8;
        const pt = (len, ang) => `${tx - dir * len * Math.cos(ang)},${28 - len * Math.sin(ang)}`;
        return `<polygon points="${tx},28 ${pt(hl, a)} ${tx - dir * hl * 0.68},28 ${pt(hl, -a)}" fill="${esc(col)}" fill-opacity="${op}"/>`;
      };
      const x1 = _currentHead === "both" ? 22 + hl * 0.42 : 22;
      const x2 = _currentHead === "none" ? 198 : 198 - hl * 0.42;
      return (
        `<line x1="${x1}" y1="28" x2="${x2}" y2="28" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${lw}" stroke-linecap="round" ${dash(lw, _currentDash)}/>` +
        (_currentHead !== "none" ? head(198, 1) : "") +
        (_currentHead === "both" ? head(22, -1) : "")
      );
    }
    if (tool === "rect" || tool === "ellipse") {
      const lw = Math.max(1.5, Math.min(8, w * 0.6));
      const fill = _fillEnabled ? `fill="${esc(col)}" fill-opacity="${0.22 * op}"` : 'fill="none"';
      const shape =
        tool === "ellipse"
          ? '<ellipse cx="110" cy="28" rx="68" ry="18"'
          : `<rect x="42" y="10" width="136" height="36" rx="${Math.min(14, lw * 1.25 + 2)}"`;
      return `${shape} ${fill} stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${lw}" stroke-linecap="round" ${dash(lw, _currentDash)}/>`;
    }
    if (tool === "spotlight") {
      return '<rect x="16" y="6" width="188" height="44" rx="8" fill="rgba(8,10,18,0.52)"/><rect x="64" y="12" width="92" height="32" rx="6" fill="rgba(255,255,255,0.22)" stroke="#ffffff" stroke-width="2"/>';
    }
    if (tool === "blur") {
      return _fillEnabled
        ? '<rect x="42" y="10" width="136" height="36" rx="6" fill="#0b0b0f"/>'
        : '<rect x="42" y="10" width="136" height="36" rx="6" fill="url(#qs-pop-mosaic)"/>';
    }
    if (tool === "counter") {
      return `<circle cx="110" cy="28" r="16" fill="${esc(col)}" fill-opacity="${op}" stroke="#fff" stroke-width="2.5"/><text x="110" y="29" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="16" fill="${luminance(col) > 0.6 ? "#18181b" : "#fff"}">1</text>`;
    }
    if (tool === "text" || tool === "callout") {
      const family = esc(TEXT_FONTS[_textFont] || TEXT_FONTS.sans);
      const weight = _textBold ? 700 : 500;
      const style = _textItalic ? "italic" : "normal";
      const pill = _fillEnabled || tool === "callout";
      const txt = (fill) =>
        `<text x="110" y="29" text-anchor="middle" dominant-baseline="middle" font-family="${family}" font-weight="${weight}" font-style="${style}" font-size="21" fill="${fill}" fill-opacity="${op}">Your text</text>`;
      return pill
        ? `<rect x="40" y="11" width="140" height="34" rx="${tool === "callout" ? 10 : 17}" fill="${esc(col)}" fill-opacity="${op}"/>` +
            txt(luminance(col) > 0.6 ? "#111318" : "#ffffff")
        : txt(esc(col));
    }
    return "";
  }

  syncStylePopover = () => {
    const sel = getActiveStyleTarget();
    const scope = styleScope(_currentTool, sel);
    const kind = scope.tool === "highlighter" ? "marker" : "ink";
    const r = STROKE_WIDTHS[kind];
    const w = _currentLineWidth;
    const col = _currentColor;
    const isCustom = !TOOL_PALETTE.some((c) => c.toLowerCase() === col.toLowerCase());

    styleChip.style.setProperty("--sw", col);
    styleChip.style.setProperty("--ring", `${Math.max(2, Math.min(7, 1.5 + w / 3))}px`);
    styleChip.classList.toggle("is-filled", scope.fill && _fillEnabled && scope.tool !== "select");
    styleChip.classList.toggle("is-disabled", _currentTool === "crop");
    styleChip.classList.toggle("is-open", strokePop.classList.contains("is-open"));
    if (swatchEl) swatchEl.style.opacity = String(Math.max(0.35, _currentOpacity));

    strokePop.style.setProperty("--sw", col);
    $p(".qs-pop-tool").textContent = sel
      ? `Selected ${TOOL_NAMES[scope.tool] || "layer"}`
      : TOOL_NAMES[_currentTool] || "";
    strokePop.querySelectorAll(".qs-pop-sec").forEach((sec) => {
      sec.hidden = !scope[sec.dataset.sec];
    });
    strokePop.querySelectorAll(".qs-pop-swatch[data-color]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.color.toLowerCase() === col.toLowerCase()));
    });
    const custom = $p(".qs-pop-custom");
    custom.setAttribute("aria-pressed", String(isCustom));
    custom.style.setProperty("--sw", isCustom ? col : "transparent");
    if (customInput && /^#[0-9a-f]{6}$/i.test(col)) customInput.value = col.toLowerCase();

    const [offLabel, onLabel] = scope.fillLabels;
    const segBtns = strokePop.querySelectorAll(".qs-pop-seg button");
    segBtns[0].querySelector("b").textContent = offLabel;
    segBtns[1].querySelector("b").textContent = onLabel;
    segBtns[0].setAttribute("aria-checked", String(!_fillEnabled));
    segBtns[1].setAttribute("aria-checked", String(_fillEnabled));
    $p(".qs-pop-seg").classList.toggle("is-on", _fillEnabled);

    const optValues = { dash: _currentDash, head: _currentHead, font: _textFont };
    strokePop.querySelectorAll(".qs-pop-opts").forEach((group) => {
      const btns = [...group.querySelectorAll("button")];
      const idx = Math.max(0, btns.findIndex((b) => b.dataset.v === optValues[group.dataset.opt]));
      group.style.setProperty("--i", String(idx));
      btns.forEach((b, i) => b.setAttribute("aria-pressed", String(i === idx)));
    });
    strokePop.querySelector('[data-toggle="bold"]').setAttribute("aria-pressed", String(_textBold));
    strokePop.querySelector('[data-toggle="italic"]').setAttribute("aria-pressed", String(_textItalic));

    $p(".qs-pop-size-label").textContent = scope.sizeLabel;
    if (presetsFor !== kind) {
      presetsFor = kind;
      presetsEl.innerHTML = r.presets
        .map((v, i) => `<button type="button" data-w="${v}" aria-label="${v}px"><i style="--d:${[4, 7, 10, 14][i]}px"></i></button>`)
        .join("");
      widthSlider.min = String(r.min);
      widthSlider.max = String(r.max);
    }
    presetsEl.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(Number(b.dataset.w) === Math.round(w)));
    });
    widthValEl.textContent = scope.tool === "text" || scope.tool === "callout" ? `${Math.round(14 + w * 3.5)}px` : `${Math.round(w)}px`;
    widthSlider.value = String(w);
    widthTrack.style.setProperty("--pct", `${((clamp(w, r.min, r.max) - r.min) / (r.max - r.min)) * 100}%`);

    const op = Math.round(_currentOpacity * 100);
    opacityTrack.style.setProperty("--swatch", col);
    opacityTrack.style.setProperty("--pct", `${((op - 10) / 90) * 100}%`);
    opacityValEl.textContent = `${op}%`;
    opacitySlider.value = String(op);

    previewArt.innerHTML = previewMarkup(scope.tool, col, w);
  };

  function editSelectedLayer(key, mutate) {
    const sel = getActiveStyleTarget();
    if (!sel || sel.locked) return false;
    mutate(sel);
    commit(key);
    return true;
  }

  function applyLineWidth(w) {
    const r = STROKE_WIDTHS[_activeKind];
    _currentLineWidth = clamp(w, r.min, r.max);
    editSelectedLayer("style-width", (l) => {
      l.lineWidth = _currentLineWidth;
      if (l.type === "text" || l.type === "callout") l.fontSize = Math.round(14 + _currentLineWidth * 3.5);
      if (l.type === "counter") l.radius = Math.max(15, Math.round(11 + _currentLineWidth));
    });
    syncStylePopover();
    rememberStyle();
    if (_canvasEl && !_pointerState) _canvasEl.style.cursor = getToolCursor(_currentTool);
  }

  function applyOpacity(op) {
    _currentOpacity = clamp(op, 0.1, 1);
    editSelectedLayer("style-opacity", (l) => {
      l.opacity = _currentOpacity;
    });
    syncStylePopover();
    rememberStyle();
  }

  function applyColor(col) {
    _currentColor = col;
    editSelectedLayer("style-color", (l) => {
      l.color = col;
    });
    syncStylePopover();
    rememberStyle();
  }

  strokePop.addEventListener("click", (e) => {
    const sw = e.target.closest(".qs-pop-swatch[data-color]");
    if (sw) return applyColor(sw.dataset.color);
    const pre = e.target.closest(".qs-pop-presets button");
    if (pre) return applyLineWidth(Number(pre.dataset.w));
    const seg = e.target.closest(".qs-pop-seg button");
    if (seg && String(Number(_fillEnabled)) !== seg.dataset.fill) return toggleFill();
    const opt = e.target.closest(".qs-pop-opts button");
    if (opt) {
      const key = opt.parentElement.dataset.opt;
      const v = opt.dataset.v;
      if (key === "dash") {
        _currentDash = v;
        editSelectedLayer("style-dash", (l) => {
          if (["pen", "arrow", "rect", "ellipse"].includes(l.type)) {
            l.dash = v;
            if (l.type === "pen") l.pressure = v === "solid";
          }
        });
      } else if (key === "head") {
        _currentHead = v;
        editSelectedLayer("style-head", (l) => {
          if (l.type === "arrow") l.head = v;
        });
      } else if (key === "font") {
        _textFont = v;
        editSelectedLayer("style-font", (l) => {
          if (l.type === "text" || l.type === "callout") l.font = v;
        });
      }
      rememberStyle();
      syncStylePopover();
      return;
    }
    const tog = e.target.closest(".qs-pop-toggles button");
    if (tog) {
      const prop = tog.dataset.toggle;
      if (prop === "bold") _textBold = !_textBold;
      else _textItalic = !_textItalic;
      const val = prop === "bold" ? _textBold : _textItalic;
      editSelectedLayer(`style-${prop}`, (l) => {
        if (l.type === "text" || l.type === "callout") l[prop] = val;
      });
      syncStylePopover();
      rememberStyle();
    }
  });
  customInput.addEventListener("input", (e) => applyColor(e.target.value));
  widthSlider.addEventListener("input", (e) => applyLineWidth(parseFloat(e.target.value)));
  opacitySlider.addEventListener("input", (e) => applyOpacity(parseInt(e.target.value, 10) / 100));

  function syncDetachedTheme(el) {
    el.classList.remove("qs-theme-glass", "qs-theme-glass-dark");
    toolbar.classList.forEach((c) => {
      if (c.startsWith("qs-theme")) el.classList.add(c);
    });
  }

  // Drops from the bar (not from the key) with its tail on the key that
  // opened it; src/shared.js placePopover is the one placement for every
  // dropdown in the extension.
  function placePopoverNear(el, trigger) {
    // Siblings at the maximum z-index paint in document order: go last so
    // the wings never cover the menu or its tail.
    if (el.parentNode && el.parentNode.lastElementChild !== el) el.parentNode.appendChild(el);
    const bar = toolbar.getBoundingClientRect();
    const side = placePopover(el, trigger.getBoundingClientRect(), { xMode: "center", below: bar.bottom, above: bar.top, gap: 12 });
    el.classList.toggle("qs-pop-up", side === "top");
  }

  _setStrokePopoverOpen = (open) => {
    if (open) {
      closePopovers("style");
      _tip.hide();
      syncDetachedTheme(strokePop);
      syncStylePopover();
      placePopoverNear(strokePop, styleChip);
      strokePop.classList.add("is-open");
      strokePop.setAttribute("aria-hidden", "false");
    } else {
      strokePop.classList.remove("is-open");
      strokePop.setAttribute("aria-hidden", "true");
    }
    styleChip.classList.toggle("is-open", open);
  };

  styleChip.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    if (_currentTool === "crop") return;
    _setStrokePopoverOpen(!strokePop.classList.contains("is-open"));
  });

  // Separator + History Group
  const sep3 = document.createElement("span");
  sep3.className = "qs-annotate-sep";
  toolbar.appendChild(sep3);

  const historyGroup = document.createElement("div");
  historyGroup.className = "qs-annotate-history";

  _undoBtn = document.createElement("button");
  _undoBtn.type = "button";
  _undoBtn.className = "qs-guide-btn circle";
  _undoBtn.innerHTML =
    '<svg class="tool-icon-undo" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>';
  _tip.attach(_undoBtn, "Undo", "", "Ctrl+Z", 200, _root);
  _undoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    handleUndo();
  });

  _redoBtn = document.createElement("button");
  _redoBtn.type = "button";
  _redoBtn.className = "qs-guide-btn circle";
  _redoBtn.innerHTML =
    '<svg class="tool-icon-redo" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg>';
  _tip.attach(_redoBtn, "Redo", "", "Ctrl+Y", 200, _root);
  _redoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    handleRedo();
  });

  _clearBtn = document.createElement("button");
  _clearBtn.type = "button";
  _clearBtn.className = "qs-guide-btn circle";
  _clearBtn.innerHTML =
    '<svg class="tool-icon-clear" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="trash-lid" d="M3 6h18M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2"/><path class="trash-body" d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
  _tip.attach(_clearBtn, "Delete", "Selected layer, or all annotations when nothing is selected", "Del", 200, _root);
  _clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    if (_doc.selectedLayerId) {
      const sel = findLayer(_doc, _doc.selectedLayerId);
      if (sel && !sel.locked && removeLayer(_doc, sel.id)) {
        commit();
      }
      return;
    }
    if (_doc.layers.length === 0) return;
    const n = _doc.layers.length;
    _doc.layers = [];
    _doc.selectedLayerId = null;
    _doc.stepCounter = 1;
    commit("clear-all");
    notify(`Cleared ${n} annotation${n === 1 ? "" : "s"} · Undo brings ${n === 1 ? "it" : "them"} back`, "info");
  });

  historyGroup.append(_undoBtn, _redoBtn, _clearBtn);
  toolbar.appendChild(historyGroup);

  // Actions Group: Copy, Split Download, Save to Gallery, Close
  const actionsGroup = document.createElement("div");
  actionsGroup.className = "qs-annotate-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "qs-guide-btn circle";
  copyBtn.innerHTML =
    '<svg class="tool-icon-copy is-filled" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>';
  _tip.attach(copyBtn, "Copy Image", "", keyHint("Ctrl+C"), 200, _root);
  copyBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    _tip.hide();
    await handleCopyAnnotated(copyBtn);
  });
  actionsGroup.appendChild(copyBtn);

  // Split Download
  const dlSplit = document.createElement("div");
  dlSplit.className = "qs-dl-split";

  const saveMainBtn = document.createElement("button");
  saveMainBtn.type = "button";
  saveMainBtn.className = "qs-dl-main";
  saveMainBtn.setAttribute("aria-label", "Download image");
  saveMainBtn.innerHTML =
    '<svg class="tool-icon-save" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7.5 10.5 12 15 16.5 10.5"/><path d="M5 19h14"/></svg>';
  const defExt = (_adapter?.getOutputSettingsSync?.()?.ext || "png").toUpperCase();
  _tip.attach(saveMainBtn, "Download", `Save as ${defExt}`, keyHint("Ctrl+S"), 200, _root);

  const dlSep = document.createElement("span");
  dlSep.className = "qs-dl-sep";
  dlSep.setAttribute("aria-hidden", "true");

  const dlCaretBtn = document.createElement("button");
  dlCaretBtn.type = "button";
  dlCaretBtn.className = "qs-dl-caret-btn";
  dlCaretBtn.setAttribute("aria-haspopup", "menu");
  dlCaretBtn.setAttribute("aria-expanded", "false");
  dlCaretBtn.setAttribute("aria-label", "Download in other formats");
  dlCaretBtn.innerHTML =
    '<svg class="qs-dl-caret" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 4.5 6 7.5 9 4.5"/></svg>';
  _tip.attach(dlCaretBtn, "Other Formats", "PNG, JPG, WebP, ICO or PDF", "", 200, _root);

  dlSplit.append(saveMainBtn, dlSep, dlCaretBtn);
  actionsGroup.appendChild(dlSplit);

  const dlPop = document.createElement("div");
  dlPop.className = "qs-dl-popover";
  dlPop.setAttribute("role", "menu");
  dlPop.setAttribute("aria-hidden", "true");
  dlPop.innerHTML = `
    <div class="qs-dl-head">
      <span class="qs-dl-title">Export as</span>
      <span class="qs-dl-dims"></span>
    </div>
    <div class="qs-dl-list">
      ${DOWNLOAD_FORMATS.map(
        (f, idx) => `
        <button type="button" class="qs-dl-opt" role="menuitem" data-format="${f.id}" style="--i:${idx}">
          <span class="qs-dl-ext">${f.label}</span>
          <span class="qs-dl-meta">
            <span class="qs-dl-name">${f.label}<em class="qs-dl-default" hidden>Default</em></span>
            <span class="qs-dl-desc">${f.desc}</span>
          </span>
          <span class="qs-dl-status" aria-live="polite">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7.5 10.5 12 15 16.5 10.5"/><path d="M5 19h14"/></svg>
          </span>
          <span class="qs-dl-bar"><i></i></span>
        </button>`,
      ).join("")}
    </div>`;
  dlPop.addEventListener("pointerdown", (e) => e.stopPropagation());
  _root.appendChild(dlPop);
  _dlPopoverEl = dlPop;

  let dlBusy = false;
  let dlCloseTimer = 0;

  function resetDlRow(row) {
    row.classList.remove("is-converting", "is-done", "is-error");
    const statusEl = row.querySelector(".qs-dl-status");
    if (statusEl) {
      statusEl.innerHTML =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7.5 10.5 12 15 16.5 10.5"/><path d="M5 19h14"/></svg>';
    }
    const bar = row.querySelector(".qs-dl-bar > i");
    if (bar) bar.style.width = "0%";
  }

  _setDownloadPopoverOpen = (open) => {
    clearTimeout(dlCloseTimer);
    if (open) {
      closePopovers("dl");
      _tip.hide();
      syncDetachedTheme(dlPop);
      const defFmt = _adapter?.getOutputSettingsSync?.()?.ext || "png";
      const dimsEl = dlPop.querySelector(".qs-dl-dims");
      if (dimsEl && _canvasEl && hasWorkspaceContent()) dimsEl.textContent = `${_canvasEl.width}×${_canvasEl.height}`;
      dlPop.querySelectorAll(".qs-dl-opt").forEach((row) => {
        const tag = row.querySelector(".qs-dl-default");
        if (tag) tag.hidden = row.dataset.format !== defFmt;
        if (!dlBusy) resetDlRow(row);
      });
      placePopoverNear(dlPop, dlCaretBtn);
      dlPop.classList.add("is-open");
      dlPop.setAttribute("aria-hidden", "false");
      dlSplit.classList.add("is-open");
      dlCaretBtn.setAttribute("aria-expanded", "true");
    } else {
      dlPop.classList.remove("is-open");
      dlPop.setAttribute("aria-hidden", "true");
      dlSplit.classList.remove("is-open");
      dlCaretBtn.setAttribute("aria-expanded", "false");
    }
  };

  dlPop.addEventListener("click", async (e) => {
    const row = e.target.closest(".qs-dl-opt");
    if (!row || dlBusy || !hasWorkspaceContent()) return;
    e.stopPropagation();
    const fmt = row.dataset.format;
    dlBusy = true;
    clearTimeout(dlCloseTimer);
    dlPop.querySelectorAll(".qs-dl-opt").forEach((other) => {
      if (other !== row) {
        resetDlRow(other);
        other.disabled = true;
      }
    });
    const statusEl = row.querySelector(".qs-dl-status");
    const barFill = row.querySelector(".qs-dl-bar > i");
    row.classList.remove("is-done", "is-error");
    row.classList.add("is-converting");
    dlSplit.classList.add("is-busy");

    const setProgress = (pct) => {
      const c = clamp(Math.round(pct), 0, 100);
      if (barFill) barFill.style.width = `${c}%`;
      if (statusEl) statusEl.textContent = `${c}%`;
    };

    try {
      setProgress(16);
      const res = await handleSaveAnnotatedFormat(fmt, setProgress);
      if (res.ok) {
        row.classList.remove("is-converting");
        row.classList.add("is-done");
        if (barFill) barFill.style.width = "100%";
        if (statusEl) {
          statusEl.innerHTML =
            '<svg class="qs-dl-check" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline class="qs-dl-check-path" points="20 6 9 17 4 12"/></svg>' +
            `<span class="qs-dl-bytes">${formatBytes(res.bytes)}</span>`;
        }
        dlCloseTimer = setTimeout(() => {
          _setDownloadPopoverOpen(false);
          setTimeout(() => flashDone(saveMainBtn, true), 160);
        }, 560);
      } else {
        row.classList.remove("is-converting");
        row.classList.add("is-error");
        if (statusEl) statusEl.textContent = "Failed";
      }
    } finally {
      dlBusy = false;
      dlSplit.classList.remove("is-busy");
      dlPop.querySelectorAll(".qs-dl-opt").forEach((other) => {
        other.disabled = false;
      });
    }
  });

  saveMainBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    _tip.hide();
    if (dlBusy || !hasWorkspaceContent()) return;
    if (dlPop.classList.contains("is-open")) _setDownloadPopoverOpen(false);
    dlBusy = true;
    saveMainBtn.classList.add("is-busy");
    try {
      const settings = (await _adapter?.getOutputSettings?.()) || { ext: "png" };
      const res = await handleSaveAnnotatedFormat(settings.ext || "png");
      flashDone(saveMainBtn, res.ok);
    } finally {
      dlBusy = false;
      saveMainBtn.classList.remove("is-busy");
    }
  });

  dlCaretBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    if (!hasWorkspaceContent()) return;
    _setDownloadPopoverOpen(!dlPop.classList.contains("is-open"));
  });

  // Save to Gallery
  const galleryBtn = document.createElement("button");
  galleryBtn.type = "button";
  galleryBtn.className = "qs-guide-btn circle";
  galleryBtn.innerHTML =
    '<svg class="tool-icon-gallery" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-4.5 3.5 3L16 12l4.5 4.5"/></svg>';
  _tip.attach(galleryBtn, "Save to Gallery", "", keyHint("Ctrl+G"), 200, _root);
  galleryBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    _tip.hide();
    await handleSaveToGallery(galleryBtn);
  });
  actionsGroup.appendChild(galleryBtn);

  // Close
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "qs-guide-btn circle";
  closeBtn.innerHTML =
    '<svg class="tool-icon-close" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  _tip.attach(closeBtn, "Close Editor", "", "Esc", 200, _root);
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    requestClose();
  });
  actionsGroup.appendChild(closeBtn);

  toolbar.appendChild(actionsGroup);
  _root.appendChild(toolbar);

  // Tooltip guard when popovers are open or user is drawing
  _tip.setGuard((btn) => {
    if (_pointerState) return false;
    if (strokePop.classList.contains("is-open") && (toolbar.contains(btn) || strokePop.contains(btn))) return false;
    if (dlPop.classList.contains("is-open") && (toolbar.contains(btn) || dlPop.contains(btn))) return false;
    return true;
  });

  // ── 2. Left wing (Layers · Add image) ────────────────────────────────
  _leftWingEl = document.createElement("aside");
  _leftWingEl.className = "qs-wing qs-wing-left";
  _leftWingEl.setAttribute("aria-label", "Layers and image sources");
  _leftWingEl.innerHTML = `
    <button type="button" class="qs-wing-btn" data-wing-tone="indigo" data-wing-left="layers" aria-label="Layers" aria-controls="qs-left-drawer" aria-expanded="false">
      <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 3.5 8 12 12.5 20.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/></svg>
      <span class="qs-wing-label">Layers</span>
      <span class="qs-wing-badge" hidden>0</span>
    </button>
    <button type="button" class="qs-wing-btn" data-wing-tone="teal" id="qs-wing-add-btn" aria-label="Add image" aria-controls="qs-add-popover" aria-expanded="false">
      <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-4.5 3.5 3L16 12l4.5 4.5"/></svg>
      <span class="qs-wing-label">Add image</span>
    </button>`;
  _leftWingEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _root.appendChild(_leftWingEl);

  const layersBtn = _leftWingEl.querySelector('[data-wing-left="layers"]');
  const addBtn = _leftWingEl.querySelector("#qs-wing-add-btn");
  _tip.attach(layersBtn, "Layers", "Reorder, hide, lock and fine-tune your marks", "", 250, _root);
  _tip.attach(addBtn, "Add image", "From your files or Swift Gallery. Drop or paste works anywhere too", "", 250, _root);

  layersBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    toggleLeftDrawer("layers");
  });
  // Add image: one popover, a source (device or Swift Gallery) and what to do
  // with the image. Replaces separate Device and Gallery buttons plus the
  // Frame drawer's own "+ Device / + Gallery" links.
  _addPopoverEl = document.createElement("div");
  _addPopoverEl.className = "qs-add-popover";
  _addPopoverEl.id = "qs-add-popover";
  _addPopoverEl.setAttribute("aria-hidden", "true");
  _addPopoverEl.innerHTML = `
    <div class="qs-add-tiles">
      <button type="button" class="qs-add-tile" data-add-source="device">
        <span class="qs-add-tile-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg></span>
        <span>Choose files</span>
      </button>
      <button type="button" class="qs-add-tile" data-add-source="gallery">
        <span class="qs-add-tile-ic">${LAYER_SVGS.image}</span>
        <span>Swift Gallery</span>
      </button>
    </div>
    <div class="qs-add-place">
      <span>Place</span>
      <div class="qs-seg" role="radiogroup" aria-label="Where the image goes">
        <button type="button" role="radio" data-place="layer">On top</button>
        <button type="button" role="radio" data-place="stitch">Beside</button>
        <button type="button" role="radio" data-place="open">New</button>
      </div>
    </div>
    <div class="qs-add-hint">Or drop, or paste with Ctrl+V, anywhere</div>`;
  _addPopoverEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  const placeTips = {
    layer: ["On top", "A movable image layer over your canvas"],
    stitch: ["Beside", "Joined to your image in a row, column or grid"],
    open: ["New canvas", "Starts over with this image"],
  };
  _addPopoverEl.querySelectorAll("[data-place]").forEach((b) => _tip.attach(b, ...placeTips[b.dataset.place], "", 300, _root));
  const syncPlace = () => {
    const has = hasWorkspaceContent();
    const place = has ? _addPlace : "open";
    _addPopoverEl.querySelector(".qs-add-place").hidden = !has;
    _addPopoverEl.querySelectorAll("[data-place]").forEach((b) => {
      const on = b.dataset.place === place;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-checked", String(on));
    });
    return place;
  };
  _addPopoverEl.addEventListener("click", (e) => {
    const placeBtn = e.target.closest("[data-place]");
    if (placeBtn) {
      _addPlace = placeBtn.dataset.place;
      syncPlace();
      return;
    }
    const tile = e.target.closest("[data-add-source]");
    if (!tile) return;
    const place = syncPlace();
    _setAddPopoverOpen(false);
    if (tile.dataset.addSource === "gallery") openGalleryPicker(place);
    else triggerFilePicker(place);
  });
  _root.appendChild(_addPopoverEl);

  _setAddPopoverOpen = (open) => {
    if (open) {
      closePopovers("add");
      _tip.hide();
      // With nothing open yet the image simply starts the canvas.
      syncPlace();
      if (_root.lastElementChild !== _addPopoverEl) _root.appendChild(_addPopoverEl);
      placePopover(_addPopoverEl, addBtn.getBoundingClientRect(), { align: "start", gap: 14 });
      _addPopoverEl.classList.add("is-open");
      _addPopoverEl.setAttribute("aria-hidden", "false");
      addBtn.setAttribute("aria-expanded", "true");
    } else {
      _addPopoverEl.classList.remove("is-open");
      _addPopoverEl.setAttribute("aria-hidden", "true");
      addBtn.setAttribute("aria-expanded", "false");
    }
  };
  addBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    _tip.hide();
    const open = !_addPopoverEl.classList.contains("is-open");
    if (open) {
      _leftDrawer = null;
      _rightDrawer = null;
      syncWingsAndDrawers();
    }
    _setAddPopoverOpen(open);
  });

  // ── 3. Left Wing Drawer (Layers) ──────────────────────────────────────
  _leftDrawerEl = document.createElement("aside");
  _leftDrawerEl.className = "qs-wing-drawer qs-wing-drawer-left";
  _leftDrawerEl.id = "qs-left-drawer";
  _leftDrawerEl.setAttribute("aria-label", "Layers");
  _leftDrawerEl.setAttribute("aria-hidden", "true");
  _leftDrawerEl.innerHTML = `
    <div class="qs-drawer-head">
      <span class="qs-drawer-title">Layers <span id="qs-layer-count" style="font-weight:500;opacity:0.6;font-size:11.5px;margin-left:4px">0 layers</span></span>
      <button type="button" class="qs-drawer-close" id="qs-close-left" aria-label="Close layers">${MINI_SVGS.close}</button>
    </div>
    <div class="qs-drawer-body">
      <div class="qs-sec">
        <div class="qs-sec-head"><span>Stack</span></div>
        <div class="qs-stack-list" id="qs-layer-list"></div>
      </div>
      <div class="qs-sec" id="qs-layer-props" hidden>
        <div class="qs-sec-head"><span>Selected Layer</span></div>
        <div class="qs-range-row">
          <div class="qs-range-head"><span>Opacity</span><span id="qs-lp-opacity-out">100%</span></div>
          <input type="range" class="qs-range" id="qs-lp-opacity" min="5" max="100" step="1" value="100" />
        </div>
        <div id="qs-lp-image-only" class="qs-sec" hidden>
          <div class="qs-range-row">
            <div class="qs-range-head"><span>Rotate</span><span id="qs-lp-rot-out">0°</span></div>
            <input type="range" class="qs-range" id="qs-lp-rot" min="-180" max="180" step="1" value="0" />
          </div>
          <div class="qs-range-row">
            <div class="qs-range-head"><span>Corners</span><span id="qs-lp-radius-out">12px</span></div>
            <input type="range" class="qs-range" id="qs-lp-radius" min="0" max="80" step="1" value="12" />
          </div>
          <div class="qs-range-row">
            <div class="qs-range-head"><span>Shadow</span><span id="qs-lp-shadow-out">30%</span></div>
            <input type="range" class="qs-range" id="qs-lp-shadow" min="0" max="100" step="1" value="30" />
          </div>
        </div>
      </div>
    </div>`;
  _leftDrawerEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _root.appendChild(_leftDrawerEl);

  _leftDrawerEl.querySelector("#qs-close-left").addEventListener("click", () => {
    _leftDrawer = null;
    syncWingsAndDrawers();
  });

  const layerList = _leftDrawerEl.querySelector("#qs-layer-list");

  // Rename in place: double-click a name, Enter keeps it, Escape cancels.
  layerList.addEventListener("dblclick", (e) => {
    const name = e.target.closest(".qs-stack-row[data-layer-id] .qs-stack-name");
    if (!name) return;
    const layer = findLayer(_doc, name.closest("[data-layer-id]").dataset.layerId);
    if (!layer) return;
    const before = layer.name || "";
    name.contentEditable = "plaintext-only";
    name.focus();
    getSelection()?.selectAllChildren(name);
    const finish = (keep) => {
      name.contentEditable = "false";
      const next = name.textContent.trim();
      if (keep && next && next !== before) {
        layer.name = next.slice(0, 60);
        commit("layer-name");
      } else {
        name.textContent = before;
      }
    };
    name.addEventListener("keydown", function onKey(ev) {
      ev.stopPropagation();
      if (ev.key === "Enter" || ev.key === "Escape") {
        ev.preventDefault();
        name.removeEventListener("keydown", onKey);
        finish(ev.key === "Enter");
        name.blur();
      }
    });
    name.addEventListener("blur", () => name.isContentEditable && finish(true), { once: true });
  });

  // Drag a row to restack. The list shows the top layer first, so the new
  // order is the rows read bottom-up.
  let draggingId = null;
  layerList.addEventListener("dragstart", (e) => {
    const row = e.target.closest?.(".qs-stack-row[data-layer-id]");
    if (!row || findLayer(_doc, row.dataset.layerId)?.locked) return e.preventDefault();
    draggingId = row.dataset.layerId;
    row.classList.add("is-dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", draggingId);
  });
  layerList.addEventListener("dragover", (e) => {
    if (!draggingId) return;
    const row = e.target.closest(".qs-stack-row[data-layer-id]");
    if (!row || row.dataset.layerId === draggingId) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    layerList.querySelectorAll(".is-drop-before, .is-drop-after").forEach((x) => x.classList.remove("is-drop-before", "is-drop-after"));
    row.classList.add(after ? "is-drop-after" : "is-drop-before");
  });
  const endDrag = () => {
    draggingId = null;
    layerList.querySelectorAll(".is-dragging, .is-drop-before, .is-drop-after").forEach((x) => x.classList.remove("is-dragging", "is-drop-before", "is-drop-after"));
  };
  layerList.addEventListener("drop", (e) => {
    const target = layerList.querySelector(".is-drop-before, .is-drop-after");
    if (!draggingId || !target) return endDrag();
    e.preventDefault();
    const shown = [...layerList.querySelectorAll(".qs-stack-row[data-layer-id]")].map((r) => r.dataset.layerId).filter((id) => id !== draggingId);
    let at = shown.indexOf(target.dataset.layerId) + (target.classList.contains("is-drop-after") ? 1 : 0);
    shown.splice(at, 0, draggingId);
    const byId = new Map(_doc.layers.map((l) => [l.id, l]));
    _doc.layers = shown.reverse().map((id) => byId.get(id)).filter(Boolean);
    endDrag();
    commit("layer-reorder");
  });
  layerList.addEventListener("dragend", endDrag);

  layerList.addEventListener("click", (e) => {
    const row = e.target.closest(".qs-stack-row[data-layer-id]");
    if (!row) return;
    const id = row.dataset.layerId;
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "dup") {
      if (duplicateLayer(_doc, id)) commit();
    } else if (act === "lock") {
      if (toggleLayerLock(_doc, id)) commit("layer-lock");
    } else if (act === "vis") {
      if (toggleLayerVisibility(_doc, id)) commit("layer-vis");
    } else if (act === "del") {
      if (removeLayer(_doc, id)) commit("layer-del");
    } else {
      _doc.selectedLayerId = id;
      const l = findLayer(_doc, id);
      if (l) adoptSelectedStyle(l);
      selectTool("select");
      renderCanvas();
      syncAllPanels();
    }
  });

  _leftDrawerEl.querySelector("#qs-lp-opacity").addEventListener("input", (e) => {
    const sel = findLayer(_doc, _doc.selectedLayerId);
    if (!sel) return;
    sel.opacity = clamp(Number(e.target.value) / 100, 0.05, 1);
    commit("layer-opacity");
  });
  _leftDrawerEl.querySelector("#qs-lp-rot").addEventListener("input", (e) => {
    const sel = findLayer(_doc, _doc.selectedLayerId);
    if (!sel) return;
    sel.rotation = Number(e.target.value);
    commit("layer-rot");
  });
  _leftDrawerEl.querySelector("#qs-lp-radius").addEventListener("input", (e) => {
    const sel = findLayer(_doc, _doc.selectedLayerId);
    if (!sel) return;
    sel.radius = Number(e.target.value);
    commit("layer-radius");
  });
  _leftDrawerEl.querySelector("#qs-lp-shadow").addEventListener("input", (e) => {
    const sel = findLayer(_doc, _doc.selectedLayerId);
    if (!sel) return;
    sel.shadow = Number(e.target.value);
    commit("layer-shadow");
  });

  // ── 4. Right Liquid Glass Wing (Design · Adjust) ─────────────────────
  _rightWingEl = document.createElement("aside");
  _rightWingEl.className = "qs-wing qs-wing-right";
  _rightWingEl.setAttribute("aria-label", "Studio inspector");
  _rightWingEl.innerHTML = `
    <button type="button" class="qs-wing-btn" data-wing-tone="pink" data-wing-right="frame" aria-label="Design" aria-controls="qs-right-drawer" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6a8.4 8.4 0 1 0 0 16.8c1.2 0 1.8-.9 1.4-1.9-.5-1.2.3-2.3 1.6-2.3h1.7a3.7 3.7 0 0 0 3.7-3.7c0-4.9-3.8-8.9-8.4-8.9z"/><circle cx="7.9" cy="11.2" r="1.15" fill="currentColor"/><circle cx="10.6" cy="7.5" r="1.15" fill="currentColor"/><circle cx="15.1" cy="7.7" r="1.15" fill="currentColor"/></svg>
      <span class="qs-wing-label">Design</span>
    </button>
    <button type="button" class="qs-wing-btn" data-wing-tone="amber" data-wing-right="filters" aria-label="Adjust" aria-controls="qs-right-drawer" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h8M16.5 7h3M4.5 17h3M11.5 17h8"/><circle cx="14.5" cy="7" r="2"/><circle cx="9.5" cy="17" r="2"/></svg>
      <span class="qs-wing-label">Adjust</span>
    </button>
`;
  _rightWingEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _root.appendChild(_rightWingEl);

  _rightWingEl.querySelectorAll("[data-wing-right]").forEach((btn) => {
    const tab = btn.dataset.wingRight;
    const tips = {
      frame: ["Design", "Looks, window, backdrop, size and depth in one place"],
      filters: ["Adjust", "Rotate, flip, brightness and contrast"],
    };
    _tip.attach(btn, tips[tab][0], tips[tab][1], "", 250, _root);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      _tip.hide();
      toggleRightDrawer(tab);
    });
  });

  // ── 5. Right Wing Drawer (Design / Adjust) ──────────────────────────
  const bgSwatchesHtml = BACKGROUNDS.map(
    (b) =>
      `<button type="button" class="qs-bg-swatch${b.kind === "transparent" ? " is-transparent" : ""}" data-bg-id="${b.id}" title="${b.name}" aria-label="${b.name}" style="${b.kind !== "transparent" ? `background:${b.preview}` : ""}"></button>`,
  ).join("");
  const winFrameHtml = WINDOW_FRAMES.map(
    (w) => `<button type="button" class="qs-chip" data-win-style="${w.id}">${w.label}</button>`,
  ).join("");
  const aspectHtml = ASPECT_RATIOS.map(
    (a) => `<button type="button" class="qs-chip" data-aspect="${a.id}">${a.label}</button>`,
  ).join("");
  const filterPresetHtml = FILTER_PRESETS.map(
    (p) =>
      `<button type="button" class="qs-filter-card" data-filter-preset="${p.id}"><span class="qs-filter-swatch" style="background:${p.swatch}"></span><span>${p.name}</span></button>`,
  ).join("");
  const templateHtml = TEMPLATES.map(
    (t) => `
      <button type="button" class="qs-tpl-card" data-template-id="${t.id}" aria-pressed="false">
        <div class="qs-tpl-preview" style="background:${t.previewBg === "transparent" ? "repeating-conic-gradient(#cbd5e1 0 25%,#fff 0 50%) 0 0/10px 10px" : t.previewBg}">
          <div class="qs-tpl-mini-win" style="background:${t.previewCard}">
            ${t.chrome === "macos-dark" || t.chrome === "macos-light" || t.chrome === "browser" ? "<i></i><i></i><i></i>" : ""}
          </div>
        </div>
        <strong>${t.short || t.name}</strong>
      </button>`,
  ).join("") + `
      <button type="button" class="qs-tpl-card" id="qs-look-plain" aria-pressed="false">
        <div class="qs-tpl-preview is-plain"><div class="qs-tpl-mini-win"></div></div>
        <strong>Plain</strong>
      </button>`;

  _rightDrawerEl = document.createElement("aside");
  _rightDrawerEl.className = "qs-wing-drawer qs-wing-drawer-right";
  _rightDrawerEl.id = "qs-right-drawer";
  _rightDrawerEl.setAttribute("aria-label", "Studio properties");
  _rightDrawerEl.setAttribute("aria-hidden", "true");
  _rightDrawerEl.innerHTML = `
    <div class="qs-drawer-head">
      <span class="qs-drawer-title">Design</span>
      <button type="button" class="qs-drawer-close" id="qs-close-right" aria-label="Close inspector">${MINI_SVGS.close}</button>
    </div>
    <div class="qs-drawer-body">
      <!-- PANE: DESIGN (looks first, then the frame they set, to fine-tune) -->
      <div class="qs-sec" data-pane="frame">
        <div class="qs-sec qs-looks-sec">
          <div class="qs-sec-head">
            <span>Looks</span>
            <span class="qs-sec-actions">
              <button type="button" class="qs-sec-link" id="qs-look-match">Match image</button>
              <button type="button" class="qs-sec-link" id="qs-look-shuffle">Shuffle</button>
            </span>
          </div>
          <div class="qs-look-strip" role="group" aria-label="Looks">${templateHtml}</div>
        </div>

        <div class="qs-sec qs-images-sec">
          <div class="qs-sec-head"><span>Images</span></div>
          <div class="qs-stack-list" id="qs-base-list"></div>
          <div id="qs-stitch-controls" class="qs-sec" hidden>
            <div class="qs-seg">
              ${STITCH_LAYOUTS.map((l) => `<button type="button" data-stitch-layout="${l.id}">${l.label}</button>`).join("")}
            </div>
            <div class="qs-range-row">
              <div class="qs-range-head"><span>Gap</span><span id="qs-stitch-gap-out">0.4%</span></div>
              <input type="range" class="qs-range" id="qs-stitch-gap" min="0" max="6" step="0.2" value="0.4" />
            </div>
            <div class="qs-inline-row">
              <span>Hairline divider</span>
              <button type="button" class="qs-switch-pill" role="switch" id="qs-stitch-divider" aria-checked="true"><i></i></button>
            </div>
          </div>
        </div>

        <div class="qs-sec">
          <div class="qs-sec-head"><span>Window</span></div>
          <div class="qs-pill-grid">${winFrameHtml}</div>
          <div id="qs-win-title-wrap" hidden>
            <input type="text" class="qs-studio-input" id="qs-win-title" placeholder="Window title or URL…" spellcheck="false" />
          </div>
        </div>

        <div class="qs-sec">
          <div class="qs-sec-head"><span>Backdrop</span></div>
          <div class="qs-seg">
            <button type="button" class="is-active" data-bg-mode="preset">Presets</button>
            <button type="button" data-bg-mode="solid">Solid</button>
            <button type="button" data-bg-mode="linear">Gradient</button>
          </div>
          <div class="qs-bg-grid">${bgSwatchesHtml}</div>
          <div id="qs-bg-custom" class="qs-sec" hidden>
            <div class="qs-color-pair">
              <input type="color" id="qs-bg-c1" value="#3b82f6" aria-label="Color 1" />
              <div id="qs-bg-grad-only" style="display:flex;align-items:center;gap:8px;flex:1">
                <input type="color" id="qs-bg-c2" value="#8b5cf6" aria-label="Color 2" />
                <div class="qs-range-row" style="flex:1">
                  <div class="qs-range-head"><span>Angle</span><span id="qs-bg-angle-out">135°</span></div>
                  <input type="range" class="qs-range" id="qs-bg-angle" min="0" max="360" step="5" value="135" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="qs-sec">
          <div class="qs-sec-head"><span>Aspect Ratio</span></div>
          <div class="qs-pill-grid qs-pill-grid-4">${aspectHtml}</div>
        </div>

        <div class="qs-sec">
          <div class="qs-sec-head"><span>Spacing &amp; Depth</span></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Padding</span><span id="qs-padding-out">0.0%</span></div><input type="range" class="qs-range" id="qs-padding" min="0" max="24" step="0.5" value="0" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Corners</span><span id="qs-radius-out">0.0%</span></div><input type="range" class="qs-range" id="qs-radius" min="0" max="14" step="0.5" value="0" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Shadow</span><span id="qs-shadow-out">0%</span></div><input type="range" class="qs-range" id="qs-shadow" min="0" max="100" step="1" value="0" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Border</span><span id="qs-border-out">0px</span></div><input type="range" class="qs-range" id="qs-border" min="0" max="3" step="1" value="0" /></div>
        </div>
      </div>

      <!-- PANE: FILTERS & ADJUST -->
      <div class="qs-sec" data-pane="filters" hidden>
        <div class="qs-sec-head" id="qs-filter-target"><span>Target: <b>Base Canvas</b></span></div>
        <div class="qs-sec" id="qs-transform-sec">
          <div class="qs-sec-head"><span>Transform</span></div>
          <div class="qs-pill-grid qs-pill-grid-4">
            <button type="button" class="qs-chip" id="qs-rot-ccw">-90°</button>
            <button type="button" class="qs-chip" id="qs-rot-cw">+90°</button>
            <button type="button" class="qs-chip" id="qs-flip-h">Flip H</button>
            <button type="button" class="qs-chip" id="qs-flip-v">Flip V</button>
          </div>
        </div>
        <div class="qs-sec">
          <div class="qs-sec-head">
            <span>Presets</span>
            <button type="button" class="qs-sec-link" id="qs-filter-reset">Reset</button>
          </div>
          <div class="qs-filter-grid">${filterPresetHtml}</div>
        </div>
        <div class="qs-sec">
          <div class="qs-sec-head"><span>Tone</span></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Brightness</span><span id="qs-f-brightness-out">100%</span></div><input type="range" class="qs-range" id="qs-f-brightness" data-fkey="brightness" min="50" max="150" step="1" value="100" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Contrast</span><span id="qs-f-contrast-out">100%</span></div><input type="range" class="qs-range" id="qs-f-contrast" data-fkey="contrast" min="50" max="150" step="1" value="100" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Saturation</span><span id="qs-f-saturation-out">100%</span></div><input type="range" class="qs-range" id="qs-f-saturation" data-fkey="saturation" min="0" max="200" step="1" value="100" /></div>
          <div class="qs-range-row"><div class="qs-range-head"><span>Grayscale</span><span id="qs-f-grayscale-out">0%</span></div><input type="range" class="qs-range" id="qs-f-grayscale" data-fkey="grayscale" min="0" max="100" step="1" value="0" /></div>
        </div>
      </div>

    </div>`;
  _rightDrawerEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _root.appendChild(_rightDrawerEl);

  _rightDrawerEl.querySelector("#qs-close-right").addEventListener("click", () => {
    _rightDrawer = null;
    syncWingsAndDrawers();
  });
  // Wire Frame & Beautify controls
  _rightDrawerEl.querySelector("#qs-base-list").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-base-remove]");
    if (rm) {
      const idx = Number(rm.dataset.baseRemove);
      mutateFramePreservingAnnotations(() => _doc.baseImages.splice(idx, 1), "base-remove");
      return;
    }
    const mv = e.target.closest("[data-base-move]");
    if (mv) {
      const idx = Number(mv.dataset.idx);
      const next = mv.dataset.baseMove === "left" ? idx - 1 : idx + 1;
      if (next >= 0 && next < _doc.baseImages.length) {
        mutateFramePreservingAnnotations(() => {
          const [item] = _doc.baseImages.splice(idx, 1);
          _doc.baseImages.splice(next, 0, item);
        }, "base-move");
      }
    }
  });
  _rightDrawerEl.querySelectorAll("[data-stitch-layout]").forEach((b) => {
    b.addEventListener("click", () =>
      mutateFramePreservingAnnotations(() => {
        _doc.frame.stitchLayout = b.dataset.stitchLayout;
      }, "stitch-layout"),
    );
  });
  _rightDrawerEl.querySelector("#qs-stitch-gap").addEventListener("input", (e) => {
    mutateFramePreservingAnnotations(() => {
      _doc.frame.stitchGap = Number(e.target.value);
    }, "stitch-gap");
  });
  _rightDrawerEl.querySelector("#qs-stitch-divider").addEventListener("click", () => {
    mutateFramePreservingAnnotations(() => {
      _doc.frame.stitchDivider = !_doc.frame.stitchDivider;
    }, "stitch-divider");
  });
  _rightDrawerEl.querySelectorAll("[data-win-style]").forEach((b) => {
    b.addEventListener("click", () =>
      mutateFramePreservingAnnotations(() => {
        _doc.frame.windowStyle = b.dataset.winStyle;
        if (_doc.frame.windowStyle !== "none" && (_doc.frame.padding || 0) === 0) {
          Object.assign(_doc.frame, DESIGN_DEFAULTS);
          if (_doc.frame.bgId === "transparent") _doc.frame.bgId = "solid-white";
        }
      }, "win-style"),
    );
  });
  _rightDrawerEl.querySelector("#qs-win-title").addEventListener("input", (e) => {
    _doc.frame.windowTitle = e.target.value;
    commit("win-title");
  });
  _rightDrawerEl.querySelectorAll("[data-bg-mode]").forEach((b) => {
    b.addEventListener("click", () => {
      _doc.frame.customMode = b.dataset.bgMode;
      commit("bg-mode");
    });
  });
  _rightDrawerEl.querySelectorAll("[data-bg-id]").forEach((b) => {
    b.addEventListener("click", () => {
      _doc.frame.customMode = "preset";
      _doc.frame.bgId = b.dataset.bgId;
      if (b.dataset.bgId !== "transparent" && (_doc.frame.padding || 0) === 0) {
        mutateFramePreservingAnnotations(() => {
          Object.assign(_doc.frame, DESIGN_DEFAULTS);
        }, "bg-preset");
      } else {
        commit("bg-preset");
      }
    });
  });
  _rightDrawerEl.querySelector("#qs-bg-c1").addEventListener("input", (e) => {
    _doc.frame.customColor = e.target.value;
    commit("bg-c1");
  });
  _rightDrawerEl.querySelector("#qs-bg-c2").addEventListener("input", (e) => {
    _doc.frame.customColor2 = e.target.value;
    commit("bg-c2");
  });
  _rightDrawerEl.querySelector("#qs-bg-angle").addEventListener("input", (e) => {
    _doc.frame.customAngle = Number(e.target.value);
    commit("bg-angle");
  });
  _rightDrawerEl.querySelectorAll("[data-aspect]").forEach((b) => {
    b.addEventListener("click", () => {
      mutateFramePreservingAnnotations(() => {
        _doc.frame.aspectRatio = b.dataset.aspect;
        if (b.dataset.aspect !== "auto" && _doc.frame.bgId === "transparent") {
          _doc.frame.bgId = "solid-white";
          if (!_doc.frame.padding) _doc.frame.padding = DESIGN_DEFAULTS.padding;
          if (!_doc.frame.radius) _doc.frame.radius = DESIGN_DEFAULTS.radius;
        }
      }, "aspect");
    });
  });
  for (const [id, key] of [
    ["qs-padding", "padding"],
    ["qs-radius", "radius"],
    ["qs-shadow", "shadow"],
    ["qs-border", "border"],
  ]) {
    _rightDrawerEl.querySelector(`#${id}`).addEventListener("input", (e) => {
      mutateFramePreservingAnnotations(() => {
        _doc.frame[key] = Number(e.target.value);
        if (key === "padding" && _doc.frame.padding > 0 && _doc.frame.bgId === "transparent") {
          _doc.frame.bgId = "solid-white";
          // First padding on a raw capture: corners and shadow join in at
          // the design defaults, so it reads as a designed card at once.
          if (!_doc.frame.radius) _doc.frame.radius = DESIGN_DEFAULTS.radius;
          if (!_doc.frame.shadow) _doc.frame.shadow = DESIGN_DEFAULTS.shadow;
        }
      }, `frame-${key}`);
    });
  }

  // Wire Filters & Transform
  // Rotate / flip the screenshot and carry every mark with it.
  const turnBase = (op, mutate, key) => {
    const before = computeCanvasLayout(_doc);
    mutate(_doc.transform);
    const after = computeCanvasLayout(_doc);
    transformAnnotations(_doc, op, before, after);
    if (op === "cw" || op === "ccw") _zoom = null;
    commit(key);
  };
  _rightDrawerEl.querySelector("#qs-rot-ccw").addEventListener("click", () =>
    turnBase("ccw", (t) => (t.rotation = (t.rotation + 270) % 360), "rot"));
  _rightDrawerEl.querySelector("#qs-rot-cw").addEventListener("click", () =>
    turnBase("cw", (t) => (t.rotation = (t.rotation + 90) % 360), "rot"));
  // The renderer flips in the image's own axes, after rotating; on a
  // quarter turn those axes are swapped, so flip the other one to keep
  // "Flip H" horizontal on screen.
  const quarter = () => _doc.transform.rotation % 180 === 90;
  _rightDrawerEl.querySelector("#qs-flip-h").addEventListener("click", () =>
    turnBase("flipH", (t) => (quarter() ? (t.flipV = !t.flipV) : (t.flipH = !t.flipH)), "flip-h"));
  _rightDrawerEl.querySelector("#qs-flip-v").addEventListener("click", () =>
    turnBase("flipV", (t) => (quarter() ? (t.flipH = !t.flipH) : (t.flipV = !t.flipV)), "flip-v"));
  _rightDrawerEl.querySelector("#qs-filter-reset").addEventListener("click", () => {
    const t = getFilterTarget();
    Object.assign(t.filters, DEFAULT_FILTERS);
    commit("filter-reset");
  });
  _rightDrawerEl.querySelectorAll("[data-filter-preset]").forEach((b) => {
    b.addEventListener("click", () => {
      const p = FILTER_PRESETS.find((x) => x.id === b.dataset.filterPreset);
      if (!p) return;
      const t = getFilterTarget();
      Object.assign(t.filters, DEFAULT_FILTERS, p.values, { preset: p.id });
      commit("filter-preset");
    });
  });
  _rightDrawerEl.querySelectorAll("[data-fkey]").forEach((slider) => {
    slider.addEventListener("input", () => {
      const t = getFilterTarget();
      t.filters[slider.dataset.fkey] = Number(slider.value);
      t.filters.preset = "custom";
      commit(`filter-${slider.dataset.fkey}`);
    });
  });

  // Wire Looks: a template card, Match image, Shuffle, Plain
  const applyLook = (id, opts = {}) => {
    const pick = TEMPLATES.find((t) => t.id === id);
    if (!pick) return false;
    // A two-image layout on one image only floats its labels over nothing.
    if (pick.minImages && (_doc.baseImages?.length || 0) < pick.minImages) {
      notify(`${pick.name} needs ${pick.minImages} images`, "info", "Add another image from Device or Gallery first");
      return false;
    }
    if (!hasWorkspaceContent()) startBlankCanvas(1440, 900, "Template Canvas");
    if (!applyTemplateToDoc(_doc, id, opts)) return false;
    _zoom = null;
    commit();
    chooseOpeningZoom();
    return true;
  };
  _rightDrawerEl.querySelectorAll("[data-template-id]").forEach((b) => {
    const t = TEMPLATES.find((x) => x.id === b.dataset.templateId);
    if (t) _tip.attach(b, t.name, t.minImages ? `${t.subtitle} · needs ${t.minImages} images` : t.subtitle, "", 350, _root);
  });
  const plainTile = _rightDrawerEl.querySelector("#qs-look-plain");
  _tip.attach(plainTile, "Plain", "Just your image: no backdrop, window or shadow", "", 350, _root);
  _tip.attach(_rightDrawerEl.querySelector("#qs-look-match"), "Match image", "A backdrop in your picture's own colours", "", 350, _root);
  _tip.attach(_rightDrawerEl.querySelector("#qs-look-shuffle"), "Shuffle", "Try another look", "", 350, _root);
  _rightDrawerEl.querySelectorAll("[data-template-id]").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.dataset.templateId;
      if (applyLook(id)) notify(`Applied “${TEMPLATES.find((t) => t.id === id)?.name || "Look"}”`);
    });
  });
  _rightDrawerEl.querySelector("#qs-look-shuffle").addEventListener("click", () => {
    const n = _doc.baseImages?.length || 0;
    const pool = TEMPLATES.filter((t) => t.id !== _doc.frame.lookId && (!t.minImages || n >= t.minImages));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick && applyLook(pick.id, { keepFormat: true })) {
      _rightDrawerEl.querySelector(`[data-template-id="${pick.id}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
  });
  _rightDrawerEl.querySelector("#qs-look-plain").addEventListener("click", () => {
    if (!hasWorkspaceContent()) return;
    mutateFramePreservingAnnotations(() => {
      Object.assign(_doc.frame, {
        bgId: "transparent",
        customMode: "preset",
        aspectRatio: "auto",
        padding: 0,
        radius: 0,
        shadow: 0,
        border: 0,
        windowStyle: "none",
        lookId: "plain",
      });
      _doc.layers = _doc.layers.filter((l) => !l.fromTemplate);
    });
  });
  _rightDrawerEl.querySelector("#qs-look-match").addEventListener("click", () => {
    const first = _doc.baseImages?.[0];
    const img = first && _assets.get(first.assetId);
    if (!img) {
      notify("Add an image first", "info", "Match image builds the backdrop from your picture's colours");
      return;
    }
    // A small copy is plenty to find the image's main colours.
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    let pal;
    try {
      ctx.drawImage(img, 0, 0, 48, 48);
      pal = backdropFromPixels(ctx.getImageData(0, 0, 48, 48).data);
    } catch {
      notify("Couldn't read this image's colours", "error");
      return;
    }
    mutateFramePreservingAnnotations(() => {
      const f = _doc.frame;
      Object.assign(f, { customMode: "linear", customColor: pal.c1, customColor2: pal.c2, customAngle: pal.angle, lookId: "match" });
      if (!f.padding) f.padding = DESIGN_DEFAULTS.padding;
      if (!f.radius) f.radius = DESIGN_DEFAULTS.radius;
      f.shadow = Math.max(f.shadow || 0, 40);
    });
    notify("Backdrop matched to your image");
  });

  // ── 6. Canvas Viewport, Empty Card, Stage Caption Pill & Zoom Pill ────
  _viewportEl = document.createElement("div");
  _viewportEl.id = "qs-annotate-viewport";

  _emptyCardEl = document.createElement("div");
  _emptyCardEl.className = "qs-empty-card";
  _emptyCardEl.innerHTML = `
    <div class="qs-empty-icon">${LAYER_SVGS.pen}</div>
    <h2>Annotate Anything</h2>
    <p>Drop, paste or open an image to start.</p>
    <div class="qs-empty-actions">
      <button type="button" class="qs-studio-btn is-primary" id="qs-empty-device">Add from Device</button>
      <button type="button" class="qs-studio-btn" id="qs-empty-gallery">Choose from Gallery</button>
    </div>
    <div class="qs-empty-blank">
      <span>Or start blank:</span>
      <button type="button" class="qs-chip" data-blank="1600x900">16:9 Slide</button>
      <button type="button" class="qs-chip" data-blank="1080x1080">1:1 Square</button>
      <button type="button" class="qs-chip" data-blank="1200x900">4:3 Canvas</button>
    </div>`;
  _emptyCardEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _emptyCardEl.querySelector("#qs-empty-device").addEventListener("click", () => triggerFilePicker("open"));
  _emptyCardEl.querySelector("#qs-empty-gallery").addEventListener("click", () => openGalleryPicker("open"));
  _emptyCardEl.querySelectorAll("[data-blank]").forEach((b) => {
    b.addEventListener("click", () => {
      const [w, h] = b.dataset.blank.split("x").map(Number);
      startBlankCanvas(w, h, `${b.textContent} Canvas`);
    });
  });
  _viewportEl.appendChild(_emptyCardEl);

  _stageFrameEl = document.createElement("div");
  _stageFrameEl.className = "qs-stage-frame";
  _stageFrameEl.hidden = true;

  _canvasWrapEl = document.createElement("div");
  _canvasWrapEl.className = "qs-stage-canvas-wrap";
  _canvasEl = document.createElement("canvas");
  _canvasEl.className = "qs-annotate-canvas";
  _canvasEl.style.cursor = getToolCursor(_currentTool);
  _canvasWrapEl.appendChild(_canvasEl);

  _infoEl = document.createElement("div");
  _infoEl.className = "qs-stage-info";
  _infoEl.innerHTML = `
    <input type="text" class="qs-stage-title-input" value="Screenshot" aria-label="Document title" spellcheck="false" size="12" />
    <span class="qs-stage-meta">
      <span class="qs-stage-dims"></span>
      <i class="qs-stage-dot" hidden></i>
      <span class="qs-stage-host" hidden></span>
    </span>`;
  _infoEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  const stageTitleInput = _infoEl.querySelector(".qs-stage-title-input");
  stageTitleInput.addEventListener("input", (e) => {
    _doc.title = e.target.value;
    e.target.size = clamp((e.target.value || "Screenshot").length + 1, 8, 28);
  });

  _stageFrameEl.append(_canvasWrapEl, _infoEl);
  _viewportEl.appendChild(_stageFrameEl);
  _root.appendChild(_viewportEl);

  // Zoom Pill
  _zoomEl = document.createElement("div");
  _zoomEl.className = "qs-zoom";
  _zoomEl.setAttribute("role", "group");
  _zoomEl.setAttribute("aria-label", "Zoom");
  _zoomEl.hidden = true;
  _zoomEl.innerHTML = `
    <button type="button" data-z="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 12h12"/></svg></button>
    <button type="button" data-z="reset" class="qs-zoom-val" aria-label="Zoom level">100%</button>
    <button type="button" data-z="in" aria-label="Zoom in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 12h12M12 6v12"/></svg></button>
    <i></i>
    <button type="button" data-z="fit" aria-label="Fit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/></svg></button>`;
  _zoomEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  _zoomEl.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    _tip.hide();
    const z = b.dataset.z;
    if (z === "in") stepZoom(1);
    else if (z === "out") stepZoom(-1);
    else if (z === "reset") setZoom(Math.abs(currentScale() - 1) < 0.01 ? null : 1);
    else if (z === "fit") {
      const wide = widthScale();
      const fit = fitScale();
      if (_zoom == null && wide > fit * 1.05) {
        setZoom(wide);
        _viewportEl.scrollTop = 0;
      } else {
        setZoom(null);
      }
    }
  });
  _tip.attach(_zoomEl.querySelector('[data-z="out"]'), "Zoom Out", "", "Ctrl −", 350, _root);
  _tip.attach(_zoomEl.querySelector('[data-z="in"]'), "Zoom In", "", "Ctrl +", 350, _root);
  _tip.attach(_zoomEl.querySelector('[data-z="reset"]'), "Actual Size", "Switches between 100% and fitted. Ctrl + wheel zooms about the pointer.", "Ctrl 1", 350, _root);
  _tip.attach(_zoomEl.querySelector('[data-z="fit"]'), "Fit", "The whole picture; again for the full width of a long page.", "Ctrl 0", 350, _root);
  _root.appendChild(_zoomEl);

  // Drop Veil
  _dropVeilEl = document.createElement("div");
  _dropVeilEl.className = "qs-drop-veil";
  _dropVeilEl.hidden = true;
  _dropVeilEl.innerHTML = '<div class="qs-drop-badge">Drop images to annotate or stitch (Shift = add as layer)</div>';
  _root.appendChild(_dropVeilEl);

  // ── 7. Wire Global & Canvas Event Listeners ─────────────────────────
  wireGlobalListeners();

  // Mount into inline host or document.body
  const container = _inlineHost || document.body || document.documentElement;
  if (_inlineHost) _inlineHost.replaceChildren(_root);
  else container.appendChild(_root);

  syncTheme();
  requestAnimationFrame(() => {
    if (_root && !_inlineHost) _root.style.opacity = "1";
    syncTheme();
    fitToolbarAndWings();
  });
}

function wireGlobalListeners() {
  const onBackdropClick = (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    const insideInteractive =
      path.includes(_canvasEl) ||
      path.includes(_toolbarEl) ||
      path.includes(_cropControlsEl) ||
      path.includes(_strokePopoverEl) ||
      path.includes(_dlPopoverEl) ||
      path.includes(_addPopoverEl) ||
      path.includes(_leftWingEl) ||
      path.includes(_rightWingEl) ||
      path.includes(_leftDrawerEl) ||
      path.includes(_rightDrawerEl) ||
      path.includes(_emptyCardEl) ||
      path.includes(_infoEl) ||
      path.includes(_zoomEl) ||
      path.includes(_pickerModalEl) ||
      path.includes(_textInputOverlay);

    if (insideInteractive) return;
    if (
      _strokePopoverEl?.classList.contains("is-open") ||
      _dlPopoverEl?.classList.contains("is-open") ||
      _addPopoverEl?.classList.contains("is-open")
    ) {
      closePopovers();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (_doc.selectedLayerId) {
      _doc.selectedLayerId = null;
      renderCanvas();
      syncAllPanels();
      return;
    }
    if (_standalone || _inlineHost) return;
    requestClose();
  };

  _root.addEventListener("pointerdown", onBackdropClick);
  _canvasEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    _tip.hide();
    onCanvasPointerDown(e);
  });
  _canvasEl.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    onCanvasDoubleClick(e);
  });

  const onMove = (e) => onCanvasPointerMove(e);
  const onUp = (e) => onCanvasPointerUp(e);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);

  const onWindowPointerDown = (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    if (_strokePopoverEl?.classList.contains("is-open") && !path.includes(_strokePopoverEl) && !path.includes(_toolbarEl)) {
      _setStrokePopoverOpen(false);
    }
    if (_dlPopoverEl?.classList.contains("is-open") && !path.includes(_dlPopoverEl) && !path.includes(_toolbarEl)) {
      _setDownloadPopoverOpen(false);
    }
    if (_addPopoverEl?.classList.contains("is-open") && !path.includes(_addPopoverEl) && !path.includes(_leftWingEl)) {
      _setAddPopoverOpen(false);
    }
  };
  window.addEventListener("pointerdown", onWindowPointerDown, true);

  const onWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey) || !hasWorkspaceContent()) return;
    e.preventDefault();
    setZoom(currentScale() * Math.exp(-e.deltaY * 0.0022), { x: e.clientX, y: e.clientY });
  };
  _viewportEl.addEventListener("wheel", onWheel, { passive: false });
  _viewportEl.addEventListener("scroll", () => _textInputOverlay?.blur(), { passive: true });

  const onResize = () => {
    fitToolbarAndWings();
    if (_zoom == null) applyZoom();
  };
  window.addEventListener("resize", onResize);

  let resizeObs = null;
  if (typeof ResizeObserver === "function") {
    resizeObs = new ResizeObserver(() => fitToolbarAndWings());
    for (const child of _toolbarEl.children) resizeObs.observe(child);
    resizeObs.observe(_leftWingEl);
    resizeObs.observe(_rightWingEl);
  }

  let themeObs = null;
  if (typeof MutationObserver === "function" && document.documentElement) {
    themeObs = new MutationObserver(() => syncTheme());
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette", "data-tint"],
    });
  }
  const systemThemeMedia = window.matchMedia?.("(prefers-color-scheme: dark)");
  const onSystemThemeChange = () => syncTheme();
  systemThemeMedia?.addEventListener?.("change", onSystemThemeChange);
  // A switch made while the tab was hidden may arrive without an event.
  const onThemeRecheck = () => document.visibilityState === "visible" && syncTheme();
  document.addEventListener("visibilitychange", onThemeRecheck);
  window.addEventListener("focus", onThemeRecheck);

  // Drag & Drop image files onto stage
  let dragDepth = 0;
  const endDrag = () => {
    dragDepth = 0;
    if (_dropVeilEl) _dropVeilEl.hidden = true;
  };
  const onDragEnter = (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    dragDepth++;
    if (_dropVeilEl) _dropVeilEl.hidden = false;
  };
  const onDragLeave = () => {
    if (--dragDepth <= 0) endDrag();
  };
  const onDragOver = (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = async (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    e.stopPropagation();
    endDrag();
    const files = [...e.dataTransfer.files].filter(
      (f) => IMAGE_TYPES.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name || ""),
    );
    if (!files.length) return;
    const mode = hasWorkspaceContent() ? _addPlace : "open";
    await ingestItems(
      files.map((f) => ({ blob: f, name: f.name || "Image", url: "" })),
      mode,
      { rawFrame: true },
    );
  };
  _root.addEventListener("dragenter", onDragEnter);
  _root.addEventListener("dragleave", onDragLeave);
  _root.addEventListener("dragover", onDragOver);
  _root.addEventListener("drop", onDrop);

  // Paste image from clipboard
  const onPaste = async (e) => {
    if (!_root || _pickerState.open) return;
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const items = [...(e.clipboardData?.items || [])];
    const files = items
      .filter((it) => it.type && it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    await ingestItems(
      files.map((f) => ({ blob: f, name: f.name || "Pasted Image", url: "" })),
      hasWorkspaceContent() ? _addPlace : "open",
      { rawFrame: true },
    );
  };
  window.addEventListener("paste", onPaste, true);

  // Keyboard shortcuts
  const onKeyDown = (e) => {
    if (!_root || _closing) return;
    if (_pickerState.open) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeGalleryPicker();
      }
      return;
    }
    const typing =
      e.target && (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || e.target.isContentEditable);

    if (e.key === "Escape") {
      if (typing) return;
      e.preventDefault();
      e.stopPropagation();
      if (cancelPendingHighlight()) return;
      if (
        _strokePopoverEl?.classList.contains("is-open") ||
        _dlPopoverEl?.classList.contains("is-open") ||
        _addPopoverEl?.classList.contains("is-open")
      ) {
        closePopovers();
        return;
      }
      if (_currentTool === "crop") {
        _cropStart = JSON.stringify(_cropRect); // Esc cancels, never applies
        selectTool("select");
        return;
      }
      if (_doc.selectedLayerId) {
        _doc.selectedLayerId = null;
        renderCanvas();
        syncAllPanels();
        return;
      }
      if (_leftDrawer || _rightDrawer) {
        _leftDrawer = null;
        _rightDrawer = null;
        syncWingsAndDrawers();
        return;
      }
      requestClose();
      return;
    }

    if (typing) return;

    if (e.key === "Enter" && _currentTool === "crop") {
      e.preventDefault();
      applyCrop();
      return;
    }

    if ((e.key === "Delete" || e.key === "Backspace") && _doc.selectedLayerId) {
      e.preventDefault();
      const sel = findLayer(_doc, _doc.selectedLayerId);
      if (sel && !sel.locked && removeLayer(_doc, sel.id)) {
        commit();
      }
      return;
    }

    if (e.key.startsWith("Arrow") && _doc.selectedLayerId) {
      const sel = findLayer(_doc, _doc.selectedLayerId);
      if (sel && !sel.locked) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) * Math.max(1, (_canvasEl?.width || 1400) / 1400);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        moveLayerBy(sel, dx, dy);
        commit("nudge");
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey && ["=", "+", "-", "_", "0", "1"].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "0") setZoom(null);
      else if (e.key === "1") setZoom(1);
      else stepZoom(e.key === "=" || e.key === "+" ? 1 : -1);
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    // Undo and redo are basic editing keys: they always work.
    if (mod && !e.altKey && k === "z") {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if (mod && !e.altKey && k === "y") {
      e.preventDefault();
      handleRedo();
      return;
    }

    const shortcutsEnabled = _inlineHost || _adapter?.getOutputSettingsSync?.()?.editorShortcuts;
    if (!shortcutsEnabled) return;
    if (mod && k === "d" && _doc.selectedLayerId) {
      e.preventDefault();
      if (duplicateLayer(_doc, _doc.selectedLayerId)) commit();
      return;
    }
    if (mod && k === "c" && !getSelection()?.toString() && hasWorkspaceContent()) {
      e.preventDefault();
      handleCopyAnnotated();
      return;
    }
    if (mod && k === "s" && hasWorkspaceContent()) {
      e.preventDefault();
      const fmt = _adapter?.getOutputSettingsSync?.()?.ext || "png";
      handleSaveAnnotatedFormat(fmt);
      return;
    }
    if (mod && k === "g" && hasWorkspaceContent()) {
      e.preventDefault();
      handleSaveToGallery();
      return;
    }

    if (mod || e.altKey) return;
    const toolMap = {
      v: "select",
      p: "pen",
      h: "highlighter",
      a: "arrow",
      r: "rect",
      o: "ellipse",
      l: "spotlight",
      s: "counter",
      b: "blur",
      t: "text",
      q: "callout",
      c: "crop",
      x: "crop",
    };
    if (toolMap[k]) {
      e.preventDefault();
      selectTool(toolMap[k]);
    } else if (k === "f") {
      e.preventDefault();
      toggleFill();
    } else if (e.key === "[" || e.key === "]") {
      e.preventDefault();
      const r = STROKE_WIDTHS[_activeKind];
      const w = _currentLineWidth;
      const next =
        e.key === "]"
          ? r.presets.find((p) => p > w + 0.01) ?? Math.ceil(w * 1.15)
          : [...r.presets].reverse().find((p) => p < w - 0.01) ?? Math.floor(w / 1.15);
      _currentLineWidth = clamp(next, r.min, r.max);
      const sel = getActiveStyleTarget();
      if (sel && !sel.locked) {
        sel.lineWidth = _currentLineWidth;
        if (sel.type === "text" || sel.type === "callout") sel.fontSize = Math.round(14 + _currentLineWidth * 3.5);
        commit("style-width");
      } else {
        syncStylePopover();
      }
      rememberStyle();
    }
  };
  window.addEventListener("keydown", onKeyDown, true);

  _cleanupCallbacks.push(() => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointerdown", onWindowPointerDown, true);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("paste", onPaste, true);
    window.removeEventListener("keydown", onKeyDown, true);
    resizeObs?.disconnect();
    themeObs?.disconnect();
    systemThemeMedia?.removeEventListener?.("change", onSystemThemeChange);
    document.removeEventListener("visibilitychange", onThemeRecheck);
    window.removeEventListener("focus", onThemeRecheck);
  });
}

// ─── Close / Lifecycle ────────────────────────────────────────────────

function requestClose() {
  if (!hasUnsavedChanges() || _closeArmed) {
    clearTimeout(_closeArmTimer);
    _closeArmed = false;
    closeUnifiedEditor({ force: true });
    return;
  }
  _closeArmed = true;
  clearTimeout(_closeArmTimer);
  _closeArmTimer = setTimeout(() => {
    _closeArmed = false;
  }, 2600);
  _tip?.hide();
  notify("Unsaved changes", "info", "Press again to close without saving");
}

export function closeUnifiedEditor({ force = false } = {}) {
  if (!_root || _closing) return;
  if (!force) {
    requestClose();
    return;
  }
  _closing = true;
  _tip?.hide();
  _tip?.setGuard?.(null);

  if (_textInputOverlay) {
    _textInputOverlay.remove();
    _textInputOverlay = null;
  }
  hideCropControls();
  closeGalleryPicker();
  for (const fn of _cleanupCallbacks) {
    try {
      fn();
    } catch {}
  }
  _cleanupCallbacks = [];
  _tooltipCleanup?.();
  _tooltipCleanup = null;

  _root.classList.add("qs-closing");
  if (_toolbarEl) {
    _toolbarEl.style.transition = "translate 0.18s ease, scale 0.18s ease, opacity 0.18s ease";
    _toolbarEl.style.translate = "0 -18px";
    _toolbarEl.style.scale = "0.93";
    _toolbarEl.style.opacity = "0";
  }
  // Both the floating studio and the one inside the gallery fade away
  // together with their bar, instead of the gallery's vanishing at once.
  _root.style.transition = "opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1)";
  _root.style.opacity = "0";

  const closingRoot = _root;
  const finishUnmount = () => {
    // Opened again while this one was fading: only its old root goes.
    if (_root !== closingRoot) {
      closingRoot.remove();
      return;
    }
    _root?.remove();
    _root = null;
    _inlineHost = null;
    _toolbarEl = null;
    _viewportEl = null;
    _canvasWrapEl = null;
    _canvasEl = null;
    _infoEl = null;
    _zoomEl = null;
    _cropControlsEl = null;
    _strokePopoverEl = null;
    _dlPopoverEl = null;
    _addPopoverEl = null;
    _cropFloatEl = null;
    _selFloatEl = null;
    _leftWingEl = null;
    _rightWingEl = null;
    _leftDrawerEl = null;
    _rightDrawerEl = null;
    _emptyCardEl = null;
    _stageFrameEl = null;
    _fileInputEl = null;
    _dropVeilEl = null;
    _inlineStatusEl = null;
    _pickerModalEl = null;
    _undoBtn = null;
    _redoBtn = null;
    _clearBtn = null;
    _pointerState = null;
    _draftLayer = null;
    _hoverLayerId = null;
    _hlPending = false;
    _cropRect = null;
    _fitCanvas = null;
    _fitCtx = null;
    _fitKey = "";
    _leftDrawer = null;
    _rightDrawer = null;
    _zoom = null;
    _closeArmed = false;
    clearTimeout(_closeArmTimer);
    clearTimeout(_inlineStatusTimer);
    clearTimeout(_revealTimer);

    for (const url of _ownedUrls) URL.revokeObjectURL(url);
    _ownedUrls.clear();
    _assets.clear();
    _assetThumbs.clear();

    _doc = createDocument({ rawFrame: true });
    _history.reset(_doc);
    markSaved();

    const cb = _adapter?.onClose;
    _adapter = null;
    _closing = false;
    _standalone = false;
    _stageShot = null;
    cb?.();
  };

  setTimeout(finishUnmount, window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 190);
}

/**
 * While a picture is on its way the studio shows its frame (bar, wings,
 * backdrop) but not the stage: no empty-state card flashing up for a
 * moment, no half-drawn canvas. revealStage() brings the picture in once
 * it is decoded and painted; a slow load shows a soft pulse meanwhile.
 */
let _revealTimer = 0;
function holdStage() {
  if (!_root) return;
  _root.classList.add("qs-preparing");
  clearTimeout(_revealTimer);
  // Never hold forever: whatever happens, the studio shows itself.
  _revealTimer = setTimeout(() => revealStage(), 6000);
}
async function revealStage() {
  clearTimeout(_revealTimer);
  if (!_root || !_root.classList.contains("qs-preparing")) return;
  // Two frames: the canvas is drawn and rasterised before it is shown.
  await nextPaintFrame();
  await nextPaintFrame();
  _root?.classList.remove("qs-preparing");
}
export function revealUnifiedEditor() {
  revealStage();
}

export async function openUnifiedEditor(options = {}) {
  if (_root && !_closing) {
    // Already open: refresh adapters and stage details, then optionally ingest.
    const { awaitingImage, ...rest } = options;
    _adapter = { ..._adapter, ...rest };
    if (Object.prototype.hasOwnProperty.call(options, "stageShot")) {
      const next = typeof options.stageShot === "string" ? options.stageShot : null;
      if (next !== _stageShot) {
        _stageShot = next;
        syncTheme();
      }
    }
    if (options.initialItems?.length) {
      await ingestItems(options.initialItems, options.mode || "open", { rawFrame: options.rawFrame !== false });
      revealStage();
    } else if (awaitingImage === false) {
      revealStage();
    }
    return;
  }

  _closing = false;
  _adapter = options;
  _inlineHost = options.inlineHost || null;
  _standalone = !!options.standalone;
  _stageShot = typeof options.stageShot === "string" ? options.stageShot : null;
  _leftDrawer = null;
  _rightDrawer = null;
  _currentTool = "pen";
  _fillEnabled = false;
  applyStylePrefs();

  _doc = createDocument({ rawFrame: options.rawFrame !== false });
  _history.reset(_doc);
  markSaved();

  buildUI();
  const incoming = !!options.initialItems?.length || !!options.awaitingImage;
  if (incoming) holdStage();

  if (options.initialItems?.length) {
    await ingestItems(options.initialItems, options.mode || "open", { rawFrame: options.rawFrame !== false });
    revealStage();
  } else {
    renderAll();
    syncAllPanels();
  }
}

export function setUnifiedEditorCaptureHidden(hidden) {
  if (!_root) return;
  if (hidden) _root.style.setProperty("visibility", "hidden");
  else _root.style.removeProperty("visibility");
}
