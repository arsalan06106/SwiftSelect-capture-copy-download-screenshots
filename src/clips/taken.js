/**
 * Where on this page something was just taken, so that it can fall into the
 * clipboard from there. The scripts of the extension on a page share this
 * window: a capture leaves the spot, the clipboard's glass picks it up.
 */
const FRESH = 15000;

/** `rect`: { left, top, width, height } in the window. */
export function takenFrom(rect) {
  if (!rect || !(rect.width || rect.height)) return;
  window.__swiftTaken = { x: rect.left ?? rect.x, y: rect.top ?? rect.y, width: rect.width, height: rect.height, at: Date.now() };
}

export function whereTaken() {
  const spot = window.__swiftTaken;
  window.__swiftTaken = null;
  return spot && Date.now() - spot.at < FRESH ? spot : null;
}
