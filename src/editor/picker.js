/**
 * Choosing pictures from the Gallery.
 */
import { bead, ink, kindMark, white } from "../icons/index.js";
import { TYPE_LABEL } from "../shared.js";
import { studio } from "./state.js";
import { jellyIn, jellyOut } from "../jelly.js";
import { hasWorkspaceContent, isRecentRecord, notify, syncDetachedTheme } from "./base.js";
import { ingestItems } from "./content.js";
import { closePopovers, syncWingsAndDrawers } from "./panels.js";

function cleanupPickerUrls() {
  for (const url of studio.pickerState.urls.values()) URL.revokeObjectURL(url);
  studio.pickerState.urls.clear();
}

const calm = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function closeGalleryPicker() {
  if (!studio.pickerModalEl) return;
  const el = studio.pickerModalEl;
  const wasOpen = studio.pickerState.open && !el.hidden;
  studio.pickerState.open = false;
  const done = () => {
    if (studio.pickerState.open) return;
    el.hidden = true;
    cleanupPickerUrls();
  };
  if (!wasOpen || calm() || studio.closing) {
    done();
    return;
  }
  // The sheet sinks back and the veil clears, then it is put away.
  const modal = el.querySelector(".qs-gp-modal");
  if (modal) jellyOut(modal, { to: "0.9 0.8", shift: "0 14px", duration: 190 });
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" })
    .finished.then(done, done)
    .finally(() => {
      el.getAnimations({ subtree: true }).forEach((anim) => anim.cancel());
    });
}

function syncPickerModeUI() {
  if (!studio.pickerModalEl) return;
  const hasDoc = hasWorkspaceContent();
  studio.pickerModalEl.querySelectorAll("[data-gp-mode]").forEach((b) => {
    const mode = b.dataset.gpMode;
    b.disabled = !hasDoc && mode !== "open";
    b.classList.toggle("is-active", mode === studio.pickerState.mode);
  });
}

