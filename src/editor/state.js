/**
 * Everything that changes while the Studio is open, in one object. Only one
 * Studio is open at a time; closeUnifiedEditor() puts it back.
 */
import { createDocument, createHistory } from "./model.js";
import { STYLE_DEFAULTS } from "./catalog.js";

const doc = createDocument({ rawFrame: true });
const history = createHistory(doc);

export const studio = {
  root: null,
  inlineHost: null,
  toolbarEl: null,
  viewportEl: null,
  canvasWrapEl: null,
  canvasEl: null,
  infoEl: null,
  zoomEl: null,
  cropControlsEl: null,
  strokePopoverEl: null,
  dlPopoverEl: null,
  addPopoverEl: null,

  // Where an added image goes once something is open: on top as a layer,
  // beside it (stitched), or as a new canvas. Drop and paste follow it too.
  addPlace: "layer",
  leftWingEl: null,
  rightWingEl: null,
  leftDrawerEl: null,
  rightDrawerEl: null,
  emptyCardEl: null,
  stageFrameEl: null,
  fileInputEl: null,
  dropVeilEl: null,
  inlineStatusEl: null,
  pickerModalEl: null,
  textInputOverlay: null,
  adapter: null,
  closing: false,
  standalone: false,
  stageShot: null,
  closeArmed: false,
  closeArmTimer: 0,
  inlineStatusTimer: 0,
  doc,
  history,
  savedSnapshotJson: JSON.stringify(doc),

  // Runtime image assets: assetId -> HTMLImageElement, plus objectURLs to revoke on close
  assets: new Map(),
  assetThumbs: new Map(),
  assetBlobs: new Map(), // the files themselves, for what the Gallery keeps

  // The words of a picture that came with them: assetId -> { width, height, words }
  texts: new Map(),
  hide: null, // the "Hide private details" button's list
  ownedUrls: new Set(),

  // Active tool & style state
  currentTool: "pen",
  currentColor: "#FF3333",
  currentLineWidth: STYLE_DEFAULTS.ink.lineWidth,
  currentOpacity: STYLE_DEFAULTS.ink.opacity,
  styleByKind: { ink: { ...STYLE_DEFAULTS.ink }, marker: { ...STYLE_DEFAULTS.marker } },
  activeKind: "ink",
  currentDash: "solid",
  dashByTool: { pen: "solid", arrow: "solid", rect: "solid", ellipse: "solid" },
  currentHead: "end",
  textFont: "sans",
  textBold: true,
  textItalic: false,
  fillEnabled: false,
  stylePrefs: null,
  stylePrefsTimer: 0,

  // Zoom state (zoom === null means fit-to-stage)
  zoom: null,
  lastZoomScale: 1,
  lastLayout: null,

  // Wing / Drawer state
  leftDrawer: null, // null | "layers"
  rightDrawer: null, // null | "frame" (Design: looks + frame) | "filters"
  pendingFileMode: "open", // open | stitch | layer

  // Pointer / Drawing / Crop state
  pointerState: null,
  draftLayer: null,
  guides: null, // the lines a mark caught on while it is moved
  hoverLayerId: null,
  hlPending: false,
  cropRect: null,
  cropStart: "", // the crop box as it opened; a crop is only applied once it moved
  cropFloatEl: null, // Apply / Cancel pinned to the crop box
  selFloatEl: null, // quick actions pinned above the selected mark
  cropAspectKey: "free",
  cropAspectRatio: null,

  // Offscreen cache for smart highlighter line detection
  fitCanvas: null,
  fitCtx: null,
  fitKey: "",

  // Gallery Picker modal state
  pickerState: {
    open: false,
    mode: "open",
    filter: "all",
    query: "",
    records: [],
    selected: new Set(),
    urls: new Map(),
  },

  // Listeners & observers cleaned up on close
  cleanupCallbacks: [],
  tooltipCleanup: null,

  tip: null,

  setStrokePopoverOpen: () => {},
  setDownloadPopoverOpen: () => {},
  setAddPopoverOpen: () => {},

  undoBtn: null,
  redoBtn: null,
  clearBtn: null,

  syncStylePopover: () => {},
  revealTimer: 0,
};
