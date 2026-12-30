/**
 * Your own looks: backdrop, window, spacing and shape, and the colour and
 * line the marks are drawn with, kept under a name on this device.
 */
import { icon, ink } from "../icons/index.js";
import { BACKGROUNDS, computeCanvasLayout, DEFAULT_FRAME, reanchorLayersForLayout, WINDOW_FRAMES } from "./model.js";
import { studio } from "./state.js";
import { stillHere } from "../shared.js";
import { hasWorkspaceContent, notify } from "./base.js";
import { commit } from "./content.js";
import { cssOf, miniWindow, syncFramePane } from "./designPanel.js";
import { pane } from "./parts.js";
import { chooseOpeningZoom } from "./stage.js";
import { applyStylePrefs, stylePrefsNow } from "./style.js";
import { chosenPicture, design } from "./target.js";

const KEY = "studioLooks";
const MOST = 24;
let looks = [];

/** What belongs to a look: all of the frame but the page's own title. */
function frameOf(frame) {
  const out = {};
  for (const key of Object.keys(DEFAULT_FRAME)) if (key !== "windowTitle" && frame[key] !== undefined) out[key] = frame[key];
  return out;
}

// After an update of SwiftSelect an open Studio goes on, but without storage.
const read = async () => !stillHere() ? looks : new Promise((done) => chrome.storage.local.get([KEY], (d) => done(chrome.runtime.lastError || !Array.isArray(d?.[KEY]) ? [] : d[KEY])));
const write = async (list) => stillHere() && new Promise((done) => chrome.storage.local.set({ [KEY]: list }, () => done(!chrome.runtime.lastError)));

/** The backdrop as a CSS background, for the small preview. */
function backdropCss(f) {
  if (f.customMode === "solid") return f.customColor;
  if (f.customMode === "linear") return `linear-gradient(${Number(f.customAngle) || 0}deg, ${f.customColor}, ${f.customColor2})`;
  return cssOf(BACKGROUNDS.find((b) => b.id === f.bgId)?.preview);
}

function card(look) {
  const wrap = document.createElement("div");
  wrap.className = "qs-own-look";
  const f = look.frame;
  wrap.innerHTML = `
    <button type="button" class="sp-card" data-own-look aria-pressed="false">
      <span class="sp-pic">${miniWindow(WINDOW_FRAMES.find((w) => w.id === f.windowStyle)?.id || "none")}<i class="sp-ink"></i></span>
      <b></b>
    </button>
    <button type="button" class="qs-own-drop">${ink("close")}</button>`;
  wrap.querySelector(".sp-pic").style.background = backdropCss(f);
  wrap.querySelector(".sp-ink").style.background = look.style?.color || "#FF3333";
  wrap.querySelector("b").textContent = look.name;
  const [use, drop] = wrap.querySelectorAll("button");
  drop.setAttribute("aria-label", `Remove ${look.name}`);
  use.addEventListener("click", () => wear(look));
  drop.addEventListener("click", async () => {
    const rest = (await read()).filter((l) => l.id !== look.id);
    if (!(await write(rest))) return notify("That look could not be removed", "error", "Reload the page and try again");
    looks = rest;
    show();
    notify(`Removed “${look.name}”`, "trash");
  });
  return wrap;
}

/** Dress the capture, and the marks that follow, in a look. */
function wear(look) {
  if (!hasWorkspaceContent()) return notify("Open a picture first", "addImage");
  if (chosenPicture()) {
    design().change((f) => Object.assign(f, frameOf({ ...DEFAULT_FRAME, ...look.frame }), { lookId: `own:${look.id}` }));
    return notify(`Applied “${look.name}”`, "palette");
  }
  const before = computeCanvasLayout(studio.doc);
  studio.doc.frame = { ...studio.doc.frame, ...frameOf({ ...DEFAULT_FRAME, ...look.frame }), lookId: `own:${look.id}` };
  studio.doc.layers = studio.doc.layers.filter((l) => !l.fromTemplate);
  reanchorLayersForLayout(studio.doc, before, computeCanvasLayout(studio.doc));
  if (look.style) {
    studio.stylePrefs = look.style;
    applyStylePrefs();
    studio.syncStylePopover();
  }
  studio.zoom = null;
  commit();
  chooseOpeningZoom();
  syncLooks();
  notify(`Applied “${look.name}”`, "palette");
}

/** Mark the look that is worn. */
export function syncLooks() {
  studio.rightDrawerEl?.querySelectorAll(".qs-own-look").forEach((el, i) => {
    const on = design().frame.lookId === `own:${looks[i]?.id}`;
    const btn = el.firstElementChild;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
}

function show() {
  const strip = studio.rightDrawerEl?.querySelector("#qs-own-looks");
  if (!strip) return;
  strip.replaceChildren(...looks.map(card));
  strip.hidden = !looks.length;
  strip.nextElementSibling.hidden = !!looks.length;
  syncFramePane();
}

export const LOOKS_HTML = pane(
  "Your looks",
  `<form class="sp-form" hidden>
      <input type="text" class="sp-field" maxlength="40" placeholder="Name of the look" aria-label="Name of the look" spellcheck="false" />
      <button type="submit" class="sp-key is-hued" data-hue="iris"><span>Save</span></button>
    </form>
    <div class="sp-cards" id="qs-own-looks" role="group" aria-label="Your looks" hidden></div>
    <p class="sp-hint">Like how it looks now? Save it, and dress the next picture in one click.</p>`,
  { cls: "is-own", keys: `<button type="button" class="sp-key" id="qs-look-save" aria-expanded="false" data-say="Save this look|Backdrop, window, spacing and the color of your marks">${icon("star")}<span>Save this</span></button>` },
);

export function wireLooks() {
  const el = studio.rightDrawerEl;
  const open = el.querySelector("#qs-look-save");
  const form = el.querySelector(".sp-form");
  const input = form.querySelector("input");
  const toggle = (on) => {
    form.hidden = !on;
    open.setAttribute("aria-expanded", String(on));
    if (on) input.focus();
  };
  open.addEventListener("click", () => {
    if (!hasWorkspaceContent()) return notify("Open a picture first", "addImage");
    studio.tip.hide();
    toggle(form.hidden);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    toggle(false);
    open.focus();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim().slice(0, 40);
    if (!name) return input.focus();
    // Read again: another tab may have saved one meanwhile. The same name is replaced.
    const others = (await read()).filter((l) => l.name.toLowerCase() !== name.toLowerCase());
    if (others.length >= MOST) return notify(`${MOST} looks is the most`, "warn", "Remove one first");
    const look = { id: Date.now().toString(36), name, frame: frameOf(design().frame), style: stylePrefsNow() };
    if (!(await write([look, ...others]))) return notify("The look could not be saved", "error");
    looks = [look, ...others];
    if (chosenPicture()) design().change((f) => (f.lookId = `own:${look.id}`));
    else studio.doc.frame.lookId = `own:${look.id}`;
    input.value = "";
    toggle(false);
    show();
    notify(`Saved “${name}”`, "palette", "One click on your next capture");
  });
  read().then((list) => {
    looks = list.filter((l) => l?.id && l.frame && typeof l.name === "string");
    show();
  });
}
