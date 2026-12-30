/**
 * The drawer on the right: Design (looks, window, backdrop, size, spacing)
 * and Adjust (src/editor/adjustPanel.js).
 */
import { bead, ink } from "../icons/index.js";
import { applyTemplateToDoc, ASPECT_RATIOS, backdropFromPixels, BACKGROUNDS, DESIGN_DEFAULTS, hostOf, STITCH_LAYOUTS, TEMPLATES, WINDOW_FRAMES } from "./model.js";
import { studio } from "./state.js";
import { ADJUST_HTML, wireAdjust } from "./adjustPanel.js";
import { escapeHtml, hasWorkspaceContent, notify } from "./base.js";
import { commit, startBlankCanvas } from "./content.js";
import { LOOKS_HTML, syncLooks, wireLooks } from "./looks.js";
import { syncWingsAndDrawers } from "./panels.js";
import { copyOf, drawerHead, paintCopy, pane, setSlide, slide, wireDrawer, wordKey } from "./parts.js";
import { chooseOpeningZoom } from "./stage.js";
import { chosenPicture, design, syncTargets, targetsHtml, wireTargets } from "./target.js";

const CHECKS = "repeating-conic-gradient(#cbd5e1 0 25%, #fff 0 50%) 0 0 / 10px 10px";
export const cssOf = (backdrop) => (!backdrop || backdrop === "transparent" ? CHECKS : backdrop);

/** A small window with the picture in it, dressed as `style` says. */
export const miniWindow = (style) => `
  <span class="sp-win" data-win="${style}">${["macos-light", "macos-dark", "browser"].includes(style) ? `<span class="sp-win-bar"><i></i><i></i><i></i>${style === "browser" ? "<u></u>" : ""}</span>` : ""}<canvas class="sp-shot" width="128" height="88"></canvas></span>`;

const looks = TEMPLATES.map(
  (t) => `
    <button type="button" class="sp-card" data-template-id="${t.id}" aria-pressed="false" data-say="${escapeHtml(`${t.name}|${t.subtitle}${t.minImages ? ` · needs ${t.minImages} pictures` : ""}`)}">
      <span class="sp-pic" style="background:${cssOf(t.previewBg)}">${t.minImages ? miniWindow("none") + miniWindow("none") : miniWindow(t.chrome)}</span>
      <b>${t.short || t.name}</b><i class="ss-tick"></i>
    </button>`,
).join("");

const windows = WINDOW_FRAMES.map((w) => `<button type="button" class="sp-card" data-win-style="${w.id}" aria-pressed="false"><span class="sp-pic is-quiet">${miniWindow(w.id)}</span><b>${w.label}</b><i class="ss-tick"></i></button>`).join("");

const backdrops = BACKGROUNDS.map(
  (b) => `<button type="button" class="sp-swatch ss-gem" data-bg-id="${b.id}" aria-pressed="false" data-say="${b.name}" aria-label="${b.name}" style="--gem-paint:${cssOf(b.preview)}"><i class="ss-tick"></i></button>`,
).join("");

const sizes = ASPECT_RATIOS.map(
  (a) => `<button type="button" class="sp-size" data-aspect="${a.id}" aria-pressed="false"><span><i style="aspect-ratio:${a.ratio || 1.45}"${a.ratio ? "" : ' class="is-auto"'}></i></span><b>${a.label}</b></button>`,
).join("");

