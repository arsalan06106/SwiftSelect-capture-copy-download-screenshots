/**
 * The capture toolbar, pinned. It lies on the page and does nothing there: no
 * crosshair, no frozen page, every press and key is the page's own. A key on it
 * starts something (Select, beside Visible, an area); it makes way for that,
 * and comes back when it is done, with its panel open if that was open, until
 * it is let go or the page is left.
 *
 * A capture has many ends (a message, the Studio closed again, a selection
 * called off), so none of them has to know about this: ui.cleanup() is what
 * they all begin with, and from there on it is watched for.
 */
import { studioOpen } from "./run.js";
import { stillHere } from "./shared.js";
import { onStage } from "./clips/stage.js";

let pinned = false;
let watching = 0;

const ui = () => window.SwiftSelect.ui;

export const staying = () => pinned;

export function setStaying(on) {
  pinned = on;
  if (!on) clearInterval(watching);
  ui().showStaying();
}

/** Pinned, whatever was being chosen is put down: the page is free. */
export function pinToolbar() {
  setStaying(true);
  window.SwiftSelect.events.rest();
}

/** Let go on its panel it is an open toolbar like any other, ready for an area; `away`: it leaves with that. */
export function unpinToolbar({ away = false } = {}) {
  setStaying(false);
  if (away) return ui().putToolbarAway();
  ui().ensureUi();
  window.SwiftSelect.events.addListeners();
}

/** The toolbar went away: bring it back once what it went for is over. */
export function comeBack() {
  clearInterval(watching);
  if (!pinned) return;
  const said = ui().timesSaid();
  let over = false; // seen something that ends without a message
  watching = setInterval(() => {
    if (!stillHere()) return setStaying(false);
    if (document.hidden || studioOpen() || document.querySelector('[data-qs-role="qs-text"]')) over = true;
    if (document.hidden || onStage()) return;
    if (!over && ui().timesSaid() === said) return;
    clearInterval(watching);
    ui().showToolbar();
    window.SwiftSelect.events.rest();
  }, 120);
}
