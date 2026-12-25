/**
 * What the tabs of the toolbar's panel are made of: rows with a name on the
 * left and what it can be on the right, and the one listener that works them
 * all. What is on or off is a small key that glows (.ss-flip); what it does is
 * said in its tooltip, so it takes no room.
 *
 * A control says what it sets in its own markup:
 *   data-key + data-value    one of a few choices
 *   data-toggle              on or off
 */
import { getSettings, setSettings } from "./settings.js";
import { bead, hueOf } from "./icons/index.js";
import { glide } from "./jelly.js";
import { attachTooltip } from "./tooltip.js";

export const row = (name, says, control, { cls = "", attrs = "" } = {}) =>
  `<div class="qs-pn-row${cls ? ` ${cls}` : ""}"${attrs}><div class="qs-pn-label"><b>${name}</b>${says ? `<span>${says}</span>` : ""}</div>${control}</div>`;

export const choices = (key, name, options) =>
  `<div class="qs-pn-seg" role="radiogroup" aria-label="${name}" data-key="${key}">${options
    .map(([value, text]) => `<button type="button" role="radio" data-value="${value}">${text}</button>`)
    .join("")}</div>`;

export const toggle = (key, name) => `<button type="button" class="ss-switch" role="switch" aria-label="${name}" data-toggle="${key}"></button>`;

/** On or off as a key: `word` stands on it, `name` and `says` are its tooltip. */
export const flip = (key, icon, word, name, says) =>
  `<button type="button" class="ss-flip" role="switch" data-toggle="${key}" data-hue="${hueOf(icon)}" data-name="${name}" data-says="${says}" aria-label="${name}">${bead(icon)}<b>${word}</b></button>`;

export const flips = (name, all) => row(name, "", `<div class="qs-pn-flips" role="group" aria-label="${name}">${all.map((one) => flip(...one)).join("")}</div>`);

/**
 * Keep the controls in `root` and the settings the same, both ways, for as
 * long as the panel is there.
 *   read     { toggle: (settings) => is it on }, where that is not the setting itself
 *   write    { toggle: (settings) => what to save when it is pressed }
 *   render   (settings, root) after every change
 *   saved    (patch) after a change made here
 * Returns { save, settings() }.
 */
export function bindSettings(root, { read = {}, write = {}, render, saved } = {}) {
  let settings = null;
  const show = () => {
    for (const group of root.querySelectorAll("[data-key]")) {
      const value = String(settings[group.dataset.key]);
      for (const b of group.querySelectorAll("[data-value]")) {
        const on = b.dataset.value === value;
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      }
      glide(group, group.querySelector('[aria-checked="true"]'));
    }
    for (const b of root.querySelectorAll("[data-toggle]")) {
      const key = b.dataset.toggle;
      b.setAttribute("aria-checked", String(!!(read[key] ? read[key](settings) : settings[key])));
    }
    render?.(settings, root);
  };
  const save = (patch) => {
    settings = { ...settings, ...patch };
    show();
    setSettings(patch);
    saved?.(patch);
  };
  const choose = (b) => {
    const { key } = b.closest("[data-key]").dataset;
    save({ [key]: typeof settings[key] === "number" ? Number(b.dataset.value) : b.dataset.value });
  };

  for (const b of root.querySelectorAll("[data-says]")) attachTooltip(b, b.dataset.name, b.dataset.says, "", 500);
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !settings) return;
    if (b.dataset.value !== undefined && b.closest("[data-key]")) return choose(b);
    const key = b.dataset.toggle;
    if (key) save(write[key] ? write[key](settings) : { [key]: !settings[key] });
  });
  // One stop for Tab per group; the arrow keys go through its choices.
  root.addEventListener("keydown", (e) => {
    const group = e.target.closest("[data-key]");
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!group || !step || !settings) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...group.querySelectorAll("[data-value]")];
    const next = all.at((all.indexOf(e.target) + step) % all.length);
    choose(next);
    next.focus();
  });

  const load = () =>
    getSettings().then((now) => {
      settings = now;
      if (root.isConnected) show();
    });
  // Changed elsewhere: the Settings page, the right-click menu, another tab.
  const onChanged = (changes, area) => {
    if (!root.isConnected) return chrome.storage.onChanged.removeListener(onChanged);
    if (area === "local") load();
  };
  chrome.storage.onChanged.addListener(onChanged);
  load();
  return { save, settings: () => settings };
}
