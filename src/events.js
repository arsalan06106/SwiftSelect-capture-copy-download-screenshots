/**
 * Selecting an area: the pointer, the keys, and snapping to elements.
 *
 * While the toolbar is open these listeners sit on `window` in the capture
 * phase, ahead of everything on the page. What belongs to the selection
 * stops here: the page must not react to a drag, a click or a shortcut that
 * was meant for SwiftSelect.
 */
import { captureArea, captureAreas, copyAreaText, takePiece } from "./capture/region.js";
import { capturePanel } from "./capture/fullpage.js";
import { recordArea } from "./capture/record.js";
import { panelAt } from "./capture/unroll.js";
import { snapshotScale } from "./capture/snapshot.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { markOurs } from "./clips/ours.js";
import { shelveText } from "./clips/send.js";
import { drawArea, gripAt, moveArea, parseSize, placeArea, pullArea, ratioOf } from "./area.js";
import { modeForKey } from "./actions.js";
import { run, studioOpen } from "./run.js";
import { staying } from "./stay.js";
import { closePeek, isPeekOpen, leaveFor, openKept } from "./peek.js";
import { hideShelf } from "./clips/stage.js";
import { tie, inWindow } from "./tie.js";
import { cursor } from "./cursors.js";

/** Read by overlay.js for the little size label. */
export let isSpacePressed = false;
export let isShiftPressed = false;
/**
 * What the pointer is for: "picture", "text", "several" (areas that become
 * one picture), "panel" (all of a scrolling panel) or "film" (an area to be
 * recorded). "rest": for the page, beside a pinned toolbar.
 */
export let purpose = "picture";

let active = false;
let dragging = false;
/** Where the drag began, and where the pointer is now. */
let anchor = { x: 0, y: 0 };
let pointer = { x: 0, y: 0 };
/** Arrow-key fine tuning, added to the pointer until the drag ends. */
let nudge = { x: 0, y: 0 };
let snapFrame = 0;
let snapped = null;
/** The scrolling panel under the pointer while Ctrl is held: { el, rect }. */
let panel = null;
/** The area with handles, once letting go did not capture it yet. */
let adjusting = null;
/** The handle that is being pulled: { grip, from, area, piece }. */
let pull = null;
/** What an area became that is now chosen again (see deliver), or null. */
let redo = null;
/** Space is only a button press for people who move about with the keys. */
let byKeys = false;
let overUi = false;
/**
 * Several areas, in the order they were chosen: { area, where, cut, stale }.
 * `area` is where it is in the window now (null: nowhere), `where` finds that
 * out, `cut` is what was cut out, `stale` when it was moved since.
 */
let pieces = [];
let held = null; // the one the pointer is on
let cutting = false;
let cutTimer = 0;

const ui = () => window.SwiftSelect?.ui;
const bounds = () => ({ width: window.innerWidth, height: window.innerHeight });

function stop(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Is this event on SwiftSelect's own controls (they handle it)? */
const CONTROLS = new Set(["qs-guide", "qs-status", "qs-countdown-card", "qs-keys"]);
function isEventOnUi(e) {
  return e.composedPath().some((el) => CONTROLS.has(el.dataset?.qsRole) || el.id === "swiftselect-annotate-root");
}
const isOnKeys = (e) => e.composedPath().some((el) => el.dataset?.qsRole === "qs-keys");

// ─── Fixed shapes and sizes ──────────────────────────────────────────

/** Shapes are for pictures; text is taken as it lies. */
const shaped = () => ["picture", "several", "film"].includes(purpose);

/** The set size in CSS pixels, or null: none, or larger than the window. */
function setSize() {
  const { areaShape, areaSize } = getOutputSettingsSync();
  if (!shaped() || areaShape !== "exact") return null;
  const size = parseSize(areaSize);
  const k = window.devicePixelRatio || 1;
  if (size.width / k > innerWidth || size.height / k > innerHeight) return null;
  return { width: size.width / k, height: size.height / k };
}

/** Shift makes a square of a free drag, and frees one that is held. */
function ratio() {
  const set = shaped() ? ratioOf(getOutputSettingsSync().areaShape) : 0;
  return isShiftPressed ? (set ? 0 : 1) : set;
}

/** For the size label: the shape the area is held to, if any. */
export function shapeName() {
  const { areaShape } = getOutputSettingsSync();
  return shaped() && ratioOf(areaShape) && !isShiftPressed ? areaShape : "";
}

/** What to say beside the pointer before the drag begins. */
function hintFor(at) {
  const { areaShape, areaSize } = getOutputSettingsSync();
  let hint = { text: "Drag over the text to copy", several: "Drag over the first area", panel: "Point at a chat, table or code box", film: "Drag over what to record" }[purpose] || "";
  if (!hint && areaShape === "exact" && !setSize()) hint = `${areaSize.replace("x", " × ")} does not fit this window`;
  ui().showPurpose(hint, at);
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
    panel = panelAt(pointer.x, pointer.y);
    const r = purpose === "panel" ? panel?.rect : findSnap(pointer.x, pointer.y) || panel?.rect;
    if (!r) {
      clearSnap();
      return hintFor(pointer);
    }
    snapped = r;
    ui().showPurpose("", pointer);
    ui().overlay?.classList.add("qs-snapping");
    ui().updateSelection(r);
    if (panel && (purpose === "picture" || purpose === "panel")) offerPanel();
    else if (!pieces.length) ui().hideKeys();
  });
}

