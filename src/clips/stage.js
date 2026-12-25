/**
 * The clipboard's glass and a capture on the same page. The glass is a
 * script of its own (page.js); this is the capture's side of it: it makes
 * room while pictures are taken.
 */
const glass = () => document.querySelector('[data-qs-role="qs-clips"]');
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const BUSY = '#swiftselect-annotate-root, [data-qs-role="qs-guide"], [data-qs-role="qs-ovl"], [data-qs-role="qs-countdown-card"], [data-qs-role="qs-record"], [data-qs-role="qs-text"]';

/** Is anything of a capture on the page, or is the tab being recorded? */
export function onStage() {
  const progress = document.querySelector('[data-qs-role="qs-status"]')?.shadowRoot.querySelector(".qs-progressing");
  return filming || !!progress || [...document.querySelectorAll(BUSY)].some((n) => n.isConnected && n.style.display !== "none");
}

let watching = 0;
let since = 0;
let filming = false;

/**
 * Out of the picture. It comes back by itself once nothing of a capture is
 * on the page any more, so no way out of a capture can forget it.
 */
export async function hideShelf() {
  since = performance.now();
  const el = glass();
  if (!el || el.style.visibility === "hidden") return;
  el.style.visibility = "hidden";
  clearInterval(watching);
  watching = setInterval(() => {
    if (performance.now() - since < 600 || onStage()) return;
    clearInterval(watching);
    el.style.visibility = "";
  }, 250);
  await twoFrames();
}

/** While the tab is recorded it is away the whole time. */
export function filmWithoutShelf(on) {
  filming = on;
  if (on) hideShelf();
}
