/**
 * Capture tab of the toolbar's panel: the ways to capture that have no key
 * of their own on the bar, and how the next selection behaves.
 */
import { bead, hueOf } from "./icons/index.js";
import { ACTIONS } from "./actions.js";
import { SHAPES, parseSize } from "./area.js";
import { lensWanted } from "./magnifier.js";
import { bindSettings, choices, row, toggle } from "./panelKit.js";
import { run } from "./run.js";

/**
 * `now` is said on the key while it is the one in use: those wait for the
 * page to be pointed at. The others start at once.
 */
const TOOLS = [
  { mode: "several", icon: "several", says: "In one picture", now: "Drag the first" },
  { mode: "panel", icon: "panel", says: "Long chat, code", now: "Now click on it" },
  { mode: "last", icon: "repeat", says: "The same spot" },
  { mode: "horizontal", icon: "across", says: "Past the edge" },
  { mode: "timer", icon: "timer", says: "Time for a menu" },
  { mode: "record", icon: "record", says: "The tab or an area" },
];

/** Sizes people are asked for: video, story, link preview, square post. */
const SIZES = ["1280x720", "1920x1080", "1200x630", "1080x1080"];

const tool = ({ mode, icon, says, now }) => {
  const { menu, short } = ACTIONS.find((a) => a.mode === mode);
  return `<button type="button" class="qs-pn-tool" data-mode="${mode}" data-hue="${hueOf(icon)}"${now ? ' aria-pressed="false"' : ""}>
    ${bead(icon)}
    <span><b>${short || menu}</b><small>${says}</small>${now ? `<small class="qs-pn-now">${now}</small>` : ""}</span></button>`;
};

export function mountCaptureTab(root) {
  root.innerHTML = `
    <div class="qs-pn-tools">${TOOLS.map(tool).join("")}</div>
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
      ${row("Adjust first", "Let go, fine-tune the area, then take it", toggle("adjustFirst", "Adjust first"))}
      ${row("Magnifier", "Exact pixels and their color by the pointer", toggle("magnifier", "Magnifier"))}
      ${row("Tab sound", "What the tab plays goes into a recording", toggle("recordSound", "Tab sound"))}
      ${row("Your voice", "The microphone goes into it, once you allow it", toggle("recordVoice", "Your voice"))}
      ${row("Show clicks", "A ring marks each click in a recording", toggle("recordClicks", "Show clicks"))}
    </div>`;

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
    const { mode, size: wanted } = e.target.closest("button")?.dataset || {};
    // Pressed again, a way of choosing is put down: back to a plain area.
    if (mode) run(e.target.closest("button").getAttribute("aria-pressed") === "true" ? "region" : mode);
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
