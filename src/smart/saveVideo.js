/**
 * The two keys on a video that save it, or only its sound. How far it is stands
 * at the end of the badge, where no key moves away under the pointer, and a
 * light runs through its glass as far as the download is: it beats with what
 * arrives, and stands still when nothing does. Pressed again the key stops it,
 * and keeps what there is of a live one. The fetching itself is done elsewhere
 * (src/video/) and goes on when the page is left.
 *
 * The keys are there in their colours once the video has been found and can be
 * saved, with its quality and size beside them, which open the others. While it
 * is looked for the first time, three dots hop in their place. Not found, one
 * grey key stays there, just as wide, that looks again: so the bar grows once,
 * when there is something to offer, and never to and fro under the pointer.
 * A protected one (DRM) has one grey key, as on YouTube, that says why.
 *
 *   saverFor(video, badge) → { press("save" | "sound"), look(asked), choose(at) }
 *     look()   to be called now and then while it plays; `asked`: somebody points at it
 *     choose() opens or shuts the list of qualities, choose(2) takes one, choose(-1) shuts it
 */
import { bead } from "../icons/index.js";
import { FLOW, JELLY, jellyIn, reducedMotion, resize, wobble, EASE } from "../jelly.js";
import { sendMessage } from "../shared.js";
import { roundSize } from "../video/rules.js";

