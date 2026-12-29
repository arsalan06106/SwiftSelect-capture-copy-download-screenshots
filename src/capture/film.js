/**
 * What is on the page while it is recorded.
 *
 *   clicks     a ring where the pointer goes down. This one is meant to be
 *              in the film, like you (bubble.js) and what you draw (ink.js).
 *   an area    its frame, right outside of what is recorded.
 *   the dock   the time and the keys (dock.js). You see them, the film does
 *              not: the recorder leaves its place out and keeps what was
 *              there before it came. So before the dock shows, the recorder
 *              is told where; and whenever the page changes under it, it is
 *              away for a moment.
 *
 * On a recorded tab a page knows where it lies in the film. In a film of the
 * screen it does not: the recorder looks for the dock's strip (seal.js), and
 * when it finds none the page is not in the film, and the dock may stay.
 *
 * The service worker says how the recording goes (showRecording), also to a
 * page that was opened half way.
 */
import { besideArea } from "../area.js";
import { makeShadowOverlay } from "../overlay.js";
import { raise, toTop } from "../top.js";
import { getSettings, setSettings } from "../settings.js";
import { clock } from "../record/video.js";
import { filmWithoutShelf } from "../clips/stage.js";
import { reducedMotion } from "../motion.js";
import { sendMessage } from "../shared.js";
import { bubbleBox, bubbleHost, dropBubble, faceNow, placeBubble, showBubble } from "./bubble.js";
import { makeDock } from "./dock.js";
import { openInk } from "./ink.js";
import { ask, hangUp, hears, tell } from "./line.js";

const ROUND = 16; // px round the dock that are left out as well: its shadow, and its swing
const GREETS = 4500; // ms the keys are open at first: this is where they are

let stage = null;

