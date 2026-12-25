/**
 * Cropping, and the keys that float beside the crop box or a mark.
 */
import { bead, ink, white } from "../icons/index.js";
import { keysBeside } from "../area.js";
import { glide } from "../jelly.js";
import {
  clampCropRect,
  computeCanvasLayout,
  DEFAULT_FILTERS,
  DEFAULT_TRANSFORM,
  duplicateLayer,
  findLayer,
  getLayerBounds,
  moveLayerBy,
  removeLayer,
  reorderLayer,
} from "./model.js";
import { pixelsAt } from "./marks.js";
import { cutWords } from "../words.js";
import { renderStudioCanvas } from "./renderer.js";
import { canvasToBlob } from "../shared.js";
import { studio } from "./state.js";
import { CROP_RATIOS } from "./catalog.js";
import { hasWorkspaceContent, notify } from "./base.js";
import { basePicture, commit, finishedText, registerAssetFromItem } from "./content.js";
import { chooseOpeningZoom, currentScale, renderCanvas, syncTheme } from "./stage.js";
import { selectTool, syncToolButtons } from "./style.js";

export function initCropRect() {
  if (!hasWorkspaceContent()) return;
  const layout = computeCanvasLayout(studio.doc);
  const margin = Math.min(40, Math.round(Math.min(layout.totalWidth, layout.totalHeight) * 0.08));
  studio.cropRect = {
    x: margin,
    y: margin,
    width: Math.max(40, layout.totalWidth - margin * 2),
    height: Math.max(40, layout.totalHeight - margin * 2),
  };
  studio.cropAspectKey = "free";
  studio.cropAspectRatio = null;
  studio.cropStart = JSON.stringify(studio.cropRect);
  showCropControls();
}

/** The crop box was moved or resized since the crop tool opened. */
export function cropIsPending() {
  return studio.currentTool === "crop" && !!studio.cropRect && JSON.stringify(studio.cropRect) !== studio.cropStart;
}

/**
 * A crop you set up is not lost by moving on: picking another tool, saving,
 * copying or closing applies it first. Cancel (or Esc) still throws it away.
 */
export async function commitPendingCrop() {
  if (cropIsPending()) await applyCrop();
}

/**
 * Quick actions for the selected mark, right above it: duplicate, bring
 * forward, send back, delete. The same things live in Layers and on keys,
 * but this is where the eye already is.
 */
export function positionSelectionFloat() {
  const sel = studio.currentTool === "select" && !studio.pointerState && studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  const b = sel && !sel.locked ? getLayerBounds(sel) : null;
  if (!b || !studio.canvasEl || b.width <= 0 || b.height <= 0) {
    if (studio.selFloatEl) studio.selFloatEl.hidden = true;
    return;
  }
  if (!studio.selFloatEl) {
    studio.selFloatEl = document.createElement("div");
    studio.selFloatEl.className = "qs-crop-float qs-sel-float ss-tray";
    studio.selFloatEl.innerHTML = [
      ["dup", bead("duplicate"), "Duplicate", "Ctrl+D"],
      ["up", bead("moveUp"), "Bring forward", ""],
      ["down", bead("moveDown"), "Send backward", ""],
      ["del", bead("trash"), "Delete", "Del"],
    ]
      .map(([id, svg]) => `<button type="button" class="ss-tray-key" data-sel-act="${id}">${svg}</button>`)
      .join("");
    studio.selFloatEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    const tips = { dup: ["Duplicate", "Ctrl+D"], up: ["Bring forward", ""], down: ["Send backward", ""], del: ["Delete", "Del"] };
    studio.selFloatEl.querySelectorAll("[data-sel-act]").forEach((btn) => {
      const [t, k] = tips[btn.dataset.selAct];
      studio.tip?.attach(btn, t, "", k, 300, studio.root);
      btn.setAttribute("aria-label", t);
    });
    studio.selFloatEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sel-act]");
      const id = studio.doc.selectedLayerId;
      if (!btn || !id) return;
      e.stopPropagation();
      studio.tip?.hide();
      const act = btn.dataset.selAct;
      let changed = false;
      if (act === "dup") changed = !!duplicateLayer(studio.doc, id);
      else if (act === "up") changed = reorderLayer(studio.doc, id, "up");
      else if (act === "down") changed = reorderLayer(studio.doc, id, "down");
      else if (act === "del") changed = removeLayer(studio.doc, id);
      if (changed) commit();
    });
    studio.root.appendChild(studio.selFloatEl);
  }
  studio.selFloatEl.classList.toggle("qs-theme-glass-dark", studio.root?.dataset.tone === "dark");
  studio.selFloatEl.hidden = false;
  const box = studio.canvasEl.getBoundingClientRect();
  const k = box.width / Math.max(1, studio.canvasEl.width);
  const w = studio.selFloatEl.offsetWidth || 150;
  const h = studio.selFloatEl.offsetHeight || 40;
  const cx = box.left + (b.x + b.width / 2) * k;
  let y = box.top + b.y * k - h - 12;
  if (y < 72) y = box.top + (b.y + b.height) * k + 12;
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2));
  y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
  studio.selFloatEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