/** One key at the foot of the panel, for all of it. */
function offerPanel() {
  const { rect } = panel;
  const show = () => ui().updateSelection(rect);
  ui().showKeys([{ label: "Whole panel", icon: "panel", hint: "Enter", main: true, onClick: takePanel, onHover: show }], { by: rect, inside: true });
}

function takePanel() {
  const { el } = panel;
  cleanup();
  ui().cleanup();
  capturePanel(el);
}

function clearSnap({ keepSelection = false } = {}) {
  cancelAnimationFrame(snapFrame);
  snapFrame = 0;
  if (!snapped) return;
  snapped = null;
  panel = null;
  ui()?.overlay?.classList.remove("qs-snapping");
  if (!pieces.length) ui()?.hideKeys();
  if (!keepSelection) ui()?.hideSelection();
}

// ─── Dragging ────────────────────────────────────────────────────────

/** The selection as it stands, from the anchor, the pointer and the nudge. */
function currentRect() {
  const to = { x: pointer.x + nudge.x, y: pointer.y + nudge.y };
  const size = setSize();
  return size ? placeArea(to, size, bounds()) : drawArea(anchor, to, bounds(), ratio());
}

function pulledRect() {
  const dx = pointer.x + nudge.x - pull.from.x;
  const dy = pointer.y + nudge.y - pull.from.y;
  if (pull.grip === "move") return moveArea(pull.area, dx, dy, bounds());
  const { left, top, width, height } = pull.area;
  const spot = { x: (pull.grip.includes("w") ? left : left + width) + dx, y: (pull.grip.includes("n") ? top : top + height) + dy };
  return pullArea(pull.area, pull.grip, spot, bounds(), ratio());
}

/** Draw the selection as it is now, and the lens with it. */
function show() {
  if (pull) adjusting = pulledRect();
  ui().updateSelection(adjusting || currentRect());
  aim();
}

function aim() {
  if (!shaped()) return;
  const from = dragging ? (pull ? middleOf(pull.area) : setSize() ? null : anchor) : null;
  ui().aimLens(pointer.x + nudge.x, pointer.y + nudge.y, from);
}

const middleOf = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

function onPointerDown(e) {
  if (studioOpen() || isEventOnUi(e)) return;
  stop(e);
  if (e.button !== 0 || cutting) return;
  if (!ui().overlay) ui().ensureUi();
  pointer = { x: e.clientX, y: e.clientY };
  nudge = { x: 0, y: 0 };
  isShiftPressed = e.shiftKey;
  byKeys = overUi = false;
  // From here on it is about the page: the menu has done its work, and a key
  // of it that still had the focus would take the next press of Space.
  ui().dismissToolbar();
  if (purpose === "panel") return; // letting go takes it
  hold(pieceAt(pointer));
  const area = held?.area || adjusting;
  const grip = area ? (isSpacePressed && adjusting ? "move" : gripAt(area, pointer)) : "";
  dragging = true;
  ui().hideKeys();
  if (grip) {
    pull = { grip, from: { ...pointer }, area, piece: held };
    if (held) {
      ui().setSelecting(true);
      ui().setAdjusting(true);
      show();
      showMarks();
    }
    ui().setCrosshairCursor(grip === "move" ? cursor("grabbing") : gripCursor(grip));
    return;
  }
  endAdjusting();
  anchor = { ...pointer };
  ui().showPurpose("");
  ui().setSelecting(true);
  if (setSize()) show();
}

