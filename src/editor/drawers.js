/**
 * Builds the wings beside the bar and the stage. The drawers they open:
 * layersPanel.js, designPanel.js and adjustPanel.js.
 */
import { bead, ink } from "../icons/index.js";
import { clamp } from "./model.js";
import { placePopover } from "../shared.js";
import { studio } from "./state.js";
import { getToolCursor, hasWorkspaceContent } from "./base.js";
import { startBlankCanvas } from "./content.js";
import { closePopovers, syncWingsAndDrawers, toggleLeftDrawer, toggleRightDrawer } from "./panels.js";
import { openGalleryPicker, triggerFilePicker } from "./picker.js";
import { currentScale, fitScale, setZoom, stepZoom, widthScale } from "./stage.js";

/** The left wing: Layers and Add image. */
export function buildLeftWing() {
  studio.leftWingEl = document.createElement("aside");
  studio.leftWingEl.className = "qs-wing qs-wing-left";
  studio.leftWingEl.setAttribute("aria-label", "Layers and image sources");
  studio.leftWingEl.innerHTML = `
    <button type="button" class="qs-wing-btn" data-hue="indigo" data-wing-left="layers" aria-label="Layers" aria-controls="qs-left-drawer" aria-expanded="false">
      ${bead("layers")}
      <span class="qs-wing-label">Layers</span>
      <span class="qs-wing-badge" hidden>0</span>
    </button>
    <button type="button" class="qs-wing-btn" data-hue="teal" id="qs-wing-add-btn" aria-label="Add image" aria-controls="qs-add-popover" aria-expanded="false">
      ${bead("addImage")}
      <span class="qs-wing-label">Add image</span>
    </button>`;
  studio.leftWingEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.root.appendChild(studio.leftWingEl);

  const layersBtn = studio.leftWingEl.querySelector('[data-wing-left="layers"]');
  const addBtn = studio.leftWingEl.querySelector("#qs-wing-add-btn");
  studio.tip.attach(layersBtn, "Layers", "Reorder, hide, lock and fine-tune your marks", "", 250, studio.root);
  studio.tip.attach(addBtn, "Add image", "From your files or Swift Gallery. Drop or paste works anywhere too", "", 250, studio.root);

  layersBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    toggleLeftDrawer("layers");
  });
  // Add image: one popover, a source (device or Swift Gallery) and what to do
  // with the image. Replaces separate Device and Gallery buttons plus the
  // Frame drawer's own "+ Device / + Gallery" links.
  studio.addPopoverEl = document.createElement("div");
  studio.addPopoverEl.className = "qs-add-popover";
  studio.addPopoverEl.id = "qs-add-popover";
  studio.addPopoverEl.setAttribute("aria-hidden", "true");
  studio.addPopoverEl.innerHTML = `
    <div class="qs-add-tiles">
      <button type="button" class="qs-add-tile" data-add-source="device">
        <span class="qs-add-tile-ic">${bead("upload")}</span>
        <span>Choose files</span>
      </button>
      <button type="button" class="qs-add-tile" data-add-source="gallery">
        <span class="qs-add-tile-ic">${bead("gallery")}</span>
        <span>Swift Gallery</span>
      </button>
    </div>
    <div class="qs-add-place">
      <span>Place</span>
      <div class="qs-seg" role="radiogroup" aria-label="Where the image goes">
        <button type="button" role="radio" data-place="layer">On top</button>
        <button type="button" role="radio" data-place="stitch">Beside</button>
        <button type="button" role="radio" data-place="open">New</button>
      </div>
    </div>
    <div class="qs-add-hint">Or drop, or paste with Ctrl+V, anywhere</div>`;
  studio.addPopoverEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  const placeTips = {
    layer: ["On top", "A movable image layer over your canvas"],
    stitch: ["Beside", "Joined to your image in a row, column or grid"],
    open: ["New canvas", "Starts over with this image"],
  };
  studio.addPopoverEl.querySelectorAll("[data-place]").forEach((b) => studio.tip.attach(b, ...placeTips[b.dataset.place], "", 300, studio.root));
  const syncPlace = () => {
    const has = hasWorkspaceContent();
    const place = has ? studio.addPlace : "open";
    studio.addPopoverEl.querySelector(".qs-add-place").hidden = !has;
    studio.addPopoverEl.querySelectorAll("[data-place]").forEach((b) => {
      const on = b.dataset.place === place;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-checked", String(on));
    });
    return place;
  };
  studio.addPopoverEl.addEventListener("click", (e) => {
    const placeBtn = e.target.closest("[data-place]");
    if (placeBtn) {
      studio.addPlace = placeBtn.dataset.place;
      syncPlace();
      return;
    }
    const tile = e.target.closest("[data-add-source]");
    if (!tile) return;
    const place = syncPlace();
    studio.setAddPopoverOpen(false);
    if (tile.dataset.addSource === "gallery") openGalleryPicker(place);
    else triggerFilePicker(place);
  });
  studio.root.appendChild(studio.addPopoverEl);

  studio.setAddPopoverOpen = (open) => {
    if (open) {
      closePopovers("add");
      studio.tip.hide();
      // With nothing open yet the image simply starts the canvas.
      syncPlace();
      if (studio.root.lastElementChild !== studio.addPopoverEl) studio.root.appendChild(studio.addPopoverEl);
      placePopover(studio.addPopoverEl, addBtn.getBoundingClientRect(), { align: "start", gap: 14 });
      studio.addPopoverEl.classList.add("is-open");
      studio.addPopoverEl.setAttribute("aria-hidden", "false");
      addBtn.setAttribute("aria-expanded", "true");
    } else {
      studio.addPopoverEl.classList.remove("is-open");
      studio.addPopoverEl.setAttribute("aria-hidden", "true");
      addBtn.setAttribute("aria-expanded", "false");
    }
  };
  addBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    const open = !studio.addPopoverEl.classList.contains("is-open");
    if (open) {
      studio.leftDrawer = null;
      studio.rightDrawer = null;
      syncWingsAndDrawers();
    }
    studio.setAddPopoverOpen(open);
  });
}