function renderPickerGrid() {
  if (!studio.pickerModalEl) return;
  const grid = studio.pickerModalEl.querySelector("#qs-gp-grid");
  const empty = studio.pickerModalEl.querySelector("#qs-gp-empty");
  const q = studio.pickerState.query.trim().toLowerCase();

  const filtered = studio.pickerState.records.filter((r) => {
    // Films and texts cannot be drawn on.
    if (r.deletedAt || r.type === "recording" || r.type === "text") return false;
    if (studio.pickerState.filter === "favorites" && !r.favorite) return false;
    if (studio.pickerState.filter === "recent" && !isRecentRecord(r)) return false;
    if (q) {
      const hay = `${r.title || ""} ${r.url || ""} ${r.type || ""}`.toLowerCase();
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  grid.hidden = filtered.length === 0;
  empty.hidden = filtered.length !== 0;

  const frag = document.createDocumentFragment();
  for (const r of filtered) {
    let url = studio.pickerState.urls.get(r.id);
    if (!url) {
      if (r.thumbUrl) url = r.thumbUrl;
      else if (r.thumb || r.blob) {
        url = URL.createObjectURL(r.thumb || r.blob);
        studio.pickerState.urls.set(r.id, url);
      }
    }
    const sel = studio.pickerState.selected.has(r.id);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `qs-gp-card${sel ? " is-selected" : ""}`;
    card.dataset.id = String(r.id);
    card.setAttribute("aria-pressed", String(sel));
    card.innerHTML = `
      <span class="qs-gp-thumb has-kind">${url ? `<img src="${url}" alt="" loading="lazy" />` : ""}${kindMark(r.type, TYPE_LABEL[r.type] || "Capture")}</span>
      <span class="qs-gp-check ss-tray ss-tray-key" aria-hidden="true"><i class="ss-tick"></i></span>
      <span class="qs-gp-name"></span>
      <span class="ss-label is-small" data-hue="indigo"></span>`;
    card.querySelector(".qs-gp-name").textContent = r.title || "Capture";
    const size = card.querySelector(".ss-label");
    size.hidden = !(r.width && r.height);
    size.textContent = `${Number(r.width).toLocaleString()} × ${Number(r.height).toLocaleString()}`;
    frag.appendChild(card);
  }
  grid.replaceChildren(frag);
  showPicked();
}

/** Which cards are chosen, and what the main key then does. */
function showPicked() {
  studio.pickerModalEl.querySelectorAll(".qs-gp-card").forEach((card) => {
    const on = studio.pickerState.selected.has(Number(card.dataset.id));
    card.classList.toggle("is-selected", on);
    card.setAttribute("aria-pressed", String(on));
  });
  const count = studio.pickerState.selected.size;
  const confirmBtn = studio.pickerModalEl.querySelector("#qs-gp-confirm");
  const countTxt = studio.pickerModalEl.querySelector("#qs-gp-count");
  confirmBtn.disabled = count === 0;
  confirmBtn.lastElementChild.textContent =
    studio.pickerState.mode === "stitch"
      ? count > 1
        ? `Stitch ${count} Images`
        : "Stitch Image"
      : studio.pickerState.mode === "layer"
        ? count > 1
          ? `Add ${count} Layers`
          : "Add as Layer"
        : count > 1
          ? `Open & Stitch (${count})`
          : "Open";
  countTxt.textContent = count ? `${count} selected` : "Pick one or more";
}

async function confirmGalleryPickerIds(ids, mode) {
  if (!ids?.length || !studio.adapter?.loadGalleryItem) return;
  const items = [];
  for (const id of ids) {
    try {
      const loaded = await studio.adapter.loadGalleryItem(id);
      if (loaded?.blob) {
        items.push({ blob: loaded.blob, name: loaded.title || `Capture ${id}`, url: loaded.url || "", text: loaded.text, scale: loaded.scale, marks: loaded.marks });
      }
    } catch {}
  }
  if (!items.length) {
    notify("Could not load capture from Gallery", "error");
    return;
  }
  await ingestItems(items, mode, { rawFrame: true });
}

export async function openGalleryPicker(mode = "open") {
  closePopovers();
  studio.leftDrawer = null;
  studio.rightDrawer = null;
  syncWingsAndDrawers();
  if (!studio.pickerModalEl) buildGalleryPickerModal();
  studio.pickerState.mode = !hasWorkspaceContent() ? "open" : mode;
  studio.pickerState.filter = "all";
  studio.pickerState.query = "";
  studio.pickerState.selected.clear();
  cleanupPickerUrls();

  syncDetachedTheme(studio.pickerModalEl.querySelector(".qs-gp-modal"));
  syncPickerModeUI();
  studio.pickerModalEl.querySelector("#qs-gp-search").value = "";
  studio.pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.gpFilter === "all");
  });

  try {
    studio.pickerState.records = (await studio.adapter?.listGallery?.()) || [];
  } catch {
    studio.pickerState.records = [];
  }

  studio.pickerState.open = true;
  studio.pickerModalEl.getAnimations({ subtree: true }).forEach((anim) => anim.cancel());
  studio.pickerModalEl.hidden = false;
  renderPickerGrid();
  if (!calm()) {
    // The veil settles over the studio and the sheet rises into place on
    // the spring.
    studio.pickerModalEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    jellyIn(studio.pickerModalEl.querySelector(".qs-gp-modal"), { from: "0.86 0.74", shift: "0 20px" });
  }
  requestAnimationFrame(() => studio.pickerModalEl?.querySelector("#qs-gp-search")?.focus());
}

