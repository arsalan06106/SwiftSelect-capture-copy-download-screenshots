/**
 * The Layers drawer: every mark, the topmost first, and what can be done with
 * the chosen one.
 */
import { bead, hueOf, ink } from "../icons/index.js";
import { jellyIn, reducedMotion, SPRING } from "../jelly.js";
import { alignLayer, clamp, duplicateLayer, findLayer, getLayerBounds, removeLayer, reorderLayer, toggleLayerLock, toggleLayerVisibility } from "./model.js";
import { arrowPoints, lengthOf } from "./marks.js";
import { studio } from "./state.js";
import { layerIcon } from "./catalog.js";
import { hasWorkspaceContent } from "./base.js";
import { commit } from "./content.js";
import { syncAllPanels, syncWingsAndDrawers, toggleRightDrawer } from "./panels.js";
import { edgesOf, setEdge } from "./dress.js";
import { LIFTS } from "./renderer.js";
import { copyOf, drawerHead, firstCopy, line, paintCopy, pane, setSlide, signKeys, slide, wireDrawer, wordKey } from "./parts.js";
import { renderCanvas } from "./stage.js";
import { adoptSelectedStyle, selectTool } from "./style.js";

const ORDER = [
  ["front", "toFront", "To the front"],
  ["up", "moveUp", "One forward"],
  ["down", "moveDown", "One back"],
  ["back", "toBack", "To the back"],
];
const PLACES = [
  ["left", "alignL", "To the left side"],
  ["center", "alignC", "Center, side to side"],
  ["right", "alignR", "To the right side"],
  ["top", "alignT", "To the top"],
  ["middle", "alignM", "Middle, top to bottom"],
  ["bottom", "alignB", "To the bottom"],
];

const px = (v) => Math.round(v).toLocaleString();

/** The small line under a mark's name: what it says, or how large it is. */
function about(l) {
  if (l.type === "text" || l.type === "callout") return `“${String(l.text || "").replace(/\s+/g, " ").trim().slice(0, 60)}”`;
  if (l.type === "counter") return `Number ${l.number ?? 1}`;
  if (l.type === "arrow" || l.type === "measure") return `${px(lengthOf(arrowPoints(l)))} px long`;
  const box = getLayerBounds(l);
  return box ? `${px(box.width)} × ${px(box.height)}` : "";
}

const COLOURLESS = new Set(["image", "blur", "spotlight"]);

function rowOf(l) {
  const sign = layerIcon(l.type);
  const chosen = l.id === studio.doc.selectedLayerId;
  const row = document.createElement("div");
  row.className = `sp-row${chosen ? " is-chosen" : ""}${l.visible ? "" : " is-unseen"}${l.locked ? " is-locked" : ""}`;
  row.dataset.layerId = l.id;
  row.dataset.hue = hueOf(sign);
  row.draggable = true;
  row.tabIndex = 0;
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", String(chosen));
  const copy = l.type === "image" ? copyOf(studio.assets.get(l.assetId)) : null;
  row.innerHTML = `
    <span class="sp-grip" aria-hidden="true">${ink("grip")}</span>
    <span class="sp-lead">${copy ? '<canvas class="sp-shot" width="76" height="76"></canvas>' : bead(sign)}</span>
    <span class="sp-two"><span class="sp-row-name" data-say="Double-click to rename"></span><small></small></span>
    <span class="sp-row-keys">
      <button type="button" class="sp-mini is-more" data-act="del" data-say="Delete" aria-label="Delete">${ink("trash")}</button>
      <button type="button" class="sp-mini${l.locked ? " is-on" : " is-more"}" data-act="lock" aria-pressed="${l.locked}" data-say="${l.locked ? "Unlock" : "Lock|It stays where it is"}" aria-label="${l.locked ? "Unlock" : "Lock"}">${ink(l.locked ? "lock" : "unlock")}</button>
      <button type="button" class="sp-mini${l.visible ? "" : " is-on"}" data-act="vis" aria-pressed="${!l.visible}" data-say="${l.visible ? "Hide" : "Show"}" aria-label="${l.visible ? "Hide" : "Show"}">${ink(l.visible ? "visible" : "eyeOff")}</button>
    </span>`;
  if (copy) paintCopy(row.querySelector("canvas"), copy);
  if (l.color && !COLOURLESS.has(l.type)) {
    const dot = document.createElement("i");
    dot.className = "sp-dot";
    dot.style.background = l.color;
    row.querySelector(".sp-lead").append(dot);
  }
  row.querySelector(".sp-row-name").textContent = l.name || l.type;
  row.querySelector("small").textContent = about(l);
  return row;
}

