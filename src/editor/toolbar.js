/**
 * The bar at the top: tools, style, history, and what leaves the Studio.
 */
import { keyDone } from "../doneKey.js";
import { hueOf, icon, ink } from "../icons/index.js";
import { clamp, findLayer, removeLayer } from "./model.js";
import { createHideTool, HIDE_ICON } from "./hide.js";
import { formatBytes, formatHue } from "../shared.js";
import { studio } from "./state.js";
import { DOWNLOAD_FORMATS, TOOLS } from "./catalog.js";
import { hasWorkspaceContent, keyHint, notify, placePopoverNear, syncDetachedTheme } from "./base.js";
import { commit, handleRedo, handleUndo, picturesOnCanvas } from "./content.js";
import { commitPendingCrop } from "./crop.js";
import { handleCopyAnnotated, handleSaveAnnotatedFormat, handleSaveToGallery } from "./export.js";
import { closePopovers } from "./panels.js";
import { renderCanvas } from "./stage.js";
import { selectTool } from "./style.js";
import { buildStylePopover } from "./stylePopover.js";
import { requestClose } from "./unified.js";

/** The button beside Blur, and what its list needs from the Studio. */
function buildHideButton() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "qs-guide-btn circle";
  btn.dataset.act = "hide-private";
  btn.dataset.hue = hueOf("shield");
  btn.innerHTML = HIDE_ICON;
  btn.setAttribute("aria-haspopup", "dialog");
  btn.setAttribute("aria-expanded", "false");
  studio.tip.attach(btn, "Hide Private Details", "Finds emails, phone numbers, cards and keys, and covers them for good.", keyHint("D"), 200, studio.root);
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleHide();
  });
  studio.hide = createHideTool({
    root: studio.root,
    doc: () => studio.doc,
    texts: studio.texts,
    assets: studio.assets,
    pictures: picturesOnCanvas,
    commit: () => commit(),
    render: () => renderCanvas(),
    notify,
    place: (el) => placePopoverNear(el, btn),
    byHand: () => {
      studio.fillEnabled = true;
      selectTool("blur");
      notify("Drag over what should be covered", "blur");
    },
    onToggle: (open) => {
      btn.classList.toggle("active", open);
      btn.setAttribute("aria-expanded", String(open));
      studio.toolbarEl?.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("active", !open && b.dataset.tool === studio.currentTool));
    },
  });
  return btn;
}

export async function toggleHide() {
  studio.tip?.hide();
  if (!hasWorkspaceContent()) return;
  if (studio.currentTool === "crop") {
    await commitPendingCrop();
    selectTool("select");
  }
  closePopovers("hide");
  studio.hide?.toggle();
}

/** Undo, redo and delete. */
function buildHistoryKeys(toolbar) {
  // Separator + History Group
  const sep3 = document.createElement("span");
  sep3.className = "qs-annotate-sep";
  toolbar.appendChild(sep3);

  const historyGroup = document.createElement("div");
  historyGroup.className = "qs-annotate-history";

  studio.undoBtn = document.createElement("button");
  studio.undoBtn.type = "button";
  studio.undoBtn.className = "qs-guide-btn circle";
  studio.undoBtn.innerHTML = icon("undo");
  studio.tip.attach(studio.undoBtn, "Undo", "", "Ctrl+Z", 200, studio.root);
  studio.undoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    handleUndo();
  });

  studio.redoBtn = document.createElement("button");
  studio.redoBtn.type = "button";
  studio.redoBtn.className = "qs-guide-btn circle";
  studio.redoBtn.innerHTML = icon("redo");
  studio.tip.attach(studio.redoBtn, "Redo", "", "Ctrl+Y", 200, studio.root);
  studio.redoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    handleRedo();
  });

  studio.clearBtn = document.createElement("button");
  studio.clearBtn.type = "button";
  studio.clearBtn.className = "qs-guide-btn circle";
  studio.clearBtn.innerHTML = icon("trash");
  studio.tip.attach(studio.clearBtn, "Delete", "Selected layer, or all annotations when nothing is selected", "Del", 200, studio.root);
  studio.clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    if (studio.doc.selectedLayerId) {
      const sel = findLayer(studio.doc, studio.doc.selectedLayerId);
      if (sel && !sel.locked && removeLayer(studio.doc, sel.id)) {
        commit();
      }
      return;
    }
    if (studio.doc.layers.length === 0) return;
    const n = studio.doc.layers.length;
    studio.doc.layers = [];
    studio.doc.selectedLayerId = null;
    studio.doc.stepCounter = 1;
    commit("clear-all");
    notify(`Cleared ${n} annotation${n === 1 ? "" : "s"} · Undo brings ${n === 1 ? "it" : "them"} back`, "trash");
  });

  historyGroup.append(studio.undoBtn, studio.redoBtn, studio.clearBtn);
  toolbar.appendChild(historyGroup);
}

