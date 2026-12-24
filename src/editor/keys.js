/**
 * Keys, wheel, drops, pastes and the size of the window.
 */
import { clamp, duplicateLayer, findLayer, moveLayerBy, removeLayer } from "./model.js";
import { studio } from "./state.js";
import { IMAGE_TYPES, STROKE_WIDTHS } from "./catalog.js";
import { hasWorkspaceContent } from "./base.js";
import { commit, handleRedo, handleUndo, ingestItems } from "./content.js";
import { applyCrop } from "./crop.js";
import { handleCopyAnnotated, handleSaveAnnotatedFormat, handleSaveToGallery } from "./export.js";
import { closePopovers, syncAllPanels, syncWingsAndDrawers } from "./panels.js";
import { closeGalleryPicker } from "./picker.js";
import { cancelPendingHighlight, onCanvasDoubleClick, onCanvasPointerDown, onCanvasPointerMove, onCanvasPointerUp } from "./pointer.js";
import { applyZoom, currentScale, fitToolbarAndWings, renderCanvas, setZoom, stepZoom, syncTheme } from "./stage.js";
import { getActiveStyleTarget, rememberStyle, selectTool, toggleFill } from "./style.js";
import { toggleHide } from "./toolbar.js";
import { requestClose } from "./unified.js";