function onPointerMove(e) {
  if (studioOpen()) {
    dragging = false;
    return;
  }
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer = { x: e.clientX, y: e.clientY };
  byKeys = false;
  if (!dragging) return onHover(e);
  e.stopImmediatePropagation();
  // The mouse was let go outside the window: the release never came.
  if (e.pointerType === "mouse" && !(e.buttons & 1)) return onPointerUp(e);
  // The right button during a drag calls it off, as in any drawing tool.
  if (e.buttons & 2) return pieces.length ? dropDrag() : cancel();
  clearSnap({ keepSelection: true });
  isShiftPressed = e.shiftKey;
  // Space moves the whole selection along with the pointer.
  if (isSpacePressed && !pull) anchor = { x: anchor.x + dx, y: anchor.y + dy };
  show();
}

/** The pointer moves with no button down. */
function onHover(e) {
  overUi = isEventOnUi(e);
  // The page's crosshair ends where our own controls begin.
  if (overUi) ui().setCrosshairCursor("default");
  if (isOnKeys(e)) return ui().hideLens();
  if (overUi) {
    ui().hideLens();
    ui().hidePurpose();
    if (!adjusting) {
      clearSnap();
      ui().hideSelection();
    }
    return;
  }
  if (adjusting) {
    return ui().setCrosshairCursor(isSpacePressed ? cursor("grab") : gripCursor(gripAt(adjusting, pointer)));
  }
  ui().setCrosshairCursor(aiming());
  if (cutting) return;
  // Pointing at a panel is choosing one: what lies under the menu counts too.
  if (purpose === "panel") ui().dismissToolbar();
  hold(pieceAt(pointer));
  if (held) {
    clearSnap();
    ui().hideLens();
    ui().hideSelection();
    return ui().setCrosshairCursor(gripCursor(gripAt(held.area, pointer)));
  }
  ui().movePurpose(pointer);
  if (e.ctrlKey || e.metaKey || purpose === "panel") {
    ui().hideLens();
    return snapSoon();
  }
  clearSnap();
  if (setSize()) {
    // The frame goes along with the pointer; a press sets it down.
    ui().setSelecting(true);
    ui().updateSelection(currentRect());
  }
  aim();
}

/** The pointer while an area is chosen says what for. */
const aiming = () => ({ text: cursor("text", { icon: "words" }), several: cursor("cross", { icon: "several" }), panel: cursor("cross", { icon: "panel" }), film: cursor("cross", { icon: "record" }) })[purpose] || cursor("cross");
const gripCursor = (grip) => (grip ? cursor(CURSORS[grip]) : cursor("cross"));
const CURSORS = {
  move: "move", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
};

function onPointerUp(e) {
  if (e.button > 0) return;
  if (purpose === "panel" && !isEventOnUi(e) && !studioOpen()) {
    stop(e);
    if (panel) {
      swallowClick();
      takePanel();
    }
    return;
  }
  if (!dragging) return;
  stop(e);
  dragging = false;
  if (pull?.piece) return changePiece(pull.piece, adjusting);
  if (pull) {
    pull = null;
    return adjust(adjusting);
  }
  const drawn = currentRect();
  const area = snapped && !setSize() ? snapped : drawn.width >= 5 && drawn.height >= 5 ? drawn : snapped;
  if (purpose === "several") return addPiece(area);
  if (!area) return cancel();
  swallowClick();
  if (e.altKey || purpose === "film" || getOutputSettingsSync().adjustFirst) return adjust(area);
  take(area);
}

function take(area, into = "") {
  const start = { text: copyAreaText, film: recordArea }[purpose] || captureArea;
  const before = redo;
  cleanup();
  ui().cleanup(true, true);
  start(area, into, before);
}

function cancel() {
  const redone = !!redo;
  const says = redone ? "Left as it was" : "Canceled";
  swallowClick();
  cleanup();
  ui().cleanup();
  ui().setStatus(says, 1200, "info", false, { icon: redone ? "check" : "close" });
}

// ─── Adjusting before the capture ────────────────────────────────────

/** Letting go left the area standing: handles, arrow keys, Enter. */
function adjust(area) {
  ui().hideLens();
  clearSnap({ keepSelection: true });
  adjusting = { left: area.left, top: area.top, width: area.width, height: area.height };
  ui().setSelecting(true);
  ui().setAdjusting(true);
  ui().updateSelection(adjusting);
  ui().showKeys(adjustKeys(), { by: adjusting });
}