/** The right wing: Design and Adjust. */
export function buildRightWing() {
  studio.rightWingEl = document.createElement("aside");
  studio.rightWingEl.className = "qs-wing qs-wing-right";
  studio.rightWingEl.setAttribute("aria-label", "Studio inspector");
  studio.rightWingEl.innerHTML = `
    <button type="button" class="qs-wing-btn" data-hue="pink" data-wing-right="frame" aria-label="Design" aria-controls="qs-right-drawer" aria-expanded="false">
      ${bead("palette")}
      <span class="qs-wing-label">Design</span>
    </button>
    <button type="button" class="qs-wing-btn" data-hue="orange" data-wing-right="filters" aria-label="Adjust" aria-controls="qs-right-drawer" aria-expanded="false">
      ${bead("sliders")}
      <span class="qs-wing-label">Adjust</span>
    </button>
`;
  studio.rightWingEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.root.appendChild(studio.rightWingEl);

  studio.rightWingEl.querySelectorAll("[data-wing-right]").forEach((btn) => {
    const tab = btn.dataset.wingRight;
    const tips = {
      frame: ["Design", "Looks, window, backdrop, size and depth in one place"],
      filters: ["Adjust", "Rotate, flip, brightness and contrast"],
    };
    studio.tip.attach(btn, tips[tab][0], tips[tab][1], "", 250, studio.root);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      studio.tip.hide();
      toggleRightDrawer(tab);
    });
  });
}