const designHtml = () => `
  <div class="sp-body" data-pane="frame">
    ${targetsHtml("frame")}
    ${pane("Looks", `<div class="sp-cards" role="group" aria-label="Looks">${looks}
        <button type="button" class="sp-card" id="qs-look-plain" aria-pressed="false" data-say="Plain|Just your picture: no backdrop, window or shadow">
          <span class="sp-pic is-plain"><canvas class="sp-shot" width="140" height="104"></canvas></span><b>Plain</b>
        </button></div>`, {
      keys: `${wordKey("qs-look-match", "palette", "Match", "Match|A backdrop in your picture's own colors")}${wordKey("qs-look-shuffle", "dice", "Shuffle", "Shuffle|Try another look")}`,
    })}
    ${LOOKS_HTML}
    ${pane("Pictures", `
      <div class="sp-list" id="qs-base-list"></div>
      <div class="qs-seg" role="group" aria-label="How they lie">${STITCH_LAYOUTS.map((l) => `<button type="button" data-stitch-layout="${l.id}">${l.label}</button>`).join("")}</div>
      ${slide({ id: "qs-stitch-gap", name: "Gap", sign: "gap", min: 0, max: 6, step: 0.2, home: 0.4, unit: "%" })}
      <div class="sp-line"><span class="sp-word">Line between them</span><button type="button" class="ss-switch" role="switch" id="qs-stitch-divider" aria-label="Line between them" aria-checked="true"></button></div>`, { cls: "is-pictures" })}
    ${pane("Window", `
      <div class="sp-cards is-five" role="group" aria-label="Window">${windows}</div>
      <input type="text" class="sp-field" id="qs-win-title" aria-label="Window title" placeholder="Title, or the page's address" spellcheck="false" hidden />`)}
    ${pane("Backdrop", `
      <div class="qs-seg" role="group" aria-label="Kind of backdrop">
        <button type="button" class="is-active" data-bg-mode="preset">Ready made</button>
        <button type="button" data-bg-mode="solid">One color</button>
        <button type="button" data-bg-mode="linear">Two colors</button>
      </div>
      <div class="sp-swatches">${backdrops}</div>
      <div class="sp-rows" id="qs-bg-custom" hidden>
        <div class="sp-colours">
          <label class="sp-colour" data-say="Pick a color"><input type="color" id="qs-bg-c1" value="#3b82f6" aria-label="First color" /><i></i><span></span></label>
          <button type="button" class="sp-mini is-two" id="qs-bg-swap" data-say="Swap them" aria-label="Swap the colors">${ink("convert")}</button>
          <label class="sp-colour is-two" data-say="Pick a color"><input type="color" id="qs-bg-c2" value="#8b5cf6" aria-label="Second color" /><i></i><span></span></label>
        </div>
        <div class="is-two">${slide({ id: "qs-bg-angle", name: "Angle", sign: "rotateCw", min: 0, max: 360, step: 5, home: 135, unit: "°" })}</div>
      </div>`)}
    ${pane("Size", `<div class="sp-sizes" role="group" aria-label="Size">${sizes}</div>`)}
    ${pane("Space and depth", `
      ${slide({ id: "qs-padding", name: "Space", sign: "frame", min: 0, max: 24, step: 0.5, home: DESIGN_DEFAULTS.padding, unit: "%" })}
      ${slide({ id: "qs-radius", name: "Corners", sign: "corner", min: 0, max: 14, step: 0.5, home: DESIGN_DEFAULTS.radius, unit: "%" })}
      ${slide({ id: "qs-shadow", name: "Shadow", sign: "shade", min: 0, max: 100, home: DESIGN_DEFAULTS.shadow, unit: "%" })}
      ${slide({ id: "qs-border", name: "Line", sign: "rect", min: 0, max: 3, home: 1, unit: " px" })}`)}
  </div>`;

/** Mark the chosen one of several keys. */
export function choose(box, selector, isOn) {
  box.querySelectorAll(selector).forEach((b) => {
    const on = isOn(b);
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
  });
}

function pictureRow(img, i, count) {
  const row = document.createElement("div");
  row.className = "sp-row is-picture";
  const copy = copyOf(studio.assets.get(img.assetId));
  row.innerHTML = `
    <span class="sp-lead">${copy ? '<canvas class="sp-shot" width="76" height="76"></canvas>' : bead("gallery")}</span>
    <span class="sp-two"><span class="sp-row-name"></span><small>${img.width.toLocaleString()} × ${img.height.toLocaleString()}</small></span>
    <span class="sp-row-keys">
      <button type="button" class="sp-mini" data-base-move="-1" data-idx="${i}" data-say="Earlier" aria-label="Earlier"${i ? "" : " disabled"}>${ink("moveUp")}</button>
      <button type="button" class="sp-mini" data-base-move="1" data-idx="${i}" data-say="Later" aria-label="Later"${i < count - 1 ? "" : " disabled"}>${ink("moveDown")}</button>
      <button type="button" class="sp-mini is-danger" data-base-remove="${i}" data-say="Remove" aria-label="Remove">${ink("close")}</button>
    </span>`;
  if (copy) paintCopy(row.querySelector("canvas"), copy);
  row.querySelector(".sp-row-name").textContent = img.name || `Picture ${i + 1}`;
  return row;
}

