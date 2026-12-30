/**
 * What a feature that works on the pages has to set, as a sheet of its own in
 * the toolbar's panel: hiding private details (from the Capture tab), or the
 * speed of videos (from Settings).
 *
 *   mountStep(root, all, key, { name }) → turn(on)   steps from `all`, what the tab is
 *                         made of, into the sheet of `key` and back; `name`: of the tab
 *   optionsKey(key, name) the key that leads there; it says how things stand (`standing`)
 */
import { attachTooltip } from "./tooltip.js";
import { bead, icon, ink, pointAt } from "./icons/index.js";
import { bindSettings, choices } from "./panelKit.js";
import { FLOW, glide, reducedMotion } from "./jelly.js";
import { rangeFill, sendMessage } from "./shared.js";
import { leaveFor } from "./peek.js";
import { HIDE, HIDE_BLUR } from "./smart/settings.js";

const [LEAST, MOST] = [0.5, 3]; // of the slider; keys and the badge go further
const SPEEDS = [0.5, 1, 1.5, 2, 2.5, 3];
const along = (v) => (Math.min(MOST, Math.max(LEAST, v)) - LEAST) / (MOST - LEAST);
/** What a step of − and + goes through. */
const STEPS = { speedStep: [0.05, 0.1, 0.25, 0.5, 1], speedSkip: [5, 10, 15, 30, 60] };
const here = location.hostname.replace(/^www\./, "");
/** The page's smart script, in whichever frame has what is asked for. */
const ask = (does, more = {}) => sendMessage({ type: "smart-ask", does, ...more });

// One line of the list: what it is, and at its end what it can be. What a
// name leaves open is in its tooltip.
const tip = (name, says) => (says ? ` data-name="${name}" data-says="${says}"` : "");
const onOff = (key, name, says) => `<button type="button" class="qs-sm-line" role="switch" data-toggle="${key}"${tip(name, says)}><span>${name}</span><i class="ss-switch" aria-hidden="true"></i></button>`;
const opens = (what, sign, name, says) => `<button type="button" class="qs-sm-line" data-do="${what}"${tip(name, says)}><span>${name}</span><i class="qs-sm-go">${ink(sign)}</i></button>`;
const steps = (key, name, says) => `<div class="qs-sm-line" role="group" aria-label="${name}"><span${tip(name, says)}>${name}</span><div class="qs-sm-step" data-step="${key}"><button type="button" data-by="-1" aria-label="Less">${ink("minus")}</button><output></output><button type="button" data-by="1" aria-label="More">${ink("plus")}</button></div></div>`;
const holds = (name, control) => `<div class="qs-sm-line"><span>${name}</span>${control}</div>`;
const lines = (...all) => `<div class="qs-sm-lines">${all.join("")}</div>`;

/** The key under a name that leads to its sheet. */
export const optionsKey = (key, name) => `<button type="button" class="qs-set-more" data-open="${key}" aria-label="Options of ${name}"><span></span><b>Options</b>${icon("chevron")}</button>`;
/** How each stands, in the words of its sheet. */
export const standing = {
  hideLive: (s) => {
    const [n, all] = [s.hideKinds.length, Object.keys(HIDE).length];
    return `${n === all ? `All ${n}` : `${n} of ${all}`} kinds, ${s.hideLook === "solid" ? "covered" : "blurred"}`;
  },
  videoSpeed: () => "Badge and keys",
};

/** The setting that turns it on, its sign, its name, and what it is for. */
const FEATURES = [
  ["hideLive", "hide", "Hide private details", "Blurred on the page, before you capture, record or share it. Alt and a click hides or shows one."],
  ["videoSpeed", "speed", "Video speed and save", ""],
];

const PANES = {
  hideLive: () => `
    <div class="qs-sm-kinds" role="group" aria-label="What is hidden">${Object.entries(HIDE).map(([id, { name, short = name, sign }]) => `<button type="button" class="qs-sm-kind" role="switch" data-kind="${id}" aria-label="${name}">${bead(sign)}<span>${short}</span></button>`).join("")}</div>
    <div class="qs-sm-field"><form class="qs-pn-word"><input type="text" maxlength="120" placeholder="Also hide a name or any words" aria-label="Words to hide" autocomplete="off" spellcheck="false"><button type="submit" aria-label="Hide these words">${icon("plus")}</button></form><div class="qs-pn-words"></div></div>
    ${lines(
      holds("How it looks", choices("hideLook", "How it looks", [["blur", "Blurred"], ["solid", "Covered"]])),
      `<div class="qs-sm-line" data-blur><span>Blur strength</span><div class="qs-pn-range"><input type="range" class="ss-range" min="${HIDE_BLUR.least}" max="${HIDE_BLUR.most}" step="1" data-range="hideBlur" aria-label="Blur strength"><output></output></div></div>`,
      onOff("hideHere", "On this site", `Off, and nothing is hidden on ${here || "this site"}.`),
      onOff("hideLearn", "Learn names", "The name and code a page greets you with, and the logo beside it."),
      opens("pick", "region", "Hide any part by hand", "Point at any part of the page: it stays hidden there."),
    )}`,
  videoSpeed: () => `
    <div class="qs-sm-dial" data-hue="orange">
      <div class="qs-sm-track"><i class="qs-sm-jelly"><b></b></i><span class="qs-sm-of"></span><input type="range" class="ss-range" min="${LEAST}" max="${MOST}" step="0.05" aria-label="Speed"></div>
      <div class="qs-sm-ticks">${SPEEDS.map((v) => `<button type="button" data-speed="${v}" style="--at:${along(v)}">${v}×</button>`).join("")}</div>
    </div>
    ${lines(
      onOff("speedBadge", "Badge on the video", "The speed on the video itself. Click it for the next speed, twice for normal, drag it anywhere."),
      steps("speedStep", "Speed per press", "How much slower or faster a key makes it."),
      onOff("speedRemember", "Remember the speed", "The next video starts at the last one."),
      steps("speedSkip", "Jump per press", "How far a key goes back or on: ← and →, where the player has none of its own."),
      onOff("speedAudio", "Sound without a picture", "Podcasts and songs as well."),
      opens("keys", "next", "Keys and sites", "Another key for each, and what happens on which site. In Settings."),
    )}`,
};

