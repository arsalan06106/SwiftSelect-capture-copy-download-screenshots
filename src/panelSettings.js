/**
 * Settings tab of the toolbar's panel, all of it in view, in three parts: what
 * SwiftSelect does on pages by itself, whether or not anything is captured;
 * how pictures are taken and what kind of file they are; how it looks, with the
 * way to all other settings. What becomes of a capture, how its area is chosen
 * and what is hidden in it is in the Capture tab. What could throw something
 * away (how long captures are kept) is not here, where a slip is easy.
 */
import { white } from "./icons/index.js";
import { bindSettings, choices, line } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";
import { leaveFor } from "./peek.js";
import { rangeFill } from "./shared.js";

/** Its setting, sign, name, what it does. */
const ON_PAGES = [
  ["videoSpeed", "speed", "Video speed and save", "On the video itself"],
  ["imageKey", "download", "Save button on images", "Saved in full size"],
  ["voiceSave", "mic", "Save voice messages", "Messenger and others"],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied"],
  ["toolbarShortcuts", "keyboard", "Single-key shortcuts", "W for text, A to annotate"],
];
const part = (name, inside, more = "") => `<section aria-label="${name}"><header class="qs-set-head"><h3>${name}</h3><i></i>${more}</header>${inside}</section>`;
/** What a name leaves open. */
const TIPS = {
  captureDelay: "Counts down before a visible, full-page or full-width capture.",
  captureSpeed: "Optimal suits most pages. Lazy scrolls first and waits for late images; Fast can dull colors on very long ones.",
  uiColour: "Dynamic picks a fresh one every half hour, Calm keeps one, Plain has none.",
};
const pick = (key, name, says, options) => `<div class="qs-set-pick"><b${TIPS[key] ? ` data-name="${name}" data-says="${TIPS[key]}"` : ""}>${name}</b>${choices(key, says, options)}</div>`;

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-set-all">
      ${part("On every page", `<div class="qs-set-list">${ON_PAGES.map(([key, sign, name, says]) => line(key, sign, name, says)).join("")}${optionsKey("videoSpeed", "Video speed and save")}</div>`)}
      ${part("Pictures", `<div class="qs-set-list">
        ${pick("outputFormat", "File", "Kind of file", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]])}
        <div class="qs-set-pick qs-pn-quality"><b>Quality</b><div class="qs-pn-range"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div></div>
        ${line("capturePointer", "cursor", "Show the pointer")}
        ${pick("captureDelay", "Delay", "Seconds before a capture", [["0", "None"], ["3", "3 sec"], ["5", "5 sec"]])}
        ${pick("captureSpeed", "Full page", "Pace of a full-page capture", [["fast", "Fast"], ["optimal", "Optimal"], ["lazy", "Lazy"]])}
        ${line("keepText", "text", "Find by its words")}</div>`)}
      ${part("Look", `<div class="qs-set-list">
        ${pick("userTheme", "Theme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]])}
        ${pick("uiColour", "Color", "Color of the glass", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]])}</div>`,
        `<button type="button" class="qs-set-way ss-tinted" data-hue="iris" data-do="all">${white("settings")}<span>All settings</span></button>`)}
    </div>`;
  const all = root.firstElementChild;
  const range = all.querySelector("[data-range]");
  const on = (s) => s.clipShelf && !s.clipClosed;
  const { save } = bindSettings(all, {
    read: { clipShelf: on },
    write: { clipShelf: (s) => (on(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) },
    render(now) {
      all.querySelector('[data-open="videoSpeed"] > span').textContent = `Video: ${standing.videoSpeed(now).toLowerCase()}`;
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
