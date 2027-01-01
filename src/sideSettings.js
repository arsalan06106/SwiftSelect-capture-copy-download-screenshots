/**
 * The settings changed most, in view at once in the side panel, above the ways
 * to all the others: the same as in the toolbar's panel, a line for each and no
 * box. Whose line has more to it leads there by its name.
 */
import { SHAPES } from "./area.js";
import { ON_PAGES, pagesRead, pagesWrite } from "./onPages.js";
import { bead, icon } from "./pageKit.js";
import { bindForm } from "./smart/forms.js";

const MORE = { videoSpeed: "hide:videoSpeed", hideLive: "hide:hideLive", voiceSave: "hide:voiceSave" };
/** The head of a part, in every view of the side panel: its name and a line. */
const part = (name, inside) => `<section class="side-part" aria-label="${name}"><h2>${name}<i></i></h2>${inside}</section>`;
const name = (key, sign, says) => {
  const inside = `${bead(sign)}<span>${says}</span>`;
  return MORE[key] ? `<button type="button" class="side-name" data-go="${MORE[key]}" aria-label="${says}: options">${inside}${icon("next")}</button>` : `<div class="side-name">${inside}</div>`;
};
const line = (key, sign, says) => `<div class="side-line">${name(key, sign, says)}<button type="button" class="ss-switch" role="switch" data-set="${key}" aria-label="${says}"></button></div>`;
const pick = (key, sign, says, options) => `<div class="side-line">${name(key, sign, says)}<div class="seg" role="radiogroup" aria-label="${says}" data-seg="${key}">${options.map(([v, t]) => `<button type="button" role="radio" data-value="${v}">${t}</button>`).join("")}</div></div>`;

export function mountQuick(before) {
  const root = document.createElement("div");
  root.className = "side-quick";
  root.innerHTML = [
    part("On every page", ON_PAGES.map(([key, sign, says]) => line(key, sign, says)).join("")),
    part("Captures", [
      pick("outputFormat", "file", "File", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]]),
      pick("areaShape", "region", "Shape", SHAPES.filter((s) => s.id !== "exact").map(({ id, label }) => [id, label])),
      line("adjustFirst", "adjust", "Adjust before taking it"),
      line("magnifier", "magnifier", "Magnifier"),
      line("capturePointer", "cursor", "Show the pointer"),
    ].join("")),
    part("Look", [
      pick("userTheme", "moon", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]]),
      pick("uiColour", "palette", "Color", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]]),
    ].join("")),
    part("All settings", ""),
  ].join("");
  before.before(root);
  bindForm(root, () => {}, {
    read: { ...pagesRead, magnifier: (s) => s.magnifier === "on" },
    write: { ...pagesWrite, magnifier: (s) => ({ magnifier: s.magnifier === "on" ? "off" : "on" }) },
  });
}
