/**
 * Annotate launcher for web pages.
 *
 * Opens the one editor SwiftSelect has, the unified editor
 * (src/editor/unified.js, shipped as unified-editor.js and loaded on demand
 * so the content script stays small). This module only gathers the image
 * (a Blob, an image, a data URL, or a fresh capture of the visible tab),
 * trims a captured scrollbar, and wires the editor to downloads, the
 * clipboard and Swift Gallery.
 */

import { getSmartFilename, getOutputSettings, getOutputSettingsSync, cropSnapshotToMedia, currentToolbarLook, writeImageBlobToClipboard } from "./utils.js";
import { setLastBlob, downloadBlob } from "./download.js";
import { saveToGallery } from "./deliver.js";
import { loadStyles, getCachedCssText } from "../ui.js";

let _sourceMeta = {};

export function dismissLingeringMainMenu() {
  if (window.SwiftSelect?.ui?.hideGuide) {
    window.SwiftSelect.ui.hideGuide(true);
  }
  if (window.SwiftSelect?.ui?.removeCrosshairCursor) {
    window.SwiftSelect.ui.removeCrosshairCursor();
  }
  document.querySelectorAll("#qs-guide-host, .qs-guide-host, .qs-ovl, #qs-key-guide, .qs-key-guide, .qs-hud, .qs-box, .qs-curtain, .qs-snap-blur-panel").forEach((el) => {
    try {
      if (!el.closest?.("#swiftselect-annotate-root")) {
        const p = el.getRootNode()?.host || el.parentElement;
        if (p && p.parentNode && !p.closest?.("#swiftselect-annotate-root")) {
          p.parentNode.removeChild(p);
        }
        el.remove();
      }
    } catch {}
  });
}

/**
 * Open the editor.
 *   source   HTMLImageElement | Blob | data/blob URL | nothing (captures the visible tab)
 *   options  { standalone, title, url, fromGallery }
 */