/** The Download key and the list of formats beside it. */
function buildDownload(actionsGroup) {
  // Split Download
  const dlSplit = document.createElement("div");
  dlSplit.className = "qs-dl-split";

  const saveMainBtn = document.createElement("button");
  saveMainBtn.type = "button";
  saveMainBtn.className = "qs-dl-main";
  saveMainBtn.setAttribute("aria-label", "Download image");
  saveMainBtn.innerHTML = icon("download");
  const defExt = (studio.adapter?.getOutputSettingsSync?.()?.ext || "png").toUpperCase();
  studio.tip.attach(saveMainBtn, "Download", `Save as ${defExt}`, keyHint("Ctrl+S"), 200, studio.root);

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
    ink("chevron", "qs-dl-caret");
  studio.tip.attach(dlCaretBtn, "Other Formats", "PNG, JPG, WebP, ICO or PDF", "", 200, studio.root);

  dlSplit.append(saveMainBtn, dlSep, dlCaretBtn);
  actionsGroup.appendChild(dlSplit);

  const dlPop = document.createElement("div");
  dlPop.className = "qs-dl-popover";
  dlPop.setAttribute("role", "menu");
  dlPop.setAttribute("aria-hidden", "true");
  dlPop.innerHTML = `
    <div class="qs-dl-head">
      <span class="qs-dl-title">Export as</span>
      <span class="qs-dl-dims ss-label is-small" data-hue="indigo"></span>
    </div>
    <div class="qs-dl-list">
      ${DOWNLOAD_FORMATS.map(
        (f, idx) => `
        <button type="button" class="qs-dl-opt" role="menuitem" data-format="${f.id}" style="--i:${idx}">
          <span class="ss-label is-small is-format" data-hue="${formatHue(f.id)}">${f.label}</span>
          <span class="qs-dl-meta">
            <span class="qs-dl-name">${f.name}<em class="qs-dl-default" hidden>Your default</em></span>
            <span class="qs-dl-desc">${f.desc}</span>
          </span>
          <span class="qs-dl-status" aria-live="polite">
            ${icon("download")}
          </span>
          <span class="qs-dl-bar"><i></i></span>
        </button>`,
      ).join("")}
    </div>`;
  dlPop.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.root.appendChild(dlPop);
  studio.dlPopoverEl = dlPop;

  let dlBusy = false;
  let dlCloseTimer = 0;

  function resetDlRow(row) {
    row.classList.remove("is-converting", "is-done", "is-error");
    const statusEl = row.querySelector(".qs-dl-status");
    if (statusEl) {
      statusEl.innerHTML = icon("download");
    }
    const bar = row.querySelector(".qs-dl-bar > i");
    if (bar) bar.style.width = "0%";
  }

  studio.setDownloadPopoverOpen = (open) => {
    clearTimeout(dlCloseTimer);
    if (open) {
      closePopovers("dl");
      studio.tip.hide();
      syncDetachedTheme(dlPop);
      const defFmt = studio.adapter?.getOutputSettingsSync?.()?.ext || "png";
      const dimsEl = dlPop.querySelector(".qs-dl-dims");
      if (dimsEl && studio.canvasEl && hasWorkspaceContent()) dimsEl.textContent = `${studio.canvasEl.width.toLocaleString()} × ${studio.canvasEl.height.toLocaleString()}`;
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
            ink("check", "qs-dl-check") +
            `<span class="qs-dl-bytes">${formatBytes(res.bytes)}</span>`;
        }
        dlCloseTimer = setTimeout(() => {
          studio.setDownloadPopoverOpen(false);
          setTimeout(() => keyDone(saveMainBtn), 160);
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
    studio.tip.hide();
    if (dlBusy || !hasWorkspaceContent()) return;
    if (dlPop.classList.contains("is-open")) studio.setDownloadPopoverOpen(false);
    dlBusy = true;
    saveMainBtn.classList.add("is-busy");
    try {
      const settings = (await studio.adapter?.getOutputSettings?.()) || { ext: "png" };
      const res = await handleSaveAnnotatedFormat(settings.ext || "png");
      if (res.ok) keyDone(saveMainBtn);
    } finally {
      dlBusy = false;
      saveMainBtn.classList.remove("is-busy");
    }
  });

  dlCaretBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    if (!hasWorkspaceContent()) return;
    studio.setDownloadPopoverOpen(!dlPop.classList.contains("is-open"));
  });
}