let painted = null; // what the small copies show now

export function syncFramePane() {
  const box = studio.rightDrawerEl;
  if (!box) return;
  const { frame: f, layer, copy } = design();
  syncTargets(box, "frame");
  const images = layer ? [] : studio.doc.baseImages || [];
  // A look for two pictures says nothing about one.
  for (const t of TEMPLATES) if (t.minImages) box.querySelector(`[data-template-id="${t.id}"]`).hidden = !!layer;

  const second = images[1] && copyOf(studio.assets.get(images[1].assetId));
  const fresh = box.querySelector("#qs-own-looks .sp-shot:not([data-painted])");
  if (painted?.copy !== copy || painted?.second !== second || painted?.box !== box || fresh) {
    painted = { copy, second, box };
    box.querySelectorAll('[data-pane="frame"] .sp-pic').forEach((pic) =>
      pic.querySelectorAll(".sp-shot").forEach((c, i) => {
        paintCopy(c, i ? second || copy : copy);
        c.dataset.painted = "";
      }),
    );
  }

  choose(box, "[data-template-id]", (b) => b.dataset.templateId === f.lookId);
  choose(box, "#qs-look-plain", () => f.lookId === "plain");
  box.querySelector("#qs-look-match").classList.toggle("is-active", f.lookId === "match");
  syncLooks();

  // One picture needs no list; two or more can be ordered and joined.
  const many = box.querySelector(".is-pictures");
  many.hidden = images.length < 2;
  if (!many.hidden) many.querySelector("#qs-base-list").replaceChildren(...images.map((img, i) => pictureRow(img, i, images.length)));
  choose(box, "[data-stitch-layout]", (b) => b.dataset.stitchLayout === f.stitchLayout);
  setSlide(box, "qs-stitch-gap", f.stitchGap ?? 0.4);
  box.querySelector("#qs-stitch-divider").setAttribute("aria-checked", String(!!f.stitchDivider));

  choose(box, "[data-win-style]", (b) => b.dataset.winStyle === f.windowStyle);
  const title = box.querySelector("#qs-win-title");
  title.hidden = !["macos-light", "macos-dark", "browser"].includes(f.windowStyle);
  if (document.activeElement !== title) title.value = f.windowTitle || "";

  const mode = f.customMode || "preset";
  choose(box, "[data-bg-mode]", (b) => b.dataset.bgMode === mode);
  choose(box, "[data-bg-id]", (b) => mode === "preset" && b.dataset.bgId === f.bgId);
  box.querySelector(".sp-swatches").hidden = mode !== "preset";
  box.querySelector("#qs-bg-custom").hidden = mode === "preset";
  box.querySelectorAll("#qs-bg-custom .is-two").forEach((el) => (el.hidden = mode !== "linear"));
  for (const [id, colour] of [["qs-bg-c1", f.customColor || "#3b82f6"], ["qs-bg-c2", f.customColor2 || "#8b5cf6"]]) {
    const input = box.querySelector(`#${id}`);
    input.value = colour;
    input.nextElementSibling.style.background = colour;
    input.parentElement.lastElementChild.textContent = colour.toUpperCase();
  }
  setSlide(box, "qs-bg-angle", f.customAngle ?? 135);

  choose(box, "[data-aspect]", (b) => b.dataset.aspect === f.aspectRatio);
  setSlide(box, "qs-padding", f.padding ?? 0);
  setSlide(box, "qs-radius", f.radius ?? 0);
  setSlide(box, "qs-shadow", f.shadow ?? 0);
  setSlide(box, "qs-border", f.border ?? 0);
}

