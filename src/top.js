/**
 * Over everything. A layer of ours used to be the last child of the body
 * with the highest z-index, and that is not enough everywhere:
 *
 *   - a video in full screen, or an open menu or dialog of the page, lies in
 *     the browser's top layer, which no z-index reaches;
 *   - an effect on the body (filter, transform) moves and distorts what is
 *     fixed inside it;
 *   - beside an open modal dialog, or what is in full screen, everything is
 *     dead to the pointer and the keys, unless it is inside of it.
 *
 * So a layer goes to the top layer itself, as a popover that only we close,
 * and into the page's dialog or full screen while there is one.
 */

/** The page's modal dialog, or null. What has the focus tells which is the last. */
function openDialog() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  for (; el; el = el.getRootNode().host) {
    const dialog = el.closest("dialog:modal");
    if (dialog && !dialog.matches(".ss-read")) return dialog; // not our own
  }
  return [...document.querySelectorAll("dialog:modal")].at(-1) || null;
}

/** What is in full screen, if it can hold anything: a bare video cannot. */
function fullScreen() {
  let el = document.fullscreenElement;
  while (el?.shadowRoot?.fullscreenElement) el = el.shadowRoot.fullscreenElement;
  return el && !/^(VIDEO|IMG|CANVAS|IFRAME|EMBED|OBJECT)$/.test(el.tagName) && !el.shadowRoot && el !== document.documentElement ? el : null;
}

/** Over our own other layers as well. */
export function toTop(host) {
  if (!host?.matches(":popover-open")) return;
  host.hidePopover();
  host.showPopover();
}

/** A press on ours is not one beside the page's dialog, nor one on its player. */
const HEARD = ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend"];
const keepIn = (e) => e.stopPropagation();

const PLAIN = { margin: "0", padding: "0", width: "auto", height: "auto", maxWidth: "none", maxHeight: "none", overflow: "visible", color: "inherit" };

/**
 * Put `host` on the page, over all of it. Called again for a layer that
 * stays, it goes to the top anew when the page has put something over it.
 * True when it is in the top layer.
 */
export function raise(host, { plain = true } = {}) {
  const inside = openDialog() || fullScreen();
  const home = inside || document.body || document.documentElement;
  const over = inside || document.fullscreenElement;
  if (host.isConnected && host.parentNode === home && host.liesOver === over) return host.matches(":popover-open");
  host.liesOver = over;
  if (plain) Object.assign(host.style, PLAIN);
  for (const type of HEARD) host[inside ? "addEventListener" : "removeEventListener"](type, keepIn);
  host.popover = "manual";
  if (host.isConnected && host.parentNode === home) host.hidePopover();
  else home.appendChild(host);
  try {
    host.showPopover();
    return true;
  } catch (err) {
    // Not in this kind of document: it is where it always was.
    console.debug("SwiftSelect: no top layer here", err);
    host.removeAttribute("popover");
    return false;
  }
}