function buildGalleryPickerModal() {
  studio.pickerModalEl = document.createElement("div");
  studio.pickerModalEl.className = "qs-gp-backdrop";
  studio.pickerModalEl.hidden = true;
  studio.pickerModalEl.innerHTML = `
    <div class="qs-gp-modal" role="dialog" aria-modal="true" aria-label="Choose from Swift Gallery">
      <div class="qs-gp-head">
        <span class="sp-title">${bead("gallery")}Swift Gallery</span>
        <label class="qs-gp-search">${ink("search")}<input type="search" id="qs-gp-search" placeholder="Search captures…" aria-label="Search captures" autocomplete="off" /></label>
        <div class="qs-seg" role="group" aria-label="Filter captures">
          <button type="button" class="is-active" data-gp-filter="all">${bead("all")}All</button>
          <button type="button" data-gp-filter="favorites">${bead("star")}Favorites</button>
          <button type="button" data-gp-filter="recent">${bead("recent")}Recent</button>
        </div>
        <button type="button" class="sp-close" id="qs-gp-close" aria-label="Close">${ink("close")}</button>
      </div>
      <div class="qs-gp-grid" id="qs-gp-grid"></div>
      <div class="qs-gp-empty" id="qs-gp-empty" hidden>
        ${bead("search")}
        <b>No captures match</b>
        <button type="button" class="sp-key" id="qs-gp-fallback-device">${bead("folder")}<span>Add from device</span></button>
      </div>
      <div class="qs-gp-foot">
        <div class="qs-seg" role="group" aria-label="How to add it">
          <button type="button" class="is-active" data-gp-mode="open">${bead("annotate")}Open</button>
          <button type="button" data-gp-mode="stitch">${bead("several")}Stitch</button>
          <button type="button" data-gp-mode="layer">${bead("layers")}Layer</button>
        </div>
        <span class="qs-gp-count" id="qs-gp-count"></span>
        <button type="button" class="sp-key" id="qs-gp-cancel">${bead("close")}<span>Cancel</span></button>
        <button type="button" class="sp-key ss-tinted" data-hue="iris" id="qs-gp-confirm" disabled>${white("plus")}<span>Open</span></button>
      </div>
    </div>`;

  studio.pickerModalEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.target === studio.pickerModalEl) closeGalleryPicker();
  });
  studio.pickerModalEl.querySelector("#qs-gp-close").addEventListener("click", closeGalleryPicker);
  studio.pickerModalEl.querySelector("#qs-gp-cancel").addEventListener("click", closeGalleryPicker);
  studio.pickerModalEl.querySelector("#qs-gp-search").addEventListener("input", (e) => {
    studio.pickerState.query = e.target.value;
    renderPickerGrid();
  });
  studio.pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((b) => {
    b.addEventListener("click", () => {
      studio.pickerState.filter = b.dataset.gpFilter;
      studio.pickerModalEl.querySelectorAll("[data-gp-filter]").forEach((x) => x.classList.toggle("is-active", x === b));
      renderPickerGrid();
    });
  });
  studio.pickerModalEl.querySelectorAll("[data-gp-mode]").forEach((b) => {
    b.addEventListener("click", () => {
      if (b.disabled) return;
      studio.pickerState.mode = b.dataset.gpMode;
      syncPickerModeUI();
      showPicked();
    });
  });
  studio.pickerModalEl.querySelector("#qs-gp-grid").addEventListener("click", (e) => {
    const card = e.target.closest(".qs-gp-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    if (studio.pickerState.selected.has(id)) studio.pickerState.selected.delete(id);
    else studio.pickerState.selected.add(id);
    showPicked();
  });
  studio.pickerModalEl.querySelector("#qs-gp-grid").addEventListener("dblclick", async (e) => {
    const card = e.target.closest(".qs-gp-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    const mode = studio.pickerState.mode;
    closeGalleryPicker();
    await confirmGalleryPickerIds([id], mode);
  });
  studio.pickerModalEl.querySelector("#qs-gp-confirm").addEventListener("click", async () => {
    const ids = [...studio.pickerState.selected];
    const mode = studio.pickerState.mode;
    closeGalleryPicker();
    if (ids.length) await confirmGalleryPickerIds(ids, mode);
  });
  studio.pickerModalEl.querySelector("#qs-gp-fallback-device").addEventListener("click", () => {
    const mode = studio.pickerState.mode;
    closeGalleryPicker();
    triggerFilePicker(mode);
  });
  studio.root.appendChild(studio.pickerModalEl);
}

export function triggerFilePicker(mode = "open") {
  closePopovers();
  studio.leftDrawer = null;
  studio.rightDrawer = null;
  syncWingsAndDrawers();
  studio.pendingFileMode = hasWorkspaceContent() ? mode : "open";
  if (studio.fileInputEl) {
    studio.fileInputEl.value = "";
    studio.fileInputEl.click();
  }
}
