/**
 * The clipboard's glass and a capture on the same page. The glass is a
 * script of its own (page.js); this is the capture's side of it: it makes
 * room while pictures are taken. So does the bar for drawing on the page;
 * what was drawn stays, and is in the picture.
 */
import { painted } from "../shared.js";

const glass = () => [...document.querySelectorAll('[data-qs-role="qs-clips"], [data-qs-role="qs-draw"]')];
// A pinned toolbar at rest is not a capture: the page is used beside it.
const BUSY = '#swiftselect-annotate-root, [data-qs-role="qs-guide"]:not([data-rest]), [data-qs-role="qs-ovl"], [data-qs-role="qs-countdown-card"], [data-qs-role="qs-record"], [data-qs-role="qs-text"]';

/** Is anything of a capture on the page, or is the tab being recorded? */
export function onStage() {
  const progress = document.querySelector('[data-qs-role="qs-status"]')?.shadowRoot.querySelector(".qs-progressing");
  return filming || !!progress || [...document.querySelectorAll(BUSY)].some((n) => n.isConnected && n.style.display !== "none");
}

let watching = 0;
let since = 0;
let filming = false;
let shots = 0; // pictures being taken right now

/** Until this picture is there nothing comes back, however long Chrome takes. */
export async function untilTaken(picture) {
  shots++;
  try {
    return await picture;
  } finally {
    shots--;
  }
}

/**
 * Out of the picture. It comes back by itself once nothing of a capture is
 * on the page any more, so no way out of a capture can forget it.
 */
export async function hideShelf() {
  since = performance.now();
  const seen = glass().filter((el) => el.style.visibility !== "hidden");
  if (!seen.length) return;
  for (const el of seen) el.style.visibility = "hidden";
  clearInterval(watching);
  watching = setInterval(() => {
    if (shots || performance.now() - since < 600 || onStage()) return;
    clearInterval(watching);
    for (const el of glass()) el.style.visibility = "";
  }, 250);
  await painted();
}

/** While the tab is recorded it is away the whole time. */
export function filmWithoutShelf(on) {
  filming = on;
  if (on) hideShelf();
}
