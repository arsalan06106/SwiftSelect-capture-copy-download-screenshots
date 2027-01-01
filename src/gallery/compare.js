/**
 * Two captures over each other with a line to drag between them, or next to
 * each other, and what changed marked on both.
 */
import { bead, toast, mountPill, confirmButton, formatDateTime } from "../pageKit.js";
import { canvasToBlob } from "../shared.js";
import { changedAreas } from "./changes.js";

/** Pixels each picture is looked at with; larger ones are made smaller. */
const LOOK_AT = 12e6;

let root = null;
let shown = null; // { a, b, urls, areas, at, current }
let syncPill = () => {};
let previous = null;

export const isCompareOpen = () => !!root?.classList.contains("is-open");

function build() {
  root = document.createElement("div");
  root.className = "lightbox compare";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Compare two captures");
  root.innerHTML = `
    <div class="lightbox-bar glass glass-dense">
      <div class="lightbox-title"><b>Compare</b><a class="compare-says" role="status"></a></div>
      <div class="seg" role="radiogroup" aria-label="How to compare">
        <button type="button" role="radio" data-way="slide" aria-checked="true">Slider</button>
        <button type="button" role="radio" data-way="side" aria-checked="false">Side by side</button>
      </div>
      <button type="button" class="btn" data-do="marks" aria-pressed="true">${bead("focus")}Changes</button>
      <button type="button" class="btn btn-icon" data-do="next" aria-label="Next change" data-tip="Next change · N" data-tip-pos="bottom">${bead("moveDown")}</button>
      <button type="button" class="btn" data-do="copy" data-tip="Both pictures as one" data-tip-pos="bottom">${bead("copy")}Copy</button>
      <button type="button" class="btn btn-icon" data-do="close" aria-label="Close" data-tip="Close · Esc" data-tip-pos="bottom">${bead("close")}</button>
    </div>
    <div class="lightbox-stage compare-stage">
      <div class="compare-picture">
        ${["Before", "After"].map((name) => `<figure class="compare-side"><figcaption class="compare-label"><b>${name}</b><span></span></figcaption><div class="compare-shot"><img alt="${name}" draggable="false" /><div class="compare-marks" aria-hidden="true"></div></div></figure>`).join("")}
        <div class="compare-line"><button type="button" class="compare-knob" role="slider" aria-label="Before and after" aria-valuemin="0" aria-valuemax="100">${bead("compare")}</button></div>
      </div>
    </div>`;
  document.body.append(root);
  syncPill = mountPill(root.querySelector(".seg"), '[aria-checked="true"]');

  root.querySelector(".seg").addEventListener("click", (e) => {
    const way = e.target.closest("[data-way]")?.dataset.way;
    if (way) setWay(way);
  });
  root.querySelector(".lightbox-bar").addEventListener("click", (e) => {
    const act = e.target.closest("[data-do]")?.dataset.do;
    if (act === "close") closeCompare();
    else if (act === "marks") setMarks(root.classList.contains("hide-marks"));
    else if (act === "next") nextChange();
    else if (act === "copy") copyBoth();
  });

  const picture = root.querySelector(".compare-picture");
  const follow = (e) => {
    const r = picture.getBoundingClientRect();
    setAt(((e.clientX - r.left) / r.width) * 100);
  };
  picture.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || root.dataset.way !== "slide") return;
    e.preventDefault();
    picture.setPointerCapture(e.pointerId);
    root.querySelector(".compare-knob").focus({ preventScroll: true });
    follow(e);
  });
  picture.addEventListener("pointermove", (e) => picture.hasPointerCapture(e.pointerId) && follow(e));

  document.addEventListener(
    "keydown",
    (e) => {
      if (!isCompareOpen()) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === "Escape") closeCompare();
      else if (step && root.dataset.way === "slide" && !e.target.closest?.(".seg")) setAt(shown.at + step * (e.shiftKey ? 10 : 2));
      else if (step && e.target.closest?.(".seg")) setWay(root.dataset.way === "slide" ? "side" : "slide");
      else if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey) nextChange();
      else if (e.key === "Tab") {
        // Stay inside.
        const keys = [...root.querySelectorAll("button")].filter((b) => !b.disabled && b.offsetParent);
        const i = keys.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1);
        keys[(i + keys.length) % keys.length].focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
}