/** What can become of the area. One word for the main thing, icons for the rest. */
function adjustKeys() {
  const as = (wanted, into = "") => () => ((purpose = wanted), take(adjusting, into));
  const text = purpose === "text";
  if (purpose === "film") {
    return [
      { label: "Record this area", icon: "record", hint: "Enter", main: true, onClick: () => take(adjusting) },
      { label: "Cancel", icon: "close", small: true, tip: "Esc", onClick: cancel },
    ];
  }
  return [
    { label: text ? "Copy text" : "Capture", icon: text ? "words" : "region", hint: "Enter", main: true, onClick: () => take(adjusting) },
    text ? { label: "Capture as a picture", icon: "region", small: true, onClick: as("picture") } : { label: "Copy text", icon: "words", small: true, onClick: as("text") },
    { label: "Annotate", icon: "annotateSmall", small: true, onClick: as("picture", "annotate") },
    { label: "Pin to the page", icon: "pin", small: true, onClick: as("picture", "pin") },
    { label: "Cancel", icon: "close", small: true, tip: "Esc", onClick: cancel },
  ];
}

/**
 * Choose again what was captured a moment ago: the same area, or the same
 * several, with the handles out. What comes of it takes the place of what
 * came of the first try.
 */
export async function adjustAgain({ area = null, areas = null, kept = null, wanted = "picture", replaces = null }) {
  // The toolbar may stand there again, pinned.
  cleanup();
  ui().cleanup(true);
  if (kept) ui().dismissStatus();
  await Promise.all([hideShelf(), kept || ui().hideUiForCapture()]);
  ui().ensureUi({ kept, toolbar: false });
  addListeners(wanted);
  redo = replaces;
  if (areas) {
    pieces = areas;
    ui().showPurpose("");
    return showPieces();
  }
  adjust(placeArea({ x: area.left, y: area.top }, area, bounds()));
}

function endAdjusting() {
  if (!adjusting) return;
  adjusting = pull = null;
  ui().setAdjusting(false);
  ui().hideKeys();
  ui().setCrosshairCursor(aiming());
}

// ─── Several areas ───────────────────────────────────────────────────

async function addPiece(area) {
  clearSnap();
  ui().setSelecting(false);
  ui().hideLens();
  if (area && !cutting) {
    const mine = pieces;
    const { left, top, width, height } = area;
    const piece = { area: { left, top, width, height } };
    const good = await cutOut(piece);
    if (mine !== pieces) return; // called off meanwhile
    if (good) pieces.push(piece);
  }
  showPieces();
}

/** Cut a piece out where it is now. False when that could not be done. */
async function cutOut(piece) {
  cutting = true;
  piece.stale = false;
  piece.where = tie(piece.area);
  try {
    piece.cut = await takePiece(piece.area);
    return true;
  } catch (err) {
    console.warn("SwiftSelect: area skipped:", err?.message || err);
    ui().setStatus("That area could not be taken", 2500, "error");
    return false;
  } finally {
    cutting = false;
  }
}

/** The chosen area at a point, if it can be taken hold of. */
function pieceAt(at) {
  return (!cutting && pieces.findLast(({ area }) => area && inWindow(area) && gripAt(area, at))) || null;
}

function hold(piece) {
  if (piece === held) return;
  held = piece;
  showMarks();
}

/** An area that was chosen before has been moved or pulled. */
async function changePiece(piece, area) {
  pull = adjusting = null;
  ui().setAdjusting(false);
  ui().setSelecting(false);
  const before = piece.area;
  if (Object.keys(area).some((k) => Math.abs(area[k] - before[k]) > 0.5)) {
    const mine = pieces;
    piece.area = area;
    showMarks();
    const good = await cutOut(piece);
    if (mine !== pieces) return;
    if (!good) [piece.area, piece.where] = [before, tie(before)];
  }
  showPieces();
}

/** The arrow keys move the area under the pointer; it is cut anew once they rest. */
function nudgePiece(piece, area) {
  piece.area = area;
  piece.where = tie(area); // the page may scroll before it is cut
  piece.stale = true;
  showMarks();
  clearTimeout(cutTimer);
  cutTimer = setTimeout(cutStale, 200);
}

/** Cut anew what the keys moved, as soon as nothing else is going on. */
async function cutStale() {
  clearTimeout(cutTimer);
  if (!pieces.some((p) => p.stale)) return;
  if (!cutting && !dragging) for (const piece of pieces) if (piece.stale && piece.area && inWindow(piece.area)) return void cutOut(piece).then(cutStale);
  if (pieces.some((p) => p.stale)) cutTimer = setTimeout(cutStale, 200);
}