/** The bar: grip, tools, style, history, and what leaves the Studio. */
export function buildToolbar() {
  const toolbar = document.createElement("div");
  toolbar.className = "qs-guide qs-annotate-toolbar qs-theme-glass";
  toolbar.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.toolbarEl = toolbar;

  // Drag grip
  const grip = document.createElement("div");
  grip.className = "qs-annotate-grip";
  grip.innerHTML =
    ink("grip");
  studio.tip.attach(grip, "Drag to Move", "", "Double-click resets", 500, studio.root);
  let gripDrag = null;
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    studio.tip.hide();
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
    btn.dataset.hue = hueOf(t.icon);
    btn.innerHTML = icon(t.icon);
    btn.className = `qs-guide-btn circle${t.id === studio.currentTool ? " active" : ""}`;
    studio.tip.attach(btn, t.name, t.desc || "", keyHint(t.key), 200, studio.root);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip.hide();
      closePopovers("style");
      selectTool(t.id);
    });
    toolsGroup.appendChild(btn);
    if (t.id === "blur") toolsGroup.appendChild(buildHideButton());
  }
  toolbar.appendChild(toolsGroup);

  // Crop is one of the tools: it sits in the tools' well, chosen like them.
  const cropBtn = document.createElement("button");
  cropBtn.type = "button";
  cropBtn.dataset.tool = "crop";
  cropBtn.className = `qs-guide-btn circle${studio.currentTool === "crop" ? " active" : ""}`;
  cropBtn.dataset.hue = hueOf("crop");
  cropBtn.innerHTML = icon("crop");
  studio.tip.attach(cropBtn, "Crop Image", "", keyHint("C, X"), 200, studio.root);
  cropBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    selectTool(studio.currentTool === "crop" ? "select" : "crop");
  });
  toolsGroup.appendChild(cropBtn);

  const sep2 = document.createElement("span");
  sep2.className = "qs-annotate-sep";
  toolbar.appendChild(sep2);

  buildStylePopover(toolbar);
  buildHistoryKeys(toolbar);
  // Actions Group: Copy, Split Download, Save to Gallery, Close
  const actionsGroup = document.createElement("div");
  actionsGroup.className = "qs-annotate-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "qs-guide-btn circle";
  copyBtn.innerHTML = icon("copy");
  studio.tip.attach(copyBtn, "Copy Image", "", keyHint("Ctrl+C"), 200, studio.root);
  copyBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    studio.tip.hide();
    await handleCopyAnnotated(copyBtn);
  });
  actionsGroup.appendChild(copyBtn);

  buildDownload(actionsGroup);
  // Save to Gallery
  const galleryBtn = document.createElement("button");
  galleryBtn.type = "button";
  galleryBtn.className = "qs-guide-btn circle";
  galleryBtn.innerHTML = icon("gallery");
  studio.tip.attach(galleryBtn, "Save to Gallery", "", keyHint("Ctrl+G"), 200, studio.root);
  galleryBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    studio.tip.hide();
    await handleSaveToGallery(galleryBtn);
  });
  actionsGroup.appendChild(galleryBtn);

  // Close
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "qs-guide-btn circle";
  closeBtn.innerHTML = icon("close");
  studio.tip.attach(closeBtn, "Close Editor", "", "Esc", 200, studio.root);
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    requestClose();
  });
  actionsGroup.appendChild(closeBtn);

  toolbar.appendChild(actionsGroup);
  studio.root.appendChild(toolbar);

  // Tooltip guard when popovers are open or user is drawing
  studio.tip.setGuard((btn) => {
    if (studio.pointerState) return false;
    for (const pop of [studio.strokePopoverEl, studio.dlPopoverEl]) {
      if (pop.classList.contains("is-open") && (toolbar.contains(btn) || (pop.contains(btn) && !btn.dataset.say))) return false; // its small signs say what they are
    }
    return true;
  });
}