const LOOKS = 700; // how often it is asked how far it is
const REST = { save: ["download", "Save this video", "iris"], sound: ["music", "Save only its sound", "teal"] };
const SHUT = ["download", "Protected (DRM): it cannot be saved", "slate"];
const MISSED = ["download", "Not found yet. Press to look again", "slate"];
const AGAIN = [0, 1500, 4000, 9000, 20000]; // not found: looked for again, ever later
const HOPS = 420; // the dots, seen at all, hop at least once
const POINTED = 2500; // or as soon as somebody points at it, this long after the last time
const FRESH = 240000; // what was found is good for this long: sites sign their addresses for some time only
let queue = Promise.resolve(); // one look at a time on a page
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function saverFor(v, badge) {
  const keys = Object.fromEntries(Object.keys(REST).map((does) => [does, badge.querySelector(`[data-does="${does}"]`)]));
  const line = badge.querySelector("small");
  const light = badge.querySelector("u > i");
  const size = badge.querySelector("var");
  const waits = badge.querySelector(".speed-waits");
  const bar = badge.querySelector("span > i");
  const pick = badge.querySelector('[data-does="ways"]');
  const menu = badge.querySelector(".speed-ways");
  let found = null; // { ways: [{ name, bytes, save, sound }], good, live }: what the keys fetch, and `at` when it was found
  let shut = false; // protected, and no open copy of it
  let chosen = ""; // the quality somebody took, by its name
  let which = ""; // the film the player had then: a feed gives its players one after another
  let tries = 0;
  let next = 0;
  let looked = 0;
  let looks = false;
  let busy = false;
  let id = "";
  let what = "save"; // which of the two it is
  let had = 0; // bytes that were there at the last look
  let late = 0;
  let turns = 0;
  let ends = 0; // the light of one that is done, on its way out
  const glass = light.parentElement;
  /** What it says takes its room, and gives it back, without a jump. */
  function room(from, to, then) {
    if (reducedMotion() || Math.abs(from - to) < 1) return then?.();
    line.animate([{ width: `${from}px`, minWidth: 0, ...(from < to && { opacity: 0 }) }, { width: `${to}px`, minWidth: 0, ...(to < from && { opacity: 0, padding: 0 }) }], { duration: to > from ? 480 : 260, easing: to > from ? JELLY : FLOW }).finished.then(() => then?.(), () => {});
  }
  /** 100 %: the light swells once, and is drawn into the key that says it is saved. */
  function letGo() {
    clearTimeout(ends);
    ends = setTimeout(() => {
      const [at, all] = [keys[what].getBoundingClientRect(), badge.getBoundingClientRect()];
      // Drawn in by its outline, its ends stay round, down to a drop as large as the key.
      const drop = (more) => `inset(0 ${all.right - at.right - more}px 0 ${at.left - all.left - more}px round 99em)`;
      if (!reducedMotion()) {
        glass.style.transformOrigin = `${at.left + at.width / 2 - all.left}px 50%`;
        glass.animate(
          [
            { clipPath: "inset(0 0 0 0 round 99em)", easing: EASE.fall },
            { clipPath: drop(5), scale: "1 1", opacity: 1, offset: 0.72, easing: "ease-in" },
            { clipPath: drop(0), scale: "0.7 0.7", opacity: 0 },
          ],
          { duration: 560, fill: "forwards" },
        );
        wobble(badge, { x: -0.02, y: 0.06, duration: 520 });
        wobble(keys[what], { x: 0.26, y: 0.26, duration: 760, delay: 380 });
      } else glass.animate({ opacity: 0 }, { duration: 1, fill: "forwards" });
    }, 900);
  }
  /** A new one begins: the light is there again. */
  function lightAnew() {
    clearTimeout(ends);
    for (const a of glass.getAnimations()) if (!a.transitionProperty) a.cancel();
  }
  const sign = (does, name, label, hue) => {
    const key = keys[does];
    if (key.dataset.tip === label) return;
    key.innerHTML = bead(name, "", hue);
    key.dataset.tip = label;
    key.setAttribute("aria-label", label);
  };
  /** `mood` is "seeks", "goes", "done" or "sorry"; `part` how far, 0 to 1. */
  const say = (words, mood = "", { part = 1, lasts = 0 } = {}) => {
    clearTimeout(late);
    const quiet = !badge.matches(".is-saving");
    if (line.textContent !== words && words) line.textContent = words;
    badge.classList.toggle("is-saving", !!words);
    if (words && quiet) room(0, line.offsetWidth);
    if (!words) line.textContent = "";
    if (mood && mood !== "done") lightAnew();
    if (mood) {
      badge.dataset.mood = mood;
      badge.style.setProperty("--part", part.toFixed(3));
    }
    badge.wake?.();
    if (lasts) late = setTimeout(() => room(line.offsetWidth, 0, () => {
      if (line.textContent !== words) return; // another one began meanwhile
      say("");
      sign(what, ...(shut ? SHUT : !found && tries && what === "save" ? MISSED : REST[what]));
      late = setTimeout(() => badge.style.setProperty("--part", 0), 600); // it has faded by then
    }), lasts);
  };
  const filmOf = () => `${location.href} ${v.currentSrc} ${Math.round(v.duration || 0)} ${v.videoWidth}`;
  /** The keys come and go, but none moves away from under a pointer. */
  function offer() {
    const missed = !found && !shut && tries > 0;
    const gone = !found && !busy && !id && !shut && !missed;
    const way = wayNow();
    const says = way ? [way.name, roundSize(way.bytes)].filter(Boolean).join(" · ") : "";
    const looking = gone && looks;
    if (!busy && !id && !badge.matches(".is-saving")) sign("save", ...(shut ? SHUT : missed ? MISSED : REST.save));
    const mute = gone || shut || (missed && !busy && !id);
    if (keys.save.hidden === gone && keys.sound.hidden === mute && size.textContent === says && waits.hidden === !looking) return;
    if (badge.querySelector('[data-does="picture"]:hover, [data-does="badge"]:hover')) return;
    const width = badge.matches(".is-open") ? bar.offsetWidth : 0;
    waits.hidden = !looking;
    keys.save.hidden = gone;
    keys.sound.hidden = mute;
    size.textContent = says;
    pick.hidden = !says;
    if (width) resize(bar, { width }, { width: bar.offsetWidth });
    pick.disabled = !(found?.ways.length > 1);
  }
  const wayNow = () => found && (found.ways.find((w) => w.name === chosen) || found.ways[found.good] || found.ways[0]);
  function choose(at = menu.hidden ? null : -1) {
    if (at === null && found) {
      menu.replaceChildren(...found.ways.map((w, i) => {
        const b = document.createElement("button");
        Object.assign(b, { type: "button", innerHTML: "<span></span><var></var>" });
        Object.assign(b.dataset, { does: "way", way: i });
        b.setAttribute("role", "menuitemradio");
        b.setAttribute("aria-checked", String(w === wayNow()));
        b.firstChild.textContent = w.name;
        b.lastChild.textContent = roundSize(w.bytes);
        return b;
      }));
      menu.hidden = false;
      // Under the badge, or over it where the window ends.
      const up = badge.getBoundingClientRect().bottom + menu.offsetHeight + 12 > innerHeight;
      menu.classList.toggle("is-up", up);
      menu.style.transformOrigin = up ? "50% 100%" : "50% 0";
      jellyIn(menu, { shift: up ? "0 10px" : "0 -10px" });
    } else {
      if (at >= 0 && found?.ways[at]) chosen = found.ways[at].name;
      menu.hidden = true;
      offer();
    }
    pick.setAttribute("aria-expanded", String(!menu.hidden));
  }
  function look(asked = false) {
    const film = filmOf();
    if (film !== which && !busy && !id) {
      which = film;
      found = null;
      shut = false;
      chosen = "";
      choose(-1);
      tries = next = 0;
    }
    offer();
    if (looks || busy || id || found || !v.isConnected || v.readyState < 1) return;
    const now = performance.now();
    if (asked ? tries && now < looked + POINTED : now < next || tries >= AGAIN.length) return;
    looks = true;
    offer();
    queue = queue.then(async () => {
      v.ssWanted = true; // find.js sees it: it runs in the same world as this
      const said = await sendMessage({ type: "video-look" }).catch(() => null);
      delete v.ssWanted;
      looked = performance.now();
      if (badge.matches(".is-open") && looked - now < HOPS) await new Promise((r) => setTimeout(r, HOPS - looked + now));
      looks = false;
      if (film !== filmOf()) return offer(); // another one by now
      tries = said?.locked ? AGAIN.length : tries + 1;
      next = looked + AGAIN[Math.min(tries, AGAIN.length - 1)];
      shut = !!said?.locked;
      if (said?.success) found = { ...said, at: performance.now() };
      offer();
    }).catch(() => {
      looks = false;
      offer();
    });
  }
  function end(words, mood, lasts) {
    busy = false;
    id = "";
    if (mood === "sorry") found = null; // looked for anew
    for (const key of Object.values(keys)) key.disabled = false;
    mood === "done" ? sign(what, "check", "Saved") : sign(what, ...REST[what]);
    say(words, mood, { lasts });
    if (mood !== "done") return;
    wobble(badge, { x: 0.05 });
    letGo();
  }
  async function follow() {
    const said = await sendMessage({ type: "video-does", does: "list" }).catch(() => null);
    const job = said?.jobs?.find((j) => j.id === id);
    if (!id) return;
    if (!job) return end("Stopped", "sorry", 1800);
    if (job.state === "done" || job.state === "failed") {
      sendMessage({ type: "video-does", does: "drop", id });
      return job.state === "done" ? end("Saved", "done", 2600) : end(job.error || "Could not be saved", "sorry", 5200);
    }
    sign(what, job.live ? "select" : "close", job.live ? "Stop and keep it" : "Stop saving");
    const waits = job.state === "waiting" || job.offline || !job.bytes;
    say({ waiting: "Waits", saving: "Saving" }[job.state] || (job.offline ? "No internet" : job.live ? `Live ${clock(job.seconds)}` : `${Math.floor(job.part * 100)}%`), waits ? "seeks" : "goes", { part: waits || job.live ? 1 : Math.max(0.06, job.part) });
    if (job.bytes > had && !matchMedia("(prefers-reduced-motion: reduce)").matches) light.animate([{ filter: "brightness(1.55)" }, { filter: "none" }], { duration: LOOKS, easing: "ease-out" });
    had = job.bytes;
    turns = setTimeout(follow, LOOKS);
  }
  async function press(does = "save") {
    if (id) {
      if (does !== what) return;
      clearTimeout(turns);
      await sendMessage({ type: "video-does", does: "stop", id });
      return follow();
    }
    if (busy) return;
    if (shut) return say("Protected (DRM)", "sorry", { lasts: 3200 });
    choose(-1);
    busy = true;
    sign(what, ...REST[what]); // the other one may still say how it went
    what = does;
    had = 0;
    for (const [name, key] of Object.entries(keys)) key.disabled = name !== does;
    say("Starts", "seeks");
    // One in the page's memory is named by the time it is saved at, so it is asked for anew.
    const job = found && performance.now() - found.at < FRESH && !(found.ways.length === 1 && wayNow()[does].inPage && !wayNow()[does].pick) ? wayNow()[does] : null;
    const said = await (queue = queue.then(async () => {
      v.ssWanted = true;
      const heard = await sendMessage({ type: "video-here", sound: does === "sound", ...(job && { job }) }).catch(() => null);
      delete v.ssWanted;
      return heard;
    }));
    if (!said?.success) return end(said?.why || "Could not be saved", "sorry", 5200);
    if (said.direct) return end("In Downloads", "done", 2600);
    id = said.id;
    follow();
  }
  return { press, look, choose };
}
