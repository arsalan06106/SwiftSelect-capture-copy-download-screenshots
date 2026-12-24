/**
 * The Adjust half of the drawer on the right: filters, tone, turning. It
 * works on the picture, or on a picture layer when one is chosen.
 */
import { icon, ink } from "../icons/index.js";
import { keyDone } from "../doneKey.js";
import { autoTone, buildFilterString, computeCanvasLayout, DEFAULT_FILTERS, FILTER_PRESETS, findLayer, isDefaultFilters, transformAnnotations } from "./model.js";
import { studio } from "./state.js";
import { notify } from "./base.js";
import { commit } from "./content.js";
import { choose } from "./designPanel.js";
import { syncAllPanels } from "./panels.js";
import { copyOf, firstCopy, paintCopy, pane, setSlide, slide, wordKey } from "./parts.js";
import { renderCanvas } from "./stage.js";

const TONES = [
  { key: "brightness", name: "Brightness", sign: "sun", min: 50, max: 150, home: 100, mid: true },
  { key: "contrast", name: "Contrast", sign: "contrast", min: 50, max: 150, home: 100, mid: true },
  { key: "saturation", name: "Color", sign: "drop", min: 0, max: 200, home: 100, mid: true },
  { key: "grayscale", name: "Gray", sign: "mono", min: 0, max: 100, home: 0, unit: "%" },
];
const TURNS = [
  ["qs-rot-ccw", "rotateCcw", "Left", "Turn left|A quarter turn, marks and all"],
  ["qs-rot-cw", "rotateCw", "Right", "Turn right|A quarter turn, marks and all"],
  ["qs-flip-h", "flipH", "Mirror", "Mirror|Swaps left and right"],
  ["qs-flip-v", "flipV", "Flip", "Flip|Swaps top and bottom"],
];

export const ADJUST_HTML = `
  <div class="sp-body" data-pane="filters" hidden>
    <div class="sp-target" id="qs-filter-target" hidden>
      <canvas class="sp-shot" width="64" height="64"></canvas>
      <span class="sp-two"><small>Only this picture</small><b class="sp-row-name"></b></span>
      <button type="button" class="sp-key" id="qs-target-base">Whole canvas</button>
    </div>
    ${pane("Filters", `<div class="sp-cards is-three" role="group" aria-label="Filters">${FILTER_PRESETS.map(
      (p) => `<button type="button" class="sp-card" data-filter-preset="${p.id}" aria-pressed="false"><span class="sp-pic is-filled"><canvas class="sp-shot" width="184" height="116"></canvas></span><b>${p.name}</b></button>`,
    ).join("")}</div>`, {
      keys: `<button type="button" class="sp-key" id="qs-filter-peek" data-say="Hold to compare|Shows the picture as it was for as long as you press">${icon("compare")}<span>Hold</span></button>`,
    })}
    ${pane("Tone", TONES.map((t) => slide({ ...t, id: `qs-f-${t.key}`, data: ` data-fkey="${t.key}"` })).join(""), {
      keys: `<button type="button" class="sp-mini" id="qs-filter-reset" data-say="Set all back" aria-label="Set all back">${ink("restore")}</button>${wordKey("qs-filter-auto", "sparkle", "Auto", "Auto|Finds the best brightness and contrast for this picture", "violet")}`,
    })}
    ${pane("Turn", `<div class="sp-turns">${TURNS.map(([id, sign, words, say]) => `<button type="button" class="sp-tile" id="${id}" data-say="${say}">${icon(sign)}<b>${words}</b></button>`).join("")}</div>`, { id: "qs-transform-sec" })}
  </div>`;

/** What the filters work on: the chosen picture layer, or the canvas. */
export function getFilterTarget() {
  const sel = studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  const layer = sel?.type === "image" ? sel : null;
  const holder = layer || studio.doc;
  holder.filters ||= { ...DEFAULT_FILTERS };
  return { layer, holder, filters: holder.filters, copy: layer ? copyOf(studio.assets.get(layer.assetId)) : firstCopy() };
}

let painted = null;

