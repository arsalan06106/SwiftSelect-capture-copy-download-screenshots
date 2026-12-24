/**
 * The tool in hand and its colour, width, line and type.
 */
import { clamp, findLayer, TEXT_FONTS } from "./model.js";
import { studio } from "./state.js";
import { STROKE_WIDTHS, STYLE_DEFAULTS, STYLE_PREFS_KEY } from "./catalog.js";
import { getToolCursor, hasWorkspaceContent } from "./base.js";
import { commit, updateHistoryUI } from "./content.js";
import { applyCrop, cropIsPending, hideCropControls, initCropRect, syncCropBar } from "./crop.js";
import { closePopovers, syncLayersPane, syncWingsAndDrawers } from "./panels.js";
import { cancelPendingHighlight } from "./pointer.js";
import { renderCanvas } from "./stage.js";

try {
  chrome?.storage?.local?.get?.([STYLE_PREFS_KEY], (d) => {
    if (!chrome.runtime?.lastError && d?.[STYLE_PREFS_KEY] && typeof d[STYLE_PREFS_KEY] === "object") {
      studio.stylePrefs = d[STYLE_PREFS_KEY];
    }
  });
} catch {}

/** Marks with two forms: outline or filled, mosaic or solid, box or round. */
const FILLABLE = ["rect", "ellipse", "blur", "text", "magnify"];

const styleKind = (tool) => (tool === "highlighter" ? "marker" : "ink");

export function switchStyleKind(kind) {
  if (kind === studio.activeKind) return;
  studio.styleByKind[studio.activeKind] = { lineWidth: studio.currentLineWidth, opacity: studio.currentOpacity };
  studio.currentLineWidth = studio.styleByKind[kind].lineWidth;
  studio.currentOpacity = studio.styleByKind[kind].opacity;
  studio.activeKind = kind;
}

export function applyStylePrefs() {
  const p = studio.stylePrefs || {};
  const num = (v, lo, hi, fallback) =>
    Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Number(v))) : fallback;
  studio.currentColor = /^#[0-9a-f]{6}$/i.test(p.color || "") ? p.color : "#FF3333";
  studio.styleByKind = {
    ink: {
      lineWidth: num(p.ink?.lineWidth, STROKE_WIDTHS.ink.min, STROKE_WIDTHS.ink.max, STYLE_DEFAULTS.ink.lineWidth),
      opacity: num(p.ink?.opacity, 0.1, 1, STYLE_DEFAULTS.ink.opacity),
    },
    marker: {
      lineWidth: num(p.marker?.lineWidth, STROKE_WIDTHS.marker.min, STROKE_WIDTHS.marker.max, STYLE_DEFAULTS.marker.lineWidth),
      opacity: num(p.marker?.opacity, 0.1, 1, STYLE_DEFAULTS.marker.opacity),
    },
  };
  studio.activeKind = styleKind(studio.currentTool);
  studio.currentLineWidth = studio.styleByKind[studio.activeKind].lineWidth;
  studio.currentOpacity = studio.styleByKind[studio.activeKind].opacity;
  studio.currentHead = ["end", "both", "none"].includes(p.head) ? p.head : "end";
  studio.textFont = TEXT_FONTS[p.font] ? p.font : "sans";
  studio.textBold = p.bold !== false;
  studio.textItalic = p.italic === true;
}

/** Colour, widths, arrow head and type as they are now. */
export function stylePrefsNow() {
  const kinds = { ...studio.styleByKind, [studio.activeKind]: { lineWidth: studio.currentLineWidth, opacity: studio.currentOpacity } };
  return {
    color: studio.currentColor,
    ink: { ...kinds.ink },
    marker: { ...kinds.marker },
    head: studio.currentHead,
    font: studio.textFont,
    bold: studio.textBold,
    italic: studio.textItalic,
  };
}

export function rememberStyle() {
  clearTimeout(studio.stylePrefsTimer);
  studio.stylePrefsTimer = setTimeout(() => {
    studio.stylePrefs = stylePrefsNow();
    try {
      chrome?.storage?.local?.set?.({ [STYLE_PREFS_KEY]: studio.stylePrefs }, () => void chrome.runtime?.lastError);
    } catch {}
  }, 400);
}

// ─── Tool & Style Management ─────────────────────────────────────────────

export function getActiveStyleTarget() {
  if (studio.currentTool === "select" && studio.doc.selectedLayerId) {
    const sel = findLayer(studio.doc, studio.doc.selectedLayerId);
    if (sel && sel.type !== "image") return sel;
  }
  return null;
}

