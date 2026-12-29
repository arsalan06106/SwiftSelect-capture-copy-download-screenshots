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

/**
 * What stays on a page for long has to stay over it: in the top layer the last
 * one that came lies highest, so a menu, banner or bar the page puts there
 * later covers ours. It is told when one opens; and as those inside a shadow
 * tell nobody, now and then it is looked at what lies over `part()`, a piece
 * of the layer that takes presses.
 */
const staying = new Map(); // host → { part, tries, since }
const TRIES = 4; // in ten seconds: a page that insists as well is not fought
const isOther = (el) => el && el !== document.documentElement && el !== document.body && !el.dataset?.qsRole;
function covered(host, part) {
  const r = part?.getBoundingClientRect();
  if (!r?.width || !r.height) return false;
  const [left, right] = [Math.max(0, r.left), Math.min(innerWidth, r.right)];
  const [top, bottom] = [Math.max(0, r.top), Math.min(innerHeight, r.bottom)];
  if (right - left < 2 || bottom - top < 2) return false;
  const seen = host.getRootNode().elementFromPoint((left + right) / 2, (top + bottom) / 2);
  return isOther(seen) && !host.contains(seen);
}
function lift(host, it) {
  const now = performance.now();
  if (now - it.since > 10000) Object.assign(it, { since: now, tries: 0 });
  if (it.tries++ >= TRIES) return;
  if (!host.matches(":popover-open")) host.liesOver = undefined; // the page has shut it
  raise(host, { plain: false });
  toTop(host);
}
function lookAll(opened = null) {
  if (document.hidden) return;
  for (const [host, it] of staying) {
    if (!host.isConnected || host.style.display === "none") continue;
    if (opened || !host.matches(":popover-open") || covered(host, it.part())) lift(host, it);
  }
}
let looks = 0;
export function keepOnTop(host, part) {
  staying.set(host, { tries: 0, since: 0, ...staying.get(host), part });
  if (looks) return;
  looks = setInterval(() => (staying.size ? lookAll() : 0), 1000);
  document.addEventListener("toggle", (e) => {
    const el = e.target;
    if (e.newState === "open" && isOther(el) && el.matches?.(":popover-open, dialog:modal")) lookAll(el);
  }, true);
}
export const letGo = (host) => staying.delete(host);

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
  // A page's own rules for what lies in its body are not for ours.
  for (const [name, value] of [["position", host.style.position], ["z-index", host.style.zIndex], ["transform", "none"], ["filter", "none"], ["clip-path", "none"]]) {
    if (value && !(name === "transform" && host.style.transform)) host.style.setProperty(name, value, "important");
  }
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