export async function openAnnotationEditor(source, options = {}) {
  const standalone = !!options.standalone;
  _sourceMeta = { title: options.title, url: options.url };
  const stageShot = typeof options._stageShot === "string" ? options._stageShot : null;

  // The editor takes the whole screen: put the recent-captures tray away.
  window.SwiftSelect?.peek?.closePeek?.({ immediate: true });

  // Immediately deactivate selection mode & drag listeners on the webpage
  window.SwiftSelect?.events?.cleanup?.();
  window.SwiftSelect?.ui?.setSelecting?.(false);
  window.SwiftSelect?.ui?.cleanup?.();
  window.SwiftSelect?.ui?.hideGuide?.(true);

  // Aggressively remove any lingering guideHost from document
  const lingeringGuide = document.getElementById("qs-guide-host");
  if (lingeringGuide && lingeringGuide.parentNode) {
    lingeringGuide.parentNode.removeChild(lingeringGuide);
  }

  dismissLingeringMainMenu();

  // Mount the shared editor shell before loading/capturing its image. The
  // original bar can appear immediately while the page snapshot is prepared.
  let unifiedEditor;
  let unifiedEditorOptions;
  try {
    await loadStyles();
    const editorUrl = globalThis.chrome?.runtime?.getURL?.("unified-editor.js");
    unifiedEditor = await import(editorUrl || "../editor/unified.js");
    const theme = window.SwiftSelect?.theme;
    // Light or Dark as chosen; System lets theme.js follow the page the
    // editor opens on, like the toolbar does.
    const preferredTheme = () => theme?.currentUserTheme || "system";
    const sendRuntime = (message) => new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          resolve(chrome.runtime.lastError ? null : response);
        });
      } catch { resolve(null); }
    });
    let galleryItems = null;
    const listGallery = async () => {
      const response = await sendRuntime({ type: "gallery-peek", limit: 30 });
      galleryItems = response?.items || [];
      return galleryItems.map((item) => ({ ...item, thumbUrl: item.thumb || "" }));
    };
    const loadGalleryItem = async (id) => {
      const meta = (galleryItems || []).find((item) => Number(item.id) === Number(id));
      const parts = [];
      let total = 1;
      let mime = meta?.mime || "image/png";
      for (let index = 0; index < total; index++) {
        const chunk = await sendRuntime({ type: "gallery-peek-chunk", id: Number(id), index });
        if (!chunk?.success) return null;
        total = chunk.total || 1;
        mime = chunk.mime || mime;
        const binary = atob(chunk.data || "");
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        parts.push(bytes);
      }
      return { blob: new Blob(parts, { type: mime }), title: meta?.title || "Capture", url: meta?.url || "" };
    };
    unifiedEditorOptions = {
      mode: "open",
      title: options.title || document.title,
      getOutputSettings,
      getOutputSettingsSync,
      getLook: currentToolbarLook,
      cssText: getCachedCssText(),
      stageShot,
      applyElementTheme: (toolbar, crop) => {
        const preferred = preferredTheme();
        const isDark = theme?.applyElementTheme
          ? theme.applyElementTheme(toolbar, preferred)
          : preferred === "dark";
        if (crop) theme?.applyElementTheme?.(crop, preferred);
        return !!isDark;
      },
      getFilename: (type, ext, meta) => getSmartFilename(type, ext, { ..._sourceMeta, ...meta }),
      downloadBlob: async (blob, filename, ext, type) => {
        setLastBlob(blob, ext, type);
        return downloadBlob(blob, filename);
      },
      saveToGallery: (blob, meta) => saveToGallery(blob, { ..._sourceMeta, ...meta }, { force: true }),
      copyToClipboard: writeImageBlobToClipboard,
      listGallery,
      loadGalleryItem,
      look: currentToolbarLook(),
    };
    // The picture is still being gathered: the studio's frame arrives now,
    // its stage waits for the picture (no empty card flashing up first).
    await unifiedEditor.openUnifiedEditor({ ...unifiedEditorOptions, initialItems: [], awaitingImage: true });
  } catch (err) {
    unifiedEditor = null;
    unifiedEditorOptions = null;
    console.warn("SwiftSelect Annotate: the editor could not open", err);
    window.SwiftSelect?.ui?.setStatus?.("Annotate could not open on this page", 2600, "error");
    return;
  }

  let img = null;
  let sourceBlob = source instanceof Blob ? source : null;
  if (source instanceof HTMLImageElement) {
    img = source;
  } else if (source instanceof Blob) {
    const url = URL.createObjectURL(source);
    img = new Image();
    await new Promise((res, rej) => {
      img.onload = () => {
        URL.revokeObjectURL(url);
        res();
      };
      img.onerror = rej;
      img.src = url;
    });
  } else if (typeof source === "string") {
    img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = source;
    });
    if (/^data:image\//i.test(source)) {
      try { sourceBlob = await (await fetch(source)).blob(); } catch {}
    }
  } else {
    const freezeData = window.SwiftSelect?.ui?.getFreezeFrameDataUrl?.();
    if (freezeData) {
      return openAnnotationEditor(await cropSnapshotToMedia(freezeData), { ...options, _stageShot: freezeData });
    }

    // First time opening annotate editor without prior capture: use visible area view as default source
    unifiedEditor?.setUnifiedEditorCaptureHidden?.(true);
    let snap = null;
    try {
      await window.SwiftSelect?.ui?.hideUiForCapture?.();
      snap = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 4000);
        try {
          chrome.runtime.sendMessage({ type: "capture-visible-tab" }, (resp) => {
            clearTimeout(timer);
            if (chrome.runtime.lastError) {
              resolve(null);
              return;
            }
            resolve(resp?.success && resp.dataUrl ? resp.dataUrl : null);
          });
        } catch {
          clearTimeout(timer);
          resolve(null);
        }
      });
    } finally {
      unifiedEditor?.setUnifiedEditorCaptureHidden?.(false);
    }

    if (snap) {
      return openAnnotationEditor(await cropSnapshotToMedia(snap), { ...options, _stageShot: snap });
    }

    console.warn("SwiftSelect Annotate: Could not capture visible view as source.");
    unifiedEditor?.revealUnifiedEditor?.();
    return;
  }

  // Mathematically crop out native browser scrollbar if present in full-screen capture.
  // Only meaningful for a capture of this very tab, never for a gallery image.
  if (img && !standalone && !options.fromGallery) {
    const dpr = window.devicePixelRatio || 1;
    const docW = Math.round(document.documentElement.clientWidth * dpr);
    const docH = Math.round(document.documentElement.clientHeight * dpr);

    if (docW > 100 && img.width > docW && (img.width - docW) <= Math.round(45 * dpr)) {
      const cropW = docW;
      const cropH = (docH > 100 && img.height > docH && (img.height - docH) <= Math.round(45 * dpr))
        ? docH
        : img.height;

      const c = document.createElement("canvas");
      c.width = cropW;
      c.height = cropH;
      const cctx = c.getContext("2d");
      cctx.drawImage(img, 0, 0, cropW, cropH, 0, 0, cropW, cropH);
      sourceBlob = null;

      const croppedImg = new Image();
      await new Promise((res) => {
        croppedImg.onload = res;
        croppedImg.src = c.toDataURL("image/png");
      });
      img = croppedImg;
    }
  }

  // Reuse the already-mounted shared editor and pass the original Blob when
  // possible, avoiding a PNG/base64 conversion and keeping the current tab.
  try {
    await unifiedEditor.openUnifiedEditor({
      ...unifiedEditorOptions,
      stageShot,
      initialItems: [sourceBlob
        ? { blob: sourceBlob, name: options.title || document.title || "Screenshot", url: options.url || location.href }
        : { img, name: options.title || document.title || "Screenshot", url: options.url || location.href }],
    });
  } catch (err) {
    console.warn("SwiftSelect Annotate: the editor could not load the image", err);
    unifiedEditor?.revealUnifiedEditor?.();
    window.SwiftSelect?.ui?.setStatus?.("Annotate could not load this image", 2600, "error");
  }
}

