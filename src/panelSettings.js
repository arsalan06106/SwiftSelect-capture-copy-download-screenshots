/**
 * Settings tab of the capture toolbar's panel: the settings people change
 * most, applied the moment they change, in the Settings page's own rows.
 * Shortcuts, retention and the file name template stay on that page.
 */
import { wantsCopy, wantsDownload, destinationFromToggles } from "./settings.js";
import { pickToolbarLook } from "./capture/utils.js";
import { rangeFill } from "./shared.js";
import { bindSettings, choices, flip, flips, row } from "./panelKit.js";

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-pn-sheet qs-pn-pairs">
      ${flips("After a capture", [
        ["copy", "copy", "Copy", "Copy", "It is on the clipboard at once."],
        ["download", "download", "Save file", "Save file", "It goes to your Downloads."],
        ["saveToGallery", "gallery", "Gallery", "Gallery", "It is kept in the Gallery."],
      ])}
      ${row("Theme", "", choices("userTheme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "System"]]))}
      ${row("Color", "", choices("uiColour", "Color", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]]))}
      ${row("Format", "", choices("outputFormat", "Format", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]]))}
      ${row("Delay", "", choices("captureDelay", "Delay", [["0", "Off"], ["3", "3 s"], ["5", "5 s"]]))}
      ${row("Full page", "", choices("captureSpeed", "Full page", [["fast", "Fast"], ["optimal", "Optimal"], ["lazy", "Lazy"]]))}
      ${row("Clipboard", "", flip("clipShelf", "clipboard", "On every page", "Clipboard on every page", "What you copied and pinned, at the edge of every page."))}
      ${row("Quality", "", '<div class="qs-pn-range"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div>', { cls: "qs-pn-quality" })}
    </div>`;

  const range = root.querySelector("[data-range]");
  const value = root.querySelector(".qs-pn-range output");
  const deliver = (copy, download) => ({ outputDestination: destinationFromToggles(copy, download) });
  const { save } = bindSettings(root, {
    read: {
      clipShelf: (s) => s.clipShelf && !s.clipClosed,
      copy: (s) => wantsCopy(s.outputDestination), download: (s) => wantsDownload(s.outputDestination),
    },
    write: {
      clipShelf: (s) => (s.clipShelf && !s.clipClosed ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }),
      copy: (s) => deliver(!wantsCopy(s.outputDestination), wantsDownload(s.outputDestination)),
      download: (s) => deliver(wantsCopy(s.outputDestination), !wantsDownload(s.outputDestination)),
    },
    render(now) {
      const lossless = now.outputFormat === "png";
      root.querySelector(".qs-pn-quality").classList.toggle("is-off", lossless);
      range.disabled = lossless;
      range.value = String(Math.round(now.outputQuality * 100));
      value.textContent = lossless ? "Lossless" : `${range.value}%`;
      rangeFill(range);
    },
    saved(patch) {
      if (!("uiColour" in patch)) return;
      // Show the change on this toolbar straight away.
      const guide = root.closest(".qs-guide");
      setTimeout(() => guide && (guide.dataset.look = pickToolbarLook()), 120);
    },
  });
  range.addEventListener("input", () => {
    value.textContent = `${range.value}%`;
    rangeFill(range);
  });
  range.addEventListener("change", () => save({ outputQuality: Number(range.value) / 100 }));
}
