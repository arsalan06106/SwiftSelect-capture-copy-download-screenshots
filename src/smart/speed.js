/**
 * The speed of videos and sound, by a key or by the badge on the video. It
 * works on any player: it sets the speed of the video itself, and holds it
 * when the player's own code would set it back.
 *
 *   mountSpeed()  → { update(settings), set(what), now(), stop() }
 */
import { bead, icon, pointAt } from "../icons/index.js";
import { runOver, softBody, softKeys, wobble } from "../jelly.js";
import { dots } from "../labels.js";
import { ownTips } from "../ownTips.js";
import { setSettings } from "../settings.js";
import { alphaOf } from "../tone.js";
import { isGone, painted, sendMessage } from "../shared.js";
import { keepOnTop, letGo, raise } from "../top.js";
import { isBarred, isMeta } from "../video/rules.js";
import { YOUTUBE } from "../video/youtube.js";
import { saverFor } from "./saveVideo.js";
import LOOK from "./smart.css";
import { chordName, chordOf } from "./chord.js";
import { CONTROLS, edgeOf, freeCorner, isTaken } from "./corner.js";
import { ruleFor, SPEED_LEAST, SPEED_MOST } from "./settings.js";

const isBusy = (v) => v.dataset.swiftBusy !== undefined; // its page runs through it to save it
const HOLDS = 6; // how often a player that sets it back is answered, in 3 s
const CHOSE = 1500; // a rate set this soon after a hand on the page can be a choice
const SCRUBBED = 1200; // this close to a seek, a new rate is the player's doing, not a choice
const RESTS = 4000; // open and left alone this long, it is only its number again, under the pointer too
const LASTS = 2500; // its keys gone, its sign stays by the number this long
const FAINT = 6000; // and then, left alone this long, it is hardly there: as it is at first, too
const PRESSES = [1.5, 1.75, 2]; // what a click on it goes through, then normal again; two quick ones are normal at once
const ARROWS = 90; // the player's own arrow keys come first: this long it is seen whether they do something
const MEANT = 110; // a pointer that only passes over it opens nothing
/** The keys are those that lie on a picture in the Gallery: beads in a tray. */
const key = (does, sign, hue, label = "") => `<button type="button" class="ss-tray-key" data-does="${does}"${label && ` aria-label="${label}" data-tip="${label}"`}>${bead(sign, "", hue)}</button>`;
/** Its sign, whose hand stands where the speed is, and the number; open, first what sets the speed, then what saves it, once it can be saved, then the rest. */
const BADGE = `<b role="button" tabindex="0" aria-label="Next speed; twice, normal speed" data-tip="Click: 1.5, 1.75, 2. Twice: normal">${bead("speed")}<output></output><em role="status"></em></b><span><i>${[
  key("slower", "minus", "violet", "Slower"),
  key("faster", "plus", "green", "Faster"),
  ...(isBarred(location.href) && !(YOUTUBE && window === top) ? [key("save", "download", "slate", "YouTube does not allow saving its videos")] : [
    key("save", "download", "iris", "Save this video").replace("<button", "<button hidden"),
    `<button type="button" class="speed-size" data-does="ways" aria-haspopup="menu" aria-expanded="false" aria-label="Choose another quality" data-tip="Choose another quality" hidden><var></var>${icon("chevron")}</button>`,
    key("sound", "music", "teal", "Save only its sound").replace("<button", "<button hidden"),
    `<span class="speed-waits" data-tip="Looking for what can be saved" hidden>${dots()}</span>`,
  ]),
  isBarred(location.href) && !(YOUTUBE && window === top) ? "" : key("moment", "cut", "orange", "Clip a moment of it"),
  key("picture", "camera", "amber", "Save this frame as JPG"),
  key("badge", "close", "slate", "Hide the badge"),
].join("")}</i></span><u><i></i></u><div class="speed-ways" role="menu" aria-label="Quality" hidden></div><small role="status"></small>`;
/** Its size, in shares of the letters, as in smart.css: --sign and --in. */
const KEY = 2.5;
const SPACE = 0.22;
/** When a player starts, or goes on, it often sets its rate anew: never a choice. */
const LANDS = ["seeked", "loadstart", "loadedmetadata", "canplay", "playing"];
const EARLY = 15000; // a key pressed before there is a video waits for it this long
const LINGER = 260; // the pointer may slip off for a moment
const LEAVES = 2600; // in full screen it goes when the pointer has been still for this long, as the player's own keys do
const HELD = 380; // − and + held down go on by themselves…
const AGAIN = 110; // …this often
/** A player that stops its film by this (WhatsApp's status does): not a speed, and nobody's choice. */
const stands = (v) => v.playbackRate < SPEED_LEAST;
const round = (v) => Math.min(SPEED_MOST, Math.max(SPEED_LEAST, Math.round(v * 100) / 100));
const typing = (e) => {
  const el = e.composedPath()[0];
  return el?.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(el?.tagName) && !/^(?:range|checkbox|radio|button)$/.test(el.type) || el?.getAttribute?.("role") === "textbox";
};

const parentOf = (el) => el.parentElement || el.getRootNode()?.host || null;
const area = (r) => (r.right - r.left) * (r.bottom - r.top);
const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const SEEN = { opacityProperty: true, visibilityProperty: true };
/**
 * Is the film seen: itself, or as its player draws it? TikTok leaves the film
 * clear and paints each frame on a canvas of the same size over it.
 */
