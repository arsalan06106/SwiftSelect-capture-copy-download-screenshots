/**
 * What is on the page while it is recorded.
 *
 *   an area    its frame, and beside it the time, pause and stop. They lie
 *              outside what is cut out of the picture, so the film has none
 *              of it. Without room beside it the toolbar icon does the job.
 *   clicks     a ring where the pointer goes down. This one is meant to be
 *              in the film.
 *
 * The service worker says how the recording goes (showRecording), also to a
 * page that was opened half way.
 */
import { besideArea } from "../area.js";
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { bead } from "../icons/index.js";
import { clock } from "../record/video.js";
import { filmWithoutShelf } from "../clips/stage.js";
import { reducedMotion } from "../motion.js";
import { sendMessage } from "../shared.js";

let stage = null; // { host, el, keys, area, clicks, timer, state, before, since }

function build(area, clicks) {
  const { host, el } = makeShadowOverlay("qs-film");
  stage = { host, el, area, clicks, keys: null, timer: 0, state: "", before: 0, since: 0 };
  if (area) {
    const frame = el.appendChild(document.createElement("div"));
    frame.className = "qs-film-frame";
    Object.assign(frame.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  }
  if (clicks) for (const type of ["pointerdown", "pointerup", "pointercancel"]) window.addEventListener(type, onPointer, { capture: true, passive: true });
}

const ask = (does) => sendMessage({ type: "offscreen-record", does }, null);

function addKeys() {
  const keys = stage.el.appendChild(document.createElement("div"));
  keys.className = "qs-hud qs-hud-keys qs-film-keys";
  keys.innerHTML = `<i class="qs-film-dot"></i><b role="timer"></b><button type="button" data-do="pause"></button><button type="button" data-do="stop" aria-label="Stop and save">${bead("stop", "", "red")}</button>`;
  keys.querySelector("[data-do=stop]").onclick = () => ask("stop");
  keys.querySelector("[data-do=pause]").onclick = () => ask(stage.state === "paused" ? "resume" : "pause");
  stage.keys = keys;
  const at = besideArea(stage.area, { width: keys.offsetWidth || 170, height: keys.offsetHeight || 42 }, { width: innerWidth, height: innerHeight });
  if (!at) {
    keys.remove();
    stage.keys = null;
    return;
  }
  Object.assign(keys.style, { left: `${Math.round(at.left)}px`, top: `${Math.round(at.top)}px` });
  applyElementTheme(keys, currentUserTheme);
}

function drawTime() {
  if (!stage?.keys) return;
  const seconds = stage.before + (stage.since ? (performance.now() - stage.since) / 1000 : 0);
  const time = stage.keys.querySelector("b");
  if (time.textContent !== clock(seconds)) time.textContent = clock(seconds);
}

/**
 * How it goes: { state, seconds, area, clicks }. "ready" shows only the
 * frame; anything but ready, recording and paused takes it all away.
 */
export function showFilming({ state, seconds = 0, area = null, clicks = false }) {
  const on = ["ready", "recording", "paused"].includes(state);
  filmWithoutShelf(on && state !== "ready");
  if (!on) return clearStage();
  if (!stage) build(area, clicks);
  if (stage.area && state !== "ready" && !stage.keys && !stage.state) addKeys();
  if (state === "ready") return;
  stage.before = seconds;
  stage.since = state === "recording" ? performance.now() : 0;
  if (stage.state !== state) {
    if (state === "recording") wake();
    stage.state = state;
    stage.el.dataset.state = state;
    const pause = stage.keys?.querySelector("[data-do=pause]");
    if (pause) {
      pause.innerHTML = bead(state === "paused" ? "record" : "pause");
      pause.setAttribute("aria-label", state === "paused" ? "Go on" : "Pause");
    }
  }
  clearInterval(stage.timer);
  if (stage.keys) stage.timer = setInterval(drawTime, 200);
  drawTime();
}

/**
 * Chrome films what changes. On a page that stands still the first picture
 * could come a second late, and the film began with what was there by then.
 * One pixel nobody can see moves for that second.
 */
function wake() {
  const dot = stage.el.appendChild(document.createElement("i"));
  dot.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;background:rgb(128 128 128 / 0.01)";
  dot.animate({ transform: ["none", "translateX(8px)"] }, 1000).finished.catch(() => {}).then(() => dot.remove());
}

export function clearStage() {
  if (!stage) return;
  clearInterval(stage.timer);
  for (const type of ["pointerdown", "pointerup", "pointercancel"]) window.removeEventListener(type, onPointer, { capture: true });
  stage.host.remove();
  stage = null;
}

// ─── Clicks ──────────────────────────────────────────────────────────

let ring = null; // the one under a pointer that is still down

function onPointer(e) {
  if (e.type !== "pointerdown") return letGo();
  if (!stage || stage.state === "paused" || e.composedPath().includes(stage.host)) return;
  letGo();
  ring = stage.el.appendChild(document.createElement("i"));
  ring.className = "qs-film-click";
  ring.style.left = `${e.clientX}px`;
  ring.style.top = `${e.clientY}px`;
  if (!reducedMotion()) ring.animate({ scale: [0.3, 1], opacity: [0, 1] }, { duration: 160, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)" });
}

function letGo() {
  const el = ring;
  if (!el) return;
  ring = null;
  const away = el.animate({ scale: [1, reducedMotion() ? 1 : 1.75], opacity: [1, 0] }, { duration: 420, delay: 90, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "both" });
  away.onfinish = () => el.remove();
}
