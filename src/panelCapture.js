/**
 * Capture tab of the toolbar's panel: the ways to capture that have no key of
 * their own on the bar; then, with a switch for each, what becomes of a capture,
 * how an area is chosen, and whether private details are hidden first. The Gallery
 * and the Converter are places to go to, so they come last. What a
 * recording takes in is asked where it starts (capture/recordBar.js). At the
 * foot, no way to capture and so no tile like them: arranging the bar itself.
 */
import { run } from "./run.js";
import { bead, hueOf, ink } from "./icons/index.js";
import { BAR_KEYS, DEFAULT_BAR } from "./barKeys.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { onBar, pressKey } from "./toolbar.js";
import { startArranging } from "./arrange.js";
import { leaveFor } from "./peek.js";
import { attachTooltip } from "./tooltip.js";
import { rangeFill } from "./shared.js";
import { SHAPES, parseSize } from "./area.js";
import { destinationFromToggles, wantsCopy, wantsDownload } from "./settings.js";
import { lensWanted } from "./magnifier.js";
import { bindSettings, choices, line, row } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";

/** Sizes people are asked for: video, story, link preview, square post. */
const SIZES = ["1280x720", "1920x1080", "1200x630", "1080x1080"];

/** What marks up stands together; then the ones that never had a key on the bar, then the rest. */
const MARKS = ["draw", "annotate"];
const rank = ({ id }) => (MARKS.includes(id) ? MARKS.indexOf(id) : DEFAULT_BAR.includes(id) ? 4 : 3);
const ORDER = [...BAR_KEYS].sort((a, b) => rank(a) - rank(b));

/** Not ways to capture but places of SwiftSelect's own, each in a tab: [key, what it opens, sign, name, what is there]. */
const AREAS = [
  ["gallery", "open-gallery", "gallery", "Gallery", "All you captured, in a tab of its own."],
  ["studio", "studio", "addImage", "Own Picture", "Annotate a picture that isn't this page: paste, drop or open one, or start on an empty canvas."],
  ["convert", "open-convert", "convert", "Converter", "Images to any format, videos to MP3. In a tab of its own."],
];

/**
 * Tiles for all that does not stand on the bar. `now` is said on one while it
 * is what the pointer is for: those wait for the page to be pointed at, the
 * others start at once. `also` is shown although it is on the bar: it is on
 * its way there.
 */
export function layTools(tools, { also = "" } = {}) {
  const bar = onBar();
  // The side panel has its key in the head, the media have their tab, the Gallery and the Converter their tiles (AREAS): here
  // those only lie to be put on the bar, or when a small bar has no room.
  const shown = ({ id }) => (id !== "side" && !!tools.closest(".qs-arrange")) || (!AREAS.some(([area]) => area === id) && id !== "side" && (!["images", "videos", "gifs"].includes(id) || getOutputSettingsSync().barKeys.includes(id)));
  // Nor does a place that has its key on the bar need a tile too.
  let moved = false;
  for (const [id, opens] of AREAS) {
    const tile = tools.querySelector(`[data-opens="${opens}"]`);
    if (!tile || tile.hidden === bar.includes(id)) continue;
    tile.hidden = !tile.hidden;
    moved = true;
  }
  const wanted = ORDER.filter((k) => k.id === also || (!bar.includes(k.id) && shown(k)));
  const there = new Map([...tools.querySelectorAll("[data-key]")].map((t) => [t.dataset.key, t]));
  if (wanted.length === there.size && wanted.every((k) => there.has(k.id))) return void (moved && evenOut(tools));
  for (const { id, mode, icon, text, hint, now } of wanted) {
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
    tile.innerHTML = `${bead(icon)}<span><b>${text}</b>${now ? `<small class="qs-pn-now">${now}</small>` : ""}</span>`;
    attachTooltip(tile, text, hint, "", 700);
    tools.append(tile);
  }
  for (const gone of there.values()) gone.remove();
  tools.append(...tools.querySelectorAll(".qs-pn-area")); // always last
  evenOut(tools);
}

