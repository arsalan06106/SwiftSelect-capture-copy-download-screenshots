/**
 * A recording in the Gallery's preview: the film, and under it a deck to move
 * through it and to cut it.
 *
 *   ends     both ends of the strip are pulled in
 *   gaps     "Cut out" opens a gap where the film stands; its edges are pulled
 *            until it covers what should go. "Skip silences" opens one
 *            wherever nobody speaks
 *   sound    left out, or not
 *
 * Playing skips what is cut, so what is seen is what will be saved. The
 * recording itself is never touched: Save makes a new one. Nothing is encoded
 * again (src/record/mp4.js), so it is quick and loses nothing. What is kept
 * can leave as a GIF too, and the picture on screen as a capture of its own.
 *
 * The arithmetic is in cuts.js, the line of the sound in record/wave.js.
 */
import { bead, keyIcon, toast, confirmButton, formatNumber } from "../pageKit.js";
import { icon as sign, hueOf, white } from "../icons/index.js";
import { FLOW, jellyIn, pulledHandle, reducedMotion } from "../jelly.js";
import { addCapture, trashCaptures } from "../storage.js";
import { finishMp4 } from "../record/mp4.js";
import { GIF_MOST, clock, gifOf, openFilm, pictureAt, stillOf } from "../record/video.js";
import { RATE, waveOf } from "../record/wave.js";
import { watchSize } from "../watchSize.js";
import { canLink, keepLink, linkOf, sendRecording } from "../cloud/link.js";
import { SHORTEST, cutAt, jumpFrom, lengthOf, partsOf, quietIn, tidy, toKept, toWhole } from "./cuts.js";

const STILLS = 12;
const SPEEDS = [1, 1.5, 2, 0.5];
const TICKS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];

let showing = null; // what is open: { el, stop }
/** Cuts that were not saved, by recording: looking at another one does not lose them. */
const unsaved = new Map();

/** 7.34 → "0:07.3": cutting needs to see tenths. */
const fine = (s) => `${clock(s)}.${Math.floor(((s + 0.001) % 1) * 10)}`;
const brief = (s) => (s < 60 ? `${formatNumber(Math.round(s * 10) / 10)} s` : clock(s));

export function closePlayer() {
  showing?.stop();
  showing = null;
}
export const isPlayerOpen = () => !!showing;

/** Keys of the preview that belong to the film. True when one was used. */
export const playerKey = (e) => showing?.key(e) || false;
export const fullScreen = () => showing?.video.requestFullscreen?.().catch(() => {});

const tool = (cls, name, label, tip = label) => `<button type="button" class="ss-tool ${cls}" data-hue="${hueOf(name)}" aria-label="${label}" data-tip="${tip}">${sign(name)}</button>`;