function setAt(percent) {
  shown.at = Math.max(0, Math.min(100, percent));
  root.style.setProperty("--at", `${shown.at}%`);
  root.querySelector(".compare-knob").setAttribute("aria-valuenow", String(Math.round(shown.at)));
}

function setWay(way) {
  root.dataset.way = way;
  root.querySelectorAll("[data-way]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.way === way)));
  syncPill();
}

function setMarks(on) {
  root.classList.toggle("hide-marks", !on);
  root.querySelector('[data-do="marks"]').setAttribute("aria-pressed", String(on));
}

function nextChange() {
  const { areas } = shown;
  if (!areas?.b.length && !areas?.a.length) return;
  // Walk down the picture: every change, whichever side it is on.
  const stops = [...areas.b.map((r) => ["b", r]), ...(areas.gone ? [["a", areas.gone]] : [])].sort((p, q) => p[1].y - q[1].y || p[1].x - q[1].x);
  shown.current = (shown.current + 1) % stops.length;
  const [side, area] = stops[shown.current];
  setMarks(true);
  if (root.dataset.way === "slide") setAt(side === "b" ? 0 : 100);
  const marks = root.querySelectorAll(".compare-marks")[side === "a" ? 0 : 1];
  root.querySelectorAll(".compare-marks .is-now").forEach((el) => el.classList.remove("is-now"));
  const el = marks.children[areas[side].indexOf(area)];
  el.classList.add("is-now");
  el.scrollIntoView({ block: area.height > area.width * 2 ? "start" : "center" });
}

async function copyBoth() {
  const { a, b, areas, sizes } = shown;
  const gap = 24;
  try {
    const canvas = document.createElement("canvas");
    // Two long pages side by side can be more than a canvas holds.
    const k = Math.min(1, Math.sqrt(60e6 / ((sizes.width * 2 + gap) * Math.max(...sizes.heights))), 16000 / Math.max(...sizes.heights));
    canvas.width = Math.round((sizes.width * 2 + gap) * k);
    canvas.height = Math.round(Math.max(...sizes.heights) * k);
    const ctx = canvas.getContext("2d");
    ctx.scale(k, k);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, sizes.width * 2 + gap, Math.max(...sizes.heights));
    for (const [i, r] of [a, b].entries()) {
      const bitmap = await createImageBitmap(r.blob);
      const x = i * (sizes.width + gap);
      ctx.drawImage(bitmap, x, 0, sizes.width, sizes.heights[i]);
      bitmap.close();
      if (root.classList.contains("hide-marks")) continue;
      ctx.strokeStyle = "#e8590c";
      ctx.lineWidth = Math.max(2, sizes.width / 500);
      for (const m of (i ? areas?.b : areas?.a) || []) ctx.strokeRect(x + m.x * sizes.by, m.y * sizes.by, m.width * sizes.by, m.height * sizes.by);
    }
    const blob = await canvasToBlob(canvas, "image/png");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    toast("Copied both as one picture");
    confirmButton(root.querySelector('[data-do="copy"]'), "Copied");
  } catch (err) {
    console.warn("SwiftSelect: the comparison could not be copied", err);
    toast("Clipboard refused the picture", { error: true });
  }
}

