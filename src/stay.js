/**
 * The capture toolbar, pinned. It lies on the page and does nothing there: no
 * crosshair, no frozen page, every press and key is the page's own. A key on it
 * starts something (Select, beside Visible, an area); it makes way for that,
 * and comes back when it is done, with its panel open if that was open, until
 * it is let go. It is pinned to this tab and this website: reloaded, or on the
 * site's next page, it is there again as it was; after another site it is not
 * (pins.js).
 *
 * A capture has many ends (a message, the Studio closed again, a selection
 * called off), so none of them has to know about this: ui.cleanup() is what
 * they all begin with, and from there on it is watched for.
 */
import { studioOpen } from "./run.js";
import { sendMessage, stillHere } from "./shared.js";
import { onStage } from "./clips/stage.js";
import { getOutputSettings } from "./capture/utils.js";
import { learnHabit } from "./habit.js";

let pinned = false;
let watching = 0;
/** How it lies here: kept with the pin. */
const lies = { place: null, panel: false, tab: "capture", used: "" };

const keep = (pin = { ...lies }) => void (stillHere() && sendMessage({ type: "pin-keep", pin }).catch(() => {}));

/** The bar was moved, or its panel opened, shut or turned to another tab. */
export function noteLies(more) {
  if (Object.entries(more).every(([k, v]) => lies[k] === v)) return;
  Object.assign(lies, more);
  if (pinned) keep();
}

const ui = () => window.SwiftSelect.ui;

export const staying = () => pinned;
/** The key of the bar that was pressed last: pinned, it has its name beside it. */
export const usedKey = () => lies.used;

export function setStaying(on) {
  pinned = on;
  if (!on) clearInterval(watching);
  ui().showStaying();
}

/** Pinned, whatever was being chosen is put down: the page is free. */
export function pinToolbar() {
  setStaying(true);
  keep();
  window.SwiftSelect.events.rest();
}

/**
 * Let go on its panel it is an open toolbar like any other, ready for an area;
 * `away`: it leaves with that. What is being chosen goes on, and the toolbar
 * with it, as if it had never been pinned.
 */
export function unpinToolbar({ away = false } = {}) {
  setStaying(false);
  keep(null);
  if (window.SwiftSelect.events.selecting()) return;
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

/**
 * This page has just come: is the toolbar pinned in this tab, to this site? Asked
 * again when Chrome brings a page back that it had put aside, for what changed meanwhile.
 *   lay({ place, panel, tab })   puts the bar and its panel as they were
 */
export async function stayOnSite(lay) {
  const look = async () => {
    if (!stillHere()) return;
    const pin = (await sendMessage({ type: "pin-here" }).catch(() => null))?.pin;
    if (!pin) return void (pinned && letGoHere());
    if (pinned || studioOpen()) return;
    await Promise.all([getOutputSettings(), learnHabit()]);
    // Something was started in the meantime: that goes first, it comes after.
    const busy = window.SwiftSelect.events.selecting() || onStage();
    Object.assign(lies, pin);
    lay(pin);
    pinned = true;
    if (busy) return ui().showStaying();
    ui().showToolbar();
    window.SwiftSelect.events.rest();
  };
  addEventListener("pageshow", (e) => e.persisted && look());
  await look();
}

function letGoHere() {
  setStaying(false);
  if (!window.SwiftSelect.events.selecting()) ui().putToolbarAway();
}