function isSeen(v, r) {
  if (v.checkVisibility(SEEN)) return true;
  for (let i = 0, around = parentOf(v); i < 4 && around; i++, around = parentOf(around)) {
    for (const canvas of around.querySelectorAll("canvas")) {
      if (shared(r, canvas.getBoundingClientRect()) > 0.5 * area(r) && canvas.checkVisibility(SEEN)) return true;
    }
  }
  return false;
}

/** What shows of a film in the window and in the boxes that cut it off, or null. */
function partSeen(v, one, r) {
  if (!isSeen(v, r)) return null;
  const now = performance.now();
  if (!one.boxes || now - one.boxed > 1400) {
    one.boxed = now;
    one.boxes = [];
    for (let el = parentOf(v); el && el !== document.body && el !== document.documentElement; el = parentOf(el)) {
      const style = getComputedStyle(el);
      if (/hidden|clip|auto|scroll/.test(style.overflow)) one.boxes.push(el);
      if (style.position === "fixed") break;
    }
  }
  const part = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
  for (const el of one.boxes) {
    const box = el.getBoundingClientRect();
    part.left = Math.max(part.left, box.left);
    part.top = Math.max(part.top, box.top);
    part.right = Math.min(part.right, box.right);
    part.bottom = Math.min(part.bottom, box.bottom);
  }
  return part.right - part.left >= 110 && part.bottom - part.top >= 60 ? part : null;
}
const DIALOG = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]';
/**
 * A layer over the whole window that the film is seen through: a hint, a dim,
 * or an empty one a site keeps there (TikTok has each). Not that of a dialog.
 */
function isVeil(el, stack) {
  const r = el.getBoundingClientRect();
  if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9 || el.closest(DIALOG) || el.querySelector(DIALOG)) return false;
  return stack.every((one) => !el.contains(one) || (!one.matches("img, canvas, video, iframe") && alphaOf(getComputedStyle(one).backgroundColor) < 0.9));
}
/** Is the film under something that stays in the window there: a site's head, a dialog? */
function isUnder(v, spot) {
  const stack = document.elementsFromPoint((spot.left + spot.right) / 2, (spot.top + spot.bottom) / 2).filter((el) => !el.dataset?.qsRole);
  const around = new Set();
  for (let el = v; el; el = parentOf(el)) around.add(el);
  const veils = [];
  for (const top of stack) {
    if (around.has(top)) return false;
    if (veils.some((veil) => veil.contains(top))) continue;
    let stays = top;
    while (stays && !around.has(stays) && !/fixed|sticky/.test(getComputedStyle(stays).position)) stays = parentOf(stays);
    if (!stays || around.has(stays)) return false; // it goes along with the film
    if (stays.matches(CONTROLS)) return false;
    if (!isVeil(stays, stack)) return true;
    veils.push(stays); // what is under it counts
  }
  return false;
}

