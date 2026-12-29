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
import { jellyOut, softKeys } from "../jelly.js";
import { createDocument } from "./model.js";
import { studio } from "./state.js";
import { IMAGE_TYPES } from "./catalog.js";
import { createTooltipHelper, nextPaintFrame, notify } from "./base.js";
import { hasUnsavedChanges, ingestItems, markSaved } from "./content.js";
import { hideCropControls } from "./crop.js";
import { buildDesignDrawer } from "./designPanel.js";
import { buildLeftWing, buildRightWing, buildStage } from "./drawers.js";
import { buildLayersDrawer } from "./layersPanel.js";
import { wireGlobalListeners } from "./keys.js";
import { syncAllPanels } from "./panels.js";
import { closeGalleryPicker } from "./picker.js";
import { fitToolbarAndWings, renderAll, syncTheme } from "./stage.js";
import { applyStylePrefs } from "./style.js";
import { buildToolbar } from "./toolbar.js";
import { raise } from "../top.js";

function buildUI() {
  // Content scripts can survive an extension reload while the editor module
  // is re-imported from a new URL. Clear any stale editor root before making
  // another one, otherwise its floating controls remain visible underneath.
  document.querySelectorAll("#swiftselect-annotate-root").forEach((existingRoot) => {
    if (!studio.inlineHost?.contains(existingRoot)) existingRoot.remove();
  });

  studio.root = document.createElement("div");
  studio.root.id = "swiftselect-annotate-root";
  softKeys(studio.root);
  studio.root.className = studio.inlineHost ? "qs-annotate-root qs-inline" : "qs-annotate-root";
  studio.root.dataset.look = typeof studio.adapter?.getLook === "function" ? studio.adapter.getLook() : studio.adapter?.look || "clear";

  if (!studio.inlineHost) {
    studio.root.style.cssText = `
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

    if (studio.adapter?.cssText) {
      const styleTag = document.createElement("style");
      styleTag.id = "qs-annotate-styles";
      styleTag.textContent = studio.adapter.cssText;
      studio.root.appendChild(styleTag);
    }
  }

  studio.tip = createTooltipHelper();

  // Hidden file input for Add from Device
  studio.fileInputEl = document.createElement("input");
  studio.fileInputEl.type = "file";
  studio.fileInputEl.accept = "image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.svg,.bmp,.avif";
  studio.fileInputEl.multiple = true;
  studio.fileInputEl.hidden = true;
  studio.fileInputEl.addEventListener("change", async () => {
    const files = [...(studio.fileInputEl.files || [])].filter(
      (f) => f && (IMAGE_TYPES.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name || "")),
    );
    studio.fileInputEl.value = "";
    if (!files.length) return;
    await ingestItems(
      files.map((f) => ({ blob: f, name: f.name || "Image", url: "" })),
      studio.pendingFileMode,
      { rawFrame: true },
    );
  });
  studio.root.appendChild(studio.fileInputEl);

  buildToolbar();
  buildLeftWing();
  buildLayersDrawer();
  buildRightWing();
  buildDesignDrawer();
  buildStage();
  wireGlobalListeners();

  // Into the page that is made for it, or over the page there is.
  if (studio.inlineHost) studio.inlineHost.replaceChildren(studio.root);
  else raise(studio.root, { plain: false });

  syncTheme();
  requestAnimationFrame(() => {
    if (studio.root && !studio.inlineHost) studio.root.style.opacity = "1";
    syncTheme();
    fitToolbarAndWings();
  });
}

// ─── Close / Lifecycle ───────────────────────────────────────────────────

export function requestClose() {
  if (!hasUnsavedChanges() || studio.closeArmed) {
    clearTimeout(studio.closeArmTimer);
    studio.closeArmed = false;
    closeUnifiedEditor({ force: true });
    return;
  }
  studio.closeArmed = true;
  clearTimeout(studio.closeArmTimer);
  studio.closeArmTimer = setTimeout(() => {
    studio.closeArmed = false;
  }, 2600);
  studio.tip?.hide();
  notify("Unsaved changes", "warn", "Press again to close without saving");
}

export function closeUnifiedEditor({ force = false } = {}) {
  if (!studio.root || studio.closing) return;
  if (!force) {
    requestClose();
    return;
  }
  studio.closing = true;
  studio.tip?.hide();
  studio.tip?.setGuard?.(null);

  if (studio.textInputOverlay) {
    studio.textInputOverlay.finish(false);
  }
  hideCropControls();
  closeGalleryPicker();
  for (const fn of studio.cleanupCallbacks) {
    try {
      fn();
    } catch {}
  }
  studio.cleanupCallbacks = [];
  studio.tooltipCleanup?.();
  studio.tooltipCleanup = null;

  studio.root.classList.add("qs-closing");
  if (studio.toolbarEl) {
    jellyOut(studio.toolbarEl, { shift: "0 -18px", duration: 200 });
  }
  // Both the floating studio and the one inside the gallery fade away
  // together with their bar, instead of the gallery's vanishing at once.
  studio.root.style.transition = "opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1)";
  studio.root.style.opacity = "0";

  const closingRoot = studio.root;
  const finishUnmount = () => {
    // Opened again while this one was fading: only its old root goes.
    if (studio.root !== closingRoot) {
      closingRoot.remove();
      return;
    }
    studio.root?.remove();
    studio.root = null;
    studio.inlineHost = null;
    studio.toolbarEl = null;
    studio.viewportEl = null;
    studio.canvasWrapEl = null;
    studio.canvasEl = null;
    studio.infoEl = null;
    studio.zoomEl = null;
    studio.cropControlsEl = null;
    studio.strokePopoverEl = null;
    studio.dlPopoverEl = null;
    studio.hide = null;
    studio.addPopoverEl = null;
    studio.cropFloatEl = null;
    studio.selFloatEl = null;
    studio.leftWingEl = null;
    studio.rightWingEl = null;
    studio.leftDrawerEl = null;
    studio.rightDrawerEl = null;
    studio.leaveStart?.();
    studio.emptyCardEl = null;
    studio.stageFrameEl = null;
    studio.fileInputEl = null;
    studio.dropVeilEl = null;
    studio.inlineStatusEl = null;
    studio.pickerModalEl = null;
    studio.undoBtn = null;
    studio.redoBtn = null;
    studio.clearBtn = null;
    studio.pointerState = null;
    studio.draftLayer = null;
    studio.hoverLayerId = null;
    studio.hlPending = false;
    studio.cropRect = null;
    studio.fitCanvas = null;
    studio.fitCtx = null;
    studio.fitKey = "";
    studio.leftDrawer = null;
    studio.rightDrawer = null;
    studio.zoom = null;
    studio.closeArmed = false;
    clearTimeout(studio.closeArmTimer);
    clearTimeout(studio.inlineStatusTimer);
    clearTimeout(studio.revealTimer);

    for (const url of studio.ownedUrls) URL.revokeObjectURL(url);
    studio.ownedUrls.clear();
    studio.assets.clear();
    studio.assetThumbs.clear();
    studio.assetBlobs.clear();
    studio.texts.clear();

    studio.doc = createDocument({ rawFrame: true });
    studio.history.reset(studio.doc);
    markSaved();

    const cb = studio.adapter?.onClose;
    studio.adapter = null;
    studio.closing = false;
    studio.standalone = false;
    studio.stageShot = null;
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
function holdStage() {
  if (!studio.root) return;
  studio.root.classList.add("qs-preparing");
  clearTimeout(studio.revealTimer);
  // Never hold forever: whatever happens, the studio shows itself.
  studio.revealTimer = setTimeout(() => revealStage(), 6000);
}

async function revealStage() {
  clearTimeout(studio.revealTimer);
  if (!studio.root || !studio.root.classList.contains("qs-preparing")) return;
  // Two frames: the canvas is drawn and rasterised before it is shown.
  await nextPaintFrame();
  await nextPaintFrame();
  studio.root?.classList.remove("qs-preparing");
}

export function revealUnifiedEditor() {
  revealStage();
}

export async function openUnifiedEditor(options = {}) {
  if (studio.root && !studio.closing) {
    // Already open: refresh adapters and stage details, then optionally ingest.
    const { awaitingImage, ...rest } = options;
    studio.adapter = { ...studio.adapter, ...rest };
    if (Object.prototype.hasOwnProperty.call(options, "stageShot")) {
      const next = typeof options.stageShot === "string" ? options.stageShot : null;
      if (next !== studio.stageShot) {
        studio.stageShot = next;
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

  studio.closing = false;
  studio.adapter = options;
  studio.inlineHost = options.inlineHost || null;
  studio.standalone = !!options.standalone;
  studio.stageShot = typeof options.stageShot === "string" ? options.stageShot : null;
  studio.leftDrawer = null;
  studio.rightDrawer = null;
  studio.currentTool = "pen";
  studio.fillEnabled = false;
  applyStylePrefs();

  studio.doc = createDocument({ rawFrame: options.rawFrame !== false });
  studio.history.reset(studio.doc);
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
  if (!studio.root) return;
  if (hidden) studio.root.style.setProperty("visibility", "hidden");
  else studio.root.style.removeProperty("visibility");
}