/** The panel takes the height of what is open, and that slides in from its side. */
export function mountStep(root, all, key, { name }) {
  const one = document.createElement("div");
  one.className = "qs-set-one";
  one.hidden = true;
  root.append(one);
  let there = false;
  function turn(on) {
    const before = root.offsetHeight;
    for (const part of all) part.hidden = on;
    one.hidden = !on;
    if (on && !there) mountFeature(one, key, { back: () => turn(false), name });
    there ||= on;
    // What was hidden had no width: its chosen ones find their place now.
    const seen = on ? [one] : all;
    for (const part of seen) for (const group of part.querySelectorAll("[data-key]")) if (group.matches('[role="radiogroup"]')) glide(group, group.querySelector('[aria-checked="true"]'), { still: true });
    (on ? one.querySelector('[data-do="back"]') : root.querySelector(`[data-open="${key}"]`)).focus({ preventScroll: true });
    if (reducedMotion()) return;
    root.animate([{ height: `${before}px` }, { height: `${root.offsetHeight}px` }], { duration: 340, easing: FLOW });
    for (const part of seen) part.animate([{ translate: `${on ? 22 : -22}px 0` }, { translate: "0 0" }], { duration: 340, easing: FLOW });
  }
  root.addEventListener("click", (e) => e.target.closest("button")?.dataset.open === key && turn(true));
  return turn;
}

function mountFeature(root, key, { back, name: tab }) {
  const [, sign, name, says] = FEATURES.find(([id]) => id === key);
  root.innerHTML = `<div class="qs-pn-sheet qs-sm-sheet"><section class="qs-sm-pane" data-pane="${key}" aria-label="${name}"><header class="qs-sm-head"><button type="button" class="qs-sm-back" data-do="back" aria-label="Back to ${tab}">${ink("prev")}</button>${bead(sign)}<div><b>${name}</b><p>${says}</p></div><button type="button" class="ss-switch" role="switch" aria-label="${name}" data-toggle="${key}"></button></header><div class="qs-sm-set">${PANES[key]()}</div></section></div>`;
  const pane = root.querySelector(".qs-sm-pane");
  const does = { hideLive: hiding, videoSpeed: speeding }[key](root);
  const { save, settings } = bindSettings(root, {
    ...does.binds,
    render(now) {
      pane.classList.toggle("is-off", !now[key]); // off, its options are still there, without their colour
      does.render(now);
    },
  });
  /** Its script is on the page only while it is on: turn it on, and wait for it. */
  let waking = null;
  function wake() {
    if (settings()[key]) return waking;
    save({ [key]: true });
    waking = (async () => {
      for (let i = 0; i < 25 && !(await ask("state"))?.on?.[key]; i++) await new Promise((done) => setTimeout(done, 80));
    })();
    return waking;
  }
  does.start({ save, settings, wake });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !settings()) return;
    if (b.dataset.do === "back") back();
    else does.press(b, settings());
  });
  // What is typed here is not a shortcut of the page.
  for (const field of root.querySelectorAll("input")) for (const type of ["keydown", "keypress", "keyup"]) field.addEventListener(type, (e) => e.key !== "Escape" && e.stopPropagation());
}