export function syncFiltersPane() {
  const box = studio.rightDrawerEl;
  if (!box) return;
  const { layer, filters, copy } = getFilterTarget();
  const target = box.querySelector("#qs-filter-target");
  target.hidden = !layer;
  if (layer) {
    target.querySelector("b").textContent = layer.name || "Picture";
    paintCopy(target.querySelector("canvas"), copy);
  }
  box.querySelector("#qs-transform-sec").hidden = !!layer;

  if (painted?.copy !== copy || painted?.box !== box) {
    painted = { copy, box };
    box.querySelectorAll("[data-filter-preset]").forEach((b) => {
      const preset = FILTER_PRESETS.find((p) => p.id === b.dataset.filterPreset);
      paintCopy(b.querySelector("canvas"), copy, buildFilterString({ ...DEFAULT_FILTERS, ...preset.values }));
    });
  }
  choose(box, "[data-filter-preset]", (b) => b.dataset.filterPreset === (filters.preset || "original"));
  for (const t of TONES) setSlide(box, `qs-f-${t.key}`, filters[t.key] ?? t.home);
  const bare = isDefaultFilters(filters);
  box.querySelector("#qs-filter-reset").disabled = bare;
  box.querySelector("#qs-filter-peek").disabled = bare;
}

export function wireAdjust(box) {
  const by = (id) => box.querySelector(`#${id}`);

  by("qs-target-base").addEventListener("click", () => {
    studio.doc.selectedLayerId = null;
    renderCanvas();
    syncAllPanels();
  });

  box.querySelectorAll("[data-filter-preset]").forEach((b) =>
    b.addEventListener("click", () => {
      const p = FILTER_PRESETS.find((x) => x.id === b.dataset.filterPreset);
      Object.assign(getFilterTarget().filters, DEFAULT_FILTERS, p.values, { preset: p.id });
      commit("filter-preset");
    }),
  );
  box.querySelectorAll("[data-fkey]").forEach((slider) =>
    slider.addEventListener("input", () => {
      const { filters } = getFilterTarget();
      filters[slider.dataset.fkey] = Number(slider.value);
      filters.preset = isDefaultFilters(filters) ? "original" : "custom";
      commit(`filter-${slider.dataset.fkey}`);
    }),
  );
  by("qs-filter-reset").addEventListener("click", () => {
    Object.assign(getFilterTarget().filters, DEFAULT_FILTERS);
    commit("filter-reset");
  });
  by("qs-filter-auto").addEventListener("click", (e) => {
    const { filters, copy } = getFilterTarget();
    const key = e.currentTarget;
    if (!copy) return notify("Add a picture first", "addImage");
    let tone;
    try {
      tone = autoTone(copy.getContext("2d").getImageData(0, 0, copy.width, copy.height).data);
    } catch {
      return notify("This picture could not be read", "error");
    }
    if (!tone) return notify("Nothing to do", "info", "It already goes from full black to full white");
    Object.assign(filters, DEFAULT_FILTERS, tone, { preset: "custom" });
    commit("filter-auto");
    keyDone(key);
  });

  // As it was, for as long as the key is held.
  const peek = by("qs-filter-peek");
  let held = null;
  const show = () => {
    if (held || peek.disabled) return;
    const { holder } = getFilterTarget();
    held = { holder, filters: holder.filters };
    holder.filters = { ...DEFAULT_FILTERS };
    peek.classList.add("is-active");
    studio.tip.hide();
    renderCanvas();
  };
  const back = () => {
    if (!held) return;
    held.holder.filters = held.filters;
    held = null;
    peek.classList.remove("is-active");
    renderCanvas();
  };
  peek.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    try {
      peek.setPointerCapture(e.pointerId);
    } catch {}
    show();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur", "keyup"]) peek.addEventListener(type, back);
  peek.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    show();
  });

  // Turn the picture and carry every mark with it.
  const turn = (op, change, step) => {
    const before = computeCanvasLayout(studio.doc);
    change(studio.doc.transform);
    transformAnnotations(studio.doc, op, before, computeCanvasLayout(studio.doc));
    if (op === "cw" || op === "ccw") studio.zoom = null;
    commit(step);
  };
  // The renderer flips in the image's own axes, after rotating; on a quarter
  // turn those axes are swapped, so flip the other one to keep "Mirror"
  // horizontal on screen.
  const flip = (t, axis) => {
    const swapped = t.rotation % 180 === 90;
    const as = (axis === "H") === swapped ? "flipV" : "flipH";
    t[as] = !t[as];
  };
  by("qs-rot-ccw").addEventListener("click", () => turn("ccw", (t) => (t.rotation = (t.rotation + 270) % 360), "rot"));
  by("qs-rot-cw").addEventListener("click", () => turn("cw", (t) => (t.rotation = (t.rotation + 90) % 360), "rot"));
  by("qs-flip-h").addEventListener("click", () => turn("flipH", (t) => flip(t, "H"), "flip-h"));
  by("qs-flip-v").addEventListener("click", () => turn("flipV", (t) => flip(t, "V"), "flip-v"));
}
