/**
 * Drawing on the page itself, for whoever watches along: in a call, a lesson,
 * a film. The Studio's bar lies on the live page, which goes on as it is.
 *
 *   mouse     the page has the pointer: it is scrolled, clicked and typed in
 *             as ever. What was drawn stays on what it was drawn on
 *   a tool    the pointer draws (ink.js, the Studio's own marks)
 *
 * It stays until it is closed, also on the next page of this tab: the worker
 * remembers that (drawing.js). It is never in a picture; the marks are.
 *
 *   drawOnPage({ quiet })   show it; pressed again: from drawing to the
 *                           pointer, and back. `quiet`: with the pointer
 */
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { bead, hueOf, icon } from "../icons/index.js";
import { glide, jellyIn, jellyOut, softBody, wobble } from "../jelly.js";
import { reveal } from "../motion.js";
import { COLOR_NAMES } from "../editor/catalog.js";
import { attachTooltip, hideCustomTooltip } from "../tooltip.js";
import { getSettings, setSettings } from "../settings.js";
import { sendMessage } from "../shared.js";
import { toTop } from "../top.js";
import { MORE_TOOLS, openInk, TOOLS } from "./ink.js";
import { captureVisible } from "./region.js";
import { drawInFilm } from "./film.js";

const COLOURS = ["#FF3333", "#FF9500", "#FFCC00", "#10B981", "#007AFF", "#8B5CF6", "#FFFFFF", "#16171D"];
const WIDTHS = [[3, "Fine"], [5, "Medium"], [9, "Bold"]];
const BOARDS = [["", "The page"], ["light", "White board"], ["dark", "Dark board"]];
const EDGE = 12;
const PLACE = "drawBarAt"; // { x, y } from 0 to 1, in this browser

const tool = (attrs, sign, label, hue = hueOf(sign)) => `<button type="button" class="ss-tool" data-hue="${hue}" aria-label="${label}" ${attrs}>${icon(sign).replace(/data-hue="\w+"/, `data-hue="${hue}"`)}</button>`;
const ALL = [...TOOLS, ...MORE_TOOLS];

let bar = null;

export async function drawOnPage({ quiet = false } = {}) {
  if (drawInFilm()) return; // the recorder has its own brushes
  if (bar) return bar.turn(quiet ? false : !bar.drawing());
  const [{ pageInk }, { [PLACE]: at }] = await Promise.all([getSettings(), chrome.storage.local.get(PLACE)]);
  if (bar) return;
  bar = open(pageInk, at, quiet);
  sendMessage({ type: "draw-stays", on: true });
}

/** Off the page at once, with what was drawn on it. */
export const stopDrawing = () => bar?.close({ still: true });

