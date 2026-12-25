/**
 * The stage: how large the picture is shown, and drawing it.
 */
import { clamp, computeCanvasLayout, findLayer } from "./model.js";
import { renderStudioCanvas } from "./renderer.js";
import { studio } from "./state.js";
import { ZOOM_STEPS } from "./catalog.js";
import { getToolCursor, hasWorkspaceContent } from "./base.js";
import { updateHistoryUI } from "./content.js";
import { positionCropFloat, positionSelectionFloat, syncCropBar } from "./crop.js";
import { syncToolButtons } from "./style.js";

/**
 * The room for a fitted picture: the stage minus its padding, and minus the
 * size label under the picture (32) with its gap (14). The zoom keys sit
 * beside that label, so they never cover the picture.
 */
function stageRoom() {
  const cs = studio.viewportEl && getComputedStyle(studio.viewportEl);
  const pad = (side) => parseFloat(cs?.[`padding${side}`]) || 0;
  const width = studio.viewportEl?.clientWidth || window.innerWidth;
  const height = studio.viewportEl?.clientHeight || window.innerHeight;
  return {
    w: Math.max(120, width - pad("Left") - pad("Right")),
    h: Math.max(120, height - pad("Top") - pad("Bottom") - 46),
  };
}

export function fitScale() {
  if (!studio.canvasEl || !studio.canvasEl.width || !studio.canvasEl.height) return 1;
  const room = stageRoom();
  return Math.min(1, room.w / studio.canvasEl.width, room.h / studio.canvasEl.height);
}

export function widthScale() {
  if (!studio.canvasEl || !studio.canvasEl.width) return 1;
  return Math.min(1, (stageRoom().w - 18) / studio.canvasEl.width);
}

export function currentScale() {
  return studio.zoom ?? fitScale();
}

export function applyZoom() {
  const c = studio.canvasEl;
  if (!c) return;
  if (studio.zoom == null) {
    c.style.width = "";
    c.style.height = "";
    const room = stageRoom();
    c.style.maxWidth = `${room.w}px`;
    c.style.maxHeight = `${room.h}px`;
  } else {
    c.style.maxWidth = "none";
    c.style.maxHeight = "none";
    c.style.width = `${Math.max(1, Math.round(c.width * studio.zoom))}px`;
    c.style.height = `${Math.max(1, Math.round(c.height * studio.zoom))}px`;
  }
  studio.lastZoomScale = currentScale();
  studio.root?.classList.toggle("qs-zoomed", studio.zoom != null);
  updateZoomUi();
  positionCropFloat();
  positionSelectionFloat();
  if (!studio.pointerState && (studio.currentTool === "pen" || studio.currentTool === "highlighter")) {
    c.style.cursor = getToolCursor(studio.currentTool);
  }
}

export function setZoom(next, anchor = null) {
  const c = studio.canvasEl;
  const vp = studio.viewportEl;
  if (!c || !vp) return;
  if (studio.textInputOverlay) studio.textInputOverlay.blur();
  const before = c.getBoundingClientRect();
  const ax = anchor ? anchor.x : window.innerWidth / 2;
  const ay = anchor ? anchor.y : window.innerHeight / 2;
  const fx = before.width ? Math.max(0, Math.min(1, (ax - before.left) / before.width)) : 0.5;
  const fy = before.height ? Math.max(0, Math.min(1, (ay - before.top) / before.height)) : 0.5;

  const fit = fitScale();
  if (next == null || Math.abs(next - fit) / fit < 0.03) {
    studio.zoom = null;
  } else {
    studio.zoom = Math.max(Math.min(fit, 0.1), Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], next));
  }
  applyZoom();
  const after = c.getBoundingClientRect();
  vp.scrollLeft += after.left + fx * after.width - ax;
  vp.scrollTop += after.top + fy * after.height - ay;
}

export function stepZoom(dir, anchor = null) {
  const cur = currentScale();
  const fit = fitScale();
  const steps = [...new Set([...ZOOM_STEPS, fit])].sort((a, b) => a - b);
  const next = dir > 0 ? steps.find((v) => v > cur * 1.02) : [...steps].reverse().find((v) => v < cur * 0.98);
  if (next) setZoom(next, anchor);
}

function updateZoomUi() {
  if (!studio.zoomEl) return;
  const cur = currentScale();
  const fit = fitScale();
  const val = studio.zoomEl.querySelector(".qs-zoom-val");
  if (val) val.textContent = `${Math.round(cur * 100)}%`;
  studio.zoomEl.dataset.fit = studio.zoom == null ? "1" : "0";
  const out = studio.zoomEl.querySelector('[data-z="out"]');
  const inn = studio.zoomEl.querySelector('[data-z="in"]');
  if (out) out.disabled = cur <= Math.min(fit, 0.1) * 1.02;
  if (inn) inn.disabled = cur >= ZOOM_STEPS[ZOOM_STEPS.length - 1] * 0.98;
}

