/**
 * The keys of a recording, on the page it is of: what it looks like and what
 * can be pressed. When it shows, and how it stays out of the film, is film.js.
 *
 *   rest   a small drop: the red dot and the time
 *   open   Stop, Pause, Draw, Camera, Voice, More, each with its name
 *
 *   const dock = makeDock({ onDo, onMove, onHover });
 *   dock.measure(mode)   { x, y, width, height, seal } as it will lie there
 *   dock.show(mode, { still, strip }), dock.hide()
 *   dock.set({ state, voice, camera, drawing, ink, time })
 */
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { bead, white } from "../icons/index.js";
import { jellyIn, softBody, wobble } from "../jelly.js";
import { COLOR_NAMES } from "../editor/catalog.js";
import { SEAL, sealPaint } from "../record/seal.js";
import { TOOLS } from "./ink.js";

const COLOURS = ["#FF3333", "#FF9500", "#FFCC00", "#10B981", "#007AFF", "#8B5CF6", "#FFFFFF", "#16171D"];
const WIDTHS = [[3, "Fine"], [5, "Medium"], [9, "Bold"]];
const EDGE = 10; // px between it and the window's edge

const key = (does, icon, label, more = "") => `<button type="button" data-do="${does}" ${more}>${bead(icon)}<span>${label}</span></button>`;

