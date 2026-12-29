/**
 * The pointer in a picture. Chrome leaves it out of a screenshot, so it is
 * drawn into it, where it was on the page: not on our own bar, which is where
 * it is when a key there is pressed.
 *
 *   followPointer()            on every page, from the clipboard's script
 *   pointerNow()               { x, y, kind } in the window, or null
 *   drawPointer(ctx, p, k)     k: pixels of the picture per CSS pixel
 */
const HERE = "__swiftPointer"; // both our scripts live in the same world

export function followPointer() {
  if (window[HERE]) return;
  const at = (window[HERE] = { x: 0, y: 0, on: false });
  const move = (e) => {
    if (e.pointerType === "touch") return;
    if (e.composedPath().some((n) => n.classList?.contains("qs-shadow-host") || n.id === "swiftselect-annotate-root")) return;
    at.x = e.clientX;
    at.y = e.clientY;
    at.on = true;
  };
  window.addEventListener("pointermove", move, { capture: true, passive: true });
  window.addEventListener("pointerdown", move, { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", (e) => {
    // Onto our own layer is not off the page.
    if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) at.on = false;
  });
}

/** What the page shows there: an arrow, a hand, a text beam. */
function kindAt(x, y) {
  const el = document.elementsFromPoint(x, y).find((n) => !n.classList?.contains("qs-shadow-host"));
  if (!el) return "arrow";
  const css = getComputedStyle(el).cursor;
  if (css === "none") return "";
  if (css === "pointer") return "hand";
  if (css === "text") return "beam";
  if (css === "auto") {
    if (el.closest("a[href]")) return "hand";
    if (el.matches("input:not([type=button], [type=submit], [type=checkbox], [type=radio], [type=range]), textarea, [contenteditable]")) return "beam";
    // Over words, as Chrome does it.
    const spot = document.caretRangeFromPoint?.(x, y);
    if (spot?.startContainer.nodeType === 3 && getComputedStyle(el).userSelect !== "none") {
      const range = document.createRange();
      range.selectNodeContents(spot.startContainer);
      for (const r of range.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return "beam";
    }
  }
  return "arrow";
}

export function pointerNow() {
  const at = window[HERE];
  if (!at?.on) return null;
  const kind = kindAt(at.x, at.y);
  return kind ? { x: at.x, y: at.y, kind } : null;
}

// In CSS pixels from the pointer's tip.
const ARROW = "M0 0V16.4L3.9 12.7L6.5 18.7L9.3 17.5L6.7 11.6H12z";
const BEAM = "M-3.4 -8.4C-1.4 -8.4 0 -7.8 0 -6.4C0 -7.8 1.4 -8.4 3.4 -8.4M0 -6.4V6.4M-3.4 8.4C-1.4 8.4 0 7.8 0 6.4C0 7.8 1.4 8.4 3.4 8.4";
const HAND = "M-1.7 1.2C-1.7 -.7 1.4 -.7 1.4 1.2V7.4C1.6 6.1 4.3 6.2 4.4 7.8C4.8 6.8 7.2 7 7.2 8.6C7.8 7.9 9.8 8.2 9.8 10V13.4C9.8 17.2 7.8 19.6 4.4 19.6H2.6C.4 19.6 -.9 18.6 -2.1 16.8L-5.4 12C-6.5 10.4 -4.6 8.9 -3.3 10.2L-1.7 11.8z";

export function drawPointer(ctx, { x, y, kind }, k = 1) {
  ctx.save();
  ctx.translate(x * k, y * k);
  ctx.scale(k, k);
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.shadowColor = "rgba(10, 14, 40, 0.35)";
  ctx.shadowBlur = 2.5 * k;
  ctx.shadowOffsetY = k;
  const path = new Path2D({ arrow: ARROW, beam: BEAM, hand: HAND }[kind]);
  if (kind === "beam") {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3.4;
    ctx.stroke(path);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#16171d";
    ctx.lineWidth = 1.3;
  } else {
    // A white edge, seen on anything.
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = kind === "hand" ? 3.2 : 2.6;
    ctx.stroke(path);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = kind === "hand" ? "#fff" : "#16171d";
    ctx.fill(path);
    if (kind === "arrow") return ctx.restore();
    ctx.strokeStyle = "#16171d";
    ctx.lineWidth = 1.3;
  }
  ctx.stroke(path);
  ctx.restore();
}