function baseRow() {
  const { baseImages, blankSize } = studio.doc;
  const row = document.createElement("div");
  row.className = "sp-row is-base";
  const copy = firstCopy();
  const size = baseImages.length === 1 ? baseImages[0] : baseImages.length ? null : blankSize;
  row.innerHTML = `
    <span class="sp-grip"></span>
    <span class="sp-lead">${copy ? '<canvas class="sp-shot" width="76" height="76"></canvas>' : bead("frame")}</span>
    <span class="sp-two"><span class="sp-row-name">${baseImages.length > 1 ? "Screenshots" : baseImages.length ? "Screenshot" : blankSize ? "Blank canvas" : "Nothing yet"}</span><small>${
      baseImages.length > 1 ? `${baseImages.length} pictures` : size ? `${px(size.width)} × ${px(size.height)}` : ""
    }</small></span>
    <span class="sp-row-keys"><span class="sp-mini is-still" data-say="The background|It always lies at the bottom">${ink("lock")}</span></span>`;
  if (copy) paintCopy(row.querySelector("canvas"), copy);
  return row;
}

const EMPTY = `
  <div class="sp-none">
    <span class="sp-none-signs">${bead("brush")}${bead("line")}${bead("type")}</span>
    <b></b><span></span>
  </div>`;

