/**
 * The magnifier: the pixels round the pointer, enlarged in a small glass
 * lens, with the exact position and the colour. It reads the picture that
 * was taken when the toolbar opened, so it costs the page nothing; once the
 * page has moved there is no such picture and the lens stays away.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { snapshotScale } from "./capture/snapshot.js";

const ZOOM = 8; // CSS pixels per picture pixel
const COLS = 17;
const ROWS = 11;
const GAP = 22;
const FOOT = 26;

let el = null;
let canvas = null;
let text = null;
let swatch = null;
let frame = 0;
let aim = null; // { x, y, from }
const pixel = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }) : null;

/** Only for those who turned it on: most areas do not need a single pixel. */
export const lensWanted = (choice = getOutputSettingsSync().magnifier) => choice === "on";

/** The colour of one pixel of a picture, "#RRGGBB". */
export function colourAt(image, x, y) {
  pixel.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
  const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export function openLens(overlay) {
  el = document.createElement("div");
  el.className = "qs-hud qs-lens";
  el.style.display = "none";
  el.innerHTML = '<canvas></canvas><p><span></span><i></i><b></b></p>';
  canvas = el.querySelector("canvas");
  [text, swatch] = [el.querySelector("span"), el.querySelector("i")];
  overlay.appendChild(el);
}

export function closeLens() {
  cancelAnimationFrame(frame);
  frame = 0;
  el = canvas = text = swatch = aim = null;
}

export function hideLens() {
  aim = null;
  if (el) el.style.display = "none";
}

/**
 * Follow the pointer. `from` is where the drag began: the lens keeps to the
 * other side of the pointer, outside the selection.
 */
export function aimLens(x, y, from = null) {
  if (!el || !lensWanted()) return hideLens();
  aim = { x, y, from };
  frame ||= requestAnimationFrame(draw);
}

async function draw() {
  const image = await window.SwiftSelect.ui.getFrozenImage();
  frame = 0;
  if (!el || !aim) return;
  if (!image?.width) return hideLens();
  const { x, y, from } = aim;
  const k = snapshotScale(image);
  const px = Math.min(image.width - 1, Math.max(0, Math.floor(x * k)));
  const py = Math.min(image.height - 1, Math.max(0, Math.floor(y * k)));

  const dpr = window.devicePixelRatio || 1;
  const cell = Math.round(ZOOM * dpr);
  if (canvas.width !== COLS * cell) {
    canvas.width = COLS * cell;
    canvas.height = ROWS * cell;
    canvas.style.width = `${COLS * ZOOM}px`;
    canvas.style.height = `${ROWS * ZOOM}px`;
  }
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#808080"; // beyond the window's edge
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, px - (COLS >> 1), py - (ROWS >> 1), COLS, ROWS, 0, 0, canvas.width, canvas.height);
  // The pixel under the pointer, ringed so that it shows on any colour.
  const cx = (COLS >> 1) * cell;
  const cy = (ROWS >> 1) * cell;
  ctx.lineWidth = Math.max(1, Math.round(dpr));
  ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
  ctx.strokeRect(cx - 0.5, cy - 0.5, cell + 1, cell + 1);
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(cx + dpr - 0.5, cy + dpr - 0.5, cell - 2 * dpr + 1, cell - 2 * dpr + 1);

  const hex = colourAt(image, px, py);
  text.textContent = `${px}, ${py}`;
  swatch.style.background = hex;
  el.querySelector("b").textContent = hex;

  const width = COLS * ZOOM + 8;
  const height = ROWS * ZOOM + FOOT + 4;
  const toLeft = from ? x < from.x : false;
  const toTop = from ? y < from.y : false;
  let left = toLeft ? x - GAP - width : x + GAP;
  let top = toTop ? y - GAP - height : y + GAP;
  if (left < 8) left = x + GAP;
  if (left + width > innerWidth - 8) left = x - GAP - width;
  if (top < 8) top = y + GAP;
  if (top + height > innerHeight - 8) top = y - GAP - height;
  el.style.display = "block";
  el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  applyElementTheme(el, currentUserTheme, { left, top, width, height });
}