const view = () => ({ width: innerWidth, height: innerHeight });
const whole = () => ({ x: 0, y: 0, ...view() });
const roomOf = ({ area }) => (area ? { x: area.left, y: area.top, width: area.width, height: area.height } : whole());
/** The part of the window that goes into the film. */
export const filmRoom = () => (stage ? roomOf(stage) : whole());
const does = (what) => sendMessage({ type: "offscreen-record", does: what }, null);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function build(area, clicks, wide) {
  const { host, el } = makeShadowOverlay("qs-film");
  stage = {
    ...{ host, el, area, clicks, wide, state: "", before: 0, since: 0, timer: 0, look: 0 },
    // this page's part in it: does it have the line, and where is the dock?
    ...{ mine: false, dock: null, ink: null, knows: false, found: false, tries: 0, busy: false, again: false, shown: "away", quiet: 0, greets: 0, hover: false, near: false, hidden: false, seen: "", stales: [], lively: 0 },
  };
  if (area) {
    const frame = el.appendChild(document.createElement("div"));
    frame.className = "qs-film-frame";
    Object.assign(frame.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  }
  listen("addEventListener");
}

const EVENTS = [
  ...["pointerdown", "pointerup", "pointercancel"].map((type) => [type, onPointer]),
  ["pointermove", onMove],
  ["scroll", onScroll],
  ["resize", onResize],
  ["focus", onFront],
];
function listen(how) {
  for (const [type, on] of EVENTS) window[how](type, on, type === "focus" ? false : { capture: true, passive: true });
  document[how]("visibilitychange", onVisible);
  document[how]("fullscreenchange", onFullScreen);
}

// ─── How it goes ─────────────────────────────────────────────────────

/**
 * { state, seconds, area, clicks, wide }. "ready" shows the frame and the
 * person; anything but this, recording and paused takes it all away.
 */
export async function showFilming({ state, seconds = 0, area = null, clicks = false, wide = false }) {
  const on = ["ready", "recording", "paused"].includes(state);
  filmWithoutShelf(on && state !== "ready");
  if (!on) return clearStage();
  if (!stage) build(area, clicks, wide);
  if (state === "ready") return;
  const mine = stage;
  mine.before = seconds;
  mine.since = state === "recording" ? performance.now() : 0;
  if (mine.state !== state) {
    if (state === "recording" && !mine.wide) wake();
    if (!mine.state) mine.greets = performance.now() + GREETS;
    mine.state = state;
    mine.el.dataset.state = state;
    mine.dock?.set({ state });
  }
  drawTime();
  if (!mine.mine) {
    // Of several windows, the one somebody is in shows the keys. The person
    // is on the page it was started from: that one knows best where.
    if (!wide || document.hasFocus() || bubbleHost()) await claim();
    else setTimeout(claimFree, 500, mine);
  }
  settle();
}

/** Nobody is in any window: one that can be seen will do. */
async function claimFree(mine) {
  if (stage !== mine || mine.mine || document.visibilityState === "hidden") return;
  if ((await ask({}))?.free) claim();
}

/** This page has the line now: what the recorder must know of it, and what it knows. */
async function claim() {
  const mine = stage;
  if (!mine || mine.mine || !mine.state || document.visibilityState === "hidden") return;
  mine.mine = true;
  hears.lost = () => lost(mine);
  hears.left = () => leave(mine);
  hears.stale = () => stale(mine);
  hears.voice = (voice) => mine.dock?.set({ voice });
  hears.camera = (camera) => stage === mine && onCamera(camera);
  const said = await ask({ stage: { view: view(), room: roomOf(mine), loose: false } });
  if (stage !== mine) return;
  if (!said?.painted) return; // nobody could keep the dock out of the film: the icon has the same keys
  mine.knows = said.knows;
  // Right after another tab was in front, that one is still in the film.
  if (!said.knows && mine.before > 1) await wait(350);
  const settings = await getSettings();
  if (stage !== mine) return;
  mine.dock ||= makeDock({ onDo, onMove: carried, onHover: hover, at: besidePlace(mine) || settings.recordDock });
  mine.dock.set({ state: mine.state, voice: said.voice, camera: said.camera, drawing: false });
  mine.timer ||= setInterval(tick, 200);
  drawTime();
  await settle();
  // Where a page lies in the film is known by now, so you are not in it twice.
  if (stage === mine && mine.mine) onCamera(said.camera);
}

/** Another window goes on with it, or this tab is behind another one now. */
function leave(mine) {
  if (stage !== mine || !mine.mine) return;
  mine.mine = mine.found = false;
  mine.tries = 0;
  putAway();
  mine.ink?.remove();
  mine.ink = null;
  mine.dock?.set({ drawing: false });
  dropBubble();
  hangUp();
}

export function clearStage() {
  const mine = stage;
  if (!mine) return;
  stage = null;
  listen("removeEventListener", mine);
  clearInterval(mine.timer);
  clearTimeout(mine.look);
  mine.dock?.remove();
  mine.ink?.remove();
  mine.host.remove();
  dropBubble();
  hangUp();
}

/** The person came into the picture, or left it. */
function onCamera(camera) {
  stage.dock?.set({ camera });
  if (["on", "coming"].includes(camera)) showBubble({ room: filmRoom, onAway: () => does("camera") }).then(() => toTop(stage?.dock?.host));
  else dropBubble({ gently: true });
}

function drawTime() {
  if (!stage?.dock) return;
  stage.dock.set({ time: clock(stage.before + (stage.since ? (performance.now() - stage.since) / 1000 : 0)) });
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

// ─── The dock, and what the film gets instead ────────────────────────

/** Beside a recorded area nothing is in the film. */
function besidePlace({ area }) {
  if (!area) return null;
  return besideArea(area, { width: 470, height: 66 }, view());
}
const apart = ({ area }, box) => !!area && (box.x + box.width <= area.left || box.x >= area.left + area.width || box.y + box.height <= area.top || box.y >= area.top + area.height);

/** What should be there now: "open", "rest" or "away"? */
function wanted() {
  const s = stage;
  const now = performance.now();
  if (!s.mine || !s.dock || now < s.quiet) return "away";
  const box = s.dock.measure("open");
  if (apart(s, box)) return s.hidden ? "away" : "open";
  if (!s.knows && !s.found && !s.vain) return "rest"; // to be looked for
  if (s.state === "paused" || s.ink?.using() || s.hover || s.dock.wantsMore()) return "open";
  // Over a film that plays there is no still picture to keep.
  if (s.hidden || (!s.vain && (now < s.lively || playsUnder(s.dock.measure("rest"))))) return s.near ? "rest" : "away";
  return now < s.greets ? "open" : "rest";
}

/** Brings the dock to what is wanted, one step after another. */
async function settle() {
  const mine = stage;
  if (!mine) return;
  if (mine.busy) {
    mine.again = true;
    if (mine.back && wanted() !== mine.shown) mine.back();
    return;
  }
  mine.busy = true;
  try {
    for (let i = 0; i < 4; i++) {
      mine.again = false;
      const want = wanted();
      if (want !== mine.shown || mine.moved) await change(mine, want);
      if (stage !== mine || !mine.again) break;
    }
  } finally {
    mine.busy = false;
  }
}

const both = (a, b) => {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const grown = ({ x, y, width, height }) => ({ x: x - ROUND, y: y - ROUND, width: width + 2 * ROUND, height: height + 2 * ROUND });

async function change(mine, want) {
  const { dock } = mine;
  mine.moved = false;
  if (want === "away") return putAway();
  const box = dock.measure(want);
  const at = { view: view(), cover: grown(box), seal: box.seal };
  // On its way from one size to the other it needs the room of both.
  const from = mine.shown === "away" ? null : dock.now();
  const shrinks = !!from && (from.width > box.width + 1 || from.height > box.height + 1);
  const show = (still = false) => {
    if (stage !== mine || !mine.mine) return;
    dock.show(want, { still, strip: !apart(mine, box) && !mine.vain, loud: still });
    mine.shown = want;
    mine.box = box;
    mine.seen = under(box);
  };
  if (apart(mine, box) || mine.vain) return show();
  if (!mine.knows && !mine.found) {
    // The recorder looks at every picture before it goes into the film: is the dock in one?
    const said = await ask({ stage: { view: at.view }, probe: box.seal, sizes: [screen.width, innerWidth, outerWidth] }, () => show(true), 2500);
    if (stage !== mine) return;
    mine.found = !!said?.found;
    if (mine.found) {
      mine.tries = 0;
      tell({ stage: at });
      dock.quiet();
      placeBubble();
    } else {
      tell({ stage: { cover: null } });
      // Not there, or something lies over it: once more later. After that a
      // page that was never there is not in the film; one that was waits.
      if (++mine.tries > (mine.was ? 2 : 1)) {
        if (!mine.was) mine.vain = true;
        else {
          putAway();
          mine.tries = 0;
          mine.quiet = Infinity; // until somebody is here again
        }
      } else {
        putAway();
        mine.quiet = performance.now() + 900;
        later(950);
      }
    }
    mine.was ||= mine.found;
    return;
  }
  const said = await ask({ stage: shrinks ? { ...at, cover: grown(both(from, box)) } : at });
  if (!said || stage !== mine) return;
  // It was scrolled meanwhile: not now.
  if (performance.now() < mine.quiet) return void tell({ stage: { gone: true } });
  show();
  if (!shrinks) return;
  // Somebody comes back meanwhile: it turns round half way.
  await Promise.race([dock.settled(), new Promise((back) => (mine.back = back))]);
  mine.back = null;
  if (stage !== mine || mine.shown !== want || mine.box !== box || dock.now()?.width > box.width + 2 || dock.now()?.height > box.height + 2) return;
  // The last pictures with the large one in them are still on their way.
  tell({ stage: { view: at.view, seal: at.seal, smaller: at.cover } });
}

/** Away at once; the film goes on with the page from the first picture without it. */
function putAway() {
  if (stage.shown === "away") return;
  // Half way to another size its strip is not yet where the recorder looks.
  const halfway = !!stage.dock?.settled();
  stage.dock?.hide();
  stage.shown = "away";
  tell({ stage: { gone: true, halfway } });
}
const meets = (a, b) => !a || (!!b && a.x < b.x + b.width + ROUND && a.x + a.width > b.x - ROUND && a.y < b.y + b.height + ROUND && a.y + a.height > b.y - ROUND);
function duck(ms) {
  if (!stage?.dock || stage.vain || !stage.box || apart(stage, stage.box) || stage.quiet === Infinity) return;
  if (stage.dock.settled()) ms += 200; // the recorder needs a picture without it
  putAway();
  stage.quiet = Math.max(stage.quiet, performance.now() + ms);
  later(ms + 20);
}
function later(ms) {
  clearTimeout(stage.look);
  stage.look = setTimeout(settle, ms);
}

/** The window was moved, or something else is in front of it. Or the pictures only come late: it is looked for again. */
function lost(mine) {
  if (stage !== mine) return;
  mine.found = false;
  mine.tries = 0;
  putAway();
  mine.quiet = performance.now() + 500;
  later(520);
}

/**
 * The page is another one around the dock: it makes room for a moment, so
 * the film gets what is under it too. Where that never ends it stays away,
 * until the pointer comes for it.
 */
function stale(mine) {
  if (stage !== mine || mine.state !== "recording" || mine.shown === "away" || mine.near || mine.hover || mine.dock.held()) return;
  const you = bubbleBox();
  if (you && meets(you, mine.box)) return; // that is only the person moving
  const now = performance.now();
  mine.stales = mine.stales.filter((at) => now - at < 5000);
  if (mine.stales.length < 3) {
    mine.stales.push(now);
    return duck(140);
  }
  if (mine.ink?.using()) return;
  mine.lively = now + 6000;
  later(6020);
  settle();
}

const names = new WeakMap();
let count = 0;
const nameOf = (el) => names.get(el) || (names.set(el, ++count), count);
const ours = (n) => n.classList?.contains("qs-shadow-host");

/** What lies under the dock, in a few words: other words, and the page has changed there. */
function under({ x, y, width, height }) {
  return [[0.06, 0.5], [0.3, 0.1], [0.5, 0.5], [0.7, 0.9], [0.94, 0.5]]
    .map(([a, b]) => {
      const el = document.elementsFromPoint(x + width * a, y + height * b).find((n) => !ours(n));
      if (!el) return "";
      const r = el.getBoundingClientRect();
      return [nameOf(el), Math.round(r.x), Math.round(r.y), Math.round(r.height), el.childElementCount ? "" : el.textContent.slice(0, 80), el.currentSrc || ""].join();
    })
    .join("|");
}
const playsUnder = ({ x, y, width, height }) =>
  document.elementsFromPoint(x + width / 2, y + height / 2).some((n) => n.tagName === "VIDEO" && !n.paused && n.readyState > 2);

let ticks = 0;
function tick() {
  drawTime();
  if (++ticks % 2 || !stage.mine) return;
  // A page that changed by itself: the film must see it.
  if (stage.state === "recording" && ["rest", "open"].includes(stage.shown) && !stage.dock.held() && stage.box && !apart(stage, stage.box) && !stage.vain && under(stage.box) !== stage.seen) return duck(120);
  settle();
}

function onScroll() {
  if (stage?.shown !== "away" && stage?.box && under(stage.box) !== stage.seen) duck(420);
}
function onResize() {
  const mine = stage;
  if (!mine?.mine) return;
  mine.found = mine.vain = false;
  mine.tries = 0;
  if (mine.shown === "away") mine.quiet = performance.now() + 250;
  else {
    putAway();
    mine.quiet = performance.now() + 250;
  }
  tell({ stage: { view: view(), ...faceNow(), room: roomOf(mine) } });
  placeBubble();
  later(270);
}

/** The keys open under the pointer, and stay a moment after it. */
let leaving = 0;
function hover(on) {
  clearTimeout(leaving);
  if (on) {
    stage.hover = true;
    return settle();
  }
  leaving = setTimeout(() => {
    if (!stage) return;
    stage.hover = false;
    stage.greets = 0;
    settle();
  }, 1100);
}

function onMove(e) {
  const s = stage;
  if (!s) return;
  if (!s.mine) return void (s.state && document.hasFocus() && claim());
  if (s.quiet === Infinity) {
    s.quiet = performance.now() + 300;
    later(320);
  }
  if (!s.dock) return;
  const { x, y, width, height } = s.near || !s.home ? (s.home = s.dock.measure("rest")) : s.home;
  const near = Math.hypot(Math.max(x - e.clientX, 0, e.clientX - x - width), Math.max(y - e.clientY, 0, e.clientY - y - height)) < 70;
  if (near === s.near) return;
  s.near = near;
  settle();
}

function onFront() {
  if (!stage) return;
  if (stage.quiet === Infinity || stage.vain) {
    // It may have come into the film meanwhile.
    stage.vain = false;
    stage.tries = 0;
    putAway();
    stage.quiet = performance.now() + 300;
    later(320);
  }
  claim();
}
function onVisible() {
  if (!stage?.wide) return; // a recorded tab goes on behind another one
  if (document.visibilityState === "hidden") leave(stage);
  else claim();
}
function onFullScreen() {
  if (!stage) return;
  onResize();
  for (const host of [stage.host, ...(stage.ink?.hosts || []), bubbleHost(), stage.dock?.host]) if (host?.isConnected) raise(host);
}

/** The dock is moved: the film holds still, and has it at its new place left out after that. */
async function carried(step, place) {
  const mine = stage;
  if (step === "begins") return void (await ask({ stage: { cover: "all" } }));
  if (place) {
    mine.dock.put(place);
    mine.area || setSettings({ recordDock: place });
    mine.home = null;
  }
  mine.moved = true;
  settle();
}

// ─── What its keys do ────────────────────────────────────────────────

async function onDo(what, more) {
  const mine = stage;
  if (what === "stop" || what === "again" || what === "discard") return does(what);
  if (what === "pause") return does(mine.state === "paused" ? "resume" : "pause");
  if (what === "mute") return does("mute");
  if (what === "camera") {
    const now = await does("camera");
    // Not allowed yet: the setting asks for it, once.
    await wait(700);
    if (now && (await does("state"))?.face === "lost") setSettings({ recordCamera: true });
    return;
  }
  if (what === "hide") {
    mine.hidden = true;
    mine.hover = false;
    return settle();
  }
  if (what === "draw") return draw(!mine.ink?.using());
  if (what === "ink") return mine.ink?.set(more);
  if (what === "undo" || what === "clear") return mine.ink?.[what]();
  mine.moved = true; // it became larger or smaller
  settle();
}

/** The page is being filmed: its own bar has the brushes. False when it is not. */
export function drawInFilm() {
  if (!stage || !["recording", "paused"].includes(stage.state)) return false;
  stage.hidden = false;
  draw(!stage.ink?.using());
  return true;
}

async function draw(on) {
  const mine = stage;
  if (on && !mine.ink) {
    const { recordInk } = await getSettings();
    if (stage !== mine) return;
    mine.ink = openInk({
      onChange(ink, part) {
        mine.dock?.set({ ink });
        if (part) setSettings({ recordInk: { tool: ink.tool, color: ink.color, width: ink.width, fade: ink.fade } });
      },
      // What is drawn or fades under the keys has to get into the film.
      onTouch: (at) => meets(at, mine.box) && duck(160),
      onEnd: () => draw(false),
    });
    mine.ink.set(recordInk);
    // You and the keys lie over what is drawn.
    toTop(bubbleHost());
    toTop(mine.dock.host);
  }
  mine.ink?.use(on);
  // Larger with the brushes in it: its place is told before it grows.
  if (on && !apart(mine, mine.box || mine.dock.measure("open")) && !mine.vain) await ask({ stage: { cover: "all" } });
  mine.dock.set({ drawing: on, ink: mine.ink?.now() });
  mine.moved = true;
  settle();
}

// ─── Clicks ──────────────────────────────────────────────────────────

let ring = null; // the one under a pointer that is still down

function onPointer(e) {
  if (e.type !== "pointerdown") return letGo();
  if (!stage?.clicks || stage.state === "paused" || e.composedPath().some(ours)) return;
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
