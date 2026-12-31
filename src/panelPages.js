/**
 * What SwiftSelect does on pages by itself, whether or not anything is
 * captured. It stands bare in two tabs of the toolbar's panel, Capture and
 * Settings: here is what both are made of.
 */
import { line } from "./panelKit.js";
import { optionsKey, standing } from "./panelPage.js";

/** Its setting, sign, name, what it does. */
const ON_PAGES = [
  ["videoSpeed", "speed", "Video speed and save", "On the video itself"],
  ["imageKey", "download", "Save button on images", "Saved in full size"],
  ["voiceSave", "mic", "Save voice messages", "Messenger and others"],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied"],
  ["toolbarShortcuts", "keyboard", "Single-key shortcuts", "W for text, A to annotate"],
];

/** A part of a tab: its name and a line, no box. */
export const part = (name, inside, more = "") => `<section aria-label="${name}"><header class="qs-set-head"><h3>${name}</h3><i></i>${more}</header>${inside}</section>`;

export const pagesPart = () => part("On every page", `<div class="qs-set-list">${ON_PAGES.map(([key, sign, name, says]) => line(key, sign, name, says)).join("")}${optionsKey("videoSpeed", "Video speed and save")}</div>`);

// The clipboard is two settings: wanted, and not closed by hand.
const shelf = (s) => s.clipShelf && !s.clipClosed;
export const pagesRead = { clipShelf: shelf };
export const pagesWrite = { clipShelf: (s) => (shelf(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) };

/** After every change. */
export function showPages(root, now) {
  root.querySelector('[data-open="videoSpeed"] > span').textContent = `Video: ${standing.videoSpeed(now).toLowerCase()}`;
}
