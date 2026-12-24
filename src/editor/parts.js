/**
 * What the Studio's drawers are put together from: a head, panes with a title
 * and keys, rows with a slider, and small live copies of the picture.
 * Looks: design/studio.css.
 */
import { bead, icon, ink } from "../icons/index.js";
import { rangeFill } from "../shared.js";
import { studio } from "./state.js";

export const drawerHead = (sign, title, closeId, closeName) => `
  <header class="sp-top">
    <span class="sp-top-sign">${bead(sign)}</span>
    <b class="sp-title">${title}</b>
    <span class="sp-count" hidden></span>
    <button type="button" class="sp-close" id="${closeId}" aria-label="${closeName}">${ink("close")}</button>
  </header>`;

export const pane = (title, body, { id = "", cls = "", keys = "" } = {}) => `
  <section class="sp-pane${cls ? ` ${cls}` : ""}"${id ? ` id="${id}"` : ""}>
    ${title || keys ? `<header class="sp-head"><b class="sp-name">${title}</b><span class="sp-keys">${keys}</span></header>` : ""}
    ${body}
  </section>`;

/** A small key with words. `hue` makes it of coloured glass. `say` is its tooltip: "Title|What it does". */
export const wordKey = (id, sign, words, say, hue = "") =>
  `<button type="button" class="sp-key${hue ? " is-hued" : ""}" id="${id}"${hue ? ` data-hue="${hue}"` : ""} data-say="${say}">${hue ? ink(sign) : icon(sign)}<span>${words}</span></button>`;

/** A row of keys with only a sign on them: [value, sign, "Title|What it does"]. */
export const signKeys = (attr, name, list) =>
  `<div class="sp-well" role="group" aria-label="${name}">${list.map(([value, sign, say]) => `<button type="button" ${attr}="${value}" data-say="${say}" aria-label="${say.split("|")[0]}">${ink(sign)}</button>`).join("")}</div>`;

export const line = (name, body) => `<div class="sp-line"><span class="sp-word">${name}</span>${body}</div>`;

/**
 * Name, slider, value. `home` is where a double-click takes it back to;
 * `mid` says it goes both ways from there and shows the difference.
 */
export const slide = ({ id, name, sign, min, max, step = 1, home, unit = "", mid = false, data = "" }) => `
  <div class="sp-slide" data-home="${home}" data-unit="${unit}"${mid ? " data-mid" : ""}>
    <span class="sp-word">${icon(sign)}${name}</span>
    <input type="range" class="qs-range" id="${id}" aria-label="${name}" min="${min}" max="${max}" step="${step}" value="${home}"${mid ? ` data-from="${home}"` : ""}${data} />
    <button type="button" class="sp-val" tabindex="-1" data-say="${name}|Click to set it back">${home}</button>
  </div>`;

export function setSlide(box, id, value) {
  const input = box?.querySelector(`#${id}`);
  if (!input) return;
  const row = input.parentElement;
  const home = Number(row.dataset.home);
  const v = Number(Number(value ?? home).toFixed(1));
  const off = Number((v - home).toFixed(1));
  const words = "mid" in row.dataset ? `${off > 0 ? "+" : off < 0 ? "−" : ""}${Math.abs(off)}` : `${v}${row.dataset.unit}`;
  input.value = String(v);
  input.setAttribute("aria-valuetext", words);
  row.querySelector(".sp-val").textContent = words;
  row.classList.toggle("is-home", v === home);
  rangeFill(input);
}

/** Tooltips of a drawer, and the way back of its sliders. */
export function wireDrawer(box) {
  studio.tip.within(box, studio.root);
  const back = (row) => {
    const input = row?.querySelector("input");
    if (!input || Number(input.value) === Number(row.dataset.home)) return;
    input.value = row.dataset.home;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  box.addEventListener("click", (e) => e.target.closest?.(".sp-val") && back(e.target.closest(".sp-slide")));
  box.addEventListener("dblclick", (e) => !e.target.closest?.(".sp-val") && back(e.target.closest?.(".sp-slide")));
}

// ─── Small copies of the picture ─────────────────────────────────────────

const copies = new WeakMap(); // picture -> a small canvas of it
const WIDE = 260;

/** The top of a picture, small. Every card draws from it, not from the picture itself. */
export function copyOf(picture) {
  if (!picture) return null;
  let c = copies.get(picture);
  if (c) return c;
  const w = picture.naturalWidth || picture.width;
  const h = picture.naturalHeight || picture.height;
  if (!w || !h) return null;
  const part = Math.min(h, w * 1.4);
  c = document.createElement("canvas");
  c.width = Math.min(WIDE, w);
  c.height = Math.max(1, Math.round((c.width * part) / w));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(picture, 0, 0, w, part, 0, 0, c.width, c.height);
  copies.set(picture, c);
  return c;
}

/** Fill a small canvas with it, from its top, through a filter. */
export function paintCopy(canvas, copy, filter = "none") {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  canvas.classList.toggle("is-empty", !copy);
  if (!copy) return;
  const k = Math.max(w / copy.width, h / copy.height);
  ctx.filter = filter;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(copy, 0, 0, w / k, h / k, 0, 0, w, h);
}

/** The first picture on the canvas, small. */
export const firstCopy = () => copyOf(studio.assets.get(studio.doc.baseImages?.[0]?.assetId));