export function openPlayer(host, record, { title, poster, reload, open }) {
  closePlayer();
  const el = document.createElement("div");
  el.className = "film is-fresh";
  el.style.setProperty("--w", record.width || 1280);
  el.style.setProperty("--h", record.height || 720);
  el.innerHTML = `
    <div class="film-view">
      <video playsinline preload="auto"></video>
      <button type="button" class="film-big ss-tinted" data-hue="iris" aria-label="Play" tabindex="-1">${white("play")}</button>
    </div>
    <div class="film-deck glass glass-dense">
      <div class="film-top">
        <div class="film-time"><b></b><span></span><small aria-live="polite"></small></div>
        <div class="film-moves ss-tools">
          ${tool("film-back", "prev", "Back a picture", "One picture back · ,")}
          <button type="button" class="film-play ss-tinted" data-hue="iris"></button>
          ${tool("film-on", "next", "On a picture", "One picture on · .")}
        </div>
        <div class="film-side">
          <div class="ss-tools">
            ${tool("film-undo", "undo", "Undo", "Undo · Ctrl+Z")}
            ${tool("film-redo", "redo", "Redo", "Redo · Ctrl+Shift+Z")}
          </div>
          <button type="button" class="btn btn-icon film-speed"></button>
        </div>
      </div>
      <div class="film-track">
        <div class="film-ticks" aria-hidden="true"></div>
        <div class="film-strip">
          <div class="film-lane">
            <div class="film-stills" aria-hidden="true"></div>
            <canvas class="film-wave" aria-hidden="true" hidden></canvas>
            <i class="film-out" data-side="from"></i><i class="film-out" data-side="to"></i>
          </div>
          <div class="film-gaps"></div>
          <div class="film-kept"></div>
          <button type="button" class="film-end" data-hue="blue" role="slider" data-side="from" aria-label="Start"></button>
          <button type="button" class="film-end" data-hue="blue" role="slider" data-side="to" aria-label="End"></button>
          <i class="film-ghost"><b></b></i>
          <i class="film-now"></i>
        </div>
      </div>
      <div class="film-foot">
        <button type="button" class="btn film-cut" data-tip="Leave out a bit from here · X">${bead("cut")}<span>Cut out</span></button>
        <button type="button" class="btn film-quiet" hidden>${bead("wave")}<span>Skip silences</span></button>
        <button type="button" class="btn film-sound" hidden></button>
        <button type="button" class="btn film-link" hidden>${bead("link")}<span>Get link</span></button>
        <i></i>
        <button type="button" class="btn film-still" aria-label="Save this picture" data-tip="Save the picture on screen">${bead("camera")}<span>Picture</span></button>
        <button type="button" class="btn film-gif">${bead("film")}<span>GIF</span></button>
        <button type="button" class="btn btn-primary film-save">${keyIcon("download", true)}<span>Save as new</span></button>
      </div>
    </div>`;
  const $ = (s) => el.querySelector(s);
  const video = $("video");
  const strip = $(".film-strip");
  const [fromEnd, toEnd] = el.querySelectorAll(".film-end");
  const url = URL.createObjectURL(record.blob);
  video.poster = poster;
  video.src = url;
  video.setAttribute("aria-label", title);
  host.append(el);

  let length = record.duration || 0;
  let cuts = { from: 0, to: length, gaps: [], sound: true };
  let parts = partsOf(cuts);
  let past = [];
  let coming = [];
  let wanted = 0; // where the playhead is, before the film has got there
  let waiting = false;
  let frame = 0;
  let saving = false;
  let gone = false;
  let levels = null; // how loud it is, RATE to a second
  let heard = false; // all of it has been listened to
  let saysUntil = 0;
  let wide = strip.clientWidth || 900;
  let held = ""; // what the pointer has: a "handle", or the "film" itself

  const isCut = () => cuts.gaps.length > 0 || cuts.from > 0.01 || cuts.to < length - 0.01;
  const changed = () => isCut() || !cuts.sound;

  // ── What it shows ──

  const says = $(".film-time small");
  function say(text) {
    says.textContent = text;
    saysUntil = performance.now() + 4000;
    setTimeout(() => !gone && performance.now() >= saysUntil && draw(), 4100);
  }
  const at = (s) => `${length ? (s / length) * 100 : 0}%`;
  /** Only what moves while it plays. */
  function drawNow() {
    strip.style.setProperty("--now", at(Math.min(wanted, length)));
    // Standing at a handle, the line would only lie over it.
    const near = (s) => (Math.abs(s - wanted) / (length || 1)) * wide < 9;
    strip.classList.toggle("is-parked", video.paused && held !== "film" && [cuts.from, cuts.to, ...cuts.gaps.flat()].some(near));
    $(".film-time b").textContent = fine(toKept(parts, wanted));
  }
  function draw() {
    strip.style.setProperty("--from", at(cuts.from));
    strip.style.setProperty("--to", at(cuts.to));
    const stays = lengthOf(parts);
    $(".film-time span").textContent = `/ ${fine(stays)}`;
    if (performance.now() >= saysUntil) says.textContent = isCut() ? `${brief(length - stays)} shorter` : cuts.sound ? "" : "Without sound";
    el.classList.toggle("is-cut", isCut());
    drawGaps();
    drawNow();

    const save = $(".film-save");
    save.disabled = !changed() || saving;
    save.dataset.tip = changed() ? "The recording stays as it is" : "Cut something first";
    const gif = $(".film-gif");
    const long = stays > GIF_MOST + 0.05;
    gif.disabled = long || saving;
    gif.dataset.tip = long ? `A GIF can be ${GIF_MOST} seconds long: cut it first` : isCut() ? "What is left, as a GIF" : "All of it, as a GIF";
    $(".film-undo").disabled = !past.length;
    $(".film-redo").disabled = !coming.length;
    const sound = $(".film-sound");
    sound.innerHTML = `${bead(cuts.sound ? "sound" : "soundOff")}<span>${cuts.sound ? "Sound" : "No sound"}</span>`;
    sound.setAttribute("aria-pressed", String(cuts.sound));
    sound.dataset.tip = cuts.sound ? "Leave the sound out · M" : "Put the sound back · M";
    el.classList.toggle("is-mute", !cuts.sound);
    video.muted = !cuts.sound;
    for (const [end, value] of [[fromEnd, cuts.from], [toEnd, cuts.to]]) valueOf(end, value);
  }
  function valueOf(slider, value) {
    slider.setAttribute("aria-valuemin", "0");
    slider.setAttribute("aria-valuemax", length.toFixed(1));
    slider.setAttribute("aria-valuenow", value.toFixed(1));
    slider.setAttribute("aria-valuetext", fine(value));
  }
  function drawGaps() {
    const box = $(".film-gaps");
    while (box.children.length > cuts.gaps.length) box.lastChild.remove();
    while (box.children.length < cuts.gaps.length) {
      const gap = document.createElement("div");
      gap.className = "film-gap";
      gap.innerHTML = `
        <button type="button" class="film-edge" data-hue="orange" role="slider" data-edge="0" aria-label="Start of the gap"></button>
        <button type="button" class="film-heal" aria-label="Bring it back" data-tip="Bring it back · Del">${bead("restore")}</button>
        <button type="button" class="film-edge" data-hue="orange" role="slider" data-edge="1" aria-label="End of the gap"></button>`;
      box.append(gap);
    }
    cuts.gaps.forEach(([a, b], i) => {
      const gap = box.children[i];
      gap.style.left = at(a);
      gap.style.width = at(b - a);
      gap.classList.toggle("is-slim", ((b - a) / length) * wide < 42);
      valueOf(gap.firstElementChild, a);
      valueOf(gap.lastElementChild, b);
    });
  }
  const drawKeys = () => {
    const play = $(".film-play");
    play.innerHTML = white(video.paused ? "play" : "pause");
    play.setAttribute("aria-label", video.paused ? "Play" : "Pause");
    play.dataset.tip = video.paused ? "Play · Space" : "Pause · Space";
    const speed = $(".film-speed");
    speed.textContent = `${formatNumber(video.playbackRate)}×`;
    speed.setAttribute("aria-label", `Speed, ${formatNumber(video.playbackRate)} times`);
    speed.dataset.tip = "How fast it plays here";
    el.classList.toggle("is-playing", !video.paused);
  };
  function drawTicks() {
    const step = TICKS.find((t) => length / t <= 9) || Math.ceil(length / 9 / 600) * 600;
    const ticks = [];
    for (let t = 0; t < length - step * 0.35; t += step) ticks.push(`<b style="left:${at(t)}">${step < 1 && t % 1 ? fine(t) : clock(t)}</b>`);
    $(".film-ticks").innerHTML = ticks.join("");
  }
  function drawWave() {
    const canvas = $(".film-wave");
    if (!levels || gone) return;
    const k = devicePixelRatio || 1;
    const [w, h] = [Math.round(strip.clientWidth * k), Math.round(canvas.clientHeight * k)];
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    const ink = g.createLinearGradient(0, 0, w, 0);
    ["#4f8dff", "#8b6bff", "#ea4f9c"].forEach((c, i) => ink.addColorStop(i / 2, c));
    g.fillStyle = ink;
    // Against the loudest there is, or a quiet voice would be a flat line.
    let loudest = 0.05;
    for (const v of levels) loudest = Math.max(loudest, v);
    const step = 4 * k;
    for (let x = 0; x < w; x += step) {
      let most = 0;
      const last = Math.max(Math.floor((x / w) * levels.length) + 1, Math.floor(((x + step) / w) * levels.length));
      for (let i = Math.floor((x / w) * levels.length); i < last && i < levels.length; i++) most = Math.max(most, levels[i]);
      const tall = Math.max(2 * k, Math.sqrt(most / loudest) * (h - 5 * k));
      g.beginPath();
      g.roundRect(x + 0.7 * k, (h - tall) / 2, 2.6 * k, tall, 1.3 * k);
      g.fill();
    }
  }

  // ── Moving through it ──

  /** One jump at a time: under a quick pointer the film follows as fast as it can. */
  function goTo(s) {
    wanted = Math.max(0, Math.min(length, s));
    drawNow();
    if (video.seeking) waiting = true;
    else video.currentTime = wanted;
  }
  video.addEventListener("seeked", () => {
    if (waiting) {
      waiting = false;
      video.currentTime = wanted;
    } else if (video.paused) drawNow();
  });
  const follow = () => {
    cancelAnimationFrame(frame);
    if (gone) return;
    if (!video.seeking) {
      wanted = video.currentTime;
      const next = jumpFrom(parts, wanted);
      if (next === Infinity) {
        video.pause();
        goTo(parts.at(-1)[1]);
      } else if (next !== null && !video.paused) video.currentTime = wanted = next;
    }
    drawNow();
    if (!video.paused) frame = requestAnimationFrame(follow);
  };
  const toggle = () => {
    el.classList.remove("is-fresh");
    if (!video.paused) return video.pause();
    if (wanted >= parts.at(-1)[1] - 0.05 || wanted < parts[0][0]) video.currentTime = wanted = parts[0][0];
    video.play().catch(() => {});
  };
  /** By a time that is kept: over a gap in one step. */
  const step = (by) => {
    video.pause();
    goTo(toWhole(parts, Math.max(0, Math.min(lengthOf(parts), toKept(parts, wanted) + by))));
  };

  // ── Cutting ──

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function show(next) {
    cuts = next;
    parts = partsOf(cuts);
    draw();
  }
  /** What was done is done: it can be undone from here. */
  function settle(before, next = cuts) {
    next = { ...next, ...tidy(next) };
    if (!same(before, next)) {
      past.push(before);
      if (past.length > 100) past.shift();
      coming = [];
    }
    show(next);
    if (changed()) unsaved.set(record.id, { cuts, past, coming });
    else unsaved.delete(record.id);
  }
  function travel(back) {
    const [out, into] = back ? [past, coming] : [coming, past];
    if (!out.length || saving) return;
    into.push(cuts);
    show(out.pop());
    say(back ? "Undone" : "Done again");
    if (changed()) unsaved.set(record.id, { cuts, past, coming });
    else unsaved.delete(record.id);
  }
  const moved = (side, s) => ({ ...cuts, [side]: side === "from" ? Math.max(0, Math.min(s, cuts.to - SHORTEST)) : Math.min(length, Math.max(s, cuts.from + SHORTEST)) });
  /** An edge of a gap goes as far as the next one. */
  function stretched(i, edge, s) {
    const gaps = cuts.gaps.map((g) => [...g]);
    const lo = edge ? gaps[i][0] + 0.1 : (gaps[i - 1]?.[1] ?? cuts.from);
    const hi = edge ? (gaps[i + 1]?.[0] ?? cuts.to) : gaps[i][1] - 0.1;
    gaps[i][edge] = Math.max(lo, Math.min(hi, s));
    return { ...cuts, gaps };
  }
  function heal(i) {
    settle(cuts, { ...cuts, gaps: cuts.gaps.filter((_, k) => k !== i) });
    $(".film-play").focus();
    say("It is back");
  }
  function cutOut() {
    video.pause();
    el.classList.remove("is-fresh");
    const gap = cutAt(cuts, Math.min(wanted, cuts.to));
    if (!gap) return say("Too short to cut here");
    settle(cuts, { ...cuts, gaps: [...cuts.gaps, gap] });
    goTo(gap[0]);
    const i = cuts.gaps.findIndex(([a]) => Math.abs(a - gap[0]) < 0.02);
    const made = $(".film-gaps").children[i];
    if (!made) return;
    if (!reducedMotion()) made.animate({ transform: ["scaleX(0.2)", "none"], opacity: [0, 1] }, { duration: 240, easing: FLOW });
    made.lastElementChild.focus({ focusVisible: false });
    say("Pull its edges");
  }

  video.addEventListener("loadedmetadata", () => {
    const whole = cuts.to >= length;
    if (Number.isFinite(video.duration)) length = video.duration;
    if (whole || cuts.to > length) cuts = { ...cuts, to: length };
    parts = partsOf(cuts);
    drawTicks();
    draw();
  });
  for (const type of ["play", "pause", "ratechange"]) video.addEventListener(type, drawKeys);
  video.addEventListener("play", follow);
  video.addEventListener("ended", () => goTo(parts.at(-1)[1]));
  video.addEventListener("error", () => !gone && toast("This recording cannot be played", { error: true }));
  video.addEventListener("click", toggle);
  video.addEventListener("dblclick", () => (document.fullscreenElement ? document.exitFullscreen() : fullScreen()));
  $(".film-big").addEventListener("click", toggle);
  $(".film-play").addEventListener("click", toggle);
  $(".film-back").addEventListener("click", () => step(-1 / 30));
  $(".film-on").addEventListener("click", () => step(1 / 30));
  $(".film-undo").addEventListener("click", () => travel(true));
  $(".film-redo").addEventListener("click", () => travel(false));
  $(".film-cut").addEventListener("click", cutOut);
  const flipSound = () => !$(".film-sound").hidden && settle(cuts, { ...cuts, sound: !cuts.sound });
  $(".film-sound").addEventListener("click", flipSound);
  $(".film-quiet").addEventListener("click", () => {
    if (!heard) return say("Still listening…");
    const quiet = quietIn(levels, RATE);
    const before = lengthOf(parts);
    settle(cuts, { ...cuts, gaps: [...cuts.gaps, ...quiet] });
    const less = before - lengthOf(parts);
    say(less > 0.05 ? `${brief(less)} of silence out` : "No long silences");
  });
  $(".film-speed").addEventListener("click", () => {
    video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
    drawKeys();
  });

  // ── What leaves ──

  // What is on screen, as a capture like any other.
  $(".film-still").addEventListener("click", async (e) => {
    const key = e.currentTarget;
    video.pause();
    const canvas = await pictureAt(video, video.currentTime, video.videoWidth);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const { id } = await addCapture({ blob, title: record.title, url: record.url, type: "visible", width: canvas.width, height: canvas.height });
    await reload();
    confirmButton(key);
    toast("Picture saved", { icon: "camera", detail: `At ${fine(video.currentTime)} of the recording`, action: "Open", onAction: () => open(id) });
  });

  $(".film-gif").addEventListener("click", async (e) => {
    const key = e.currentTarget;
    const label = key.querySelector("span");
    const kept = parts;
    saving = true;
    video.pause();
    draw();
    try {
      const gif = await gifOf(record.blob, { length: lengthOf(kept), at: (t) => toWhole(kept, t), onStep: (part) => (label.textContent = `${Math.round(part * 100)}%`), stopped: () => gone });
      if (!gif) return; // the preview was closed
      const { id } = await addCapture({ ...gif, title: record.title, url: record.url, type: "converted" });
      await reload();
      confirmButton(key, "Saved");
      toast("GIF saved", { icon: "film", detail: { width: gif.width, height: gif.height, format: "gif", bytes: gif.blob.size }, action: "Open", duration: 6000, onAction: () => open(id) });
    } catch (err) {
      console.warn("SwiftSelect: no GIF", err);
      toast("The GIF could not be made", { error: true });
    } finally {
      label.textContent = "GIF";
      saving = false;
      if (!gone) draw();
    }
  });

  // A link to it, from the server. A recording that has one gives it again.
  const link = $(".film-link");
  link.hidden = !canLink();
  const give = async (address) => {
    const copied = await navigator.clipboard.writeText(address).then(() => true, () => false);
    toast(copied ? "Link copied" : "Your link is ready", { icon: "link", detail: address, action: "Open", duration: 8000, onAction: () => chrome.tabs.create({ url: address }) });
  };
  link.addEventListener("click", async () => {
    // Asked for straight from the press, or Chrome does not ask at all.
    const allowed = chrome.permissions.request({ permissions: ["identity"] });
    const label = link.querySelector("span");
    link.disabled = true;
    try {
      if (!(await allowed)) return;
      // What was cut is not sent: the link shows what the player shows.
      const film = changed() ? await finishMp4(record.blob, { parts, without: cuts.sound ? "" : "soun" }) : null;
      if (changed() && !film) throw new Error("this file cannot be read");
      let address = changed() ? "" : await linkOf(record.id);
      if (!address) {
        label.textContent = "Sending…";
        address = await sendRecording(film?.blob || record.blob, { duration: film?.duration || length, width: record.width, height: record.height }, (part) => (label.textContent = `${Math.round(part * 100)}%`));
        if (!film) await keepLink(record.id, address);
      }
      await give(address);
    } catch (err) {
      console.warn("SwiftSelect: the link failed", err);
      toast(err.message || "No link could be made", { error: true });
    } finally {
      link.disabled = false;
      label.textContent = "Get link";
    }
  });

  $(".film-save").addEventListener("click", async (e) => {
    const save = e.currentTarget;
    saving = true;
    draw();
    try {
      const film = await finishMp4(record.blob, { parts, without: cuts.sound ? "" : "soun" });
      if (!film) throw new Error("this file cannot be read");
      const { id } = await addCapture({
        blob: film.blob,
        thumb: await stillOf(film.blob),
        duration: film.duration,
        title: record.title,
        url: record.url,
        type: "recording",
        width: record.width,
        height: record.height,
      });
      unsaved.delete(record.id);
      await reload();
      confirmButton(save, "Saved");
      toast(`Saved ${clock(film.duration)} as a new recording`, {
        icon: "film",
        action: "Trash the original",
        duration: 7000,
        onAction: async () => {
          await trashCaptures([record.id]);
          await reload();
          open(id);
        },
      });
    } catch (err) {
      console.warn("SwiftSelect: trimming failed", err);
      toast("It could not be saved", { error: true });
    }
    saving = false;
    if (!gone) draw();
  });

  // ── One pointer on the strip: it holds an end, an edge of a gap, or moves through the film ──

  const secondsAt = (x) => {
    const box = strip.getBoundingClientRect();
    return Math.max(0, Math.min(length, ((x - box.left) / box.width) * length));
  };
  /** Where a handle is, and what the cuts are with it somewhere else. */
  function holdOf(target) {
    const end = target.closest?.(".film-end");
    if (end) return { el: end, lean: end.dataset.side === "from" ? -0.5 : 0.5, value: () => cuts[end.dataset.side], put: (s) => moved(end.dataset.side, s) };
    const edge = target.closest?.(".film-edge");
    if (!edge) return null;
    const i = [...$(".film-gaps").children].indexOf(edge.parentElement);
    const side = Number(edge.dataset.edge);
    return { el: edge, lean: side ? -0.5 : 0.5, value: () => cuts.gaps[i][side], put: (s) => stretched(i, side, s) };
  }
  /** The time under the pointer. On a handle it is the handle's own, over its middle. */
  function sayTime(s, hold) {
    strip.style.setProperty("--ghost", at(s));
    strip.style.setProperty("--lean", hold ? `${hold.lean * hold.el.offsetWidth}px` : "0px");
    strip.classList.toggle("is-on-handle", !!hold);
    $(".film-ghost b").textContent = fine(s);
  }
  strip.addEventListener("pointerdown", (e) => {
    if (e.button || !length || saving || e.target.closest(".film-heal")) return;
    e.preventDefault();
    el.classList.remove("is-fresh");
    video.pause();
    const hold = holdOf(e.target);
    const before = cuts;
    const soft = hold && pulledHandle(hold.el);
    held = hold ? "handle" : "film";
    let x = e.clientX;
    let s = hold ? hold.value() : secondsAt(x);
    if (hold) e.target.focus({ focusVisible: false });
    else goTo(s);
    strip.classList.add("is-held");
    strip.setPointerCapture(e.pointerId);
    const go = (ev) => {
      if (!hold) return goTo(secondsAt(ev.clientX));
      // With Shift it moves ten times finer.
      s += ((ev.clientX - x) / strip.clientWidth) * length * (ev.shiftKey ? 0.1 : 1);
      x = ev.clientX;
      show(hold.put(s));
      goTo(hold.value());
      sayTime(hold.value(), hold);
      soft.move(x, ev.timeStamp);
    };
    const end = () => {
      strip.classList.remove("is-held");
      held = "";
      soft?.rest();
      drawNow();
      strip.removeEventListener("pointermove", go);
      strip.removeEventListener("lostpointercapture", end);
      if (hold) settle(before);
    };
    strip.addEventListener("pointermove", go);
    strip.addEventListener("lostpointercapture", end);
  });
  strip.addEventListener("pointermove", (e) => {
    if (held) return;
    const hold = holdOf(e.target);
    sayTime(hold ? hold.value() : secondsAt(e.clientX), hold);
  });
  $(".film-gaps").addEventListener("click", (e) => {
    const key = e.target.closest(".film-heal");
    if (key) heal([...$(".film-gaps").children].indexOf(key.parentElement));
  });

  // ── What comes in after a while ──

  // The strip's pictures, one after another, from a film of their own.
  (async () => {
    const { video: source, done } = await openFilm(record.blob);
    try {
      for (let i = 0; i < STILLS && !gone; i++) {
        $(".film-stills").append(await pictureAt(source, ((i + 0.5) / STILLS) * source.duration, 200));
      }
    } finally {
      done();
    }
  })().catch(() => {});

  // And its sound, a minute at a time.
  waveOf(record.blob, {
    stopped: () => gone,
    onMore(some, from) {
      if (!levels) {
        levels = new Float32Array(Math.ceil(length * RATE) + RATE);
        el.classList.add("has-sound");
        for (const s of [".film-wave", ".film-sound", ".film-quiet"]) $(s).hidden = false;
        $(".film-quiet").dataset.tip = "Leave out every pause in the talking";
      }
      levels.set(some.subarray(0, Math.max(0, levels.length - from * RATE)), from * RATE);
      drawWave();
    },
  })
    .then(() => (heard = true))
    .catch((err) => console.debug("SwiftSelect: no line of its sound", err));

  const sized = watchSize(() => {
    wide = strip.clientWidth || wide;
    drawWave();
    drawGaps();
  }, strip);

  const left = unsaved.get(record.id);
  if (left) {
    ({ cuts, past, coming } = left);
    parts = partsOf(cuts);
    say("Your cuts are still here");
  }
  drawTicks();
  draw();
  drawKeys();
  jellyIn($(".film-big"), { from: "0.7 0.7", duration: 520 });
  $(".film-play").focus({ focusVisible: false });

  showing = {
    el,
    video,
    key(e) {
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (e.altKey || !["z", "y"].includes(key)) return false;
        travel(key === "z" && !e.shiftKey);
        e.preventDefault();
        return true;
      }
      if (e.altKey) return false;
      const focus = document.activeElement;
      const hold = focus && el.contains(focus) ? holdOf(focus) : null;
      const gap = focus?.closest?.(".film-gap");
      const by = (key === "arrowright") - (key === "arrowleft");
      if (saving && (hold || gap || "xiom".includes(key))) return false;
      if (hold && by) {
        settle(cuts, hold.put(hold.value() + by * (e.shiftKey ? 1 : 0.1)));
        if (focus.isConnected && holdOf(focus)) goTo(hold.value());
      } else if (by) step(by * (e.shiftKey ? 1 : 5));
      else if (gap && ["delete", "backspace"].includes(key)) heal([...gap.parentElement.children].indexOf(gap));
      else if (key === " " && !focus?.closest?.("button:not(.film-play, .film-end, .film-edge, .film-big)")) toggle();
      else if (key === "x") cutOut();
      else if (key === "m") flipSound();
      else if (key === "i" || key === "o") settle(cuts, moved(key === "i" ? "from" : "to", wanted));
      else if (key === "," || key === ".") step((key === "." ? 1 : -1) / 30);
      else return false;
      e.preventDefault();
      return true;
    },
    stop() {
      gone = true;
      cancelAnimationFrame(frame);
      sized.disconnect();
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      el.remove();
    },
  };
}
