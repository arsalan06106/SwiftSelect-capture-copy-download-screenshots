/**
 * Capture tab of the toolbar's panel: the ways to capture that have no key
 * of their own on the bar, how the next selection behaves, and what is hidden
 * on the page before anything is taken of it.
 */
import { bead, hueOf } from "./icons/index.js";
import { BAR_KEYS, DEFAULT_BAR } from "./barKeys.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { onBar, pressKey } from "./toolbar.js";
import { startArranging } from "./arrange.js";
import { rangeFill } from "./shared.js";
import { SHAPES, parseSize } from "./area.js";
import { destinationFromToggles, wantsCopy, wantsDownload } from "./settings.js";
import { lensWanted } from "./magnifier.js";
import { bindSettings, choices, flip, flips, row } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";

/** Sizes people are asked for: video, story, link preview, square post. */
const SIZES = ["1280x720", "1920x1080", "1200x630", "1080x1080"];

/** The first in line are the ones that never had a key on the bar. */
const ORDER = [...BAR_KEYS.filter((k) => !DEFAULT_BAR.includes(k.id)), ...BAR_KEYS.filter((k) => DEFAULT_BAR.includes(k.id))];

/**
 * Tiles for all that does not stand on the bar. `now` is said on one while it
 * is what the pointer is for: those wait for the page to be pointed at, the
 * others start at once. `also` is shown although it is on the bar: it is on
 * its way there.
 */
export function layTools(tools, { also = "" } = {}) {
  const bar = onBar();
  // The side panel has its key in the head, the Gallery and the media have their tabs: here
  // those only lie to be put on the bar, or when a small bar has no room.
  const shown = ({ id }) => !["side", "gallery", "images", "videos", "gifs"].includes(id) || !!tools.closest(".qs-arrange") || getOutputSettingsSync().barKeys.includes(id);
  const wanted = ORDER.filter((k) => k.id === also || (!bar.includes(k.id) && shown(k)));
  const there = new Map([...tools.querySelectorAll("[data-key]")].map((t) => [t.dataset.key, t]));
  if (wanted.length === there.size && wanted.every((k) => there.has(k.id))) return;
  for (const { id, mode, icon, text, says, now } of wanted) {
    const old = there.get(id);
    there.delete(id);
    if (old) {
      tools.append(old);
      continue;
    }
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "qs-pn-tool";
    Object.assign(tile.dataset, { key: id, mode: mode || id, hue: hueOf(icon) });
    if (now) tile.setAttribute("aria-pressed", "false");
    tile.innerHTML = `${bead(icon)}<span><b>${text}</b><small>${says}</small>${now ? `<small class="qs-pn-now">${now}</small>` : ""}</span>`;
    tools.append(tile);
  }
  for (const gone of there.values()) gone.remove();
  // Always the last: what puts these on the bar.
  let end = tools.querySelector(".qs-pn-end");
  if (!end) {
    end = document.createElement("button");
    end.type = "button";
    end.className = "qs-pn-tool qs-pn-end";
    Object.assign(end.dataset, { do: "arrange", hue: "slate" });
    end.innerHTML = `${bead("sliders")}<span><b>Arrange</b><small>This toolbar</small></span>`;
  }
  tools.append(end);
  evenOut(tools);
}

/** Rows of four or three, as even as they get: no hole, and no tile larger than the others. */
function evenOut(tools) {
  const all = [...tools.children].filter((t) => !(t.matches(".qs-pn-end") && tools.closest(".qs-arrange")));
  const rows = Math.ceil(all.length / 4);
  const few = Math.floor(all.length / rows);
  const longer = all.length % rows; // so many rows have one more
  all.forEach((tile, i) => tile.style.setProperty("--span", String(12 / (i < longer * (few + 1) ? few + 1 : few))));
}

const deliver = (copy, download) => ({ outputDestination: destinationFromToggles(copy, download) });