export function styleScope(tool, layer) {
  const t = layer ? layer.type : tool;
  return {
    tool: t,
    color: t !== "blur",
    size: t !== "blur" && t !== "crop" && t !== "image" && t !== "spotlight",
    opacity: t !== "blur" && t !== "crop",
    fill: FILLABLE.includes(t) || t === "select",
    fillLabels: t === "blur" ? ["Mosaic", "Solid"] : t === "text" ? ["Plain", "Pill"] : t === "magnify" ? ["Box", "Round"] : ["Outline", "Filled"],
    sizeLabel: t === "text" || t === "callout" ? "Text size" : t === "counter" ? "Badge size" : "Thickness",
    line: t === "pen" || t === "arrow" || t === "rect" || t === "ellipse",
    arrow: t === "arrow",
    text: t === "text" || t === "callout",
  };
}

export function adoptSelectedStyle(layer) {
  if (!layer || layer.type === "image") return;
  if (layer.color) studio.currentColor = layer.color;
  if (FILLABLE.includes(layer.type)) {
    studio.fillEnabled = !!layer.fill;
  }
  switchStyleKind(layer.type === "highlighter" || (layer.blendMode && layer.blendMode !== "source-over") ? "marker" : "ink");
  if (layer.dash) studio.currentDash = layer.dash;
  if (layer.head) studio.currentHead = layer.head;
  if (layer.type === "text" || layer.type === "callout") {
    studio.textFont = layer.font || "sans";
    studio.textBold = layer.bold !== false;
    studio.textItalic = !!layer.italic;
    if (layer.fontSize) studio.currentLineWidth = clamp(Math.round((layer.fontSize - 14) / 3.5), 1, 60);
  } else if (typeof layer.lineWidth === "number") {
    studio.currentLineWidth = layer.lineWidth;
  }
  if (typeof layer.opacity === "number" && layer.type !== "blur") {
    studio.currentOpacity = layer.opacity;
  }
  studio.syncStylePopover();
}

export function selectTool(toolId) {
  if (toolId !== "crop" && cropIsPending()) {
    // Keep the crop the user set up, then carry on to the chosen tool.
    applyCrop().then(() => {
      // A crop too small to apply is dropped rather than retried.
      if (studio.currentTool === "crop") studio.cropStart = JSON.stringify(studio.cropRect);
      if (toolId !== "select" || studio.currentTool === "crop") selectTool(toolId);
    });
    return;
  }
  if (studio.hlPending) cancelPendingHighlight();
  if (studio.textInputOverlay) studio.textInputOverlay.blur();

  if (toolId === "crop" && !hasWorkspaceContent()) return;

  switchStyleKind(styleKind(toolId));
  if (studio.currentTool in studio.dashByTool) studio.dashByTool[studio.currentTool] = studio.currentDash;
  if (toolId in studio.dashByTool) studio.currentDash = studio.dashByTool[toolId];

  if (toolId !== "select" && studio.doc.selectedLayerId) {
    studio.doc.selectedLayerId = null;
  }
  studio.currentTool = toolId;
  studio.hoverLayerId = null;

  if (toolId === "crop") {
    // Cropping needs the whole picture in view: drawers and popovers step aside.
    if (studio.leftDrawer || studio.rightDrawer) {
      studio.leftDrawer = null;
      studio.rightDrawer = null;
      syncWingsAndDrawers();
    }
    closePopovers();
    initCropRect();
  } else {
    studio.cropRect = null;
    hideCropControls();
  }

  studio.root?.classList.toggle("qs-cropping", studio.currentTool === "crop");
  if (studio.canvasEl) {
    studio.canvasEl.style.cursor = getToolCursor(studio.currentTool);
  }
  syncToolButtons();
  studio.syncStylePopover();
  syncCropBar();
  updateHistoryUI();
  renderCanvas();
  syncLayersPane();
}

export function syncToolButtons() {
  if (!studio.toolbarEl) return;
  studio.toolbarEl.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tool === studio.currentTool);
  });
}

export function toggleFill() {
  const sel = getActiveStyleTarget();
  const fillable = sel && FILLABLE.includes(sel.type);
  if (fillable) {
    sel.fill = !sel.fill;
    studio.fillEnabled = !!sel.fill;
    commit("fill");
  } else {
    studio.fillEnabled = !studio.fillEnabled;
    studio.syncStylePopover();
  }
}
