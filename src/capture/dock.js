/**
 * The keys of a recording, on the page it is of: what it looks like and what
 * can be pressed. When it shows, and how it stays out of the film, is film.js.
 *
 *   rest   a small drop: the red dot and the time
 *   open   one line: the time, a few keys, and Stop. While drawing the brushes
 *          stand in it instead of the keys. What is needed now and then lies
 *          on a tray that opens under it: colours, or starting over.
 *
 * The keys have no words on them: under the time it says what the one under
 * the pointer does. A tooltip would be in the film.
 *
 *   const dock = makeDock({ onDo, onMove, onHover });
 *   dock.measure(mode)   { x, y, width, height, seal } as it will lie there
 *   dock.show(mode, { still, strip, loud }), dock.hide()
 *   dock.now()           where it is at this moment, also half way
 *   await dock.settled() until it has its new size
 *   dock.set({ state, voice, camera, drawing, ink, time })
 */
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { bead, hueOf, icon, white } from "../icons/index.js";
import { FLOW, SPRING, reducedMotion, softBody, dropIn } from "../jelly.js";
import { COLOR_NAMES } from "../editor/catalog.js";
import { FAINT, INKS, SEAL, sealDots } from "../record/seal.js";
import { TOOLS } from "./ink.js";

const COLOURS = ["#FF3333", "#FF9500", "#FFCC00", "#10B981", "#007AFF", "#8B5CF6", "#FFFFFF", "#16171D"];
const WIDTHS = [[3, "Fine"], [5, "Medium"], [9, "Bold"]];
const EDGE = 10; // px between it and the window's edge
const GROW = 400; // ms from one size to the other, and back
const SINK = 340;
const STIRS = 320; // ms

const tool = (attrs, sign, label) => `<button type="button" class="ss-tool" data-hue="${hueOf(sign)}" aria-label="${label}" ${attrs}>${icon(sign)}</button>`;
const tile = (does, sign, label) => `<button type="button" data-do="${does}">${bead(sign)}<span>${label}</span></button>`;