export function makeDock({ onDo, onMove, onHover, at }) {
  const { host, el } = makeShadowOverlay("qs-dock");
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "Recording");
  el.innerHTML = `
    <div class="qs-dock-row">
      <div class="qs-dock-now" data-grip><i class="qs-film-dot"></i><b role="timer">0:00</b></div>
      <div class="qs-dock-keys">
        <button type="button" data-do="stop" class="qs-dock-stop ss-tinted" data-hue="red" aria-label="Stop and save">${white("stop")}<span>Stop</span></button>
        ${key("pause", "pause", "Pause")}
        ${key("draw", "brush", "Draw", 'aria-pressed="false"')}
        ${key("camera", "webcam", "Camera", 'aria-pressed="false"')}
        ${key("mute", "mic", "Voice", 'aria-pressed="false" hidden')}
        ${key("more", "more", "More", 'aria-expanded="false"')}
      </div>
    </div>
    <div class="qs-dock-more" hidden>
      ${key("again", "restore", "Start over")}
      ${key("discard", "trash", "Throw away")}
      ${key("hide", "eyeOff", "Hide keys")}
    </div>
    <div class="qs-dock-ink" hidden>
      <div class="qs-dock-tools" role="radiogroup" aria-label="Draw with">
        ${TOOLS.map(({ id, icon, name }) => `<button type="button" role="radio" data-tool="${id}" aria-label="${name}">${bead(icon)}</button>`).join("")}
      </div>
      <div class="qs-dock-paint">
        <div class="qs-dock-colours" role="radiogroup" aria-label="Colour">
          ${COLOURS.map((c) => `<button type="button" role="radio" data-colour="${c}" aria-label="${COLOR_NAMES[c]}" style="--c:${c}"></button>`).join("")}
        </div>
        <button type="button" data-ink="width" aria-label="Thickness"><i></i></button>
        <button type="button" data-ink="fade" aria-pressed="true" aria-label="It fades by itself">${bead("fade")}</button>
        <button type="button" data-ink="undo" aria-label="Undo">${bead("undo")}</button>
        <button type="button" data-ink="clear" aria-label="Wipe it all">${bead("trash")}</button>
      </div>
      <p class="qs-dock-says"></p>
    </div>
    <i class="qs-dock-seal" style="width:${SEAL.width}px;height:${SEAL.height}px;background:${sealPaint()}"></i>`;
  const $ = (sel) => el.querySelector(sel);
  const time = $("b");
  const says = $(".qs-dock-says");
  let mode = "away";
  let place = at; // { x, y } from 0 to 1, or a fixed { left, top }
  let ink = { tool: "pen", color: "#FF3333", width: 5, fade: true };
  let hint = "";
  host.dataset.mode = mode;
  el.style.display = "none";

  // ── Where it lies ──
  function lay(as) {
    el.dataset.mode = as;
    const { offsetWidth: width, offsetHeight: height } = el;
    const free = (all, size, share) => Math.round(EDGE + Math.max(0, all - size - 2 * EDGE) * share);
    const x = place.left ?? free(innerWidth, width, place.x);
    const y = place.top ?? free(innerHeight, height, place.y);
    return { x, y, width, height, seal: { x: x + Math.round((width - SEAL.width) / 2), y: y + height - 4 - SEAL.height } };
  }
  function measure(as) {
    const was = [el.style.display, el.dataset.mode];
    el.style.visibility = "hidden";
    el.style.display = "";
    const box = lay(as);
    [el.style.display, el.dataset.mode] = was;
    el.style.visibility = "";
    return box;
  }
  /**
   * `still`: at once, as it will be, for the recorder to find it.
   * `strip`: only where it is in the picture.
   */
  function show(as, { still = false, strip = true } = {}) {
    const was = mode;
    mode = host.dataset.mode = as;
    el.style.display = "";
    const { x, y, seal } = lay(as);
    Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    Object.assign($(".qs-dock-seal").style, { left: `${seal.x - x}px`, visibility: strip ? "" : "hidden" });
    applyElementTheme(el, currentUserTheme);
    if (still) return;
    if (was === "away") jellyIn(el, { from: "0.9 0.9", duration: 420 });
    else if (was !== as) wobble(el, { x: 0.02, duration: 420 });
  }
  function hide() {
    mode = host.dataset.mode = "away";
    el.style.display = "none";
    more(false);
  }

  // ── What is pressed ──
  function more(on) {
    $(".qs-dock-more").hidden = !on;
    $("[data-do=more]").setAttribute("aria-expanded", String(on));
    if (!on) for (const b of el.querySelectorAll(".is-sure")) calm(b);
  }
  const NAMES = { again: "Start over", discard: "Throw away" };
  function calm(b) {
    b.classList.remove("is-sure");
    b.querySelector("span").textContent = NAMES[b.dataset.do];
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { do: does, tool, colour, ink: way } = b.dataset;
    if (tool) return onDo("ink", { tool });
    if (colour) return onDo("ink", { color: colour });
    if (way === "width") return onDo("ink", { width: WIDTHS[(WIDTHS.findIndex(([w]) => w === ink.width) + 1) % WIDTHS.length][0] });
    if (way === "fade") return onDo("ink", { fade: !ink.fade });
    if (way) return onDo(way);
    if (does in NAMES && !b.classList.contains("is-sure")) {
      // The first press asks, the second one does it.
      b.classList.add("is-sure");
      b.querySelector("span").textContent = "Sure?";
      setTimeout(calm, 3000, b);
      return;
    }
    if (does === "more") more($(".qs-dock-more").hidden);
    onDo(does);
  });
  el.addEventListener("pointerenter", () => onHover(true));
  el.addEventListener("pointerleave", () => onHover(false));
  // Its own tooltips would be in the film: it says it on itself.
  const about = (b) => {
    const { tool, colour, ink: way } = b?.dataset || {};
    const t = TOOLS.find(({ id }) => id === tool);
    if (t) return `${t.name}: ${t.says}`;
    if (colour) return COLOR_NAMES[colour];
    if (way === "width") return `Thickness: ${WIDTHS.find(([w]) => w === ink.width)?.[1]}`;
    if (way === "fade") return ink.fade ? "Fades by itself. Click: it stays" : "Stays until you wipe it. Click: it fades";
    if (way) return b.getAttribute("aria-label");
    return "";
  };
  const tellHint = () => (says.textContent = hint || about($(`[data-tool="${ink.tool}"]`)));
  el.addEventListener("pointerover", (e) => {
    hint = about(e.target.closest(".qs-dock-ink button"));
    tellHint();
  });

  // ── Carried ──
  let held = null;
  const soft = softBody(el);
  el.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button")) return;
    const { left, top } = el.getBoundingClientRect();
    held = { x: e.clientX, y: e.clientY, left, top, moved: false, ready: null };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (!held) return;
    if (!held.moved) {
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 4) return;
      held.moved = true;
      const mine = held;
      onMove("begins").then(() => (mine.ready = true));
    }
    if (!held.ready) return;
    const within = (v, size, all) => Math.max(EDGE, Math.min(all - size - EDGE, v));
    held.at = { x: within(held.left + e.clientX - held.x, el.offsetWidth, innerWidth), y: within(held.top + e.clientY - held.y, el.offsetHeight, innerHeight) };
    Object.assign(el.style, { left: `${held.at.x}px`, top: `${held.at.y}px` });
    soft.move(e.clientX, e.clientY, e.timeStamp);
  });
  const letGo = () => {
    if (!held) return;
    const { moved, at: to } = held;
    held = null;
    if (!moved) return onHover(true); // a tap opens it as well
    soft.rest();
    if (to) {
      const share = (v, size, all) => Math.min(1, Math.max(0, (v - EDGE) / Math.max(1, all - size - 2 * EDGE)));
      place = { x: share(to.x, el.offsetWidth, innerWidth), y: share(to.y, el.offsetHeight, innerHeight) };
    }
    onMove("ends", place);
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(type, letGo);

  // ── What it says ──
  function set(now) {
    if (now.time !== undefined && time.textContent !== now.time) time.textContent = now.time;
    if (now.state) {
      el.dataset.state = now.state;
      const paused = now.state === "paused";
      const b = $("[data-do=pause]");
      b.querySelector("span").textContent = paused ? "Go on" : "Pause";
      b.querySelector(".ssi-bead").outerHTML = bead(paused ? "record" : "pause");
    }
    if (now.voice !== undefined) {
      const b = $("[data-do=mute]");
      b.hidden = !["on", "muted"].includes(now.voice);
      b.setAttribute("aria-pressed", String(now.voice === "on"));
      b.querySelector("span").textContent = now.voice === "on" ? "Voice" : "Muted";
    }
    if (now.camera !== undefined) $("[data-do=camera]").setAttribute("aria-pressed", String(["on", "coming"].includes(now.camera)));
    if (now.drawing !== undefined) {
      $(".qs-dock-ink").hidden = !now.drawing;
      const b = $("[data-do=draw]");
      b.setAttribute("aria-pressed", String(now.drawing));
      b.querySelector("span").textContent = now.drawing ? "Done" : "Draw";
      b.querySelector(".ssi-bead").outerHTML = bead(now.drawing ? "done" : "brush");
      if (now.drawing) more(false);
    }
    if (now.ink) {
      ink = now.ink;
      for (const b of el.querySelectorAll("[data-tool]")) b.setAttribute("aria-checked", String(b.dataset.tool === ink.tool));
      for (const b of el.querySelectorAll("[data-colour]")) b.setAttribute("aria-checked", String(b.dataset.colour === ink.color));
      $("[data-ink=fade]").setAttribute("aria-pressed", String(ink.fade));
      $("[data-ink=width]").style.setProperty("--w", `${ink.width + 2}px`);
      for (const b of el.querySelectorAll("[data-ink=undo], [data-ink=clear]")) b.disabled = !ink.count;
      tellHint();
    }
  }

  return { host, el, measure, show, hide, set, mode: () => mode, held: () => !!held?.moved, wantsMore: () => !$(".qs-dock-more").hidden, put: (to) => (place = to), remove: () => host.remove() };
}
