/**
 * What leaves the Studio: copy, files, the Gallery.
 */
import { keyDone } from "../doneKey.js";
import { clamp } from "./model.js";
import { renderStudioCanvas } from "./renderer.js";
import { canvasToBlob, formatBytes } from "../shared.js";
import { encodePngToIco, ICO_MAX_EDGE } from "../converter/rules.js";
import { imageToPdf } from "../pdf.js";
import { makeMarks } from "./keep.js";
import { pixelsAt } from "./marks.js";
import { studio } from "./state.js";
import { hasWorkspaceContent, nextPaintFrame, notify } from "./base.js";
import { finishedText, markSaved } from "./content.js";
import { commitPendingCrop } from "./crop.js";

// ─── Export, Copy, Share & Save to Gallery ───────────────────────────────

async function renderCleanExportCanvas(forceOpaqueWhite = false) {
  await commitPendingCrop();
  const out = document.createElement("canvas");
  renderStudioCanvas(out, studio.doc, studio.assets, { showSelection: false, forceOpaqueWhite });
  return out;
}

export async function handleCopyAnnotated(triggerBtn = null) {
  if (!hasWorkspaceContent()) return false;
  const out = await renderCleanExportCanvas(false);
  const blob = await canvasToBlob(out, "image/png");
  let ok = false;
  if (studio.adapter?.copyToClipboard) {
    ok = await studio.adapter.copyToClipboard(blob);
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
    if (triggerBtn) keyDone(triggerBtn);
    notify("Copied to clipboard", "success");
  } else {
    notify("Clipboard blocked", "error");
  }
  return ok;
}

export async function handleSaveAnnotatedFormat(formatId, onProgress = () => {}) {
  if (!hasWorkspaceContent()) return { ok: false, bytes: 0 };
  const settings = (await studio.adapter?.getOutputSettings?.()) || { ext: "png", quality: 0.92 };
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
    const { rotation, flipH, flipV } = studio.doc.transform;
    blob = await imageToPdf(out, {
      title: studio.doc.title || "Screenshot",
      text: rotation || flipH || flipV ? null : finishedText(),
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

  const filename = studio.adapter?.getFilename
    ? studio.adapter.getFilename("annotated", ext, { title: studio.doc.title, url: studio.doc.url })
    : `${(studio.doc.title || "SwiftSelect-annotated").replace(/[^a-z0-9-_]+/gi, "-")}.${ext}`;

  const ok = await (studio.adapter?.downloadBlob ? studio.adapter.downloadBlob(blob, filename, ext, "annotated") : false);
  if (ok) markSaved();
  notify(ok ? `Saved as ${ext.toUpperCase()} (${formatBytes(blob.size)})` : "Download failed", ok ? "saved" : "error");
  return { ok, bytes: blob.size, ext };
}

export async function handleSaveToGallery(triggerBtn = null) {
  if (!hasWorkspaceContent()) return false;
  const settings = (await studio.adapter?.getOutputSettings?.()) || { mime: "image/png", quality: 0.92 };
  const out = await renderCleanExportCanvas(settings.mime === "image/jpeg");
  const blob = await canvasToBlob(out, settings.mime || "image/png", settings.quality ?? 0.92);
  const draw = async (doc) => {
    const c = document.createElement("canvas");
    renderStudioCanvas(c, doc, studio.assets);
    return canvasToBlob(c, settings.mime || "image/png", settings.quality ?? 0.92);
  };
  const marks = await makeMarks({ doc: studio.doc, texts: studio.texts, blobs: studio.assetBlobs, draw }).catch(() => null);
  const { ratio, scale } = pixelsAt(studio.doc, studio.lastLayout, out.width / 2, out.height / 2);
  const ok = await (studio.adapter?.saveToGallery?.(blob, {
    type: "annotated",
    scale: scale / ratio,
    marks,
    width: out.width,
    height: out.height,
    title: (studio.doc.title || "Annotated Capture").trim(),
    url: studio.doc.url || "",
    text: finishedText(),
  }) ?? false);
  if (ok) {
    markSaved();
    if (triggerBtn) keyDone(triggerBtn);
    studio.adapter?.onSaved?.();
  }
  notify(ok ? "Saved to Gallery" : "Gallery save failed", ok ? "gallery" : "error", ok && marks?.doc.layers.length ? "Its marks can still be changed" : "");
  return ok;
}
