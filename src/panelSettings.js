/**
 * Settings tab of the toolbar's panel, all of it in view, in four parts: how
 * pictures are taken, recordings, what is kept, and how SwiftSelect looks, with
 * the way to all other settings. What becomes of a capture, how its area is
 * chosen and what works on every page is in the Capture tab, and nothing is in
 * both. What could throw something away (how long captures are kept) is not
 * here, where a slip is easy.
 */
import { white } from "./icons/index.js";
import { bindSettings, choices, line } from "./panelKit.js";
import { part } from "./panelPages.js";
import { leaveFor } from "./peek.js";
import { rangeFill } from "./shared.js";

/** What a name leaves open. */
const TIPS = {
  captureDelay: "Counts down before a visible, full-page or full-width capture.",
  captureSpeed: "Optimal suits most pages. Lazy scrolls first and waits for late images; Fast can dull colors on very long ones.",
  actionClick: "What a click on SwiftSelect's icon in Chrome opens: choosing an area, the menu, or the side panel.",
  recordCount: "Counted down before a recording begins.",
  uiColour: "Dynamic picks a fresh one every half hour, Calm keeps one, Plain has none.",
};
const pick = (key, name, says, options) => `<div class="qs-set-pick"><b${TIPS[key] ? ` data-name="${name}" data-says="${TIPS[key]}"` : ""}>${name}</b>${choices(key, says, options)}</div>`;

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-set-all">
      ${part("Pictures", `<div class="qs-set-list">
        ${pick("outputFormat", "File", "Kind of file", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]])}
        <div class="qs-set-pick qs-pn-quality"><b>Quality</b><div class="qs-pn-range"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div></div>
        ${line("capturePointer", "cursor", "Show the pointer")}
        ${pick("captureDelay", "Delay", "Seconds before a capture", [["0", "None"], ["3", "3 sec"], ["5", "5 sec"]])}
        ${pick("captureSpeed", "Full page", "Pace of a full-page capture", [["fast", "Fast"], ["optimal", "Optimal"], ["lazy", "Lazy"]])}
        ${line("keepText", "text", "Find by its words")}</div>`)}
      ${part("Recordings", `<div class="qs-set-list" style="--rows: 2">
        ${pick("recordCount", "Count", "Seconds counted down before it begins", [["0", "None"], ["3", "3 sec"], ["5", "5 sec"]])}
        ${line("recordSound", "sound", "Sound of the tab")}
        ${line("recordClicks", "cursor", "Ring on every click")}
        ${line("recordSmooth", "film", "Extra smooth, 60 fps")}</div>`)}
      ${part("Clipboard and files", `<div class="qs-set-list" style="--rows: 2">
        ${line("clipAll", "clipboard", "Remember what I copy")}
        ${line("clipFly", "sparkle", "Copies fly into it")}
        ${line("imageBySite", "folder", "A folder for each site")}
        ${line("autoSaveConvertedToGallery", "gallery", "Keep converted files")}</div>`)}
      ${part("Look and keys", `<div class="qs-set-list" style="--rows: 2">
        ${pick("userTheme", "Theme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]])}
        ${pick("actionClick", "Icon", "A click on SwiftSelect's icon", [["region", "Select"], ["menu", "Menu"], ["side", "Side"]])}
        ${pick("uiColour", "Color", "Color of the glass", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]])}
        ${line("editorShortcuts", "keyboard", "Single keys in the editor")}</div>`,
        `<button type="button" class="qs-set-way ss-tinted" data-hue="iris" data-do="all">${white("settings")}<span>All settings</span></button>`)}
    </div>`;
  const all = root.firstElementChild;
  const range = all.querySelector("[data-range]");
  const { save } = bindSettings(all, {
    write: { clipAll: (s) => ({ clipAll: !s.clipAll, ...(s.clipAll && { clipAsked: true }) }) },
    render(now) {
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
  all.addEventListener("click", (e) => e.target.closest("button")?.dataset.do === "all" && leaveFor("open-settings"));
}