export function syncLayersPane() {
  const box = studio.leftDrawerEl;
  if (!box) return;
  const { layers } = studio.doc;
  const count = box.querySelector(".sp-count");
  count.textContent = String(layers.length);
  count.hidden = !layers.length;

  const list = box.querySelector("#qs-layer-list");
  const shown = studio.leftDrawer === "layers";
  const before = new Map([...list.querySelectorAll("[data-layer-id]")].map((r) => [r.dataset.layerId, r.offsetTop]));
  const held = list.contains(document.activeElement) ? document.activeElement.closest("[data-layer-id]")?.dataset.layerId : "";
  const rows = [];
  if (!layers.length) {
    const none = document.createElement("div");
    none.innerHTML = EMPTY;
    const el = none.firstElementChild;
    const open = hasWorkspaceContent();
    el.querySelector("b").textContent = open ? "No marks yet" : "Nothing open yet";
    el.lastElementChild.textContent = open ? "Draw with the tools above, or add a picture on top." : "Open a picture or start with a blank canvas.";
    rows.push(el);
  }
  for (let i = layers.length - 1; i >= 0; i--) rows.push(rowOf(layers[i]));
  list.replaceChildren(...rows, baseRow());
  if (held) list.querySelector(`[data-layer-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });

  // Rows that changed places glide there; a new one swells in.
  if (shown && !reducedMotion()) {
    for (const row of list.querySelectorAll("[data-layer-id]")) {
      const from = before.get(row.dataset.layerId);
      if (from === undefined) {
        if (before.size || layers.length === 1) jellyIn(row, { from: "0.9 0.6", shift: "0 -8px" });
      } else if (Math.abs(from - row.offsetTop) > 1) {
        row.animate([{ translate: `0 ${from - row.offsetTop}px` }, { translate: "0 0" }], { duration: 520, easing: SPRING });
      }
    }
  }

  const props = box.querySelector("#qs-layer-props");
  const sel = studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  props.hidden = !sel;
  if (!sel) return;
  props.querySelector(".sp-name").textContent = sel.name || "Chosen mark";
  setSlide(props, "qs-lp-opacity", (sel.opacity ?? 1) * 100);
  const picture = sel.type === "image";
  props.querySelector("#qs-lp-image-only").hidden = !picture;
  if (picture) {
    setSlide(props, "qs-lp-rot", sel.rotation || 0);
    setSlide(props, "qs-lp-radius", edgesOf(sel).radius);
  }
  // Any drawn mark can stand off the picture; Blur, Spotlight and the like cannot.
  props.querySelector("#qs-lp-shadow").closest(".sp-slide").hidden = !picture && !LIFTS.has(sel.type);
  setSlide(props, "qs-lp-shadow", picture ? edgesOf(sel).shadow : sel.lift || 0);
  props.querySelector("#qs-lp-more").hidden = !picture;
  const at = layers.indexOf(sel);
  const last = layers.length - 1;
  props.querySelectorAll("[data-order]").forEach((b) => (b.disabled = b.dataset.order === "front" || b.dataset.order === "up" ? at === last : at === 0));
  props.querySelectorAll("[data-align], [data-do=del]").forEach((b) => (b.disabled = !!sel.locked));
}

export function buildLayersDrawer() {
  const box = document.createElement("aside");
  studio.leftDrawerEl = box;
  box.className = "qs-wing-drawer qs-wing-drawer-left";
  box.id = "qs-left-drawer";
  box.setAttribute("aria-label", "Layers");
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `
    ${drawerHead("layers", "Layers", "qs-close-left", "Close layers")}
    <div class="sp-body">
      ${pane(
        "Chosen",
        `${slide({ id: "qs-lp-opacity", name: "Opacity", sign: "contrast", min: 5, max: 100, home: 100, unit: "%" })}
         <div class="sp-rows" id="qs-lp-image-only" hidden>
           ${slide({ id: "qs-lp-rot", name: "Turn", sign: "rotateCw", min: -180, max: 180, home: 0, unit: "°", mid: true })}
           ${slide({ id: "qs-lp-radius", name: "Corners", sign: "corner", min: 0, max: 80, home: 12 })}
         </div>
         ${slide({ id: "qs-lp-shadow", name: "Shadow", sign: "shade", min: 0, max: 100, home: 0 })}
         <div class="sp-line" id="qs-lp-more" hidden>${wordKey("qs-lp-design", "palette", "Design", "Design|A look, a window or a backdrop for this picture alone")}${wordKey("qs-lp-adjust", "sliders", "Adjust", "Adjust|Filters, tone and turning for this picture alone")}</div>
         ${line("Order", signKeys("data-order", "Order", ORDER))}
         ${line("Place", signKeys("data-align", "Place", PLACES))}`,
        {
          id: "qs-layer-props",
          keys: `<button type="button" class="sp-mini" data-do="dup" data-say="Duplicate" aria-label="Duplicate">${ink("duplicate")}</button>
                 <button type="button" class="sp-mini is-danger" data-do="del" data-say="Delete||Del" aria-label="Delete">${ink("trash")}</button>`,
        },
      )}
      <section class="sp-pane is-list"><div class="sp-list" id="qs-layer-list" role="listbox" aria-label="Layers, the topmost first"></div></section>
    </div>`;
  box.querySelector("#qs-layer-props").hidden = true;
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  studio.root.appendChild(box);
  wireDrawer(box);

  box.querySelector("#qs-close-left").addEventListener("click", () => {
    studio.leftDrawer = null;
    syncWingsAndDrawers();
  });

  const list = box.querySelector("#qs-layer-list");
  const chosen = () => findLayer(studio.doc, studio.doc.selectedLayerId);
  const choose = (id) => {
    studio.doc.selectedLayerId = id;
    const l = findLayer(studio.doc, id);
    if (l) adoptSelectedStyle(l);
    selectTool("select");
    renderCanvas();
    syncAllPanels();
  };

  // Rename in place: double-click a name, Enter keeps it, Escape cancels.
  list.addEventListener("dblclick", (e) => {
    const name = e.target.closest("[data-layer-id] .sp-row-name");
    if (!name) return;
    const row = name.closest("[data-layer-id]");
    const layer = findLayer(studio.doc, row.dataset.layerId);
    if (!layer) return;
    studio.tip.hide();
    const before = layer.name || "";
    row.draggable = false; // or the pointer drags the row instead of choosing letters
    name.contentEditable = "plaintext-only";
    name.focus();
    getSelection()?.selectAllChildren(name);
    const finish = (keep) => {
      name.contentEditable = "false";
      row.draggable = true;
      const next = name.textContent.trim();
      if (keep && next && next !== before) {
        layer.name = next.slice(0, 60);
        commit("layer-name");
      } else {
        name.textContent = before;
      }
    };
    name.addEventListener("keydown", function onKey(ev) {
      ev.stopPropagation();
      if (ev.key !== "Enter" && ev.key !== "Escape") return;
      ev.preventDefault();
      name.removeEventListener("keydown", onKey);
      finish(ev.key === "Enter");
      name.blur();
    });
    name.addEventListener("blur", () => name.isContentEditable && finish(true), { once: true });
  });

  // Drag a row to restack. The list shows the top layer first, so the new
  // order is the rows read bottom-up.
  let dragging = null;
  const clearMarks = () => list.querySelectorAll(".is-dragging, .is-drop-before, .is-drop-after").forEach((x) => x.classList.remove("is-dragging", "is-drop-before", "is-drop-after"));
  const endDrag = () => {
    dragging = null;
    clearMarks();
  };
  list.addEventListener("dragstart", (e) => {
    const row = e.target.closest?.("[data-layer-id]");
    if (!row || findLayer(studio.doc, row.dataset.layerId)?.locked) return e.preventDefault();
    studio.tip.hide();
    dragging = row.dataset.layerId;
    row.classList.add("is-dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragging);
  });
  list.addEventListener("dragover", (e) => {
    if (!dragging) return;
    const row = e.target.closest("[data-layer-id]");
    if (!row || row.dataset.layerId === dragging) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    list.querySelectorAll(".is-drop-before, .is-drop-after").forEach((x) => x.classList.remove("is-drop-before", "is-drop-after"));
    row.classList.add(after ? "is-drop-after" : "is-drop-before");
  });
  list.addEventListener("drop", (e) => {
    const target = list.querySelector(".is-drop-before, .is-drop-after");
    if (!dragging || !target) return endDrag();
    e.preventDefault();
    const order = [...list.querySelectorAll("[data-layer-id]")].map((r) => r.dataset.layerId).filter((id) => id !== dragging);
    order.splice(order.indexOf(target.dataset.layerId) + (target.classList.contains("is-drop-after") ? 1 : 0), 0, dragging);
    const byId = new Map(studio.doc.layers.map((l) => [l.id, l]));
    studio.doc.layers = order.reverse().map((id) => byId.get(id)).filter(Boolean);
    endDrag();
    commit("layer-reorder");
  });
  list.addEventListener("dragend", endDrag);

  list.addEventListener("click", (e) => {
    const row = e.target.closest("[data-layer-id]");
    if (!row || e.target.isContentEditable) return;
    const id = row.dataset.layerId;
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act) studio.tip.hide();
    if (act === "lock") toggleLayerLock(studio.doc, id) && commit("layer-lock");
    else if (act === "vis") toggleLayerVisibility(studio.doc, id) && commit("layer-vis");
    else if (act === "del") removeLayer(studio.doc, id) && commit("layer-del");
    else if (id !== studio.doc.selectedLayerId) choose(id);
  });
  list.addEventListener("keydown", (e) => {
    const row = e.target;
    if (!row.matches?.("[data-layer-id]")) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      choose(row.dataset.layerId);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const next = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
      if (e.altKey) reorderLayer(studio.doc, row.dataset.layerId, e.key === "ArrowDown" ? "down" : "up") && commit("layer-reorder");
      else if (next?.dataset.layerId) next.focus();
    }
  });

  const props = box.querySelector("#qs-layer-props");
  box.querySelector("#qs-lp-design").addEventListener("click", () => toggleRightDrawer("frame"));
  box.querySelector("#qs-lp-adjust").addEventListener("click", () => toggleRightDrawer("filters"));
  props.addEventListener("click", (e) => {
    const key = e.target.closest("[data-order], [data-align], [data-do]");
    const sel = key && chosen();
    if (!sel) return;
    studio.tip.hide();
    const { order, align, do: act } = key.dataset;
    if (order) reorderLayer(studio.doc, sel.id, order) && commit("layer-reorder");
    else if (align) alignLayer(studio.doc, sel.id, align) && commit("layer-align");
    else if (act === "dup") duplicateLayer(studio.doc, sel.id) && commit();
    else if (act === "del") removeLayer(studio.doc, sel.id) && commit("layer-del");
  });
  for (const [id, put, step] of [
    ["qs-lp-opacity", (l, v) => (l.opacity = clamp(v / 100, 0.05, 1)), "layer-opacity"],
    ["qs-lp-rot", (l, v) => (l.rotation = v), "layer-rot"],
    ["qs-lp-radius", (l, v) => setEdge(l, "radius", v), "layer-radius"],
    ["qs-lp-shadow", (l, v) => (l.type === "image" ? setEdge(l, "shadow", v) : (l.lift = v)), "layer-shadow"],
  ]) {
    box.querySelector(`#${id}`).addEventListener("input", (e) => {
      const sel = chosen();
      if (!sel) return;
      put(sel, Number(e.target.value));
      commit(step);
    });
  }
}
