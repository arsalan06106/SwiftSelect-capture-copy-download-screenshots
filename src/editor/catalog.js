/**
 * What the Studio offers: its tools with their icons, line widths, names,
 * formats and shapes to crop to. Nothing here changes while it runs.
 */

export const IMAGE_TYPES = /^image\/(png|jpe?g|webp|gif|bmp|avif|svg\+xml)$/i;
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export const STYLE_PREFS_KEY = "annotateStyle";

export const STYLE_DEFAULTS = {
  ink: { lineWidth: 7, opacity: 1 },
  marker: { lineWidth: 24, opacity: 0.45 },
};

export const STROKE_WIDTHS = {
  ink: { min: 1, max: 60, presets: [2, 4, 7, 12] },
  marker: { min: 6, max: 80, presets: [12, 18, 24, 36] },
};

export const COLOR_NAMES = {
  "#FF3333": "Vivid Red",
  "#FF9500": "Bright Orange",
  "#FFCC00": "Vivid Yellow",
  "#10B981": "Emerald Green",
  "#007AFF": "Electric Blue",
  "#8B5CF6": "Purple",
  "#FFFFFF": "Pure White",
  "#16171D": "Ink Black",
};

export const TOOL_NAMES = {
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
  magnify: "Magnifier",
  measure: "Measure",
  crop: "Crop",
};

export const TOOLS = [
  {
    id: "select",
    name: "Select & Move",
    key: "V",
    icon: "cursor",
  },
  {
    id: "pen",
    name: "Pen",
    key: "P",
    icon: "brush",
  },
  {
    id: "highlighter",
    name: "Highlighter",
    desc: "Drag along text: it stays level and fits the line. Or click, then click again. Alt draws freehand.",
    key: "H",
    icon: "highlighter",
  },
  {
    id: "arrow",
    name: "Arrow",
    desc: "Pull the round dot in its middle to bend it.",
    key: "A",
    icon: "line",
  },
  {
    id: "rect",
    name: "Rectangle",
    key: "R",
    icon: "rect",
  },
  {
    id: "ellipse",
    name: "Ellipse / Circle",
    key: "O",
    icon: "ellipse",
  },
  {
    id: "spotlight",
    name: "Spotlight Focus",
    desc: "Highlight an area and dim everything around it.",
    key: "L",
    icon: "spotlight",
  },
  {
    id: "magnify",
    name: "Magnifier",
    desc: "Drag around something small to show it enlarged beside it.",
    key: "Z",
    icon: "magnifier",
  },
  {
    id: "counter",
    name: "Step Counter",
    key: "S",
    icon: "counter",
  },
  {
    id: "blur",
    name: "Blur / Redact",
    desc: "A solid box hides for good. A mosaic can sometimes be undone.",
    key: "B",
    icon: "blur",
  },
  {
    id: "text",
    name: "Text",
    key: "T",
    icon: "type",
  },
  {
    id: "callout",
    name: "Callout Bubble",
    key: "Q",
    icon: "callout",
  },
  {
    id: "measure",
    name: "Measure",
    desc: "Drag from one side to the other. The ends catch on edges; hold Ctrl to place them freely.",
    key: "M",
    icon: "measure",
  },
];

export const DOWNLOAD_FORMATS = [
  { id: "png", label: "PNG", name: "Exact", desc: "Can be see-through" },
  { id: "jpg", label: "JPG", name: "Small", desc: "On white" },
  { id: "webp", label: "WebP", name: "Smallest", desc: "Can be see-through" },
  { id: "ico", label: "ICO", name: "Website icon", desc: "Up to 256 pixels" },
  { id: "pdf", label: "PDF", name: "Document", desc: "A4 pages to print or send" },
];

export const CROP_RATIOS = [
  { id: "free", label: "Free", ratio: null },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "3:2", label: "3:2", ratio: 3 / 2 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

/** The sign of a mark in the list of layers. */
const LAYER_ICONS = { image: "gallery", frame: "frame", arrow: "line", text: "type", pen: "brush" };
export const layerIcon = (type) => LAYER_ICONS[type] || TOOLS.find((t) => t.id === type)?.icon || "rect";