/** Rows of up to five, each in the middle, as even as they get. */
function evenOut(tools) {
  const all = [...tools.querySelectorAll(tools.closest(".qs-arrange") ? "[data-key]" : ".qs-pn-tool:not([hidden])")];
  const rows = Math.ceil(all.length / 5);
  const few = Math.floor(all.length / rows);
  const longer = all.length % rows; // so many rows have one more
  let at = 0;
  for (let r = 0; r < rows; r++) {
    const n = few + (r < longer ? 1 : 0);
    // Of the 60 columns each takes 12; the row begins so far in that it stands in the middle.
    for (let i = 0; i < n; i++) all[at++].style.setProperty("--from", String((60 - n * 12) / 2 + i * 12 + 1));
  }
}

const deliver = (copy, download) => ({ outputDestination: destinationFromToggles(copy, download) });

export function mountCaptureTab(root) {
  root.innerHTML = `
    <div class="qs-pn-tools">${AREAS.map(([, opens, sign, name]) => `<button type="button" class="qs-pn-tool qs-pn-area" data-opens="${opens}" data-hue="${hueOf(sign)}">${bead(sign)}<span><b>${name}</b></span></button>`).join("")}</div>
    <div class="qs-cap-how">
      <section class="qs-pn-sheet" aria-labelledby="qs-cap-after"><h3 id="qs-cap-after">After a capture</h3>
        ${line("copy", "copy", "Copy it")}
        ${line("download", "download", "Save as a file")}
        ${line("saveToGallery", "gallery", "Keep in the Gallery")}
        ${row("File", "", choices("outputFormat", "Kind of file", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]]))}
        <div class="qs-pn-row qs-pn-quality" hidden><div class="qs-pn-label"><b>Quality</b></div><div class="qs-pn-range"><input type="range" class="ss-range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality"><output></output></div></div>
      </section>
      <section class="qs-pn-sheet" aria-labelledby="qs-cap-area"><h3 id="qs-cap-area">Choosing an area</h3>
        ${line("adjustFirst", "adjust", "Adjust before taking it")}
        ${line("magnifier", "magnifier", "Magnifier")}
        ${line("capturePointer", "cursor", "Mouse pointer")}
        ${row("Shape", "", choices("areaShape", "Shape of the area", SHAPES.map(({ id, label }) => [id, label])))}
        <div class="qs-pn-row qs-pn-size" hidden>
          <div class="qs-pn-fields">
            <input type="text" inputmode="numeric" maxlength="5" data-side="width" aria-label="Width in pixels">
            <span>×</span>
            <input type="text" inputmode="numeric" maxlength="5" data-side="height" aria-label="Height in pixels">
          </div>
          <div class="qs-pn-sizes">${SIZES.map((s) => `<button type="button" data-size="${s}">${s.replace("x", " × ")}</button>`).join("")}</div>
        </div>
      </section>
      <section class="qs-pn-sheet qs-cap-hide">${line("hideLive", "hide", "Hide private details", "Blurs emails, numbers, names", optionsKey("hideLive", "Hide private details"))}</section>
    </div>
    <button type="button" class="qs-pn-end" data-do="arrange">${ink("sliders")}<b>Arrange this toolbar</b><span>A ready-made set, or key by key</span>${ink("next")}</button>`;

  layTools(root.querySelector(".qs-pn-tools"));
  for (const [, opens, , name, says] of AREAS) attachTooltip(root.querySelector(`[data-opens="${opens}"]`), name, says, "", 700);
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
      root.querySelector(".qs-pn-quality").hidden = lossless;
      if (!range.matches(":active")) range.value = String(Math.round(now.outputQuality * 100));
      range.nextElementSibling.textContent = `${range.value}%`;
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
    const { key, do: what, size: wanted, opens } = btn?.dataset || {};
    if (opens === "studio") run("studio");
    else if (opens) leaveFor(opens);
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
