/**
 * A moment of a video, taken while it plays. One press, and the ten seconds
 * that were just seen are marked on a line under the film; the player itself
 * goes round in them, so what is seen and heard is what will be saved. The line
 * fills with pictures as the film runs through it: they are those of the player,
 * nothing is loaded for them. Both ends are pulled, or the whole is moved, or
 * one goes somewhere else with the player's own slider.
 *
 * Then it is one key: as a video, a GIF or only its sound. Only that part is
 * fetched from the site, in the quality it has there (src/video/engine.js).
 *
 * In a page only when it is asked for: src/moment/worker.js puts it there.
 *
 *   window.__swiftMoment.open()   on the video marked `ssMoment`, or the one that is watched; again: shut
 */
import { bead } from "../icons/index.js";
import { jellyIn, jellyOut, pulledHandle, reducedMotion, softKeys, wobble } from "../jelly.js";
import { dots } from "../labels.js";
import { ownTips } from "../ownTips.js";
import { sendMessage, stillHere } from "../shared.js";
import { keepOnTop, letGo, raise } from "../top.js";
import { isBarred } from "../video/rules.js";
import { YOUTUBE } from "../video/youtube.js";
import LOOK from "./moment.css";
import { GIF_LONGEST, momentAt, pull, timeOf, viewOf } from "./span.js";

const HIGH = 44; // the pictures on the line, as in moment.css
const FRESH = 240000; // sites sign their addresses for some time only
const LOOKS = [0, 1200, 3000, 6000]; // not found: looked for again
const ASKS = 500; // how often it is asked how far it is
const KEYS = {
  gif: ["gif", "pink", "GIF", "Save this moment as a GIF"],
  sound: ["music", "teal", "Sound", "Save only the sound of this moment"],
  video: ["download", "green", "Video", "Save this moment as a video"], // the one meant most, at the end where the hand is
};
const PANE = `<div class="moment qs-theme-glass-dark" role="dialog" aria-label="A moment of this video">
  <u><i></i></u>
  <div class="moment-line"><div class="moment-lane"><canvas></canvas><i class="moment-out" data-side="from"></i><i class="moment-out" data-side="to"></i></div>
    <div class="moment-kept" data-tip="Move it"></div><i class="moment-now"></i>
    <button type="button" class="moment-end" data-side="from" role="slider" aria-label="Where it begins"></button><button type="button" class="moment-end" data-side="to" role="slider" aria-label="Where it ends"></button></div>
  <div class="moment-row"><p><b></b><small role="status"></small></p><div class="moment-keys">${Object.entries(KEYS).map(([as, [sign, hue, word, says]]) => `<button type="button" data-as="${as}" data-tip="${says}" aria-label="${says}">${bead(sign, "", hue)}<span>${word}</span></button>`).join("")}</div><button type="button" class="ss-tray-key" data-as="close" data-tip="Close" aria-label="Close">${bead("close", "", "slate")}</button></div>
</div>`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isTyping = (e) => {
  const el = e.composedPath()[0];
  return el?.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(el?.tagName) || el?.getAttribute?.("role") === "textbox";
};
/** Every video, those in shells as well. */
function* videosIn(root) {
  for (const el of root.querySelectorAll("*")) {
    if (el.localName === "video") yield el;
    if (el.shadowRoot) yield* videosIn(el.shadowRoot);
  }
}
/** How much of it is in the window; one that plays is watched, one with a sound all the more. */
export function worthOf(v) {
  const r = v.getBoundingClientRect();
  const wide = Math.min(innerWidth, r.right) - Math.max(0, r.left);
  const high = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
  return wide < 120 || high < 70 || v.readyState < 1 ? 0 : wide * high * (v.paused ? 1 : v.muted ? 3 : 9);
}
function watched() {
  const all = [...videosIn(document)];
  const marked = all.find((v) => v.ssMoment);
  for (const v of all) delete v.ssMoment;
  return marked || all.map((v) => [worthOf(v), v]).filter(([n]) => n).sort((a, b) => b[0] - a[0])[0]?.[1] || null;
}

let current = null;