export function mountCaptureTab(root) {
  root.innerHTML = `
    <div class="qs-pn-tools"></div>
    <div class="qs-pn-sheet">
      ${flips("After capture", [
        ["copy", "copy", "Copy", "Copy", "It is on the clipboard at once."],
        ["download", "download", "Save file", "Save file", "It goes to your Downloads."],
        ["saveToGallery", "gallery", "Gallery", "Gallery", "It is kept in the Gallery."],
      ])}
      ${row("File", "", `${choices("outputFormat", "Kind of file", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]])}<div class="qs-pn-range qs-pn-quality"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div>`, { cls: "qs-pn-file" })}
      ${row("Shape", "", choices("areaShape", "Shape of the area", SHAPES.map(({ id, label }) => [id, label])))}
      <div class="qs-pn-row qs-pn-size" hidden>
        <div class="qs-pn-fields">
          <input type="text" inputmode="numeric" maxlength="5" data-side="width" aria-label="Width in pixels">
          <span>×</span>
          <input type="text" inputmode="numeric" maxlength="5" data-side="height" aria-label="Height in pixels">
        </div>
        <div class="qs-pn-sizes">${SIZES.map((s) => `<button type="button" data-size="${s}">${s.replace("x", " × ")}</button>`).join("")}</div>
      </div>
      ${flips("Selecting", [
        ["adjustFirst", "adjust", "Adjust first", "Adjust first", "Let go, fine-tune the area, then take it."],
        ["magnifier", "magnifier", "Magnifier", "Magnifier", "Exact pixels and their color by the pointer."],
        ["capturePointer", "cursor", "Pointer", "The pointer in the picture", "The mouse pointer is in it, where it was on the page."],
      ])}
      ${row("Private details", "", `<div class="qs-pn-hide">${optionsKey("hideLive", "Hide private details")}${flip("hideLive", "hide", "Hide", "Hide private details", "Emails, numbers and names are blurred on the page, before you capture, record or share it.")}</div>`)}
      ${flips("Recording", [
        ["recordSound", "sound", "Sound", "Tab sound", "What the tab plays goes into the video."],
        ["recordVoice", "mic", "Voice", "Your voice", "The microphone goes into it, once you allow it."],
        ["recordCamera", "webcam", "Camera", "Your camera", "You, live in it, once you allow it."],
        ["recordClicks", "cursor", "Clicks", "Show clicks", "A ring marks each click."],
      ])}
    </div>`;

  layTools(root.querySelector(".qs-pn-tools"));
  const range = root.querySelector("[data-range]");
  const size = root.querySelector(".qs-pn-size");
  const inputs = [...size.querySelectorAll("input")];
  const { save, settings } = bindSettings(root, {
    read: {
      magnifier: (s) => lensWanted(s.magnifier),
      copy: (s) => wantsCopy(s.outputDestination), download: (s) => wantsDownload(s.outputDestination),
    },
    write: {
      magnifier: (s) => ({ magnifier: lensWanted(s.magnifier) ? "off" : "on" }),
      copy: (s) => deliver(!wantsCopy(s.outputDestination), wantsDownload(s.outputDestination)),
      download: (s) => deliver(wantsCopy(s.outputDestination), !wantsDownload(s.outputDestination)),
    },
    render(now) {
      const lossless = now.outputFormat === "png"; // it has no quality to choose
      range.parentElement.classList.toggle("is-off", lossless);
      range.disabled = lossless;
      if (!range.matches(":active")) range.value = String(Math.round(now.outputQuality * 100));
      range.nextElementSibling.textContent = lossless ? "Lossless" : `${range.value}%`;
      rangeFill(range);
      root.querySelector('[data-open="hideLive"] > span').textContent = standing.hideLive(now);
      size.hidden = now.areaShape !== "exact";
      const sides = now.areaSize.split("x");
      inputs.forEach((input, i) => {
        if (!input.matches(":focus")) input.value = sides[i];
      });
      for (const b of size.querySelectorAll("[data-size]")) b.setAttribute("aria-pressed", String(b.dataset.size === now.areaSize));
    },
  });

  mountStep(root, [...root.children], "hideLive", { name: "Capture" });
  range.addEventListener("input", () => {
    range.nextElementSibling.textContent = `${range.value}%`;
    rangeFill(range);
  });
  range.addEventListener("change", () => save({ outputQuality: Number(range.value) / 100 }));
  root.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    const { key, do: what, size: wanted } = btn?.dataset || {};
    if (key) pressKey(key, btn);
    if (what === "arrange") startArranging(root);
    if (wanted && settings()) save({ areaSize: wanted });
  });
  for (const input of inputs) {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "");
      const wanted = inputs.map((i) => Number(i.value)).join("x");
      const ok = !!parseSize(wanted);
      size.classList.toggle("is-wrong", !ok);
      if (ok) save({ areaSize: wanted });
    });
    // Leaving with half a number brings the last good size back.
    input.addEventListener("blur", () => {
      size.classList.remove("is-wrong");
      const sides = settings().areaSize.split("x");
      inputs.forEach((each, i) => (each.value = sides[i]));
    });
    // What is typed here is not a shortcut of the page.
    for (const type of ["keydown", "keypress", "keyup"]) input.addEventListener(type, (e) => e.key !== "Escape" && e.stopPropagation());
  }
}