function open(how, at, quiet) {
  const ink = openInk({
    more: MORE_TOOLS,
    onChange: tell,
    onEnd: () => turn(false),
    // While a stroke is pulled the bar is only a shadow, and it goes under it.
    onStroke: (on) => el.classList.toggle("is-passed", on),
  });
  const { host, el } = makeShadowOverlay("qs-draw");
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "Draw on the page");
  el.innerHTML = `
    <div class="qs-draw-row">
      <span class="qs-draw-grip" aria-hidden="true">${icon("grip")}</span>
      <div class="qs-draw-tools ss-tools" role="radiogroup" aria-label="Draw with">
        ${tool('role="radio" data-tool="mouse"', "cursor", "Use the page")}
        <i class="qs-draw-gap"></i>
        ${ALL.map(({ id, icon: sign, name }) => tool(`role="radio" data-tool="${id}"`, sign, name)).join("")}
      </div>
      <i class="qs-draw-gap"></i>
      <button type="button" class="ss-gem" data-do="paint" aria-expanded="false" aria-label="Colour and more"></button>
      <div class="qs-draw-does ss-tools">
        ${tool('data-do="undo"', "undo", "Undo")}
        ${tool('data-do="clear"', "trash", "Wipe it all")}
        ${tool('data-do="picture"', "camera", "Take a picture")}
        ${tool('data-do="fold"', "chevron", "Make it small")}
        ${tool('data-do="close"', "close", "Close")}
      </div>
    </div>
    <div class="qs-draw-tray" hidden>
      <div class="qs-draw-colours" role="radiogroup" aria-label="Colour">
        ${COLOURS.map((c) => `<button type="button" role="radio" class="ss-gem" data-colour="${c}" aria-label="${COLOR_NAMES[c]}" style="--gem:${c}"></button>`).join("")}
      </div>
      <div class="qs-dock-widths ss-tools" role="radiogroup" aria-label="Thickness">
        ${WIDTHS.map(([w, name]) => `<button type="button" role="radio" class="ss-tool" data-hue="iris" data-width="${w}" aria-label="${name}"><i style="--w:${w + 2}px"></i></button>`).join("")}
      </div>
      <button type="button" class="qs-draw-fades" role="switch" aria-label="Marks fade by themselves"><span>Fades</span><i class="ss-switch"></i></button>
      <div class="qs-draw-boards ss-tools" role="radiogroup" aria-label="Draw on">
        ${BOARDS.map(([id, name]) => tool(`role="radio" data-board="${id}" aria-checked="${!id}"`, id ? "board" : "globe", name, { "": "sky", light: "amber", dark: "slate" }[id])).join("")}
      </div>
    </div>
    <button type="button" class="qs-draw-drop" aria-label="Open the brushes" hidden>${bead("brush")}</button>`;
  const $ = (sel) => el.querySelector(sel);
  const $$ = (sel) => [...el.querySelectorAll(sel)];
  let drawing = false;
  let small = false;
  let place = { x: 0.5, y: 0, ...at };
  applyElementTheme(el, currentUserTheme);

  // ── Where it lies ──
  const free = (all, size) => Math.max(0, all - size - 2 * EDGE);
  function lay() {
    el.style.left = `${Math.round(EDGE + free(innerWidth, el.offsetWidth) * place.x)}px`;
    el.style.top = `${Math.round(EDGE + free(innerHeight, el.offsetHeight) * place.y)}px`;
    // The tray opens to where there is room.
    el.classList.toggle("is-low", place.y > 0.5);
  }

  // ── What it says ──
  function tell(now = ink.now(), part = null) {
    if (part) setSettings({ pageInk: { tool: now.tool, color: now.color, width: now.width, fade: now.fade } });
    const chosen = drawing ? now.tool : "mouse";
    for (const b of $$("[data-tool]")) b.setAttribute("aria-checked", String(b.dataset.tool === chosen));
    for (const b of $$("[data-colour]")) b.setAttribute("aria-checked", String(b.dataset.colour === now.color));
    for (const b of $$("[data-width]")) b.setAttribute("aria-checked", String(Number(b.dataset.width) === now.width));
    $("[data-do=paint]").style.setProperty("--gem", now.color);
    $(".qs-draw-fades").setAttribute("aria-checked", String(now.fade));
    for (const b of $$("[data-do=undo], [data-do=clear]")) b.disabled = !now.count;
    const says = drawing ? ALL.find((t) => t.id === now.tool) : null;
    const drop = $(".qs-draw-drop");
    if (drop.dataset.of !== (says?.icon || "cursor")) {
      drop.dataset.of = says?.icon || "cursor";
      drop.innerHTML = bead(drop.dataset.of);
    }
    glide($(".qs-draw-tools"), $(`[data-tool="${chosen}"]`));
  }
  function turn(on) {
    drawing = on;
    ink.use(on);
    // The brushes lie over what is drawn with them.
    toTop(host);
    tell();
  }

  function fold(on) {
    hideCustomTooltip();
    small = on;
    const from = el.getBoundingClientRect();
    if (on) $(".qs-draw-tray").hidden = true;
    $(".qs-draw-row").hidden = on;
    $(".qs-draw-drop").hidden = !on;
    el.classList.toggle("is-small", on);
    lay();
    const to = el.getBoundingClientRect();
    jellyIn(el, { from: `${Math.min(2.2, Math.max(0.5, from.width / to.width))} ${Math.min(1.4, Math.max(0.6, from.height / to.height))}`, duration: 520 });
    if (!on) tell();
  }

  const DO = {
    undo: () => ink.undo(),
    clear: () => ink.clear(),
    picture: () => captureVisible(),
    fold: () => fold(true),
    close: () => close(),
    paint(button) {
      const tray = $(".qs-draw-tray");
      const opens = tray.hidden;
      button.setAttribute("aria-expanded", String(opens));
      reveal(tray, opens);
    },
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || moved) return;
    const { tool: which, colour, width, board, do: does } = b.dataset;
    if (which === "mouse") return turn(false);
    if (which) {
      if (!drawing) turn(true);
      return ink.set({ tool: which });
    }
    // A new colour is there to be drawn with.
    if (colour || width) {
      if (!drawing) turn(true);
      if (["laser", "erase"].includes(ink.now().tool) && width) ink.set({ tool: "pen" });
      return ink.set(colour ? { color: colour } : { width: Number(width) });
    }
    if (board !== undefined) {
      for (const other of $$("[data-board]")) other.setAttribute("aria-checked", String(other === b));
      ink.board(board);
      return turn(board ? true : drawing);
    }
    if (b.matches(".qs-draw-fades")) return ink.set({ fade: !ink.now().fade });
    if (b.matches(".qs-draw-drop")) return fold(false);
    DO[does]?.(b);
  });

  // ── Carried ──
  let held = null;
  let moved = false;
  const soft = softBody(el);
  el.addEventListener("pointerdown", (e) => {
    moved = false;
    if (e.button || (e.target.closest("button") && !small)) return;
    const { left, top } = el.getBoundingClientRect();
    held = { x: e.clientX, y: e.clientY, left, top, id: e.pointerId };
  });
  el.addEventListener("pointermove", (e) => {
    if (!held) return;
    if (!moved) {
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 4) return;
      moved = true;
      hideCustomTooltip();
      el.setPointerCapture(held.id);
      el.classList.add("is-held");
    }
    const within = (v, size, all) => Math.max(EDGE, Math.min(all - size - EDGE, v));
    const x = within(held.left + e.clientX - held.x, el.offsetWidth, innerWidth);
    const y = within(held.top + e.clientY - held.y, el.offsetHeight, innerHeight);
    Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    place = { x: free(innerWidth, el.offsetWidth) ? (x - EDGE) / free(innerWidth, el.offsetWidth) : 0.5, y: free(innerHeight, el.offsetHeight) ? (y - EDGE) / free(innerHeight, el.offsetHeight) : 0 };
    soft.move(e.clientX, e.clientY, e.timeStamp);
  });
  const letGo = () => {
    if (!held) return;
    held = null;
    el.classList.remove("is-held");
    if (!moved) return;
    soft.rest();
    el.classList.toggle("is-low", place.y > 0.5);
    chrome.storage.local.set({ [PLACE]: place });
    setTimeout(() => (moved = false));
  };
  for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, letGo);

  for (const b of $$("[data-tool]")) {
    const t = ALL.find((one) => one.id === b.dataset.tool);
    attachTooltip(b, t ? t.name : "Use the page", t ? t.says : "Scroll, click and type as ever. What you drew stays", t ? t.key : "Esc", 700);
  }
  for (const [does, title, says, key] of [
    ["paint", "Colour and more", "Thickness, fading marks, an empty board"],
    ["undo", "Undo", "", "Ctrl Z"],
    ["clear", "Wipe it all", ""],
    ["picture", "Take a picture", "The page with what you drew, without this bar"],
    ["fold", "Make it small", ""],
    ["close", "Close", "What you drew goes with it"],
  ]) attachTooltip($(`[data-do=${does}]`), title, says, key, 700);
  for (const b of $$("[data-board]")) attachTooltip(b, b.ariaLabel, { "": "Draw on the page as it is", light: "A white board over the page", dark: "A black board over the page" }[b.dataset.board], "", 700);

  function close({ still = false } = {}) {
    if (bar !== mine) return;
    bar = null;
    hideCustomTooltip();
    window.removeEventListener("resize", lay);
    ink.remove();
    sendMessage({ type: "draw-stays", on: false }).catch?.(() => {});
    if (still) return host.remove();
    Promise.resolve(jellyOut(el, { to: "0.9 0.6" })).then(() => host.remove());
  }
  window.addEventListener("resize", lay);

  ink.set(how);
  const mine = { turn, close, drawing: () => drawing, pulse: () => wobble(el) };
  lay();
  turn(!quiet);
  if (!quiet) jellyIn(el, { from: "0.8 0.6", shift: place.y > 0.5 ? "0 14px" : "0 -14px" });
  return mine;
}