/** Apply and Cancel ride beside the crop box's corner, where the eye already is. */
export function positionCropFloat() {
  if (studio.currentTool !== "crop" || !studio.cropRect || !studio.canvasEl) {
    studio.cropFloatEl?.remove();
    studio.cropFloatEl = null;
    return;
  }
  if (!studio.cropFloatEl) {
    studio.cropFloatEl = document.createElement("div");
    studio.cropFloatEl.className = "qs-crop-float ss-tray";
    if (studio.root?.dataset.tone === "dark") studio.cropFloatEl.classList.add("qs-theme-glass-dark");
    studio.cropFloatEl.innerHTML = `
      <button type="button" class="ss-tray-key" aria-label="Apply crop">${bead("check")}</button>
      <button type="button" class="ss-tray-key" aria-label="Cancel crop">${bead("close")}</button>`;
    studio.cropFloatEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    const [apply, cancel] = studio.cropFloatEl.querySelectorAll("button");
    studio.tip?.attach(apply, "Apply crop", "Or double-click inside, or press Enter", "Enter", 250, studio.root);
    studio.tip?.attach(cancel, "Cancel crop", "", "Esc", 250, studio.root);
    apply.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip?.hide();
      applyCrop();
    });
    cancel.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip?.hide();
      studio.cropStart = JSON.stringify(studio.cropRect);
      selectTool("select");
    });
    studio.root.appendChild(studio.cropFloatEl);
  }
  const box = studio.canvasEl.getBoundingClientRect();
  const k = box.width / Math.max(1, studio.canvasEl.width);
  const crop = { left: box.left + studio.cropRect.x * k, top: box.top + studio.cropRect.y * k, width: studio.cropRect.width * k, height: studio.cropRect.height * k };
  const size = { width: studio.cropFloatEl.offsetWidth || 84, height: studio.cropFloatEl.offsetHeight || 40 };
  // Between the bar at the top and the crop's own at the foot.
  const { left, top } = keysBeside(crop, size, { left: 10, top: 76, right: window.innerWidth - 10, bottom: window.innerHeight - 96 });
  studio.cropFloatEl.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function setCropRatio(ratioKey) {
  const found = CROP_RATIOS.find((r) => r.id === ratioKey);
  studio.cropAspectKey = ratioKey;
  studio.cropAspectRatio = found?.ratio ?? null;
  if (studio.cropAspectRatio && studio.canvasEl && studio.cropRect) {
    const cw = studio.canvasEl.width;
    const ch = studio.canvasEl.height;
    let tw = Math.min(studio.cropRect.width, cw * 0.94);
    let th = tw / studio.cropAspectRatio;
    if (th > ch * 0.94) {
      th = ch * 0.94;
      tw = th * studio.cropAspectRatio;
    }
    const cx = studio.cropRect.x + studio.cropRect.width / 2;
    const cy = studio.cropRect.y + studio.cropRect.height / 2;
    studio.cropRect = clampCropRect(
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
  if (!studio.root || !studio.cropRect) return;
  if (!studio.cropControlsEl) {
    studio.cropControlsEl = document.createElement("div");
    studio.cropControlsEl.className = "qs-guide qs-annotate-toolbar qs-crop-controls qs-theme-glass";
    studio.cropControlsEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    studio.cropControlsEl.innerHTML = `
      <div class="qs-crop-meta">
        <span class="qs-crop-dim">
          ${ink("crop")}
          <span class="qs-crop-dim-val"></span>
        </span>
      </div>
      <div class="qs-crop-ratios">
        ${CROP_RATIOS.map((r) => `<button type="button" class="qs-guide-btn pill qs-crop-ratio-btn" data-ratio="${r.id}">${r.label}</button>`).join("")}
      </div>
      <div class="qs-crop-actions">
        <button type="button" class="qs-guide-btn pill qs-crop-apply-btn ss-tinted" data-hue="green">
          ${white("check")}
          <span>Apply</span>
        </button>
        <button type="button" class="qs-guide-btn pill qs-crop-cancel-btn">
          ${bead("close")}
          <span>Cancel</span>
        </button>
      </div>`;

    const applyBtn = studio.cropControlsEl.querySelector(".qs-crop-apply-btn");
    const cancelBtn = studio.cropControlsEl.querySelector(".qs-crop-cancel-btn");
    studio.tip?.attach(applyBtn, "Apply Crop", "", "Enter", 250, studio.root);
    studio.tip?.attach(cancelBtn, "Cancel Crop", "", "Esc", 250, studio.root);

    studio.cropControlsEl.querySelectorAll(".qs-crop-ratio-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        setCropRatio(b.dataset.ratio);
      });
    });
    applyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip?.hide();
      applyCrop();
    });
    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip?.hide();
      studio.cropStart = JSON.stringify(studio.cropRect);
      selectTool("select");
    });
    studio.root.appendChild(studio.cropControlsEl);
    syncTheme();
  }
  syncCropBar();
}

