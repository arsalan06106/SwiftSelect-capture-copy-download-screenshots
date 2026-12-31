/**
 * Capture tab of the toolbar's panel: all that has no key of its own on the
 * bar, in two rows, what belongs together melted into one (GROUPS); then one
 * line that says how things are set. It opens into what becomes of a capture,
 * how an area is chosen, and whether private details are hidden first, and is
 * folded again the next time the panel opens. Under it, bare and
 * always in view, what works on every page (panelPages.js). What is set
 * once and left alone (the kind of file, its quality, the pointer in it) is in
 * the Settings tab. What a recording takes in is asked where it starts
 * (capture/recordBar.js).
 */
import { run } from "./run.js";
import { bead, hueOf } from "./icons/index.js";
import { BAR_KEYS } from "./barKeys.js";
import { getOutputSettingsSync } from "./capture/utils.js";
import { onBar, pressKey } from "./toolbar.js";
import { startArranging } from "./arrange.js";
import { leaveFor } from "./peek.js";
import { attachTooltip } from "./tooltip.js";
import { SHAPES, parseSize } from "./area.js";
import { destinationFromToggles, wantsCopy, wantsDownload } from "./settings.js";
import { lensWanted } from "./magnifier.js";
import { foldLine, mountFolds } from "./panelFold.js";
import { bindSettings, choices, line } from "./panelKit.js";
import { mountStep, optionsKey, standing } from "./panelPage.js";
import { pagesPart, pagesRead, pagesWrite, showPages } from "./panelPages.js";

/** Sizes people are asked for: video, story, link preview, square post. */
const SIZES = ["1280x720", "1920x1080", "1200x630", "1080x1080"];

/** What belongs together flows into each other: how much of the page, when, marking up, places to go to. */
const GROUPS = [["capture-full", "several", "horizontal", "panel"], ["capture-text"], ["last", "timer"], ["record"], ["images", "videos", "gifs"], ["draw", "annotate", "studio"], ["gallery", "convert"], ["side"], ["arrange"]];
const PLACES = GROUPS.flat();
const placeOf = (tile) => tile.dataset.key || tile.dataset.area;
const groupOf = (tile) => GROUPS.findIndex((g) => g.includes(placeOf(tile)));
/** So many stand in a row at most. */
const WIDE = 6;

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
  const wanted = BAR_KEYS.filter((k) => k.id === also || (!bar.includes(k.id) && shown(k)));
  const there = new Map([...tools.querySelectorAll("[data-key]")].map((t) => [t.dataset.key, t]));
  if (wanted.length === there.size && wanted.every((k) => there.has(k.id))) return void (moved && join(tools));
  for (const { id, mode, icon, text, hint, now } of wanted) {
    const old = there.get(id);
    there.delete(id);
    if (old) continue;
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
  join(tools);
}

/** The groups in as few rows as they fit in, as even as they get; none is torn apart. */
function rowsOf(groups) {
  let best = null;
  const tryFrom = (at, rows) => {
    if (at === groups.length) {
      const cost = rows.length * 1000 + rows.reduce((sum, row) => sum + row.flat().length ** 2, 0);
      if (!best || cost < best.cost) best = { cost, rows };
      return;
    }
    for (let to = at + 1; to <= groups.length; to++) {
      const row = groups.slice(at, to);
      if (row.flat().length > WIDE) return;
      tryFrom(to, [...rows, row]);
    }
  };
  tryFrom(0, []);
  return best?.rows || [];
}

/** Every tile in its place, and between those of a group the liquid that joins them: from the colour of one into that of the next. */
function join(tools) {
  const all = [...tools.querySelectorAll(tools.closest(".qs-arrange") ? "[data-key]" : ".qs-pn-tool:not([hidden])")];
  const order = [...all].sort((a, b) => PLACES.indexOf(placeOf(a)) - PLACES.indexOf(placeOf(b)));
  if (order.some((tile, i) => tile !== all[i])) tools.append(...order);
  const groups = GROUPS.map((_, i) => order.filter((tile) => groupOf(tile) === i)).filter((g) => g.length);
  for (const row of rowsOf(groups)) {
    const n = row.flat().length;
    const span = n < 4 ? 15 : 60 / n; // of 60 columns; a short row stands in the middle
    row.flat().forEach((tile, i) => {
      tile.style.setProperty("--from", String((60 - n * span) / 2 + i * span + 1));
      tile.style.setProperty("--span", String(span));
      tile.dataset.row = String(Math.max(4, n)); // how far apart they are shapes the liquid
    });
    for (const group of row) group.forEach((tile, i) => melt(tile, group[i + 1]));
  }
}

function melt(tile, next) {
  let neck = tile.querySelector(".qs-pn-neck");
  if (!next) return neck?.remove();
  if (!neck) {
    neck = document.createElement("i");
    neck.className = "qs-pn-neck";
    neck.innerHTML = "<i></i>";
    tile.prepend(neck);
  }
  neck.firstChild.dataset.hue = next.dataset.hue;
}