/** This drag was a mistake; what was chosen before it stays. */
function dropDrag() {
  swallowClick();
  dragging = false;
  pull = adjusting = null;
  clearSnap();
  ui().hideLens();
  ui().setAdjusting(false);
  ui().setSelecting(false);
  showPieces();
}

function showMarks() {
  const marks = pieces.map((piece, i) => ({ ...piece.area, number: i + 1, there: !!piece.area, held: piece === held, pulled: pull?.piece === piece, onRemove: () => undoPiece(piece) }));
  ui().markAreas(marks.filter((m) => m.there));
}

function showPieces() {
  showMarks();
  if (!pieces.length) {
    ui().hideKeys();
    return ui().showPurpose("Drag over the first area", pointer);
  }
  ui().showPurpose("");
  ui().showKeys(
    [
      { label: "Capture", icon: "several", hint: "Enter", main: true, onClick: takePieces },
      { label: "Undo", icon: "undo", hint: "⌫", onClick: () => undoPiece() },
      { label: "Cancel", icon: "close", hint: "Esc", onClick: cancel },
    ],
    { note: pieces.length === 1 ? "1 area, drag it to adjust" : `${pieces.length} areas, drag one to adjust` },
  );
}

/** Take one away: the last, or the one that is meant. */
function undoPiece(piece = held || pieces.at(-1)) {
  if (cutting) return;
  pieces.splice(pieces.indexOf(piece), 1);
  held = null;
  ui().setCrosshairCursor(aiming());
  showPieces();
}

async function takePieces() {
  if (cutting) return;
  const all = pieces;
  for (const piece of all) if (piece.stale) await cutOut(piece);
  if (all !== pieces) return;
  const replaces = redo;
  cleanup();
  ui().cleanup();
  captureAreas(all.map((p) => p.cut), { replaces, again: (made) => adjustAgain({ areas: all, wanted: "several", replaces: made }) });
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
  ",": () => leaveFor("open-settings"),
};

function onKeyDown(e) {
  if (studioOpen()) return;
  if (e.key === "Escape") {
    stop(e);
    // Beside a pinned toolbar it ends the choosing, and nothing else.
    if (staying() && !dragging && !adjusting && !pieces.length) return rest();
    // Escape puts the open panel away first; the toolbar stays.
    if (isPeekOpen()) return closePeek({ byHand: true });
    cancel();
    return;
  }
  if (e.key === "Shift") isShiftPressed = true;
  if (e.key === "Tab" || (overUi && ARROWS[e.key])) byKeys = true;
  // Space holds the selection to move it. It must not also press whichever
  // key of the menu was used last, nor scroll the page away underneath.
  if (e.code === "Space" && !byKeys && !overUi && !isTyping()) {
    stop(e);
    isSpacePressed = true;
    if (adjusting && !pull) ui().setCrosshairCursor(cursor("grab"));
    if (dragging) show();
    return;
  }
  const step = e.ctrlKey || e.metaKey ? 10 : 1;
  const [dx, dy] = (ARROWS[e.key] || [0, 0]).map((v) => v * step);
  if (dragging) {
    // Every key belongs to the selection now; the page must not scroll.
    stop(e);
    nudge = { x: nudge.x + dx, y: nudge.y + dy };
    return show();
  }
  // Tab reaches the keys beside the selection; there they work as buttons.
  const onKeys = isOnKeys(e);
  if (e.key === "Enter" && !onKeys && !isTyping()) {
    const done = adjusting ? () => take(adjusting) : pieces.length ? takePieces : panel ? takePanel : null;
    if (done) {
      stop(e);
      return done();
    }
  }
  if (adjusting) {
    if (e.key === "Tab" || onKeys) return;
    stop(e);
    if (!dx && !dy) return;
    // With Shift the far corner moves, without it the whole area.
    const { left, top, width, height } = adjusting;
    return adjust(
      e.shiftKey ? pullArea(adjusting, dx ? (ratio() ? "se" : "e") : "s", { x: left + width + dx, y: top + height + dy }, bounds(), 0) : moveArea(adjusting, dx, dy, bounds()),
    );
  }
  if (held && (dx || dy)) {
    stop(e);
    const { left, top, width, height } = held.area;
    return nudgePiece(held, e.shiftKey ? pullArea(held.area, dx ? "e" : "s", { x: left + width + dx, y: top + height + dy }, bounds(), 0) : moveArea(held.area, dx, dy, bounds()));
  }
  if (pieces.length && !isTyping() && (e.key === "Backspace" || e.key === "Delete" || (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey)))) {
    stop(e);
    return undoPiece();
  }
  if (e.key === "Control" || e.key === "Meta") return cutting ? undefined : snapSoon();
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
  if (e.code === "Space" && isSpacePressed) {
    stop(e);
    isSpacePressed = false;
    if (adjusting && !pull) ui().setCrosshairCursor(gripCursor(gripAt(adjusting, pointer)));
  }
  if (e.key === "Shift") isShiftPressed = false;
  // The key on the panel stays while the pointer is on it.
  if ((e.key === "Control" || e.key === "Meta") && purpose !== "panel" && !ui().onKeysNow()) clearSnap({ keepSelection: dragging });
  if (dragging) {
    stop(e);
    show();
  }
}