export function hideCropControls() {
  if (studio.cropControlsEl) {
    studio.cropControlsEl.remove();
    studio.cropControlsEl = null;
  }
  studio.cropFloatEl?.remove();
  studio.cropFloatEl = null;
  studio.cropAspectKey = "free";
  studio.cropAspectRatio = null;
}

export function syncCropBar() {
  if (!studio.cropControlsEl || !studio.cropRect) return;
  const dimVal = studio.cropControlsEl.querySelector(".qs-crop-dim-val");
  if (dimVal) dimVal.textContent = `${Math.round(studio.cropRect.width).toLocaleString()} × ${Math.round(studio.cropRect.height).toLocaleString()}`;
  studio.cropControlsEl.querySelectorAll(".qs-crop-ratio-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.ratio === studio.cropAspectKey);
  });
  glide(studio.cropControlsEl.querySelector(".qs-crop-ratios"), studio.cropControlsEl.querySelector(".qs-crop-ratio-btn.active"));
}

export async function applyCrop() {
  if (!studio.cropRect || !studio.canvasEl || !hasWorkspaceContent()) return;
  const r = clampCropRect(studio.cropRect, studio.canvasEl.width, studio.canvasEl.height, 20);
  if (!r || r.width < 20 || r.height < 20) return;

  const isSimpleSingle =
    studio.doc.baseImages.length === 1 &&
    !studio.doc.blankSize &&
    (studio.doc.frame.padding || 0) === 0 &&
    (studio.doc.frame.windowStyle || "none") === "none" &&
    (studio.doc.frame.aspectRatio || "auto") === "auto" &&
    (studio.doc.transform.rotation || 0) === 0 &&
    !studio.doc.transform.flipH &&
    !studio.doc.transform.flipV;

  if (isSimpleSingle) {
    const baseImg = studio.doc.baseImages[0];
    const origCrop = baseImg.crop || { x: 0, y: 0, width: baseImg.width, height: baseImg.height };
    baseImg.crop = {
      x: Math.round(origCrop.x + r.x),
      y: Math.round(origCrop.y + r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
    for (const l of studio.doc.layers) {
      moveLayerBy(l, -r.x, -r.y);
    }
  } else {
    const full = document.createElement("canvas");
    renderStudioCanvas(full, studio.doc, studio.assets, { showSelection: false });
    const cropped = document.createElement("canvas");
    cropped.width = r.width;
    cropped.height = r.height;
    cropped.getContext("2d").drawImage(full, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
    const text = finishedText();
    if (text) Object.assign(text, { width: r.width, height: r.height, words: cutWords(text.words, r) });
    const blob = await canvasToBlob(cropped, "image/png");
    const { ratio, scale } = pixelsAt(studio.doc, computeCanvasLayout(studio.doc), r.x + r.width / 2, r.y + r.height / 2);
    const asset = await registerAssetFromItem({ blob, name: studio.doc.title || "Cropped", text, scale: scale / ratio });
    studio.doc.baseImages = [basePicture(asset)];
    studio.doc.blankSize = null;
    studio.doc.layers = [];
    studio.doc.selectedLayerId = null;
    studio.doc.transform = { ...DEFAULT_TRANSFORM };
    studio.doc.filters = { ...DEFAULT_FILTERS };
    studio.doc.frame = { ...studio.doc.frame, padding: 0, radius: 0, shadow: 0, border: 0, windowStyle: "none", aspectRatio: "auto", bgId: "transparent", customMode: "preset" };
  }

  studio.cropRect = null;
  hideCropControls();
  studio.currentTool = "select";
  studio.zoom = null;
  commit("crop");
  chooseOpeningZoom();
  syncToolButtons();
  notify(`Cropped to ${r.width.toLocaleString()} × ${r.height.toLocaleString()}`, "crop");
}

export function hitTestCrop(x, y) {
  if (!studio.cropRect || studio.currentTool !== "crop") return null;
  const { x: cx, y: cy, width: cw, height: ch } = studio.cropRect;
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
