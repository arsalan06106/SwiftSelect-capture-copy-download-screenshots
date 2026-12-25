/**
 * Capture tab of the toolbar's panel: the ways to capture that have no key
 * of their own on the bar, and how the next selection behaves.
 */
import { bead, hueOf, icon as sign } from "./icons/index.js";
import { BAR_KEYS, DEFAULT_BAR } from "./barKeys.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { onBar, pressKey } from "./toolbar.js";
import { startArranging } from "./arrange.js";
import { SHAPES, parseSize } from "./area.js";
import { lensWanted } from "./magnifier.js";
import { bindSettings, choices, flips, row } from "./panelKit.js";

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
  // The panel's own Converter key and Gallery tab are right above: here those
  // two only lie to be put on the bar, or when a small bar has no room.
  const shown = ({ id }) => !["convert", "gallery"].includes(id) || !!tools.closest(".qs-arrange") || getOutputSettingsSync().barKeys.includes(id);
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
  // Always the last, and no tile like the others: it takes no picture, it is
  // where the bar is set up. A bare sign, and a way in.
  if (!tools.querySelector('[data-do="arrange"]')) {
    tools.insertAdjacentHTML("beforeend", `<button type="button" class="qs-pn-tool" data-do="arrange" data-hue="slate">${sign("sliders").replace(/data-hue="\w+"/, `data-hue="slate"`)}<span><b>Arrange</b><small>Bar settings</small></span>${sign("next")}</button>`);
  }
  tools.append(tools.querySelector('[data-do="arrange"]'));
}

export function mountCaptureTab(root) {
  root.innerHTML = `
    <div class="qs-pn-tools"></div>
    <div class="qs-pn-sheet">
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
      ])}
      ${flips("Recording", [
        ["recordSound", "sound", "Sound", "Tab sound", "What the tab plays goes into the video."],
        ["recordVoice", "mic", "Voice", "Your voice", "The microphone goes into it, once you allow it."],
        ["recordCamera", "webcam", "Camera", "Your camera", "You, live in it, once you allow it."],
        ["recordClicks", "cursor", "Clicks", "Show clicks", "A ring marks each click."],
      ])}
    </div>`;

  layTools(root.querySelector(".qs-pn-tools"));
  const size = root.querySelector(".qs-pn-size");
  const inputs = [...size.querySelectorAll("input")];
  const { save, settings } = bindSettings(root, {
    read: { magnifier: (s) => lensWanted(s.magnifier) },
    write: { magnifier: (s) => ({ magnifier: lensWanted(s.magnifier) ? "off" : "on" }) },
    render(now) {
      size.hidden = now.areaShape !== "exact";
      const sides = now.areaSize.split("x");
      inputs.forEach((input, i) => {
        if (!input.matches(":focus")) input.value = sides[i];
      });
      for (const b of size.querySelectorAll("[data-size]")) b.setAttribute("aria-pressed", String(b.dataset.size === now.areaSize));
    },
  });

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