// ── Hiding ──
function hiding(root) {
  const input = root.querySelector(".qs-pn-word input");
  const list = root.querySelector(".qs-pn-words");
  const blur = root.querySelector('[data-range="hideBlur"]');
  const without = (all, one) => all.filter((x) => x !== one);
  let save, settings, wake;
  return {
    binds: {
      read: { hideHere: (s) => !s.hideOff.includes(here) },
      write: { hideHere: (s) => ({ hideOff: s.hideOff.includes(here) ? without(s.hideOff, here) : [...s.hideOff, here] }) },
    },
    render(now) {
      if (!blur.matches(":active")) blur.value = now.hideBlur;
      blur.nextElementSibling.textContent = blur.value;
      rangeFill(blur);
      root.querySelector("[data-blur]").hidden = now.hideLook !== "blur";
      for (const b of root.querySelectorAll("[data-kind]")) b.setAttribute("aria-checked", String(now.hideKinds.includes(b.dataset.kind)));
      list.replaceChildren(...now.hideWords.toReversed().map((word) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.word = word;
        b.setAttribute("aria-label", `Remove ${word}`);
        b.innerHTML = `<span></span>${icon("close")}`;
        b.firstElementChild.textContent = word;
        return b;
      }));
    },
    start(tools) {
      ({ save, settings, wake } = tools);
      blur.addEventListener("input", () => settings() && save({ hideBlur: Number(blur.value) }));
      root.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const words = input.value.split(",").map((w) => w.trim()).filter(Boolean);
        input.value = "";
        if (words.length) save({ hideWords: [...new Set([...settings().hideWords, ...words])] });
      });
    },
    async press({ dataset: { kind, word, do: what } }, now) {
      if (kind) save({ hideKinds: now.hideKinds.includes(kind) ? without(now.hideKinds, kind) : [...now.hideKinds, kind] });
      if (word) save({ hideWords: without(now.hideWords, word) });
      if (what !== "pick") return;
      await wake();
      leaveFor("smart-ask", { does: "pick" });
    },
  };
}

// ── The speed: of the video here or, without one, your own (its key goes there) ──
function speeding(root) {
  const slider = root.querySelector(".qs-sm-track input");
  const box = slider.closest(".qs-sm-dial");
  let save;
  let settings = () => null;
  let wake;
  let playing = 0;
  function dial(speed) {
    box.style.setProperty("--at", along(speed));
    pointAt(root, speed);
    box.querySelector(".qs-sm-jelly b").textContent = `${Number(speed.toFixed(2))}×`;
    box.querySelector(".qs-sm-of").textContent = !settings()?.videoSpeed ? "Off. Drag to turn it on" : playing ? "This video" : `No video here. Your own speed, on ${(settings()?.speedKeys.prefer || "").toUpperCase()}`;
    box.classList.toggle("is-far", along(speed) > 0.45);
    slider.value = speed;
    slider.setAttribute("aria-valuetext", `${speed} times`);
    for (const b of box.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", String(Math.abs(Number(b.dataset.speed) - speed) < 0.005));
  }
  let told = 0;
  async function tell() {
    const mine = ++told;
    const said = await ask("state");
    if (mine !== told || !root.isConnected || slider.matches(":active")) return;
    playing = said?.speed?.speed || 0;
    dial(playing || settings().speedPreferred);
  }
  async function goTo(speed) {
    await wake();
    dial(speed);
    const said = await ask("speed", { to: speed });
    playing = said?.speed?.speed || 0;
    if (!playing) save({ speedPreferred: speed });
  }
  return {
    binds: {},
    render(now) {
      // Its keys, as they are set now, in one quiet line.
      const { slower, faster, reset, rewind, forward } = now.speedKeys;
      root.querySelector(".qs-sm-head p").innerHTML = [[slower, "slower"], [faster, "faster"], [reset, "normal"], [rewind, "back"], [forward, "on"]].filter(([key]) => key).map(([key, does]) => `<span><kbd>${key.replace(/[<&]/g, "")}</kbd> ${does}</span>`).join("");
      for (const group of root.querySelectorAll("[data-step]")) {
        const all = STEPS[group.dataset.step];
        const at = now[group.dataset.step];
        group.querySelector("output").textContent = group.dataset.step === "speedStep" ? `${at}×` : `${at} s`;
        group.firstElementChild.disabled = at <= all[0];
        group.lastElementChild.disabled = at >= all.at(-1);
      }
      if (!now.videoSpeed) playing = 0;
      if (!playing) dial(now.speedPreferred);
      if (now.videoSpeed) setTimeout(tell, 60);
    },
    start(tools) {
      ({ save, settings, wake } = tools);
      let sent = 0;
      slider.addEventListener("input", () => {
        // Under the finger it holds on to the usual ones a little.
        const near = slider.matches(":active") && SPEEDS.find((v) => Math.abs(v - slider.value) < 0.06);
        const speed = near || Number(slider.value);
        dial(speed);
        clearTimeout(sent);
        sent = setTimeout(goTo, 60, speed);
      });
      // What a key or the badge does meanwhile is seen here, too.
      const watch = setInterval(() => {
        if (!root.isConnected) return clearInterval(watch);
        if (root.checkVisibility() && settings()?.videoSpeed) tell();
      }, 700);
    },
    press(b, now) {
      const { speed, by, do: what } = b.dataset;
      if (speed) goTo(Number(speed));
      if (by) {
        const key = b.parentElement.dataset.step;
        const all = STEPS[key];
        const next = by > 0 ? all.find((v) => v > now[key]) : all.findLast((v) => v < now[key]);
        if (next) save({ [key]: next });
      }
      if (what === "keys") leaveFor("open-settings", { hash: "set-speed" });
    },
  };
}
