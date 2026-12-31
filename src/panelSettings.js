/**
 * Settings tab of the toolbar's panel: what SwiftSelect does on pages by itself,
 * whether or not anything is captured, a switch for each with a line that says
 * what it is; what every picture is like; and SwiftSelect itself, with the way to
 * all other settings. What becomes of a capture, how its area is chosen and what
 * is hidden in it is in the Capture tab.
 */
import { bead, ink } from "./icons/index.js";
import { bindSettings, choices, line, row } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";
import { leaveFor } from "./peek.js";
import { rangeFill } from "./shared.js";

/** Its setting, sign, name, what it does; `more`: there is a sheet with the rest. */
const ON_PAGES = [
  ["videoSpeed", "speed", "Video speed and save", "On the video itself", true],
  ["imageKey", "download", "Save button on images", "Saved in full size"],
  ["voiceSave", "mic", "Save voice messages", "Messenger and others"],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied"],
];
export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-set-all">
      <section class="qs-pn-sheet" aria-labelledby="qs-set-pages"><h3 id="qs-set-pages">On every page</h3>${ON_PAGES.map(([key, sign, name, says, more]) => line(key, sign, name, says) + (more ? optionsKey(key, name) : "")).join("")}</section>
      <section class="qs-pn-sheet" aria-labelledby="qs-set-pictures"><h3 id="qs-set-pictures">Pictures</h3>
        ${row("File", "", choices("outputFormat", "Kind of file", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]]))}
        <div class="qs-pn-row qs-pn-quality"><div class="qs-pn-label"><b>Quality</b></div><div class="qs-pn-range"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div></div>
        ${line("capturePointer", "cursor", "Mouse pointer")}
      </section>
      <section class="qs-pn-sheet" aria-labelledby="qs-set-look"><h3 id="qs-set-look">SwiftSelect</h3>
        ${row("Theme", "", choices("userTheme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]]))}
      </section>
      <section class="qs-pn-sheet qs-set-foot">
        ${line("toolbarShortcuts", "keyboard", "Single-key shortcuts", "W for text, A to annotate")}
        <button type="button" class="qs-set-way" data-do="all">${bead("settings")}<span><b>All settings</b><small>Shortcuts, folders, colors</small></span>${ink("external")}</button>
      </section>
    </div>`;
  const all = root.firstElementChild;
  const range = all.querySelector("[data-range]");
  const on = (s) => s.clipShelf && !s.clipClosed;
  const { save } = bindSettings(all, {
    read: { clipShelf: on },
    write: { clipShelf: (s) => (on(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) },
    render(now) {
      all.querySelector('[data-open="videoSpeed"] > span').textContent = standing.videoSpeed(now);
      const lossless = now.outputFormat === "png"; // it has no quality to choose
      all.querySelector(".qs-pn-quality").classList.toggle("is-off", lossless);
      range.disabled = lossless;
      if (!range.matches(":active")) range.value = String(Math.round(now.outputQuality * 100));
      tell(lossless);
    },
  });
  const tell = (lossless = false) => {
    range.nextElementSibling.textContent = lossless ? "Full" : `${range.value}%`;
    rangeFill(range);
  };
  range.addEventListener("input", () => tell());
  range.addEventListener("change", () => save({ outputQuality: Number(range.value) / 100 }));
  mountStep(root, [all], "videoSpeed", { name: "Settings" });
  all.addEventListener("click", (e) => e.target.closest("button")?.dataset.do === "all" && leaveFor("open-settings"));
}