export function chooseOpeningZoom() {
  studio.zoom = null;
  const fit = fitScale();
  const wide = widthScale();
  if (fit < wide * 0.5) studio.zoom = wide;
  applyZoom();
  if (studio.viewportEl) {
    studio.viewportEl.scrollTop = 0;
    studio.viewportEl.scrollLeft = 0;
  }
}

// ─── Canvas Rendering ────────────────────────────────────────────────────

export function renderCanvas() {
  if (!studio.canvasEl || !hasWorkspaceContent()) return;
  const prevW = studio.canvasEl.width;
  const prevH = studio.canvasEl.height;

  const layout = computeCanvasLayout(studio.doc);
  const scale = currentScale();
  const hoverLayer =
    studio.hoverLayerId && studio.hoverLayerId !== studio.doc.selectedLayerId ? findLayer(studio.doc, studio.hoverLayerId) : null;

  const justDrawn = studio.currentTool === "arrow" && !studio.draftLayer ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  studio.lastLayout = renderStudioCanvas(studio.canvasEl, studio.doc, studio.assets, {
    showSelection: studio.currentTool === "select",
    hoverLayer,
    draftLayer: studio.draftLayer,
    cropRect: studio.currentTool === "crop" ? studio.cropRect : null,
    zoomScale: scale,
    finds: studio.hide?.finds || null,
    guides: studio.guides,
    bendable: justDrawn?.type === "arrow" ? justDrawn : null,
  });

  if (prevW !== studio.canvasEl.width || prevH !== studio.canvasEl.height) {
    chooseOpeningZoom();
  } else {
    applyZoom();
  }

  const isTransparent = (studio.doc.frame.customMode || "preset") === "preset" && studio.doc.frame.bgId === "transparent";
  studio.canvasWrapEl?.classList.toggle("is-checker", isTransparent);
  updateStageInfo(layout);
  positionCropFloat();
  positionSelectionFloat();
}

export function renderAll({ refit = false } = {}) {
  if (!studio.root) return;
  const active = hasWorkspaceContent();
  if (studio.emptyCardEl) studio.emptyCardEl.hidden = active;
  if (studio.stageFrameEl) studio.stageFrameEl.hidden = !active;
  if (studio.zoomEl) studio.zoomEl.hidden = !active;

  if (active) {
    if (refit) studio.zoom = null;
    renderCanvas();
  }
  syncToolButtons();
  studio.syncStylePopover();
  syncCropBar();
  updateHistoryUI();
}

function updateStageInfo(layout = computeCanvasLayout(studio.doc)) {
  if (!studio.infoEl) return;
  const titleInput = studio.infoEl.querySelector(".qs-stage-title-input");
  if (titleInput && document.activeElement !== titleInput) {
    titleInput.value = studio.doc.title || "Screenshot";
    titleInput.size = clamp((titleInput.value || "Screenshot").length + 1, 8, 28);
  }
  const dimsEl = studio.infoEl.querySelector(".qs-stage-dims");
  if (dimsEl) {
    dimsEl.textContent = `${layout.totalWidth.toLocaleString()} × ${layout.totalHeight.toLocaleString()}`;
  }
  const hostEl = studio.infoEl.querySelector(".qs-stage-host");
  let hostLabel = "";
  if (studio.doc.baseImages.length > 1) {
    hostLabel = `${studio.doc.baseImages.length} stitched`;
  } else if (studio.doc.url) {
    try {
      hostLabel = new URL(studio.doc.url).hostname.replace(/^www\./, "");
    } catch {}
  } else if (studio.doc.blankSize) {
    hostLabel = "blank canvas";
  }
  if (hostEl) {
    hostEl.textContent = hostLabel;
    hostEl.hidden = !hostLabel;
  }
}

// ─── Layout & Theme Sync ─────────────────────────────────────────────────

