/**
 * The capture toolbar, pinned. It makes way for every capture as always, and
 * comes back when that one is done, until it is let go or the page is left.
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
    // With no picture of the page: it is taken when it is wanted, for the
    // toolbar may stand there for a long time, and a message is in view now.
    ui().ensureUi({ kept: { frame: null, words: null } });
    window.SwiftSelect.events.addListeners();
  }, 120);
}
