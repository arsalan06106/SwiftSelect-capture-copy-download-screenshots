/**
 * What the Design and Adjust drawers work on: the whole canvas, or one picture
 * of it. Both have the same row of targets at their top; it is there as soon
 * as there is more than the canvas to choose.
 */
import { bead } from "../icons/index.js";
import { jellyIn } from "../jelly.js";
import { findLayer } from "./model.js";
import { frameOfLayer, redress } from "./dress.js";
import { studio } from "./state.js";
import { commit, mutateFramePreservingAnnotations } from "./content.js";
import { syncAllPanels } from "./panels.js";
import { copyOf, firstCopy, paintCopy } from "./parts.js";
import { renderCanvas } from "./stage.js";
import { selectTool } from "./style.js";

export const targetsHtml = (kind) => `<div class="sp-targets" data-targets="${kind}" role="radiogroup" aria-label="What this changes" hidden></div>`;

/** The picture layer that is chosen, if one is. */
export const chosenPicture = () => {
  const sel = studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  return sel?.type === "image" && studio.assets.get(sel.assetId) ? sel : null;
};
const sizeOf = (layer) => {
  const p = studio.assets.get(layer.assetId);
  return { width: p.naturalWidth || p.width, height: p.naturalHeight || p.height };
};

/** One of several pictures of the canvas, chosen for its tone. */
export const chosenBase = () => (studio.doc.baseImages.length > 1 && !chosenPicture() && studio.doc.baseImages.find((i) => i.assetId === studio.basePick)) || null;

/**
 * The design that is edited:
 *   frame     its values
 *   change    (fn(frame), step) → changes them, keeps what lies there in place
 *   layer     the picture layer, or null for the canvas
 *   copy      a small copy of its picture
 */
export function design() {
  const layer = chosenPicture();
  if (!layer) return { layer, frame: studio.doc.frame, copy: firstCopy(), change: (fn, step = "") => mutateFramePreservingAnnotations(() => fn(studio.doc.frame), step) };
  const own = sizeOf(layer);
  return {
    layer,
    frame: frameOfLayer(layer, own),
    copy: copyOf(studio.assets.get(layer.assetId)),
    change: (fn, step = "") => {
      redress(layer, own, (l) => fn(l.frame));
      commit(step && `${step}-${layer.id}`);
    },
  };
}

/** Turn or mirror one picture layer. */
export function turnLayer(layer, change) {
  redress(layer, sizeOf(layer), (l) => change(l.transform));
  commit();
}

export function syncTargets(box, kind) {
  const row = box.querySelector(`[data-targets="${kind}"]`);
  const layers = studio.doc.layers.filter((l) => l.type === "image" && studio.assets.get(l.assetId));
  const bases = kind === "filters" && studio.doc.baseImages.length > 1 ? studio.doc.baseImages : [];
  const list = [
    { id: "", name: "Whole canvas", sign: bead("frame") },
    ...bases.map((i, n) => ({ id: `base:${i.assetId}`, name: i.name || `Picture ${n + 1}`, copy: copyOf(studio.assets.get(i.assetId)) })),
    ...layers.map((l) => ({ id: l.id, name: l.name || "Picture", copy: copyOf(studio.assets.get(l.assetId)) })),
  ];
  const now = chosenPicture()?.id || (kind === "filters" && chosenBase() ? `base:${chosenBase().assetId}` : "");
  const came = row.hidden && list.length > 1;
  row.hidden = list.length < 2;
  if (row.hidden) return void row.replaceChildren();
  const key = JSON.stringify(list.map((t) => [t.id, t.name]));
  if (row.dataset.key !== key) {
    row.dataset.key = key;
    row.replaceChildren(
      ...list.map((t) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "sp-goal";
        b.dataset.goal = t.id;
        b.setAttribute("role", "radio");
        b.innerHTML = `${t.copy ? '<canvas class="sp-shot" width="60" height="60"></canvas>' : t.sign || bead("gallery")}<span></span>`;
        b.lastElementChild.textContent = t.name;
        if (t.copy) paintCopy(b.querySelector("canvas"), t.copy);
        return b;
      }),
    );
  }
  for (const b of row.children) {
    const on = b.dataset.goal === now;
    if (on && b.getAttribute("aria-checked") !== "true") row.scrollTo({ left: b.offsetLeft - row.clientWidth / 2 + b.offsetWidth / 2, behavior: came ? "auto" : "smooth" });
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  if (came) jellyIn(row, { from: "0.94 0.6", shift: "0 -6px" });
}

export function wireTargets(box) {
  box.addEventListener("click", (e) => {
    const goal = e.target.closest?.(".sp-goal")?.dataset.goal;
    if (goal === undefined) return;
    const base = goal.startsWith("base:");
    studio.basePick = base ? goal.slice(5) : null;
    studio.doc.selectedLayerId = base || !goal ? null : goal;
    if (studio.doc.selectedLayerId) selectTool("select");
    renderCanvas();
    syncAllPanels();
  });
  box.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const goals = by && e.target.matches?.(".sp-goal") ? [...e.target.parentElement.children] : null;
    if (!goals) return;
    e.preventDefault();
    e.stopPropagation();
    const next = goals.at((goals.indexOf(e.target) + by) % goals.length);
    next.click();
    next.focus();
  });
}
