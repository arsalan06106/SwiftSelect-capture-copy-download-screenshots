/**
 * Selecting an area: the pointer, the keys, and snapping to elements.
 *
 * While the toolbar is open these listeners sit on `window` in the capture
 * phase, ahead of everything on the page. What belongs to the selection
 * stops here: the page must not react to a drag, a click or a shortcut that
 * was meant for SwiftSelect.
 */
import { captureArea } from "./capture/region.js";
import { snapshotScale, decodeImage } from "./capture/snapshot.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { modeForKey } from "./actions.js";
import { run, studioOpen } from "./run.js";
import { closePeek, isPeekOpen, leaveFor } from "./peek.js";

/** Read by ui.js for the little size label. */
export let isSpacePressed = false;
export let isShiftPressed = false;

let active = false;
let dragging = false;
/** Where the drag began, and where the pointer is now. */
let anchor = { x: 0, y: 0 };
let pointer = { x: 0, y: 0 };
/** Arrow-key fine tuning, added to the pointer until the drag ends. */
let nudge = { x: 0, y: 0 };
let snapFrame = 0;
let snapped = null;

const ui = () => window.SwiftSelect.ui;

function stop(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Is this event on SwiftSelect's own controls (they handle it)? */
const CONTROLS = new Set(["qs-guide", "qs-status", "qs-countdown-card"]);
function isEventOnUi(e) {
  return e.composedPath().some((el) => CONTROLS.has(el.dataset?.qsRole) || el.id === "swiftselect-annotate-root");
}

// ─── Snapping ────────────────────────────────────────────────────────

const MEDIA = /^(IMG|VIDEO|SVG|CANVAS|IFRAME|EMBED|OBJECT|PICTURE)$/i;
const CONTROL = /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/i;

/** Would a person call this element "a thing" worth capturing by itself? */
function isSnapTarget(el) {
  if (el === document.body || el === document.documentElement || el.closest(".qs-shadow-host, #swiftselect-annotate-root")) return false;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (r.width < 36 || r.height < 36) return false;
  if (r.top < -1 || r.left < -1 || r.bottom > vh + 1 || r.right > vw + 1) return false;
  const media = MEDIA.test(el.tagName);
  if (!media && (r.width > vw * 0.96 || r.height > vh * 0.96)) return false;

  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
  if (media || CONTROL.test(el.tagName)) return true;

  const framed = (s.borderStyle !== "none" && s.borderWidth !== "0px") || s.backgroundImage !== "none" || s.boxShadow !== "none";
  const text = el.textContent.trim().length;
  if (r.width > 300 && r.height > 300 && !framed) return text >= 10;
  return framed || text > 0 || (s.backgroundColor !== "transparent" && s.backgroundColor !== "rgba(0, 0, 0, 0)");
}

function findSnap(x, y) {
  const el = document.elementsFromPoint(x, y).find(isSnapTarget);
  if (!el) return null;
  const next = el.getBoundingClientRect();
  if (!snapped) return next;
  // Moving inside a card, stay on the card: do not hop to every line in it.
  const inside = x >= snapped.left && x <= snapped.right && y >= snapped.top && y <= snapped.bottom;
  const keep = inside && snapped.width * snapped.height > next.width * next.height * 1.7;
  return keep ? snapped : next;
}

function snapSoon() {
  if (snapFrame) return;
  snapFrame = requestAnimationFrame(() => {
    snapFrame = 0;
    if (!active || dragging) return;
    const r = findSnap(pointer.x, pointer.y);
    if (!r) return clearSnap();
    snapped = r;
    ui().overlay?.classList.add("qs-snapping");
    ui().updateSelection(r);
  });
}

function clearSnap({ keepSelection = false } = {}) {
  cancelAnimationFrame(snapFrame);
  snapFrame = 0;
  if (!snapped) return;
  snapped = null;
  ui().overlay?.classList.remove("qs-snapping");
  if (!keepSelection) ui().hideSelection();
}

// ─── Dragging ────────────────────────────────────────────────────────

/** The selection as it stands, from the anchor, the pointer and the nudge. */
function selectionRect(from, to, square = false) {
  let width = Math.abs(to.x - from.x);
  let height = Math.abs(to.y - from.y);
  if (square) width = height = Math.max(width, height);
  return {
    left: to.x < from.x ? from.x - width : from.x,
    top: to.y < from.y ? from.y - height : from.y,
    width,
    height,
  };
}

const currentRect = () => selectionRect(anchor, { x: pointer.x + nudge.x, y: pointer.y + nudge.y }, isShiftPressed);

function onPointerDown(e) {
  if (studioOpen() || isEventOnUi(e)) return;
  stop(e);
  if (e.button !== 0) return;
  ui().ensureUi();
  dragging = true;
  anchor = { x: e.clientX, y: e.clientY };
  pointer = { ...anchor };
  nudge = { x: 0, y: 0 };
  isShiftPressed = e.shiftKey;
  ui().setSelecting(true);
}

function onPointerMove(e) {
  if (studioOpen()) {
    dragging = false;
    return;
  }
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer = { x: e.clientX, y: e.clientY };
  if (!dragging) {
    if ((e.ctrlKey || e.metaKey) && !isEventOnUi(e)) snapSoon();
    else clearSnap();
    return;
  }
  e.stopImmediatePropagation();
  // The mouse was let go outside the window: the release never came.
  if (e.pointerType === "mouse" && !(e.buttons & 1)) return onPointerUp(e);
  // The right button during a drag calls it off, as in any drawing tool.
  if (e.buttons & 2) return cancel();
  clearSnap({ keepSelection: true });
  isShiftPressed = e.shiftKey;
  // Space moves the whole selection along with the pointer.
  if (isSpacePressed) anchor = { x: anchor.x + dx, y: anchor.y + dy };
  ui().updateSelection(currentRect());
}

function onPointerUp(e) {
  if (!dragging || e.button > 0) return;
  stop(e);
  const drawn = currentRect();
  const area = drawn.width >= 5 && drawn.height >= 5 ? drawn : snapped;
  dragging = false;
  if (!area) return cancel();
  swallowClick();
  cleanup();
  ui().cleanup(true, true);
  captureArea(area);
}

function cancel() {
  swallowClick();
  cleanup();
  ui().cleanup();
  ui().setStatus("Canceled", 1200, "info");
}

/**
 * Letting go of the button is followed by a click, after our listeners are
 * gone. Without this it reached the page: snapping to a button captured it
 * and pressed it.
 */
function swallowClick() {
  const types = ["click", "auxclick", "contextmenu", "mouseup"];
  // Only the person's own: saving a file clicks a link of ours meanwhile.
  const swallow = (e) => e.isTrusted && stop(e);
  for (const type of types) window.addEventListener(type, swallow, true);
  setTimeout(() => {
    for (const type of types) window.removeEventListener(type, swallow, true);
  }, 400);
}

// ─── Keys ────────────────────────────────────────────────────────────

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function isTyping() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

/** Single keys that are not captures (those are in actions.js). */
const TOOLBAR_KEYS = {
  c: copyColour,
  g: () => leaveFor("open-gallery"),
  o: () => leaveFor("open-settings"),
  ",": () => leaveFor("open-settings"),
};

function onKeyDown(e) {
  if (studioOpen()) return;
  if (e.key === "Escape") {
    stop(e);
    // Escape puts the open panel away first; the toolbar stays.
    if (isPeekOpen()) closePeek();
    else cancel();
    return;
  }
  if (e.key === "Shift") isShiftPressed = true;
  if (e.code === "Space") isSpacePressed = true;
  if (dragging) {
    // Every key belongs to the selection now; the page must not scroll.
    stop(e);
    if (ARROWS[e.key]) {
      const step = e.ctrlKey || e.metaKey ? 10 : 1;
      nudge = { x: nudge.x + ARROWS[e.key][0] * step, y: nudge.y + ARROWS[e.key][1] * step };
    }
    ui().updateSelection(currentRect());
    return;
  }
  if (e.key === "Control" || e.key === "Meta") return snapSoon();
  if (e.repeat || isTyping()) return;

  const singleKeys = getOutputSettingsSync().toolbarShortcuts;
  const mode = modeForKey(e, { singleKeys });
  const plain = singleKeys && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
  const other = plain ? TOOLBAR_KEYS[e.key.toLowerCase()] : null;
  if (!mode && !other) return;
  stop(e);
  if (mode) run(mode);
  else other();
}

function onKeyUp(e) {
  if (e.code === "Space") isSpacePressed = false;
  if (e.key === "Shift") isShiftPressed = false;
  if (e.key === "Control" || e.key === "Meta") clearSnap({ keepSelection: dragging });
  if (dragging) {
    stop(e);
    ui().updateSelection(currentRect());
  }
}

// ─── Colour under the pointer ────────────────────────────────────────

async function copyColour() {
  const { x, y } = pointer;
  try {
    const frame = await ui().getFrozenFrame();
    if (!frame) return;
    const image = await decodeImage(frame);
    const k = snapshotScale(image);
    const ctx = new OffscreenCanvas(1, 1).getContext("2d");
    ctx.drawImage(image, Math.floor(x * k), Math.floor(y * k), 1, 1, 0, 0, 1, 1);
    image.close?.();
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
    await navigator.clipboard.writeText(hex);
    ui().setStatus(`Copied Color ${hex}`, 2500, "saved");
  } catch (err) {
    console.debug("SwiftSelect: colour not copied", err);
    ui().setStatus("Colour could not be copied", 2000, "error");
  }
}

// ─── Listening ───────────────────────────────────────────────────────

function block(e) {
  if (e.isTrusted && !isEventOnUi(e)) stop(e);
}

/** The page moved: the picture taken when the toolbar opened is out of date. */
function onPageMoved() {
  if (!dragging) ui().releaseFreeze();
}

const LISTENERS = [
  ["pointerdown", onPointerDown],
  ["pointermove", onPointerMove],
  ["pointerup", onPointerUp],
  ["pointercancel", () => dragging && cancel()],
  ["keydown", onKeyDown],
  ["keyup", onKeyUp],
  ...["mousedown", "mouseup", "click", "auxclick", "dblclick", "contextmenu", "dragstart", "selectstart"].map((type) => [type, block]),
  ["scroll", onPageMoved],
  ["resize", onPageMoved],
];

export function addListeners() {
  if (active) return;
  active = true;
  for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
}

export function removeListeners() {
  active = false;
  for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
}

export function cleanup() {
  dragging = false;
  isSpacePressed = false;
  isShiftPressed = false;
  clearSnap();
  if (window.SwiftSelect?.ui) ui().setSelecting(false);
  removeListeners();
}