function open() {
  const v = watched();
  const was = current;
  was?.shut();
  if (was && was.v === v) return;
  current = mount(v);
}

function mount(v) {
  const host = document.createElement("div");
  host.dataset.qsRole = "qs-moment";
  Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style>${PANE}`;
  const $ = (s) => root.querySelector(s);
  const pane = $(".moment");
  const [line, small, long] = [$(".moment-line"), $("small"), $(".moment-row b")];
  const ends = Object.fromEntries([...root.querySelectorAll(".moment-end")].map((el) => [el.dataset.side, el]));
  const canvas = $("canvas");
  const keys = Object.fromEntries([...root.querySelectorAll("[data-as]")].map((b) => [b.dataset.as, b]));
  const off = new AbortController();
  const on = (el, type, work, how = {}) => el.addEventListener(type, work, { signal: off.signal, ...how });
  let frame = 0;
  let gone = false;

  // ── What it says ──
  let says = 0;
  const light = (mood = "", part = 1) => {
    pane.dataset.mood = mood;
    pane.style.setProperty("--part", part.toFixed(3));
  };
  function say(words, { mood = "", part = 1, lasts = 0 } = {}) {
    clearTimeout(says);
    if (words === null) small.innerHTML = dots();
    else if (small.textContent !== words) small.textContent = words;
    light(mood, part);
    if (lasts) says = setTimeout(rest, lasts);
  }
  const rest = () => say(moment ? `${timeOf(moment.from)} to ${timeOf(moment.to)}` : "");

  function shut() {
    if (gone) return;
    gone = true;
    off.abort();
    cancelAnimationFrame(frame);
    clearTimeout(says);
    letGo(host);
    if (current?.host === host) current = null;
    const end = jellyOut(pane, { shift: "0 12px" });
    Promise.resolve(end?.finished || end).catch(() => {}).then(() => host.remove());
    setTimeout(() => host.remove(), 500);
  }

  // ── Where it lies: at the foot of the film, over the player's own keys ──
  let placed = "";
  function place() {
    const r = v?.isConnected ? v.getBoundingClientRect() : { left: 0, right: innerWidth, top: 0, bottom: innerHeight, width: innerWidth, height: innerHeight };
    const [left, right, bottom] = [Math.max(0, r.left), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
    const wide = Math.round(Math.min(innerWidth - 16, Math.max(320, Math.min(580, right - left - 24))));
    const high = pane.offsetHeight;
    const under = r.height < 230 && r.bottom + high + 12 < innerHeight; // a small film is not covered by it
    const x = Math.round(Math.max(8, Math.min(innerWidth - wide - 8, (left + right - wide) / 2)));
    const y = Math.round(under ? r.bottom + 8 : Math.max(8, bottom - high - (r.height > 300 ? 66 : 10)));
    const now = [x, y, wide].join();
    if (now === placed) return;
    placed = now;
    Object.assign(pane.style, { left: `${x}px`, top: `${y}px`, width: `${wide}px` });
    pane.classList.toggle("is-narrow", wide < 430);
    redraw();
  }

  document.documentElement.append(host);
  raise(host);
  keepOnTop(host, () => pane);
  softKeys(root);
  ownTips(root, { dark: true });

  // ── Nothing to take it of ──
  const why = !v ? ([...videosIn(document)].some((one) => one.getBoundingClientRect().width > 120) ? "Let the video start first" : "No video here to clip")
    : isBarred(location.href) && !(YOUTUBE && window === top) ? "YouTube does not allow saving its videos"
      : v.duration === Infinity ? "A live video can only be recorded"
        : !(v.duration > 0.8) ? "Let the video start first" : "";
  let moment = null;
  if (why) {
    pane.classList.add("is-only-words");
    small.textContent = why;
    light("sorry");
    place();
    jellyIn(pane, { shift: "0 14px" });
    on(pane, "click", shut);
    setTimeout(shut, 3400);
    return { v, host, shut };
  }

  // ── The line, and the pictures on it ──
  const whole = v.duration;
  moment = momentAt(v.currentTime, whole);
  let view = viewOf(moment, whole);
  const source = v.currentSrc;
  const shape = v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9;
  const cell = Math.max(34, Math.min(80, Math.round(HIGH * shape)));
  let each = 1; // seconds to a picture
  const pictures = new Map(); // place → canvas
  const at = (s) => `${(((s - view.start) / view.wide) * 100).toFixed(3)}%`;
  const clear = Math.min(2, devicePixelRatio || 1);

  function photograph() {
    if (v.readyState < 2 || v.seeking || !v.videoWidth) return false;
    const i = Math.floor(v.currentTime / each);
    if (pictures.has(i)) return false;
    const one = new OffscreenCanvas(cell * clear, HIGH * clear);
    const k = Math.max(one.width / v.videoWidth, one.height / v.videoHeight);
    const [w, h] = [v.videoWidth * k, v.videoHeight * k];
    try {
      one.getContext("2d").drawImage(v, (one.width - w) / 2, (one.height - h) / 2, w, h);
    } catch {
      return false;
    }
    pictures.set(i, one);
    return true;
  }
  /** Each in its place; where the film has not been yet, the nearest one, faint. */
  function redraw() {
    const wide = line.clientWidth;
    if (!wide || !moment) return;
    const now = view.wide / (wide / cell);
    if (Math.abs(now - each) > 0.001) {
      // The line was laid out anew: what was seen goes where it belongs now.
      const old = [...pictures].map(([i, one]) => [(i + 0.5) * each, one]);
      pictures.clear();
      each = now;
      for (const [s, one] of old) pictures.has(Math.floor(s / each)) || pictures.set(Math.floor(s / each), one);
    }
    canvas.width = wide * clear;
    canvas.height = HIGH * clear;
    const g = canvas.getContext("2d");
    const known = [...pictures.keys()];
    for (let i = Math.floor(view.start / each); i * each < view.start + view.wide; i++) {
      let one = pictures.get(i);
      g.globalAlpha = one ? 1 : 0.42;
      if (!one && known.length) one = pictures.get(known.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a)));
      if (one) g.drawImage(one, Math.round(((i * each - view.start) / view.wide) * canvas.width), 0);
    }
  }
  let said = "";
  function show() {
    pane.style.setProperty("--from", at(moment.from));
    pane.style.setProperty("--to", at(moment.to));
    const length = moment.to - moment.from;
    long.textContent = `${((Math.round(moment.to * 10) - Math.round(moment.from * 10)) / 10).toFixed(1)} s`; // as the times beside it say
    for (const [side, el] of Object.entries(ends)) {
      el.setAttribute("aria-valuemin", "0");
      el.setAttribute("aria-valuemax", whole.toFixed(1));
      el.setAttribute("aria-valuenow", moment[side].toFixed(1));
      el.setAttribute("aria-valuetext", timeOf(moment[side]));
    }
    const tooLong = length > GIF_LONGEST + 0.05;
    if (!job) keys.gif.disabled = tooLong;
    keys.gif.dataset.tip = tooLong ? `A GIF can be ${GIF_LONGEST} seconds long` : KEYS.gif[3];
    const now = `${moment.from} ${moment.to}`;
    if (now !== said && !job) rest();
    said = now;
  }

  // ── The player goes round in it ──
  let aim = -1; // where we sent it
  function go(s) {
    aim = Math.max(0, Math.min(whole - 0.05, s));
    v.currentTime = aim;
  }
  const play = () => v.play()?.catch?.(() => {});
  on(v, "seeking", () => {
    if (held || Math.abs(v.currentTime - aim) < 0.3 || (v.currentTime > moment.from - 0.05 && v.currentTime < moment.to)) return;
    // Sent somewhere else by its own slider: then it is a moment from there on.
    moment = pull(moment, "both", v.currentTime, whole);
    view = viewOf(moment, whole);
    redraw();
    show();
  });
  on(v, "ended", () => (go(moment.from), play()));
  function tick() {
    frame = requestAnimationFrame(tick);
    if (!v.isConnected || v.currentSrc !== source || !stillHere()) return shut();
    place();
    if (held?.edge) slide();
    if (!held && !v.seeking && (v.currentTime >= moment.to || v.currentTime < moment.from - 0.5)) go(moment.from);
    if (photograph()) redraw();
    pane.style.setProperty("--now", at(Math.min(moment.to, Math.max(moment.from, v.currentTime))));
  }

  // ── Pulled ──
  let held = null; // { side, grip, paused, edge, x }
  const jelly = Object.fromEntries(Object.entries(ends).map(([side, el]) => [side, pulledHandle(el)]));
  const secondAt = (x) => {
    const r = line.getBoundingClientRect();
    return view.start + ((x - r.left) / r.width) * view.wide;
  };
  function move(x, time) {
    const { side, grip } = held;
    moment = pull(moment, side, secondAt(x) - grip, whole);
    jelly[side]?.move(x, time);
    // Held at an end of the line, the line goes on under it.
    const r = line.getBoundingClientRect();
    held.x = x;
    held.edge = x < r.left + 14 ? -1 : x > r.right - 14 ? 1 : 0;
    const to = side === "to" ? moment.to : moment.from;
    if (!v.seeking) go(to);
    show();
  }
  function slide() {
    const start = Math.max(0, Math.min(whole - view.wide, view.start + held.edge * view.wide * 0.012));
    if (start === view.start) return;
    view = { ...view, start };
    move(held.x, performance.now());
    redraw();
  }
  function letIt() {
    if (!held) return;
    const { side, paused } = held;
    jelly[side]?.rest();
    held = null;
    pane.classList.remove("is-held");
    const next = viewOf(moment, whole);
    if (next.wide !== view.wide) view = next;
    redraw();
    show();
    go(side === "to" ? Math.max(moment.from, moment.to - 1.5) : moment.from); // its new end is heard at once
    if (!paused) play();
  }
  on(line, "pointerdown", (e) => {
    if (e.button || held) return;
    e.preventDefault();
    const s = secondAt(e.clientX);
    const own = e.target.closest(".moment-end")?.dataset.side;
    const side = own || (e.target.closest(".moment-kept") ? "both" : Math.abs(s - moment.from) < Math.abs(s - moment.to) ? "from" : "to");
    held = { side, grip: own ? s - moment[own] : side === "both" ? s - moment.from : 0, paused: v.paused, edge: 0, x: e.clientX };
    v.pause();
    pane.classList.add("is-held", "is-moused");
    line.setPointerCapture(e.pointerId);
    ends[side]?.focus({ preventScroll: true });
    if (!own && side !== "both") move(e.clientX, e.timeStamp);
  });
  on(line, "pointermove", (e) => held && move(e.clientX, e.timeStamp));
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(line, type, letIt);

  // ── Saved ──
  let found = null; // what "video-look" says, and when
  let looking = null;
  async function look() {
    if (found && performance.now() - found.when < FRESH) return found;
    return (looking ||= (async () => {
      let heard = null;
      for (const ms of LOOKS) {
        await wait(ms);
        if (gone) return null;
        v.ssWanted = true; // src/video/find.js sees it: one world
        heard = await sendMessage({ type: "video-look" }).catch(() => null);
        delete v.ssWanted;
        if (heard?.success) return (found = { ...heard, when: performance.now() });
        if (heard?.locked) break;
      }
      return { success: false, why: heard?.locked ? "Protected (DRM)" : "Not found yet. Let it play a little" };
    })().finally(() => (looking = null)));
  }
  let job = null; // { id, as }
  const sign = (as, name, hue, says) => {
    keys[as].querySelector(".ssi-bead").outerHTML = bead(name, "", hue);
    keys[as].dataset.tip = says;
    keys[as].setAttribute("aria-label", says);
  };
  function done(words, mood, lasts) {
    const { as } = job;
    job = null;
    for (const as of Object.keys(KEYS)) keys[as].disabled = false;
    if (mood === "done") {
      sign(as, "check", "green", "Saved");
      wobble(pane, { x: 0.02 });
      setTimeout(() => !gone && job?.as !== as && sign(as, KEYS[as][0], KEYS[as][1], KEYS[as][3]), 2600);
    } else sign(as, KEYS[as][0], KEYS[as][1], KEYS[as][3]);
    show();
    say(words, { mood, lasts });
  }
  async function follow() {
    while (job?.id && !gone) {
      await wait(ASKS);
      const mine = job;
      const all = await sendMessage({ type: "video-does", does: "list" }).catch(() => null);
      if (!mine || job !== mine || gone) return;
      const its = all?.jobs?.find((j) => j.id === mine.id);
      if (!its) return done("Stopped", "sorry", 1800);
      if (its.state === "done" || its.state === "failed") {
        sendMessage({ type: "video-does", does: "drop", id: mine.id });
        return its.state === "done" ? done("In Downloads", "done", 3000) : done(its.error || "Could not be saved", "sorry", 5200);
      }
      const waits = its.state === "waiting" || its.offline || !its.part;
      say(its.offline ? "No internet" : its.state === "waiting" ? "Waits" : its.state === "saving" ? "Saving" : its.part ? `${Math.floor(its.part * 100)}%` : "Fetching it", { mood: waits ? "seeks" : "goes", part: waits ? 1 : Math.max(0.05, its.part) });
    }
  }
  async function save(as) {
    if (job) {
      if (job.as !== as) return;
      const { id } = job;
      if (id) await sendMessage({ type: "video-does", does: "stop", id });
      else done("Stopped", "sorry", 1400);
      return;
    }
    const mine = (job = { as, id: "" });
    for (const [name, key] of Object.entries(keys)) if (name !== "close") key.disabled = name !== as;
    sign(as, "close", "slate", "Stop");
    say(null, { mood: "seeks" });
    const ways = await look();
    if (gone || job !== mine) return;
    if (!ways?.success) return done(ways?.why || "Could not be saved", "sorry", 4200);
    // A GIF is small: what it is made of need not be the largest.
    const high = (w) => parseInt(w.name, 10) || 0;
    const way = (as === "gif" && ways.ways.filter((w) => high(w) >= 480).sort((a, b) => high(a) - high(b))[0]) || ways.ways[ways.good] || ways.ways[0];
    const begun = await sendMessage({ type: "video-here", job: way[as === "sound" ? "sound" : "save"], moment: { ...moment, as } }).catch(() => null);
    if (job !== mine) return begun?.id && void sendMessage({ type: "video-does", does: "stop", id: begun.id });
    if (!begun?.success) return done(begun?.why || "Could not be saved", "sorry", 4200);
    mine.id = begun.id;
    follow();
  }
  on(pane, "click", (e) => {
    e.stopPropagation();
    const as = e.target.closest("button")?.dataset.as;
    if (as === "close") shut();
    else if (as) save(as);
  });
  for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup", "dblclick"]) on(pane, type, (e) => (e.stopPropagation(), type === "mousedown" && e.preventDefault()));

  // ── Keys ──
  on(window, "keydown", (e) => {
    if (isTyping(e) || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    pane.classList.remove("is-moused");
    const side = root.activeElement?.dataset.side;
    const step = side && { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
    if (e.key === "Escape") shut();
    else if (step) {
      moment = pull(moment, side, moment[side] + step * (e.shiftKey ? 10 : 1), whole);
      if (moment[side] < view.start || moment[side] > view.start + view.wide) view = viewOf(moment, whole);
      redraw();
      show();
      go(side === "to" ? Math.max(moment.from, moment.to - 1) : moment.from);
    } else if (e.key === "Enter" && (side || !e.composedPath()[0]?.closest?.("button, a, [role=button]"))) save("video");
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });

  place();
  photograph();
  redraw();
  show();
  if (!reducedMotion()) jellyIn(pane, { shift: "0 18px" });
  go(moment.from);
  play();
  tick();
  look(); // so that it is known when a key is pressed
  return { v, host, shut };
}

// Asked for again, the one that is there answers; after an update it is cut off, and the new one takes over.
if (window.__swiftMoment?.here()) window.__swiftMoment.open();
else if (stillHere()) {
  window.__swiftMoment = { open, here: stillHere };
  open();
}