/** Both pictures as pixels of one width, small enough to look through. */
async function pixels(a, b) {
  const bitmaps = await Promise.all([createImageBitmap(a.blob), createImageBitmap(b.blob)]);
  const width = Math.min(...bitmaps.map((m) => m.width));
  const heights = bitmaps.map((m) => Math.max(1, Math.round((m.height * width) / m.width)));
  const k = Math.min(1, Math.sqrt(LOOK_AT / (width * Math.max(...heights))));
  const w = Math.max(1, Math.round(width * k));
  const sides = bitmaps.map((bitmap, i) => {
    const h = Math.max(1, Math.round(heights[i] * k));
    const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    return { data: ctx.getImageData(0, 0, w, h).data, height: h };
  });
  return { sides, w, sizes: { width, heights, by: width / w } };
}

function drawMarks({ areas, sizes }) {
  root.querySelectorAll(".compare-marks").forEach((layer, i) => {
    layer.replaceChildren(
      ...(i ? areas.b : areas.a).map((m) => {
        const el = document.createElement("i");
        const pct = (v, of) => `${((v * sizes.by) / of) * 100}%`;
        el.style.cssText = `left:${pct(m.x, sizes.width)};top:${pct(m.y, sizes.heights[i])};width:${pct(m.width, sizes.width)};height:${pct(m.height, sizes.heights[i])}`;
        return el;
      }),
    );
  });
}

/** Compare two captures; the older one is "before". */
export async function openCompare(one, two, nameOf) {
  if (!root) build();
  const [a, b] = one.createdAt <= two.createdAt ? [one, two] : [two, one];
  previous = document.activeElement;
  const mine = (shown = { a, b, urls: [a, b].map((r) => URL.createObjectURL(r.blob)), areas: null, at: 50, current: -1 });
  const says = root.querySelector(".compare-says");
  says.textContent = "Looking for changes…";
  root.querySelectorAll(".compare-side").forEach((side, i) => {
    const r = [a, b][i];
    side.querySelector("img").src = mine.urls[i];
    side.querySelector(".compare-marks").replaceChildren();
    side.querySelector("figcaption span").textContent = formatDateTime(r.createdAt);
    side.querySelector("figcaption").dataset.tip = nameOf(r);
  });
  root.querySelectorAll("[data-do=next], [data-do=marks], [data-do=copy]").forEach((el) => (el.disabled = true));
  setMarks(true);
  setAt(50);
  const width = Math.min(a.width || 1200, b.width || 1200);
  const tall = Math.max(...[a, b].map((r) => ((r.height || 800) / (r.width || 1200)) * width));
  root.style.setProperty("--w", width);
  root.style.setProperty("--h", tall);
  // A long page is looked at as wide as it is; anything else fits.
  root.classList.toggle("is-fit", tall < width * 1.6);
  root.querySelector(".compare-stage").scrollTop = 0;
  root.classList.add("is-open");
  setWay(root.dataset.way || "slide");
  root.querySelector(".compare-knob").focus({ preventScroll: true });

  try {
    await new Promise((r) => setTimeout(r, 60)); // let it open first
    const { sides, w, sizes } = await pixels(a, b);
    if (shown !== mine) return;
    mine.sizes = sizes;
    mine.areas = changedAreas(...sides, w);
    const n = mine.areas.count;
    drawMarks(mine);
    says.textContent = !n
      ? "No difference"
      : mine.areas.share > 0.7
        ? "Almost everything is different"
        : `${n} change${n === 1 ? "" : "s"}, marked on the picture`;
    root.querySelector('[data-do="marks"]').disabled = root.querySelector('[data-do="next"]').disabled = !n;
    root.querySelector('[data-do="copy"]').disabled = false;
  } catch (err) {
    console.warn("SwiftSelect: the captures could not be compared", err);
    says.textContent = "These are too large to look for changes";
  }
}

export function closeCompare() {
  if (!isCompareOpen()) return;
  root.classList.remove("is-open");
  const { urls } = shown;
  shown = null;
  setTimeout(() => {
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (!shown) root.querySelectorAll("img").forEach((img) => img.removeAttribute("src"));
  }, 320);
  previous?.focus?.({ preventScroll: true });
}
