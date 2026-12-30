/**
 * Settings tab of the toolbar's panel: what SwiftSelect does on pages by itself,
 * whether or not anything is captured, a switch for each with a line that says
 * what it is; and SwiftSelect itself, with the way to all other settings. How
 * and what is captured, private details hidden for it too, is in the Capture tab.
 */
import { bead, ink } from "./icons/index.js";
import { bindSettings, choices, row } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";
import { leaveFor } from "./peek.js";

/** Its setting, sign, name, what it does; `more`: there is a sheet with the rest. */
const ON_PAGES = [
  ["videoSpeed", "speed", "Video speed and save", "On the video itself", true],
  ["imageKey", "download", "Save button on images", "Point at one: saved in full size"],
  ["voiceSave", "mic", "Save voice messages", "In Messenger and others"],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied and pinned"],
];
const line = ([key, sign, name, says, more]) => `<div class="qs-set-line"><span class="qs-set-name">${bead(sign)}<span><b>${name}</b><small>${says}</small></span></span>
  <button type="button" class="ss-switch" role="switch" data-toggle="${key}" aria-label="${name}"></button></div>${more ? optionsKey(key, name) : ""}`;

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-set-all">
      <section class="qs-pn-sheet" aria-labelledby="qs-set-pages"><h3 id="qs-set-pages">On every page</h3>${ON_PAGES.map(line).join("")}</section>
      <section class="qs-pn-sheet" aria-labelledby="qs-set-look"><h3 id="qs-set-look">SwiftSelect</h3>
        ${row("Theme", "", choices("userTheme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]]))}
        ${line(["toolbarShortcuts", "keyboard", "Single-key shortcuts", "With this toolbar open: W for text, A to annotate"])}
        <button type="button" class="qs-set-way" data-do="all">${bead("settings")}<span><b>All settings</b><small>Shortcuts, folders, colors</small></span>${ink("external")}</button>
      </section>
    </div>`;
  const all = root.firstElementChild;
  const on = (s) => s.clipShelf && !s.clipClosed;
  bindSettings(all, {
    read: { clipShelf: on },
    write: { clipShelf: (s) => (on(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) },
    render: (now) => (all.querySelector('[data-open="videoSpeed"] > span').textContent = standing.videoSpeed(now)),
  });
  mountStep(root, [all], "videoSpeed", { name: "Settings" });
  all.addEventListener("click", (e) => e.target.closest("button")?.dataset.do === "all" && leaveFor("open-settings"));
}