export function makeDock({ onDo, onMove, onHover, at }) {
  const { host, el } = makeShadowOverlay("qs-dock");
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "Recording");
  el.dataset.still = ""; // it moves its own parts, and its glass around them
  el.innerHTML = `
    <div class="qs-dock-row">
      <div class="qs-dock-now"><i class="qs-film-dot"></i><span><b role="timer">0:00</b><small></small></span></div>
      <div class="qs-dock-keys ss-tools">
        ${tool('data-do="pause"', "pause", "Pause")}
        ${tool('data-do="draw"', "brush", "Draw on it")}
        ${tool('data-do="camera" aria-pressed="false"', "webcam", "You")}
        ${tool('data-do="mute" aria-pressed="false" hidden', "mic", "Voice")}
        ${tool('data-tray="more" aria-expanded="false"', "more", "More")}
      </div>
      <div class="qs-dock-ink" hidden>
        <div class="qs-dock-tools ss-tools" role="radiogroup" aria-label="Draw with">
          ${TOOLS.map(({ id, icon: sign, name }) => tool(`role="radio" data-tool="${id}"`, sign, name)).join("")}
        </div>
        <button type="button" class="ss-gem qs-dock-gem" data-tray="paint" aria-expanded="false" aria-label="Colour, thickness"></button>
        ${tool('data-ink="undo"', "undo", "Undo")}
        <button type="button" class="qs-dock-done ss-tinted" data-hue="green" data-do="draw" aria-label="Done drawing">${white("done")}</button>
      </div>
      <button type="button" class="qs-dock-stop ss-tinted" data-hue="red" data-do="stop" aria-label="Stop and save">${white("stop")}<span>Stop</span></button>
    </div>
    <div class="qs-dock-tray" data-holds="more" hidden>
      ${tile("again", "restore", "Start over")}
      ${tile("discard", "trash", "Throw away")}
      ${tile("hide", "eyeOff", "Hide this bar")}
    </div>
    <div class="qs-dock-tray" data-holds="paint" hidden>
      <div class="qs-dock-colours" role="radiogroup" aria-label="Colour">
        ${COLOURS.map((c) => `<button type="button" role="radio" class="ss-gem" data-colour="${c}" aria-label="${COLOR_NAMES[c]}" style="--gem:${c}"></button>`).join("")}
      </div>
      <div class="qs-dock-widths ss-tools" role="radiogroup" aria-label="Thickness">
        ${WIDTHS.map(([w, name]) => `<button type="button" role="radio" class="ss-tool" data-hue="iris" data-width="${w}" aria-label="${name}"><i style="--w:${w + 2}px"></i></button>`).join("")}
      </div>
      <button type="button" role="switch" data-ink="fade" aria-label="It fades by itself"><span>Fades</span><i class="ss-switch"></i></button>
      ${tool('data-ink="clear"', "trash", "Wipe it all")}
    </div>
    <i class="qs-dock-seal" style="width:${SEAL.width}px;height:${SEAL.height}px">${sealDots()}</i>`;
  const $ = (sel) => el.querySelector(sel);
  const time = $("b");
  const says = $(".qs-dock-now small");
  let mode = "away";
  let place = at; // { x, y } from 0 to 1, or a fixed { left, top }
  let ink = { tool: "pen", color: "#FF3333", width: 5, fade: true };
  let hint = "";
  let paused = false;
  let drawing = false;
  let tray = "";
  host.dataset.mode = mode;
  el.style.display = "none";

  // ── Where it lies ──
  function lay(as) {
    el.dataset.mode = as;
    const { offsetWidth: width, offsetHeight: height } = el;
    const free = (all, size, share) => Math.round(EDGE + Math.max(0, all - size - 2 * EDGE) * share);
    const x = place.left ?? free(innerWidth, width, place.x);
    const y = place.top ?? free(innerHeight, height, place.y);
    return { x, y, width, height, seal: { x: x + Math.round((width - SEAL.width) / 2), y: y + height - 1 - SEAL.height } };
  }
  function measure(as) {
    const was = [el.style.display, el.dataset.mode];
    const { width, height } = el.style;
    el.style.visibility = "hidden";
    el.style.display = "";
    // Its own size, whatever it is growing from: this goes before an animation.
    el.style.setProperty("width", "max-content", "important");
    el.style.setProperty("height", "auto", "important");
    const box = lay(as);
    Object.assign(el.style, { width, height });
    [el.style.display, el.dataset.mode] = was;
    el.style.visibility = "";
    return box;
  }
  const now = () => {
    if (mode === "away") return null;
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };

  // ── From one size to the other: the glass runs there, and what is in it stays where it is ──
  let growing = null;
  let pinned = 0;
  /** What is in it changes, but not yet its size: the recorder is told of that first. */
  function pin() {
    if (mode === "away" || reducedMotion()) return;
    const { width, height } = now();
    Object.assign(el.style, { width: `${width}px`, height: `${height}px` });
    el.classList.add("is-growing");
    clearTimeout(pinned);
    pinned = setTimeout(unpin, 1500);
  }
  function unpin() {
    clearTimeout(pinned);
    el.style.width = el.style.height = "";
    if (!growing) el.classList.remove("is-growing", "is-turning");
  }
  function stopGrowing() {
    const was = growing;
    growing = null;
    was?.run.cancel();
    for (const a of was?.beside || []) a.cancel();
    was?.done();
  }
  function grow(from, to, as, turns) {
    const opens = as === "open";
    const timing = { duration: opens ? GROW : SINK, easing: FLOW };
    const box = ({ x, y, width, height }) => ({ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    el.classList.add("is-growing");
    el.classList.toggle("is-turning", turns);
    const run = el.animate([{ ...box(from), borderRadius: "28px" }, { ...box(to), borderRadius: "28px" }], timing);
    const mine = (growing = { run, beside: [] });
    const beside = (n, ...how) => mine.beside.push(n.animate(...how));
    mine.ended = new Promise((done) => (mine.done = done));
    run.onfinish = () => {
      if (growing !== mine) return;
      stopGrowing();
      el.dataset.mode = as;
      unpin();
    };
    if (!turns) return;
    // The time slides up to make room for the line under it; the keys come out of the glass one by one.
    beside(time, { translate: opens ? ["0 8px", "0 0"] : ["0 0", "0 8px"] }, timing);
    beside(says, { opacity: opens ? [0, 0.74] : [0.74, 0] }, { duration: opens ? GROW : 120, easing: "ease-out", fill: "forwards" });
    const parts = [...el.querySelectorAll(".qs-dock-keys, .qs-dock-ink, .qs-dock-stop")].filter((n) => n.offsetWidth);
    parts.forEach((part, i) =>
      beside(part, opens ? { opacity: [0, 1], scale: ["0.7", "1"] } : { opacity: [1, 0], scale: ["1", "0.8"] }, { duration: opens ? 320 : 170, delay: opens ? 40 + i * 50 : 0, easing: opens ? SPRING : "ease-in", fill: "both" }),
    );
  }
  /**
   * `still`: at once, as it will be, for the recorder to find it.
   * `strip`: only where it is in the picture.
   */
  function show(as, { still = false, strip = true, loud = false } = {}) {
    const was = mode;
    const from = now();
    stopGrowing();
    unpin();
    mode = host.dataset.mode = as;
    el.style.display = "";
    const to = lay(as);
    const { x, y } = to;
    Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    $(".qs-dock-seal").style.visibility = strip ? "" : "hidden";
    applyElementTheme(el, currentUserTheme);
    const [ground, dot] = (loud ? INKS : FAINT)[el.classList.contains("qs-theme-glass-dark") ? "dark" : "light"];
    $(".qs-dock-seal").style.setProperty("--ground", ground);
    $(".qs-dock-seal").style.setProperty("--dot", dot);
    if (still || reducedMotion()) return;
    if (was === "away") return void dropIn(el, { duration: 460 });
    if (Math.abs(from.width - to.width) < 2 && Math.abs(from.height - to.height) < 2) return;
    // Going, it keeps its keys until it is small.
    if (was === "open") el.dataset.mode = "open";
    grow(from, to, as, was !== as);
  }
  /** It was found: what it was found by is only a trace from now on. */
  function quiet() {
    const [ground, dot] = FAINT[el.classList.contains("qs-theme-glass-dark") ? "dark" : "light"];
    $(".qs-dock-seal").style.setProperty("--ground", ground);
    $(".qs-dock-seal").style.setProperty("--dot", dot);
  }
  /**
   * Chrome films only what changes, and sometimes the one picture in which the
   * dock is gone never comes: a point nobody can see makes it send some more.
   */
  function stir() {
    const point = document.createElement("i");
    point.style.cssText = `position:fixed;left:${el.style.left || 0};top:${el.style.top || 0};width:2px;height:2px;background:#888;opacity:0.004;pointer-events:none`;
    el.parentNode.append(point);
    point.animate({ opacity: [0.001, 0.004] }, { duration: STIRS }).finished.catch(() => {}).then(() => point.remove());
  }
  function hide() {
    stopGrowing();
    unpin();
    mode = host.dataset.mode = "away";
    el.style.display = "none";
    open("");
    stir();
  }

  // ── What is pressed ──
  /** The tray with more on it: "more", "paint", or none. */
  function open(which) {
    if (which !== tray) pin();
    tray = which;
    for (const t of el.querySelectorAll(".qs-dock-tray")) t.hidden = t.dataset.holds !== which;
    for (const b of el.querySelectorAll("[data-tray]")) b.setAttribute("aria-expanded", String(b.dataset.tray === which));
    if (which !== "more") for (const b of el.querySelectorAll(".is-sure")) calm(b);
  }
  const NAMES = { again: "Start over", discard: "Throw away" };
  function calm(b) {
    b.classList.remove("is-sure");
    b.querySelector("span").textContent = NAMES[b.dataset.do];
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { do: does, tool, colour, width, ink: way, tray: which } = b.dataset;
    if (which) {
      open(tray === which ? "" : which);
      return onDo("grew");
    }
    if (tool) return onDo("ink", { tool });
    if (colour) return onDo("ink", { color: colour });
    if (width) return onDo("ink", { width: Number(width) });
    if (way === "fade") return onDo("ink", { fade: !ink.fade });
    if (way) return onDo(way);
    if (does in NAMES && !b.classList.contains("is-sure")) {
      // The first press asks, the second one does it.
      b.classList.add("is-sure");
      b.querySelector("span").textContent = "Sure?";
      setTimeout(calm, 3000, b);
      return;
    }
    onDo(does);
  });
  el.addEventListener("pointerenter", () => onHover(true));
  el.addEventListener("pointerleave", () => onHover(false));
  /** What it says under the time: the key under the pointer, or how things are. */
  function tellHint() {
    const now = hint || (drawing ? TOOLS.find(({ id }) => id === ink.tool)?.name : paused ? "Paused" : "Recording");
    if (says.textContent !== now) says.textContent = now;
  }
  el.addEventListener("pointerover", (e) => {
    const b = e.target.closest("button[aria-label]");
    hint = b?.dataset.ink === "fade" ? (ink.fade ? "Fades by itself" : "Stays there") : b?.ariaLabel || "";
    tellHint();
  });
  el.addEventListener("pointerleave", () => {
    hint = "";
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
    const name = (b, label, sign) => {
      b.setAttribute("aria-label", label);
      if (!sign || b.dataset.hue === hueOf(sign)) return;
      b.dataset.hue = hueOf(sign);
      b.innerHTML = icon(sign);
    };
    if (now.state) {
      el.dataset.state = now.state;
      paused = now.state === "paused";
      name($("[data-do=pause]"), paused ? "Go on" : "Pause", paused ? "play" : "pause");
    }
    if (now.voice !== undefined) {
      const b = $("[data-do=mute]");
      b.hidden = !["on", "muted"].includes(now.voice);
      b.setAttribute("aria-pressed", String(now.voice === "on"));
      name(b, now.voice === "on" ? "Your voice is on" : "You are muted");
    }
    if (now.camera !== undefined) {
      const on = ["on", "coming"].includes(now.camera);
      $("[data-do=camera]").setAttribute("aria-pressed", String(on));
      name($("[data-do=camera]"), on ? "You are in it" : "Show yourself");
    }
    if (now.drawing !== undefined && now.drawing !== drawing) {
      pin();
      drawing = now.drawing;
      $(".qs-dock-ink").hidden = !drawing;
      $(".qs-dock-keys").hidden = drawing;
      hint = "";
      open("");
    }
    if (now.ink) {
      ink = now.ink;
      for (const b of el.querySelectorAll("[data-tool]")) b.setAttribute("aria-checked", String(b.dataset.tool === ink.tool));
      for (const b of el.querySelectorAll("[data-colour]")) b.setAttribute("aria-checked", String(b.dataset.colour === ink.color));
      for (const b of el.querySelectorAll("[data-width]")) b.setAttribute("aria-checked", String(Number(b.dataset.width) === ink.width));
      $(".qs-dock-gem").style.setProperty("--gem", ink.color);
      $("[data-ink=fade]").setAttribute("aria-checked", String(ink.fade));
      for (const b of el.querySelectorAll("[data-ink=undo], [data-ink=clear]")) b.disabled = !ink.count;
    }
    tellHint();
  }
  tellHint();

  return { host, el, measure, show, quiet, hide, set, now, settled: () => growing?.ended, mode: () => mode, held: () => !!held?.moved, wantsMore: () => !!tray, put: (to) => (place = to), remove: () => host.remove() };
}