export function wireGlobalListeners() {
  const onBackdropClick = (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    const insideInteractive =
      path.includes(studio.canvasEl) ||
      path.includes(studio.toolbarEl) ||
      path.includes(studio.cropControlsEl) ||
      path.includes(studio.strokePopoverEl) ||
      path.includes(studio.dlPopoverEl) ||
      path.includes(studio.hide?.el) ||
      path.includes(studio.addPopoverEl) ||
      path.includes(studio.leftWingEl) ||
      path.includes(studio.rightWingEl) ||
      path.includes(studio.leftDrawerEl) ||
      path.includes(studio.rightDrawerEl) ||
      path.includes(studio.emptyCardEl) ||
      path.includes(studio.infoEl) ||
      path.includes(studio.zoomEl) ||
      path.includes(studio.pickerModalEl) ||
      path.includes(studio.textInputOverlay);

    if (insideInteractive) return;
    if (
      studio.hide?.isOpen ||
      studio.strokePopoverEl?.classList.contains("is-open") ||
      studio.dlPopoverEl?.classList.contains("is-open") ||
      studio.addPopoverEl?.classList.contains("is-open")
    ) {
      closePopovers();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (studio.doc.selectedLayerId) {
      studio.doc.selectedLayerId = null;
      renderCanvas();
      syncAllPanels();
      return;
    }
    if (studio.standalone || studio.inlineHost) return;
    requestClose();
  };

  studio.root.addEventListener("pointerdown", onBackdropClick);
  studio.canvasEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    onCanvasPointerDown(e);
  });
  studio.canvasEl.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    onCanvasDoubleClick(e);
  });

  const onMove = (e) => onCanvasPointerMove(e);
  const onUp = (e) => onCanvasPointerUp(e);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);

  const onWindowPointerDown = (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    if (studio.strokePopoverEl?.classList.contains("is-open") && !path.includes(studio.strokePopoverEl) && !path.includes(studio.toolbarEl)) {
      studio.setStrokePopoverOpen(false);
    }
    if (studio.dlPopoverEl?.classList.contains("is-open") && !path.includes(studio.dlPopoverEl) && !path.includes(studio.toolbarEl)) {
      studio.setDownloadPopoverOpen(false);
    }
    if (studio.hide?.isOpen && ![studio.hide.el, studio.toolbarEl, studio.canvasEl, studio.zoomEl].some((el) => path.includes(el))) studio.hide.toggle(false);
    if (studio.addPopoverEl?.classList.contains("is-open") && !path.includes(studio.addPopoverEl) && !path.includes(studio.leftWingEl)) {
      studio.setAddPopoverOpen(false);
    }
  };
  window.addEventListener("pointerdown", onWindowPointerDown, true);

  const onWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey) || !hasWorkspaceContent()) return;
    e.preventDefault();
    setZoom(currentScale() * Math.exp(-e.deltaY * 0.0022), { x: e.clientX, y: e.clientY });
  };
  studio.viewportEl.addEventListener("wheel", onWheel, { passive: false });
  studio.viewportEl.addEventListener("scroll", () => studio.textInputOverlay?.blur(), { passive: true });

  const onResize = () => {
    fitToolbarAndWings();
    if (studio.zoom == null) applyZoom();
  };
  window.addEventListener("resize", onResize);

  let resizeObs = null;
  if (typeof ResizeObserver === "function") {
    resizeObs = new ResizeObserver(() => fitToolbarAndWings());
    for (const child of studio.toolbarEl.children) resizeObs.observe(child);
    resizeObs.observe(studio.leftWingEl);
    resizeObs.observe(studio.rightWingEl);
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
    if (studio.dropVeilEl) studio.dropVeilEl.hidden = true;
  };
  const onDragEnter = (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    dragDepth++;
    if (studio.dropVeilEl) studio.dropVeilEl.hidden = false;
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
    const mode = hasWorkspaceContent() ? studio.addPlace : "open";
    await ingestItems(
      files.map((f) => ({ blob: f, name: f.name || "Image", url: "" })),
      mode,
      { rawFrame: true },
    );
  };
  studio.root.addEventListener("dragenter", onDragEnter);
  studio.root.addEventListener("dragleave", onDragLeave);
  studio.root.addEventListener("dragover", onDragOver);
  studio.root.addEventListener("drop", onDrop);

  // Paste image from clipboard
  const onPaste = async (e) => {
    if (!studio.root || studio.pickerState.open) return;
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
      hasWorkspaceContent() ? studio.addPlace : "open",
      { rawFrame: true },
    );
  };
  window.addEventListener("paste", onPaste, true);

  // Keyboard shortcuts
  const onKeyDown = (e) => {
    if (!studio.root || studio.closing) return;
    if (studio.pickerState.open) {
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
        studio.hide?.isOpen ||
        studio.strokePopoverEl?.classList.contains("is-open") ||
        studio.dlPopoverEl?.classList.contains("is-open") ||
        studio.addPopoverEl?.classList.contains("is-open")
      ) {
        closePopovers();
        return;
      }
      if (studio.currentTool === "crop") {
        studio.cropStart = JSON.stringify(studio.cropRect); // Esc cancels, never applies
        selectTool("select");
        return;
      }
      if (studio.doc.selectedLayerId) {
        studio.doc.selectedLayerId = null;
        renderCanvas();
        syncAllPanels();
        return;
      }
      if (studio.leftDrawer || studio.rightDrawer) {
        studio.leftDrawer = null;
        studio.rightDrawer = null;
        syncWingsAndDrawers();
        return;
      }
      requestClose();
      return;
    }

    if (typing) return;

    if (e.key === "Enter" && studio.currentTool === "crop") {
      e.preventDefault();
      applyCrop();
      return;
    }

    if ((e.key === "Delete" || e.key === "Backspace") && studio.doc.selectedLayerId) {
      e.preventDefault();
      const sel = findLayer(studio.doc, studio.doc.selectedLayerId);
      if (sel && !sel.locked && removeLayer(studio.doc, sel.id)) {
        commit();
      }
      return;
    }

    if (e.key.startsWith("Arrow") && studio.doc.selectedLayerId) {
      const sel = findLayer(studio.doc, studio.doc.selectedLayerId);
      if (sel && !sel.locked) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) * Math.max(1, (studio.canvasEl?.width || 1400) / 1400);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        moveLayerBy(sel, dx, dy, sel.type === "magnify" ? "lens" : "");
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

    const shortcutsEnabled = studio.inlineHost || studio.adapter?.getOutputSettingsSync?.()?.editorShortcuts;
    if (!shortcutsEnabled) return;
    if (mod && k === "d" && studio.doc.selectedLayerId) {
      e.preventDefault();
      if (duplicateLayer(studio.doc, studio.doc.selectedLayerId)) commit();
      return;
    }
    if (mod && k === "c" && !getSelection()?.toString() && hasWorkspaceContent()) {
      e.preventDefault();
      handleCopyAnnotated();
      return;
    }
    if (mod && k === "s" && hasWorkspaceContent()) {
      e.preventDefault();
      const fmt = studio.adapter?.getOutputSettingsSync?.()?.ext || "png";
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
      z: "magnify",
      m: "measure",
      c: "crop",
      x: "crop",
    };
    if (toolMap[k]) {
      e.preventDefault();
      selectTool(toolMap[k]);
    } else if (k === "d") {
      e.preventDefault();
      toggleHide();
    } else if (k === "f") {
      e.preventDefault();
      toggleFill();
    } else if (e.key === "[" || e.key === "]") {
      e.preventDefault();
      const r = STROKE_WIDTHS[studio.activeKind];
      const w = studio.currentLineWidth;
      const next =
        e.key === "]"
          ? r.presets.find((p) => p > w + 0.01) ?? Math.ceil(w * 1.15)
          : [...r.presets].reverse().find((p) => p < w - 0.01) ?? Math.floor(w / 1.15);
      studio.currentLineWidth = clamp(next, r.min, r.max);
      const sel = getActiveStyleTarget();
      if (sel && !sel.locked) {
        sel.lineWidth = studio.currentLineWidth;
        if (sel.type === "text" || sel.type === "callout") sel.fontSize = Math.round(14 + studio.currentLineWidth * 3.5);
        commit("style-width");
      } else {
        studio.syncStylePopover();
      }
      rememberStyle();
    }
  };
  window.addEventListener("keydown", onKeyDown, true);

  studio.cleanupCallbacks.push(() => {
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
