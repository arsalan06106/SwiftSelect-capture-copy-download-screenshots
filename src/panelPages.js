/**
 * What SwiftSelect does on pages by itself, whether or not anything is
 * captured: the lower part of the Capture tab, always in view. Two of them have
 * more to choose, each behind a key at the end.
 */
import { ON_PAGES } from "./onPages.js";
import { line } from "./panelKit.js";
import { optionsKey } from "./panelPage.js";

const OPTIONS = [["videoSpeed", "Video"], ["hideLive", "Private"]];

/** A part of a tab: its name and a line, no box. */
export const part = (name, inside, more = "") => `<section aria-label="${name}"><header class="qs-set-head"><h3>${name}</h3><i></i>${more}</header>${inside}</section>`;

export const pagesPart = () => part("On every page", `<div class="qs-set-list">${ON_PAGES.map(([key, sign, name, says]) => line(key, sign, name, says)).join("")}<div class="qs-set-pick"><b>Options</b><div class="qs-set-keys">${OPTIONS.map(([key, name]) => optionsKey(key, name)).join("")}</div></div></div>`);