export function buildDesignDrawer() {
  const box = document.createElement("aside");
  studio.rightDrawerEl = box;
  box.className = "qs-wing-drawer qs-wing-drawer-right";
  box.id = "qs-right-drawer";
  box.setAttribute("aria-label", "Design and Adjust");
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `${drawerHead("palette", "Design", "qs-close-right", "Close")}${designHtml()}${ADJUST_HTML}`;
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.root.appendChild(box);
  wireDrawer(box);

  const on = (selector, type, fn) => box.querySelectorAll(selector).forEach((el) => el.addEventListener(type, (e) => fn(el, e)));
  const frame = (change, step) => design().change(change, step);
  // What a picture on top gets with its first window or backdrop: space only where a backdrop shows it.
  const settle = (f, { window = false } = {}) => {
    if (f.padding) return;
    if (!window || !chosenPicture()) return void Object.assign(f, DESIGN_DEFAULTS);
    f.radius ||= DESIGN_DEFAULTS.radius;
    f.shadow ||= 40;
  };

  on("#qs-close-right", "click", () => {
    studio.rightDrawer = null;
    syncWingsAndDrawers();
  });

  on("#qs-base-list", "click", (_el, e) => {
    const out = e.target.closest("[data-base-remove]");
    const move = e.target.closest("[data-base-move]");
    const { baseImages } = studio.doc;
    if (out) frame(() => baseImages.splice(Number(out.dataset.baseRemove), 1), "base-remove");
    else if (move) {
      const from = Number(move.dataset.idx);
      frame(() => baseImages.splice(from + Number(move.dataset.baseMove), 0, ...baseImages.splice(from, 1)), "base-move");
    }
  });
  on("[data-stitch-layout]", "click", (b) => frame((f) => (f.stitchLayout = b.dataset.stitchLayout), "stitch-layout"));
  on("#qs-stitch-gap", "input", (el) => frame((f) => (f.stitchGap = Number(el.value)), "stitch-gap"));
  on("#qs-stitch-divider", "click", () => frame((f) => (f.stitchDivider = !f.stitchDivider), "stitch-divider"));

  on("[data-win-style]", "click", (b) =>
    frame((f) => {
      f.windowStyle = b.dataset.winStyle;
      if (f.windowStyle !== "none" && !f.padding) {
        settle(f, { window: true });
        if (f.bgId === "transparent" && !chosenPicture()) f.bgId = "solid-white";
      }
    }, "win-style"),
  );
  on("#qs-win-title", "input", (el) => {
    frame((f) => (f.windowTitle = el.value), "win-title");
  });

  on("[data-bg-mode]", "click", (b) =>
    // A colour of one's own on a bare picture would not be seen without space round it.
    frame((f) => {
      f.customMode = b.dataset.bgMode;
      if (f.customMode !== "preset") settle(f);
    }, "bg-mode"),
  );
  on("[data-bg-id]", "click", (b) =>
    frame((f) => {
      f.customMode = "preset";
      f.bgId = b.dataset.bgId;
      if (f.bgId !== "transparent") settle(f);
      // Without a backdrop there is nothing round a picture on top.
      else if (chosenPicture()) Object.assign(f, { padding: 0, aspectRatio: "auto" });
    }, "bg-preset"),
  );
  for (const [id, key] of [["qs-bg-c1", "customColor"], ["qs-bg-c2", "customColor2"]]) {
    on(`#${id}`, "input", (el) => {
      frame((f) => (f[key] = el.value), key);
    });
  }
  on("#qs-bg-swap", "click", () => {
    frame((f) => ([f.customColor, f.customColor2] = [f.customColor2, f.customColor]), "bg-swap");
  });
  on("#qs-bg-angle", "input", (el) => {
    frame((f) => (f.customAngle = Number(el.value)), "bg-angle");
  });

  on("[data-aspect]", "click", (b) =>
    frame((f) => {
      f.aspectRatio = b.dataset.aspect;
      if (f.aspectRatio !== "auto" && f.bgId === "transparent") {
        f.bgId = "solid-white";
        f.padding ||= DESIGN_DEFAULTS.padding;
        f.radius ||= DESIGN_DEFAULTS.radius;
      }
    }, "aspect"),
  );
  for (const key of ["padding", "radius", "shadow", "border"]) {
    on(`#qs-${key}`, "input", (el) =>
      frame((f) => {
        f[key] = Number(el.value);
        if (key === "padding" && f.padding > 0 && f.bgId === "transparent") {
          f.bgId = "solid-white";
          // First space round a raw capture: corners and shadow join in at
          // the design defaults, so it reads as a designed card at once.
          f.radius ||= DESIGN_DEFAULTS.radius;
          f.shadow ||= DESIGN_DEFAULTS.shadow;
        }
      }, `frame-${key}`),
    );
  }

  wireTargets(box);
  wireAdjust(box);
  wireLooks();

  // Looks: a card, Match, Shuffle, Plain
  const applyLook = (id, opts = {}) => {
    const pick = TEMPLATES.find((t) => t.id === id);
    if (!pick) return false;
    // A two-image layout on one image only floats its labels over nothing.
    if (pick.minImages && (studio.doc.baseImages?.length || 0) < pick.minImages) {
      notify(`${pick.name} needs ${pick.minImages} pictures`, "addImage", "Add another one with Add image, Beside");
      return false;
    }
    if (chosenPicture()) {
      frame((f) => {
        const { aspectRatio, ...style } = pick.frame;
        Object.assign(f, style, pick.ownsFormat && !opts.keepFormat && aspectRatio ? { aspectRatio } : {}, { lookId: pick.id });
        if (!f.windowTitle) f.windowTitle = hostOf(studio.doc.url);
      });
      return true;
    }
    if (!hasWorkspaceContent()) startBlankCanvas(1440, 900, "Template Canvas");
    if (!applyTemplateToDoc(studio.doc, id, opts)) return false;
    studio.zoom = null;
    commit();
    chooseOpeningZoom();
    return true;
  };
  on("[data-template-id]", "click", (b) => {
    const id = b.dataset.templateId;
    if (applyLook(id)) notify(`Applied “${TEMPLATES.find((t) => t.id === id).name}”`, "palette");
  });
  on("#qs-look-shuffle", "click", () => {
    const n = chosenPicture() ? 1 : studio.doc.baseImages?.length || 0;
    const pool = TEMPLATES.filter((t) => t.id !== design().frame.lookId && (!t.minImages || n >= t.minImages));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) applyLook(pick.id, { keepFormat: true });
  });
  on("#qs-look-plain", "click", () => {
    if (!hasWorkspaceContent()) return;
    frame((f) => {
      Object.assign(f, { bgId: "transparent", customMode: "preset", aspectRatio: "auto", padding: 0, radius: 0, shadow: 0, border: 0, windowStyle: "none", lookId: "plain" });
      if (!chosenPicture()) studio.doc.layers = studio.doc.layers.filter((l) => !l.fromTemplate);
    });
  });
  on("#qs-look-match", "click", () => {
    const { copy } = design();
    if (!copy) return notify("Add a picture first", "addImage", "Match builds the backdrop from its colors");
    let colours;
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 48;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(copy, 0, 0, 48, 48);
      colours = backdropFromPixels(ctx.getImageData(0, 0, 48, 48).data);
    } catch {
      return notify("The colors of this picture could not be read", "error");
    }
    frame((f) => {
      Object.assign(f, { customMode: "linear", customColor: colours.c1, customColor2: colours.c2, customAngle: colours.angle, lookId: "match" });
      f.padding ||= DESIGN_DEFAULTS.padding;
      f.radius ||= DESIGN_DEFAULTS.radius;
      f.shadow = Math.max(f.shadow || 0, 40);
    });
    notify("The backdrop has your picture's colors", "palette");
  });
}