export function mountSpeed() {
  let settings = null;
  let rule = null;
  let on = false;
  let shown = true;
  const media = new Map(); // element → { speed, before, mark, holds, badge, at }
  let host = null;
  let last = null; // the one used last
  let here = 0; // the speed chosen last on this page
  let timer = 0;
  let acted = 0; // when a hand was last on the page itself
  let early = []; // what was pressed before there was a video
  let skipped = null; // { at, speed } of the last skip: a player may go on with a new video

  const touched = (e) => {
    if (!e.isTrusted || e.composedPath().includes(host)) return;
    acted = performance.now();
    glance(true);
    if (e.type === "pointerdown") for (const { badge } of media.values()) badge?.shut?.();
  };

  /** A moving picture used as decoration: a loop without a sound or keys. On Facebook and Instagram that is a reel, on TikTok every short film. */
  const isFeed = isMeta(location.href) || /(?:^|\.)(?:tiktok|douyin|snapchat)\.com$/.test(location.hostname);
  const isOrnament = (v) => !isFeed && v.loop && v.muted && !v.controls && v.tagName === "VIDEO" && v.duration < 20; // not known yet, it is a film
  const mine = (v) => v.isConnected && (v.tagName === "VIDEO" ? !isOrnament(v) : settings.speedAudio);

  function meet(v) {
    if (media.has(v) || !(v instanceof HTMLMediaElement)) return;
    const speed = rule?.speed || (lastOne() !== 1 ? lastOne() : 0) || (skipped && performance.now() - skipped.at < 3000 ? skipped.speed : 0);
    const one = { speed: speed || round(stands(v) ? 1 : v.playbackRate), before: 0, mark: null, holds: [], badge: null, at: null };
    media.set(v, one);
    v.addEventListener("ratechange", changed);
    v.addEventListener("play", played);
    v.addEventListener("seeking", sought);
    for (const type of LANDS) v.addEventListener(type, landed);
    if (speed) put(v, speed, { quiet: true });
    // Asked for while there was nothing here yet
    const waiting = early.filter(({ at }) => performance.now() - at < EARLY);
    early = [];
    for (const { does } of waiting) act(v, does);
  }
  const played = (e) => {
    if (isBusy(e.target)) return;
    last = e.target;
    const one = media.get(last);
    if (!one) return place();
    // A press of play in which the player sets its own rate is no choice either.
    if (one.took && performance.now() - one.took.at < 400) takeBack(last, one);
    // The speed chosen last goes with whatever plays next, one that was there
    // already, waiting its turn, as well.
    const want = rule?.speed ? 0 : lastOne();
    if (stands(last)) one.stood = true; // its speed comes when the player lets it run
    else if (want && want !== one.speed && (want !== 1 || one.asked)) put(last, want, { quiet: true });
    else if (last.playbackRate !== one.speed && one.asked) last.playbackRate = one.speed;
    place();
  };
  /** Gone through by its slider: a rate the player set just before is taken back. */
  function sought(e) {
    const v = e.target;
    const one = media.get(v);
    if (!one) return;
    one.sought = performance.now();
    if (one.asked && one.speed !== 1) skipped = { at: one.sought, speed: one.speed };
    if (one.took && one.sought - one.took.at <= SCRUBBED) takeBack(v, one);
  }
  /**
   * There, or on its way. After a skip to what is not loaded yet it takes
   * seconds, and so does the start: only then do many players set their rate.
   * The time to answer them starts here, and what was chosen while it loaded
   * is what it plays at.
   */
  function landed(e) {
    const v = e.target;
    const one = media.get(v);
    if (!one) return;
    one.sought = performance.now();
    hold(v, one);
  }
  function hold(v, one) {
    if (!one.asked || isBusy(v) || stands(v)) return;
    if (v.defaultPlaybackRate !== one.speed) v.defaultPlaybackRate = one.speed; // what a new file starts at
    if (Math.abs(v.playbackRate - one.speed) > 0.005) v.playbackRate = one.speed;
  }
  function takeBack(v, one) {
    one.speed = one.took.was;
    one.took = null;
    v.playbackRate = one.speed;
    remember(one.speed);
    tell(v);
  }
  function changed(e) {
    const v = e.target;
    const one = media.get(v);
    if (!on || !one || isBusy(v)) return;
    if (stands(v)) return void (one.stood = true);
    if (one.stood) {
      // Let go again: it runs as it did before, whatever hand did that.
      one.stood = false;
      const want = rule?.speed || lastOne();
      if (one.asked || (want && want !== 1)) return put(v, one.asked ? one.speed : want, { quiet: true });
      one.speed = round(v.playbackRate);
      return tell(v);
    }
    if (Math.abs(v.playbackRate - one.speed) < 0.005) return;
    const now = performance.now();
    one.holds = one.holds.filter((t) => now - t < 3000);
    // Set by the player's own menu it is what the person wants; set back right
    // after a load or a press of ours, it is not.
    // Scrubbing is a hand on the page, too: many players put their own rate
    // back then, again and again while the slider is held.
    const scrubbing = one.asked && (v.seeking || v.readyState < 3 || now - (one.sought ?? -SCRUBBED) < SCRUBBED);
    // A choice is made by a hand on the page, after the last skip and after
    // the last press of ours: the press that skipped is not one.
    const chose = now - acted < CHOSE && acted > Math.max(one.since || 0, one.sought || 0);
    const itsOwn = !scrubbing && (!one.asked || (chose && v.readyState > 2));
    if (itsOwn) {
      one.took = one.asked ? { at: now, was: one.speed } : null;
      one.speed = round(v.playbackRate);
      // Chosen in the player's own menu, it is remembered like any other.
      if (chose) {
        one.asked ||= one.speed !== 1;
        remember(one.speed);
      }
    } else {
      // One that sets it back at every turn is not fought without end, and
      // not given in to either: a little later it is told again.
      clearTimeout(one.again);
      if (one.holds.length < HOLDS) {
        one.holds.push(now);
        v.playbackRate = one.speed;
      } else one.again = setTimeout(() => on && media.has(v) && hold(v, one), 900);
    }
    tell(v);
  }
  /**
   * What the next video starts at. Slower than normal is for the page it was
   * chosen on: nobody wants the next site slow.
   */
  const lastOne = () => (settings.speedRemember ? here || Math.max(1, settings.speedLast) : 0);
  /** Kept here at once, too: the page is not told of its own saving. */
  function remember(speed) {
    if (!settings.speedRemember) return;
    here = speed;
    setSettings({ speedLast: Math.max(1, speed) });
  }
  function put(v, speed, { quiet = false } = {}) {
    const one = media.get(v);
    one.speed = round(speed);
    one.asked = one.speed !== 1 || one.asked;
    one.since = performance.now();
    one.took = null;
    v.preservesPitch = true;
    v.defaultPlaybackRate = one.speed;
    if (stands(v)) one.stood = true; // it would start a film that its player has stopped
    else v.playbackRate = one.speed;
    if (!quiet) remember(one.speed);
    tell(v, !quiet);
  }

  function skip(v, seconds) {
    if (/(^|\.)netflix\.com$/.test(location.hostname)) return document.dispatchEvent(new CustomEvent("ss-speed-seek", { detail: seconds }));
    v.currentTime = Math.min(Number.isFinite(v.duration) ? v.duration : Infinity, Math.max(0, v.currentTime + seconds));
    tell(v, true);
  }
  /**
   * The frame on screen, as a JPG in Downloads. It is read from the video
   * itself, at its full size. One a page may not read (another site's file) is
   * photographed off the screen instead, which only the page itself can do.
   */
  async function picture(v) {
    if (!v.videoWidth) return;
    const day = new Date();
    const two = (n) => String(n).padStart(2, "0");
    const name = `Video frame ${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())} ${two(day.getHours())}.${two(day.getMinutes())}.${two(day.getSeconds())}`;
    let said = null;
    try {
      const canvas = Object.assign(document.createElement("canvas"), { width: v.videoWidth, height: v.videoHeight });
      canvas.getContext("2d").drawImage(v, 0, 0);
      said = await sendMessage({ type: "smart-save", url: canvas.toDataURL("image/jpeg", 0.92), name, kind: "frame" });
    } catch {
      if (window === top) {
        const r = v.getBoundingClientRect();
        host.style.visibility = "hidden";
        await painted();
        said = await sendMessage({ type: "smart-frame", name, box: [r.x, r.y, r.width, r.height], across: innerWidth });
        host.style.visibility = "";
      }
    }
    const key = media.get(v)?.badge?.querySelector('[data-does="picture"]');
    if (!said?.success || !key) return;
    key.innerHTML = bead("check");
    setTimeout(() => (key.innerHTML = bead("camera", "", "amber")), 1200);
  }
  /**
   * ← and → go back and on in the film somebody watches, where the player does
   * not do so itself: it is let go first, and only if the film stays where it
   * is, and nothing else on the page took the key, is it ours.
   */
  let hand = [-1, -1]; // where the pointer is
  const moved = (e) => {
    const far = Math.hypot(e.clientX - hand[0], e.clientY - hand[1]);
    hand = [e.clientX, e.clientY];
    glance();
    if (document.fullscreenElement && far > 2) stir();
  };
  /**
   * In full screen there is nothing but the film: once the pointer lies still
   * the badge goes, and comes with its next move or a new speed.
   */
  let stills = 0;
  function stir() {
    clearTimeout(stills);
    for (const { badge } of media.values()) badge?.classList.remove("is-off");
    if (!document.fullscreenElement) return;
    stills = setTimeout(() => {
      if (!document.fullscreenElement) return;
      for (const { badge } of media.values()) {
        if (badge && !badge.matches(".is-open, .is-told, .is-going, :active")) badge.classList.add("is-off");
      }
      if ([...media.values()].some(({ badge }) => badge?.matches(".is-open, .is-told, .is-going"))) stir();
    }, LEAVES);
  }
  /**
   * A menu of the page comes with a hand on it: right after one it is looked
   * at what lies under the badge, and again while the menu is still opening.
   */
  let glanced = 0;
  let glances = [];
  function glance(pressed = false) {
    if (!on || !media.size) return;
    const now = performance.now();
    if (pressed) {
      glances.forEach(clearTimeout);
      glances = [40, 140, 320, 600].map((ms) => setTimeout(step, ms));
    } else if (now - glanced > 110) {
      glanced = now;
      requestAnimationFrame(step);
    }
  }
  function step() {
    for (const [v, one] of media) {
      const { badge, box, corner } = one;
      if (!badge || badge.hidden || !box || !corner || one.at || badge.matches(".is-open, .is-going, :active")) continue;
      const at = { left: box[0], top: box[1], right: box[0] + box[2], bottom: box[1] + box[3] };
      const film = v.getBoundingClientRect();
      const taken = isTaken(v, film, at);
      if (taken === !!one.taken) continue;
      one.taken = taken; // said once: where no corner is free it stays
      if (taken) {
        one.lookedAt = 0;
        place();
      }
    }
  }
  const under = (v) => {
    const r = v.getBoundingClientRect();
    return hand[0] >= r.left && hand[0] <= r.right && hand[1] >= r.top && hand[1] <= r.bottom;
  };
  function watched() {
    const all = [...media.keys()].filter((v) => v.tagName === "VIDEO" && mine(v) && v.readyState > 0 && (document.fullscreenElement?.contains(v) || !media.get(v).badge?.hidden && media.get(v).box));
    return all.find((v) => !v.paused && (!v.muted || under(v))) || all.find((v) => under(v) && (v === last || v.currentTime > 0));
  }
  const OWN = 'input, select, audio, [role="slider"], [role="tab"], [role="menuitem"], [role="option"], [role="radio"], [role="gridcell"], [role="treeitem"], [role="spinbutton"]';
  function arrowed(e) {
    if (!on || !settings.speedArrows || !/^Arrow(?:Left|Right)$/.test(e.key) || !e.isTrusted || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || typing(e)) return;
    if (Object.values(settings.speedKeys).includes(e.key.toLowerCase()) || e.composedPath()[0]?.closest?.(OWN)) return;
    const v = watched();
    const one = media.get(v);
    if (!one || one.owns) return;
    const [was, at, src, where] = [v.currentTime, performance.now(), v.currentSrc, location.href];
    setTimeout(() => {
      if (!on || !v.isConnected || v.currentSrc !== src || location.href !== where) return;
      const should = was + (v.paused ? 0 : ((performance.now() - at) / 1000) * v.playbackRate);
      if (Math.abs(v.currentTime - should) > 0.8) one.owns = true;
      else if (!e.defaultPrevented) skip(v, (e.key === "ArrowLeft" ? -1 : 1) * settings.speedSkip);
    }, ARROWS);
  }
  function act(v, does) {
    const one = media.get(v);
    last = v;
    const to = (speed) => {
      const same = Math.abs(one.speed - speed) < 0.005;
      const next = same ? one.before || 1 : speed;
      one.before = one.speed;
      put(v, next);
    };
    if (does === "slower") put(v, one.speed - settings.speedStep);
    else if (does === "faster") put(v, one.speed + settings.speedStep);
    else if (does === "reset") to(1);
    else if (does === "normal") put(v, 1);
    else if (does === "next") put(v, PRESSES.find((p) => p > one.speed + 0.005) || 1);
    else if (does === "prefer") to(settings.speedPreferred);
    else if (does === "rewind") skip(v, -settings.speedSkip);
    else if (does === "forward") skip(v, settings.speedSkip);
    else if (does === "picture") picture(v);
    else if (does === "moment") clip(v);
    else if (does === "save" && !one.saver) refuse(one.badge);
    else if (does === "save" || does === "sound") one.saver.press(does);
    else if (does === "ways") one.saver.choose();
    else if (does === "mark") one.mark = v.currentTime;
    else if (does === "jump") one.mark !== null && (v.currentTime = one.mark);
  }
  /** A part of it: src/moment/page.js comes into this frame, and takes the one that is marked. */
  function clip(v) {
    if (!v) return;
    v.ssMoment = true;
    media.get(v)?.badge?.shut?.();
    sendMessage({ type: "video-moment" }).catch(() => {});
  }
  /** Why it saves nothing here. Pressed once more, the side panel says which version does. */
  function refuse(badge) {
    const says = badge.querySelector("small");
    if (says.textContent) return void sendMessage({ type: "open-side-panel", view: "media:video" });
    says.textContent = "YouTube does not allow it. Press again for a way";
    badge.dataset.mood = "sorry";
    badge.style.setProperty("--part", 1);
    badge.classList.add("is-saving");
    clearTimeout(badge.refused);
    badge.refused = setTimeout(() => {
      badge.classList.remove("is-saving");
      says.textContent = "";
    }, 4200);
  }
  /** Its key is for all of them at once: once for each, two would undo each other. */
  const flip = () => show(!shown || [...media.values()].some((one) => one.badge?.matches(".is-going")));
  function show(now) {
    shown = now;
    for (const { badge } of media.values()) {
      if (!badge) continue;
      clearTimeout(badge.goes);
      badge.classList.remove("is-going");
    }
    place();
  }
  /** Hidden by its own key, it first says how it comes back; pressed meanwhile, it stays. */
  function goAway(badge) {
    const key = settings.speedKeys.badge;
    badge.querySelector("em").textContent = key ? `Hidden. ${chordName(key)} shows it` : "Hidden. The side panel shows it";
    badge.shut();
    badge.classList.add("is-going");
    badge.goes = setTimeout(show, 2600, false);
  }

  /** Those a key is for: what plays, or else what is in view, or was used last. */
  function chosen() {
    const all = [...media.keys()].filter(mine);
    const playing = all.filter((v) => !v.paused);
    if (playing.length) return playing;
    if (last && all.includes(last)) return [last];
    const seen = all.filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 80 && r.bottom > 0 && r.top < innerHeight;
    });
    return seen.slice(0, 1).concat(seen.length ? [] : all.slice(0, 1));
  }
  function keyed(e) {
    if (!on || typing(e) || e.isComposing) return;
    const chord = chordOf(e);
    const does = Object.keys(settings.speedKeys).find((id) => settings.speedKeys[id] === chord);
    if (!does) return;
    look();
    const all = chosen();
    if (!all.length) {
      if (/^(?:slower|faster|reset|prefer)$/.test(does)) early = [...early.slice(-40), { does, at: performance.now() }];
      return;
    }
    if (does === "badge") flip();
    else if (does === "moment") clip(all.find((v) => v.tagName === "VIDEO" && !v.muted) || all.find((v) => v.tagName === "VIDEO"));
    else for (const v of all) act(v, does);
    if (settings.speedAlone || e.type === "wheel") {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  // ── The badge ──
  function tell(v, loud = false) {
    const badge = media.get(v)?.badge;
    if (!badge) return;
    const out = badge.querySelector("output");
    const { speed } = media.get(v);
    const says = speed.toFixed(Math.abs(speed * 10 - Math.round(speed * 10)) < 0.01 ? 1 : 2);
    const other = badge.isConnected && out.textContent && out.textContent !== says;
    const faster = speed > Number(out.textContent);
    out.textContent = says;
    pointAt(badge, speed);
    badge.classList.toggle("is-other", Math.abs(speed - 1) > 0.005);
    if (other) wobble(out, { x: faster ? -0.05 : 0.06 });
    if (!loud) return;
    badge.wake?.();
    stir();
    badge.classList.add("is-told");
    clearTimeout(badge.told);
    badge.told = setTimeout(() => badge.classList.remove("is-told"), 1100);
  }
  function badgeFor(v) {
    const one = media.get(v);
    if (one.badge) return one.badge;
    if (!host) {
      host = document.createElement("div");
      host.dataset.qsRole = "qs-speed";
      Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
      host.attachShadow({ mode: "open" }).innerHTML = `<style>${LOOK}</style>`;
      softKeys(host.shadowRoot);
      ownTips(host.shadowRoot, { dark: true });
    }
    const badge = document.createElement("div");
    badge.className = "speed is-asleep is-faint"; // only its number, and hardly that, until it is touched itself
    badge.innerHTML = BADGE;
    if (badge.querySelector('[data-does="sound"]')) one.saver = saverFor(v, badge);
    const body = softBody(badge); // carried, it is drawn out along its way
    // Its sign and keys come for a pointer or the keyboard on it, and for
    // nothing else: neither a new speed nor the player's own keys bring them.
    let leaving = 0;
    let coming = 0;
    let dozes = 0;
    let lay = [0, 0]; // where the pointer was when it last moved
    const stays = () => {
      clearTimeout(dozes);
      dozes = setTimeout(() => (byKeys() || badge.matches(":active") ? stays() : openUp(false)), RESTS);
    };
    const openUp = (open) => {
      clearTimeout(leaving);
      clearTimeout(coming);
      clearTimeout(dozes);
      if (open) stays();
      else {
        const signed = badge.matches(".is-open") || !badge.matches(".is-asleep");
        dozes = setTimeout(() => badge.classList.add("is-asleep"), signed ? LASTS : 0);
      }
      badge.wake();
      if (open) one.saver?.look(true);
      badge.classList.toggle("is-open", open);
      if (!open) one.saver?.choose(-1);
      if (open) badge.classList.remove("is-asleep");
      badge.classList.remove("is-moused");
    };
    const comeUp = (e) => {
      lay = [e.clientX, e.clientY];
      clearTimeout(coming);
      coming = setTimeout(() => {
        if (badge.onpointermove || badge.matches(".is-going, :not(:hover)")) return;
        openUp(true);
        badge.classList.add("is-moused");
      }, MEANT);
    };
    // Seen when it is new, used or says something; then it steps back.
    let fades = 0;
    badge.wake = () => {
      clearTimeout(fades);
      badge.classList.remove("is-faint");
      fades = setTimeout(() => badge.classList.toggle("is-faint", !badge.matches(".is-open")), FAINT);
    };
    const byKeys = () => !!badge.querySelector(":focus-visible");
    badge.shut = () => badge.matches(".is-open") && openUp(false); // shut, it takes no notice of a press elsewhere
    badge.addEventListener("pointerenter", (e) => {
      if (badge.matches(".is-going")) return;
      if (e.pointerType === "touch" || badge.onpointermove) return;
      if (!badge.matches(".is-open")) return comeUp(e);
      clearTimeout(leaving); // back in time
      stays();
    });
    // Moved on it again, it opens again, or stays.
    badge.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || badge.onpointermove || badge.matches(".is-going")) return;
      if (Math.hypot(e.clientX - lay[0], e.clientY - lay[1]) < 3) return;
      if (!badge.matches(".is-open")) return comeUp(e);
      lay = [e.clientX, e.clientY];
      stays();
    });
    badge.addEventListener("pointerleave", (e) => {
      stopHold();
      if (e.pointerType === "touch") return;
      clearTimeout(coming);
      clearTimeout(leaving);
      leaving = setTimeout(() => byKeys() || openUp(false), LINGER);
    });
    badge.addEventListener("focusin", () => byKeys() && openUp(true));
    badge.addEventListener("focusout", (e) => !badge.contains(e.relatedTarget) && !badge.matches(":hover") && openUp(false));
    // A click takes no focus: the page's own keys go on working on the film.
    badge.addEventListener("mousedown", (e) => e.preventDefault());
    badge.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        badge.getRootNode().activeElement?.blur();
        openUp(false);
      } else if (/^(?:Enter| )$/.test(e.key) && e.target.matches("b")) act(v, "next");
      else if (!/^(?:Enter| )$/.test(e.key)) return;
      if (e.key !== "Tab" && !e.target.matches("button")) e.preventDefault();
      e.stopPropagation(); // or a space would stop the film as well
    });
    // − and + go on for as long as they are held.
    let hold = 0;
    let went = false;
    const stopHold = () => clearTimeout(hold);
    const holdOn = (does) => {
      went = true;
      act(v, does);
      hold = setTimeout(holdOn, AGAIN, does);
    };
    badge.addEventListener("click", (e) => {
      e.stopPropagation();
      if (badge.matches(".is-open")) stays();
      if (badge.moved || went) return void (went = false);
      const does = e.target.closest("button")?.dataset.does;
      if (badge.matches(".is-going")) return show(true);
      if (does === "badge") return goAway(badge);
      if (does === "way") return one.saver.choose(Number(e.target.closest("button").dataset.way));
      if (does) return act(v, does);
      if (!e.target.closest("b")) return;
      // A finger has nothing to hover with: its first tap opens it.
      if (e.pointerType === "touch" && !badge.classList.contains("is-open")) openUp(true);
      else act(v, e.detail > 1 ? "normal" : "next");
    });
    badge.addEventListener("dblclick", (e) => e.stopPropagation());
    badge.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (badge.matches(".is-open")) stays();
      act(v, e.deltaY < 0 ? "faster" : "slower");
    }, { passive: false });
    badge.addEventListener("pointerdown", (e) => {
      badge.moved = went = false;
      stopHold();
      if (e.button) return;
      const key = e.target.closest("button")?.dataset.does;
      if (/^(?:slower|faster)$/.test(key)) hold = setTimeout(holdOn, HELD, key);
      if (key) return;
      const from = [e.clientX, e.clientY];
      const film = v.getBoundingClientRect();
      // Where it lies, not how large it looks: it may still be growing back.
      const at = [one.box[0] - film.left, one.box[1] - film.top];
      badge.onpointermove = (m) => {
        const by = [m.clientX - from[0], m.clientY - from[1]];
        if (!badge.moved && Math.hypot(...by) < 4) return;
        if (!badge.moved) {
          badge.setPointerCapture(e.pointerId);
          openUp(false); // carried, it is a drop; it opens again where it is put
          clearTimeout(dozes);
          badge.classList.remove("is-asleep");
        }
        badge.moved = true;
        one.at = [at[0] + by[0], at[1] + by[1]];
        one.atOf = [film.width, film.height];
        body.move(m.clientX, m.clientY, m.timeStamp);
        place();
      };
      badge.onpointerup = badge.onpointercancel = () => {
        badge.onpointermove = null;
        body.rest();
        if (badge.moved) openUp(badge.matches(":hover"));
      };
    });
    badge.addEventListener("pointerup", stopHold);
    badge.addEventListener("pointercancel", stopHold);
    host.shadowRoot.append(badge);
    one.badge = badge;
    tell(v);
    return badge;
  }
  /**
   * One badge for one spot. Many sites have several players on top of each
   * other, or next to each other in a box that shows one: the one that plays
   * gets it, and no badge ever lies on another.
   */
  function place() {
    if (!on) return;
    // One an older version of this left on a page that stayed open
    for (const old of document.querySelectorAll('[data-qs-role="qs-speed"]')) if (old !== host) old.remove();
    const films = [];
    for (const [v, one] of media) {
      if (!v.isConnected) {
        one.badge?.remove();
        forget(v);
        continue;
      }
      const r = v.tagName === "VIDEO" && shown && mine(v) ? v.getBoundingClientRect() : null;
      const part = r && r.width >= 160 && r.height >= 90 && partSeen(v, one, r);
      if (part) films.push({ v, one, r, part, rank: (one.badge?.matches(".is-open, :active") ? 8 : 0) + (v.paused ? 0 : 4) + (v === last ? 2 : 0) + (v.readyState > 1 ? 1 : 0) + (one.badge && !one.badge.hidden ? 0.5 : 0) });
      else if (one.badge) one.badge.hidden = true;
    }
    const kept = [];
    for (const film of films.sort((a, b) => b.rank - a.rank)) {
      const { v, one, r, part } = film;
      const same = kept.some((k) => shared(k.part, part) > 0.5 * Math.min(area(k.part), area(part)));
      if (same) {
        if (one.badge) one.badge.hidden = true;
        continue;
      }
      const badge = badgeFor(v);
      // The page went from under the pointer, which tells nobody.
      if (badge.matches(".is-open.is-moused:not(:hover)")) badge.shut();
      badge.hidden = false;
      film.lies = settle(v, one, badge, r, part);
      if (kept.some((k) => shared(k.lies, film.lies) > 0) || isUnder(v, film.lies)) badge.hidden = true;
      else {
        kept.push(film);
        if (!v.paused || under(v)) one.saver?.look();
      }
    }
    if (kept.length) {
      host.style.setProperty("--size", `${settings.speedSize}px`);
      host.style.setProperty("--rest", (settings.speedOpacity ** 0.3).toFixed(2)); // half there, it could no longer be read on white
      host.style.setProperty("--ink", (settings.speedOpacity ** 0.2).toFixed(2)); // the number stays clearer than its glass
      raise(host);
      keepOnTop(host, () => kept.find((k) => k.one.badge && !k.one.badge.hidden)?.one.badge);
    } else if (host) {
      letGo(host);
      host.remove();
    }
  }
  function settle(v, one, badge, r, part) {
    const height = settings.speedSize * (KEY + 2 * SPACE);
    // Shut: open, it may lie over what a site has there.
    if (!badge.matches(".is-open")) one.wide = badge.firstElementChild.offsetWidth + badge.lastElementChild.offsetWidth || one.wide;
    const width = (one.wide || settings.speedSize * 5) + settings.speedSize * 2 * SPACE;
    // Looked for again now and then: a player often puts its keys there late.
    // Not under the pointer, where it is being used.
    const now = performance.now();
    const full = !!document.fullscreenElement;
    const edge = edgeOf(r.width, full);
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    const came = one.corner;
    if (!one.at && !badge.matches(".is-open") && (!one.corner || size !== one.size || now - one.lookedAt > 1400)) {
      one.lookedAt = now;
      const next = freeCorner(v, r, { width, height }, badge, { edge, now: size === one.size ? one.corner : null });
      one.size = size;
      one.corner = next;
    }
    // Put somewhere by hand, it keeps that place when the film changes its size.
    if (one.at && (one.atOf[0] !== r.width || one.atOf[1] !== r.height)) {
      const share = (at, was, is, own) => (Math.max(0, Math.min(1, at / Math.max(1, was - own))) * Math.max(0, is - own));
      one.at = [share(one.at[0], one.atOf[0], r.width, width), share(one.at[1], one.atOf[1], r.height, height)];
      one.atOf = [r.width, r.height];
    }
    // It opens to where the film has more room.
    const [right, down] = one.at ? [one.at[0] + width / 2 > r.width / 2, one.at[1]] : one.corner;
    badge.classList.toggle("is-right", right);
    // Never at the very edge: of the film, of the half of it that shows, or of the screen.
    const least = full ? edge : 4;
    const within = (at, from, to, own) => Math.max(from + least, Math.min(to - own - least, at));
    const y = within(r.top + Math.min(r.height - height, Math.max(0, down)), part.top, part.bottom, height);
    const x = within(one.at ? r.left + one.at[0] : right ? r.right - edge - width : r.left + edge, part.left, part.right, width);
    // What `right` is counted from is not the window where that has a scroll bar.
    const wide = ruler().getBoundingClientRect().right;
    const [wasX, wasY] = one.box || [x, y];
    Object.assign(badge.style, { top: `${y}px`, left: right ? "auto" : `${x}px`, right: right ? `${wide - x - width}px` : "auto" });
    // Out of the way of something it runs there; with the page and the film it goes along at once.
    if (came && one.corner !== came && !one.at && size === one.size && !badge.hidden) runOver(badge, wasX - x, wasY - y);
    one.box = [x, y, width, height];
    return { left: x, top: y, right: x + width, bottom: y + height };
  }
  /** A line as wide as what the badges are placed in. */
  const ruler = () => host.shadowRoot.querySelector(".speed-ruler") || host.shadowRoot.appendChild(Object.assign(document.createElement("i"), { className: "speed-ruler" }));
  function forget(v) {
    v.removeEventListener("ratechange", changed);
    v.removeEventListener("seeking", sought);
    for (const type of LANDS) v.removeEventListener(type, landed);
    v.removeEventListener("play", played);
    media.delete(v);
  }

  // ── Finding them ──
  const seenRoots = new Set();
  let ticks = 1;
  function look(root = document) {
    for (const v of root.querySelectorAll("video, audio")) meet(v);
    for (const el of root.querySelectorAll("*")) {
      if (!el.tagName.includes("-") && !el.shadowRoot) continue;
      let inside = el.shadowRoot;
      try {
        inside ||= chrome.dom?.openOrClosedShadowRoot(el);
      } catch {}
      if (inside) {
        seenRoots.add(inside);
        look(inside);
      }
    }
  }
  // "play" does not bubble, but it is captured; out of a shadow root it does
  // not come at all, so the timer looks in there.
  const began = (e) => {
    const v = e.composedPath()[0];
    if (v instanceof HTMLMediaElement) meet(v);
    last = media.has(v) ? v : last;
    place();
  };

  function stop({ handed = false } = {}) {
    if (!on) return;
    on = false;
    clearInterval(timer);
    for (const type of ["play", "loadedmetadata"]) removeEventListener(type, began, true);
    for (const type of ["keydown", "wheel"]) removeEventListener(type, keyed, true);
    removeEventListener("keydown", arrowed, true);
    removeEventListener("pointermove", moved, true);
    for (const type of ["pointerdown", "pointerup", "keydown"]) removeEventListener(type, touched, true);
    for (const type of ["scroll", "resize", "fullscreenchange"]) removeEventListener(type, place, true);
    removeEventListener("fullscreenchange", stir, true);
    clearTimeout(stills);
    glances.forEach(clearTimeout);
    for (const [v, one] of [...media]) {
      forget(v);
      if (one.asked && !handed) v.playbackRate = v.defaultPlaybackRate = 1;
    }
    host?.remove();
    host = null;
  }
  function update(now) {
    const turned = on && settings.speedBadge !== now.speedBadge;
    settings = now;
    rule = ruleFor(now.speedRules, location.href);
    if (!now.videoSpeed || rule?.off) return stop();
    if (!on) {
      on = true;
      shown = now.speedBadge;
      for (const type of ["play", "loadedmetadata"]) addEventListener(type, began, true);
      for (const type of ["pointerdown", "pointerup", "keydown"]) addEventListener(type, touched, true); // before ours, which count as ours
      addEventListener("keydown", keyed, true);
      addEventListener("keydown", arrowed, true);
      addEventListener("pointermove", moved, { capture: true, passive: true });
      if (Object.values(now.speedKeys).some((k) => k.includes("wheel"))) addEventListener("wheel", keyed, { capture: true, passive: false });
      for (const type of ["scroll", "resize", "fullscreenchange"]) addEventListener(type, place, { capture: true, passive: true });
      addEventListener("fullscreenchange", stir, true);
      look();
      timer = setInterval(() => {
        if (document.hidden || isGone()) return; // gone: page.js takes it off, the new one brings its own
        if (![...media.keys()].some((v) => v.isConnected)) {
          if (ticks++ % 3 === 0) look(); // every other second, and only while there is none
          else for (const v of document.querySelectorAll("video, audio")) meet(v);
        } else {
          // A feed puts in a film that plays already: nothing says so (TikTok).
          for (const root of [document, ...seenRoots]) if (root === document || root.host.isConnected) for (const v of root.querySelectorAll("video, audio")) meet(v);
        }
        place();
      }, 700);
    }
    if (turned) show(now.speedBadge);
    else place();
  }

  return {
    update,
    stop,
    /** From the side panel or the popup: a number, or what a key does. */
    set(what) {
      if (!on) return false;
      if (what === "show") return show(true), true;
      look();
      const all = chosen();
      for (const v of all) typeof what === "number" ? put(v, what) : act(v, what);
      return all.length > 0;
    },
    now() {
      if (!on) return null;
      look();
      const v = chosen()[0];
      return v ? { speed: media.get(v).speed, playing: !v.paused, hidden: !shown && v.tagName === "VIDEO" } : null;
    },
  };
}