// ─── Colour under the pointer ────────────────────────────────────────

async function copyColour() {
  const { x, y } = pointer;
  try {
    let image = await ui().getFrozenImage();
    if (!image) {
      // The page has moved, or the toolbar was pinned: look at it now.
      await ui().hideUiForCapture();
      ui().freeze();
      image = await ui().getFrozenImage();
      ui().showUiAgain();
    }
    if (!image) return;
    const k = snapshotScale(image);
    const hex = ui().colourAt(image, Math.floor(x * k), Math.floor(y * k));
    markOurs();
    await navigator.clipboard.writeText(hex);
    shelveText(hex);
    ui().setStatus(`Copied Color ${hex}`, 2500, "saved", false, { icon: "check" });
  } catch (err) {
    console.debug("SwiftSelect: colour not copied", err);
    ui().setStatus("Color could not be copied", 2000, "error");
  }
}

// ─── Listening ───────────────────────────────────────────────────────

function block(e) {
  if (e.isTrusted && !isEventOnUi(e)) stop(e);
}

/** A double click inside the area captures it: the pointer's own Enter. */
function onDoubleClick(e) {
  block(e);
  if (adjusting && !isEventOnUi(e) && gripAt(adjusting, { x: e.clientX, y: e.clientY })) take(adjusting);
}

/** The page moved: the picture taken when the toolbar opened is out of date. */
function onPageMoved(e) {
  if (cutting) return;
  // In the middle of a drag only the page itself counts, not a ticker in it.
  if (dragging && e.type === "scroll" && e.target !== document) return;
  ui().releaseFreeze();
  if (dragging) return;
  ui().hideLens();
  if (adjusting) adjust(placeArea({ x: adjusting.left, y: adjusting.top }, adjusting, bounds()));
  // Areas already cut out are safe; their frames go along with the page.
  if (!pieces.length) return;
  for (const piece of pieces) piece.area = piece.where();
  held = null;
  showMarks();
}

const LISTENERS = [
  ["pointerdown", onPointerDown],
  ["pointermove", onPointerMove],
  ["pointerup", onPointerUp],
  ["pointercancel", () => dragging && cancel()],
  ["keydown", onKeyDown],
  ["keyup", onKeyUp],
  ["dblclick", onDoubleClick],
  ...["mousedown", "mouseup", "click", "auxclick", "contextmenu", "dragstart", "selectstart"].map((type) => [type, block]),
  ["scroll", onPageMoved],
  ["resize", onPageMoved],
];

export function addListeners(wanted = "picture") {
  purpose = wanted;
  endAdjusting();
  [pieces, held, redo] = [[], null, null];
  ui().markAreas([]);
  hintFor(pointer);
  ui().showMode(wanted);
  ui().setCrosshairCursor(aiming());
  if (active) return;
  active = true;
  for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
}

export function removeListeners() {
  active = false;
  for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
}

/** Is an area being chosen? */
export const selecting = () => active;

/** Nothing is chosen any more, the page is the person's; the toolbar stays, and its panel. */
export function rest() {
  cleanup();
  purpose = "rest";
  ui().removeCrosshairCursor();
  ui().closeOverlay();
  ui().showToolbar(); // it may have made way already
  ui().showMode(purpose);
  openKept();
}

export function cleanup() {
  dragging = false;
  adjusting = pull = held = redo = null;
  pieces = [];
  clearTimeout(cutTimer);
  ui()?.hideLens();
  ui()?.hideKeys();
  ui()?.markAreas([]);
  ui()?.setAdjusting(false);
  isSpacePressed = false;
  isShiftPressed = false;
  byKeys = overUi = false;
  purpose = "picture";
  clearSnap();
  ui()?.setSelecting(false);
  removeListeners();
}