const deliver = (copy, download) => ({ outputDestination: destinationFromToggles(copy, download) });

/** What can be on or off, down the two columns: [setting, sign, name, how the folded line says it]. */
const SET = [
  ["copy", "copy", "Copy it", "Copy"],
  ["download", "download", "Save as a file", "Save"],
  ["saveToGallery", "gallery", "Keep in the Gallery", "Gallery"],
  ["adjustFirst", "adjust", "Adjust before taking it", "Adjust"],
  ["magnifier", "magnifier", "Magnifier", "Magnifier"],
  ["hideLive", "hide", "Hide private details", "Private hidden"],
];
const AFTER = 3; // so many of them are about what becomes of it

export function mountCaptureTab(root) {
  root.innerHTML = `
    <div class="qs-pn-tools">${AREAS.map(([area, opens, sign, name]) => `<button type="button" class="qs-pn-tool qs-pn-area" data-area="${area}" data-opens="${opens}" data-hue="${hueOf(sign)}">${bead(sign)}<span><b>${name}</b></span></button>`).join("")}<button type="button" class="qs-pn-tool qs-pn-area" data-area="arrange" data-do="arrange" data-hue="${hueOf("sliders")}">${bead("sliders")}<span><b>Arrange</b></span></button></div>
    ${foldLine("capture", SET, `
        <div class="qs-fold-list">${SET.map(([key, sign, name]) => line(key, sign, name)).join("")}</div>
        <div class="qs-fold-foot"><b>Shape</b>${choices("areaShape", "Shape of the area", SHAPES.map(({ id, label }) => [id, label]))}${optionsKey("hideLive", "Hide private details")}</div>
        <div class="qs-pn-row qs-pn-size" hidden>
          <div class="qs-pn-fields">
            <input type="text" inputmode="numeric" maxlength="5" data-side="width" aria-label="Width in pixels">
            <span>×</span>
            <input type="text" inputmode="numeric" maxlength="5" data-side="height" aria-label="Height in pixels">
          </div>
          <div class="qs-pn-sizes">${SIZES.map((s) => `<button type="button" data-size="${s}">${s.replace("x", " × ")}</button>`).join("")}</div>
        </div>`)}
    ${pagesPart()}`;

  layTools(root.querySelector(".qs-pn-tools"));
  for (const [, opens, , name, says] of AREAS) attachTooltip(root.querySelector(`[data-opens="${opens}"]`), name, says, "", 700);
  attachTooltip(root.querySelector('[data-do="arrange"]'), "Arrange this toolbar", "A ready-made set, or key by key.", "", 700);
  const size = root.querySelector(".qs-pn-size");
  const inputs = [...size.querySelectorAll("input")];
  const say = mountFolds(root);
  const isOn = {
      magnifier: (s) => lensWanted(s.magnifier),
      copy: (s) => wantsCopy(s.outputDestination), download: (s) => wantsDownload(s.outputDestination),
  };
  const { save, settings } = bindSettings(root, {
    read: { ...isOn, ...pagesRead },
    write: {
      ...pagesWrite,
      magnifier: (s) => ({ magnifier: lensWanted(s.magnifier) ? "off" : "on" }),
      copy: (s) => deliver(!wantsCopy(s.outputDestination), wantsDownload(s.outputDestination)),
      download: (s) => deliver(wantsCopy(s.outputDestination), !wantsDownload(s.outputDestination)),
    },
    render(now) {
      root.querySelector('[data-open="hideLive"] > span').textContent = `Private: ${standing.hideLive(now).toLowerCase()}`;
      const on = SET.filter(([key]) => (isOn[key] ? isOn[key](now) : now[key]));
      const said = (part) => part.map(([, , , word]) => word);
      const shape = now.areaShape === "exact" ? now.areaSize.replace("x", " × ") : now.areaShape === "free" ? "Free shape" : now.areaShape;
      say("capture", {
        on: on.map(([key]) => key),
        name: said(on.filter((x) => SET.indexOf(x) < AFTER)).join(", ") || "Only shown",
        also: [shape, ...said(on.filter((x) => SET.indexOf(x) >= AFTER))].join(", "),
      });
      showPages(root, now);
      size.hidden = now.areaShape !== "exact";
      const sides = now.areaSize.split("x");
      inputs.forEach((input, i) => {
        if (!input.matches(":focus")) input.value = sides[i];
      });
      for (const b of size.querySelectorAll("[data-size]")) b.setAttribute("aria-pressed", String(b.dataset.size === now.areaSize));
    },
  });

  const all = [...root.children];
  for (const key of ["hideLive", "videoSpeed"]) mountStep(root, all, key, { name: "Capture" });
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