export function syncTheme() {
  if (!studio.root || !studio.toolbarEl) return;
  const stageDark = studio.adapter?.applyElementTheme
    ? !!studio.adapter.applyElementTheme(studio.toolbarEl, studio.cropControlsEl)
    : (() => {
        const dark =
          document.documentElement?.dataset?.theme === "dark" ||
          (document.documentElement?.dataset?.theme !== "light" &&
            window.matchMedia?.("(prefers-color-scheme: dark)").matches);
        studio.toolbarEl.classList.remove("qs-theme-glass-dark");
        studio.toolbarEl.classList.add("qs-theme-glass");
        if (dark) studio.toolbarEl.classList.add("qs-theme-glass-dark");
        if (studio.cropControlsEl) {
          studio.cropControlsEl.classList.remove("qs-theme-glass-dark");
          studio.cropControlsEl.classList.add("qs-theme-glass");
          if (dark) studio.cropControlsEl.classList.add("qs-theme-glass-dark");
        }
        return dark;
      })();

  studio.root.dataset.tone = stageDark ? "dark" : "light";
  const look = typeof studio.adapter?.getLook === "function" ? studio.adapter.getLook() : studio.adapter?.look || "clear";
  studio.root.dataset.look = look;
  studio.root.style.setProperty("color-scheme", stageDark ? "dark" : "light");

  if (!studio.inlineHost) {
    const tint = stageDark ? "rgba(11, 12, 17, 0.82)" : "rgba(244, 245, 249, 0.8)";
    // The blurred backdrop is rebuilt only when it would look different.
    // Rebuilding it on every theme sync made the browser re-rasterise a
    // full-screen blur while the studio was arriving, which showed as a
    // tinted band sweeping down over the picture.
    const bgKey = `${stageDark ? "d" : "l"}|${studio.stageShot ? studio.stageShot.length + ":" + studio.stageShot.slice(-48) : "-"}`;
    if (studio.root.dataset.bgKey === bgKey) return;
    studio.root.dataset.bgKey = bgKey;
    studio.root.querySelector(":scope > .qs-stage-bg")?.remove();
    if (studio.stageShot) {
      studio.root.style.setProperty("background", stageDark ? "#0b0c11" : "#f4f5f9", "important");
      studio.root.style.setProperty("backdrop-filter", "none", "important");
      studio.root.style.setProperty("-webkit-backdrop-filter", "none", "important");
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
          url("${studio.stageShot}") center / calc(100% - 128px) calc(100% - 128px) no-repeat;
        filter: blur(28px) saturate(140%);`;
      studio.root.prepend(bg);
    } else {
      studio.root.style.setProperty("background", tint, "important");
      studio.root.style.setProperty("backdrop-filter", "blur(28px) saturate(140%)", "important");
      studio.root.style.setProperty("-webkit-backdrop-filter", "blur(28px) saturate(140%)", "important");
    }
  }
}

/** Smaller than this the bar's keys are hard to hit: then it has two rows. */
const LEAST_ZOOM = 0.7;

export function fitToolbarAndWings() {
  const bar = studio.toolbarEl;
  if (!bar?.isConnected || !studio.root) return;
  bar.style.zoom = "";
  bar.style.removeProperty("max-width");
  bar.classList.remove("is-two-rows");
  const { paddingLeft, paddingRight } = getComputedStyle(bar);
  const padding = (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0);
  const shown = [...bar.children].filter((child) => child.offsetWidth);
  const left = Math.min(...shown.map((child) => child.offsetLeft));
  let need = Math.max(...shown.map((child) => child.offsetLeft + child.offsetWidth)) - left + padding;
  const avail = window.innerWidth - 32;
  if (shown.length && need > avail) {
    // The bar's own limit would shrink with it and cut off its ends.
    bar.style.setProperty("max-width", "none", "important");
    if (avail / need < LEAST_ZOOM) {
      const tools = bar.querySelector(".qs-annotate-tools").offsetWidth;
      bar.classList.add("is-two-rows");
      need = tools + padding;
      bar.style.setProperty("max-width", `${need}px`, "important");
    }
    bar.style.zoom = String(Math.min(1, avail / need).toFixed(3));
  }
  // Where it ends, for what hangs under it. Its own height, not where it is
  // while it is still coming in.
  const end = `${Math.round(20 + bar.getBoundingClientRect().height)}px`;
  const moved = studio.root.style.getPropertyValue("--bar-bottom") !== end;
  studio.root.style.setProperty("--bar-bottom", end);

  // Wrap Left/Right wings onto second row if they would collide with the centered toolbar
  const tbRect = bar.getBoundingClientRect();
  const lwW = studio.leftWingEl?.offsetWidth || 0;
  const rwW = studio.rightWingEl?.offsetWidth || 0;
  const collides = 20 + lwW + 14 > tbRect.left || window.innerWidth - 20 - rwW - 14 < tbRect.right || window.innerWidth <= 720;
  if (!moved && collides === studio.root.classList.contains("qs-wings-wrapped")) return;
  studio.root.classList.toggle("qs-wings-wrapped", collides);
  if (studio.zoom == null) applyZoom(); // the stage has more or less room now
}