/** The canvas and what floats over it: empty card, caption, zoom, drop veil. */
export function buildStage() {
  studio.viewportEl = document.createElement("div");
  studio.viewportEl.id = "qs-annotate-viewport";

  studio.emptyCardEl = document.createElement("div");
  studio.emptyCardEl.className = "qs-empty-card";
  studio.emptyCardEl.innerHTML = `
    <div class="qs-empty-icon">${bead("brush")}</div>
    <h2>Annotate Anything</h2>
    <p>Drop, paste or open an image to start.</p>
    <div class="qs-empty-actions">
      <button type="button" class="qs-studio-btn is-primary" id="qs-empty-device">Add from Device</button>
      <button type="button" class="qs-studio-btn" id="qs-empty-gallery">Choose from Gallery</button>
    </div>
    <div class="qs-empty-blank">
      <span>Or start blank:</span>
      <button type="button" class="qs-chip" data-blank="1600x900">16:9 Slide</button>
      <button type="button" class="qs-chip" data-blank="1080x1080">1:1 Square</button>
      <button type="button" class="qs-chip" data-blank="1200x900">4:3 Canvas</button>
    </div>`;
  studio.emptyCardEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.emptyCardEl.querySelector("#qs-empty-device").addEventListener("click", () => triggerFilePicker("open"));
  studio.emptyCardEl.querySelector("#qs-empty-gallery").addEventListener("click", () => openGalleryPicker("open"));
  studio.emptyCardEl.querySelectorAll("[data-blank]").forEach((b) => {
    b.addEventListener("click", () => {
      const [w, h] = b.dataset.blank.split("x").map(Number);
      startBlankCanvas(w, h, `${b.textContent} Canvas`);
    });
  });
  studio.viewportEl.appendChild(studio.emptyCardEl);

  studio.stageFrameEl = document.createElement("div");
  studio.stageFrameEl.className = "qs-stage-frame";
  studio.stageFrameEl.hidden = true;

  studio.canvasWrapEl = document.createElement("div");
  studio.canvasWrapEl.className = "qs-stage-canvas-wrap";
  studio.canvasEl = document.createElement("canvas");
  studio.canvasEl.className = "qs-annotate-canvas";
  studio.canvasEl.style.cursor = getToolCursor(studio.currentTool);
  studio.canvasWrapEl.appendChild(studio.canvasEl);

  studio.infoEl = document.createElement("div");
  studio.infoEl.className = "qs-stage-info";
  studio.infoEl.innerHTML = `
    <input type="text" class="qs-stage-title-input" value="Screenshot" aria-label="Document title" spellcheck="false" size="12" />
    <span class="qs-stage-meta">
      <span class="qs-stage-dims ss-label is-small" data-hue="indigo"></span>
      <span class="qs-stage-host ss-label is-small" data-hue="slate" hidden></span>
    </span>`;
  studio.infoEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  const stageTitleInput = studio.infoEl.querySelector(".qs-stage-title-input");
  stageTitleInput.addEventListener("input", (e) => {
    studio.doc.title = e.target.value;
    e.target.size = clamp((e.target.value || "Screenshot").length + 1, 8, 28);
  });

  studio.stageFrameEl.append(studio.canvasWrapEl, studio.infoEl);
  studio.viewportEl.appendChild(studio.stageFrameEl);
  studio.root.appendChild(studio.viewportEl);

  // Zoom Pill
  studio.zoomEl = document.createElement("div");
  studio.zoomEl.className = "qs-zoom";
  studio.zoomEl.setAttribute("role", "group");
  studio.zoomEl.setAttribute("aria-label", "Zoom");
  studio.zoomEl.hidden = true;
  studio.zoomEl.innerHTML = `
    <button type="button" data-z="out" aria-label="Zoom out">${ink("minus")}</button>
    <button type="button" data-z="reset" class="qs-zoom-val" aria-label="Zoom level">100%</button>
    <button type="button" data-z="in" aria-label="Zoom in">${ink("plus")}</button>
    <i></i>
    <button type="button" data-z="fit" aria-label="Fit">${ink("fit")}</button>`;
  studio.zoomEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.zoomEl.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    studio.tip.hide();
    const z = b.dataset.z;
    if (z === "in") stepZoom(1);
    else if (z === "out") stepZoom(-1);
    else if (z === "reset") setZoom(Math.abs(currentScale() - 1) < 0.01 ? null : 1);
    else if (z === "fit") {
      const wide = widthScale();
      const fit = fitScale();
      if (studio.zoom == null && wide > fit * 1.05) {
        setZoom(wide);
        studio.viewportEl.scrollTop = 0;
      } else {
        setZoom(null);
      }
    }
  });
  studio.tip.attach(studio.zoomEl.querySelector('[data-z="out"]'), "Zoom Out", "", "Ctrl −", 350, studio.root);
  studio.tip.attach(studio.zoomEl.querySelector('[data-z="in"]'), "Zoom In", "", "Ctrl +", 350, studio.root);
  studio.tip.attach(studio.zoomEl.querySelector('[data-z="reset"]'), "Actual Size", "Switches between 100% and fitted. Ctrl + wheel zooms about the pointer.", "Ctrl 1", 350, studio.root);
  studio.tip.attach(studio.zoomEl.querySelector('[data-z="fit"]'), "Fit", "The whole picture; again for the full width of a long page.", "Ctrl 0", 350, studio.root);
  studio.root.appendChild(studio.zoomEl);

  // Drop Veil
  studio.dropVeilEl = document.createElement("div");
  studio.dropVeilEl.className = "qs-drop-veil";
  studio.dropVeilEl.hidden = true;
  studio.dropVeilEl.innerHTML = '<div class="qs-drop-badge">Drop images to annotate or stitch (Shift = add as layer)</div>';
  studio.root.appendChild(studio.dropVeilEl);
}
