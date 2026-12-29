/**
 * What a feature that works on the pages has to set, as a sheet of its own in
 * the panel's Settings tab: hiding private details, or the speed of videos.
 *
 *   mountFeature(root, { back }) → { open(key), now() }   `key`: "hideLive" or "videoSpeed"
 */
import { attachTooltip } from "./tooltip.js";
import { bead, icon, ink, pointAt } from "./icons/index.js";
import { bindSettings, choices } from "./panelKit.js";
import { glide } from "./jelly.js";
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

export function mountFeature(root, { back }) {
  root.innerHTML = `<div class="qs-pn-sheet qs-sm-sheet">${FEATURES.map(([key, sign, name, says]) => `<section class="qs-sm-pane" id="qs-sm-${key}" data-pane="${key}" aria-label="${name}" hidden><header class="qs-sm-head"><button type="button" class="qs-sm-back" data-do="back" aria-label="Back to Settings">${ink("prev")}</button>${bead(sign)}<div><b>${name}</b><p>${says}</p></div><button type="button" class="ss-switch" role="switch" aria-label="${name}" data-toggle="${key}"></button></header><div class="qs-sm-set">${PANES[key]()}</div></section>`).join("")}</div>`;

  const sheet = root.firstElementChild;
  let chosen = "";
  function choose(key) {
    chosen = key;
    for (const pane of sheet.children) pane.hidden = pane.dataset.pane !== key;
    // What was hidden had no width: its chosen ones find their place now.
    for (const group of sheet.querySelectorAll(`[data-pane="${key}"] [data-key]`)) glide(group, group.querySelector('[aria-checked="true"]'), { still: true });
    sheet.querySelector(`[data-pane="${key}"] [data-do="back"]`).focus({ preventScroll: true });
  }

  const input = root.querySelector(".qs-pn-word input");
  const list = root.querySelector(".qs-pn-words");
  const without = (all, one) => all.filter((x) => x !== one);
  const { save, settings } = bindSettings(root, {
    read: { hideHere: (s) => !s.hideOff.includes(here) },
    write: { hideHere: (s) => ({ hideOff: s.hideOff.includes(here) ? without(s.hideOff, here) : [...s.hideOff, here] }) },
    render(now) {
      // Off, its options are still there, without their colour.
      for (const [key] of FEATURES) sheet.querySelector(`[data-pane="${key}"]`).classList.toggle("is-off", !now[key]);
      // Its keys, as they are set now, in one quiet line.
      const { slower, faster, reset, rewind, forward } = now.speedKeys;
      root.querySelector('[data-pane="videoSpeed"] p').innerHTML = [[slower, "slower"], [faster, "faster"], [reset, "normal"], [rewind, "back"], [forward, "on"]].filter(([key]) => key).map(([key, does]) => `<span><kbd>${key.replace(/[<&]/g, "")}</kbd> ${does}</span>`).join("");
      for (const group of root.querySelectorAll("[data-step]")) {
        const all = STEPS[group.dataset.step];
        const at = now[group.dataset.step];
        group.querySelector("output").textContent = group.dataset.step === "speedStep" ? `${at}×` : `${at} s`;
        group.firstElementChild.disabled = at <= all[0];
        group.lastElementChild.disabled = at >= all.at(-1);
      }
      const blur = root.querySelector('[data-range="hideBlur"]');
      if (!blur.matches(":active")) blur.value = now.hideBlur;
      blur.nextElementSibling.textContent = blur.value;
      rangeFill(blur);
      root.querySelector("[data-blur]").hidden = now.hideLook !== "blur";
      if (!now.videoSpeed) playing = 0;
      if (!playing) dial(now.speedPreferred);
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
      if (now.videoSpeed) setTimeout(tell, 60);
    },
  });

  // ── The speed: of the video here or, without one, your own (its key goes there) ──
  const slider = root.querySelector(".qs-sm-track input");
  let playing = 0;
  function dial(speed) {
    const box = slider.closest(".qs-sm-dial");
    box.style.setProperty("--at", along(speed));
    pointAt(root, speed);
    box.querySelector(".qs-sm-jelly b").textContent = `${Number(speed.toFixed(2))}×`;
    box.querySelector(".qs-sm-of").textContent = !settings()?.videoSpeed ? "Off. Drag to turn it on" : playing ? "This video" : `No video here. Your own speed, on ${(settings()?.speedKeys.prefer || "").toUpperCase()}`;
    box.classList.toggle("is-far", along(speed) > 0.45);
    slider.value = speed;
    slider.setAttribute("aria-valuetext", `${speed} times`);
    for (const b of box.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", String(Math.abs(Number(b.dataset.speed) - speed) < 0.005));
  }
  /** Its script is on the page only while it is on: turn it on, and wait for it. */
  let waking = null;
  function wake(key) {
    if (settings()[key]) return waking;
    save({ [key]: true });
    waking = (async () => {
      for (let i = 0; i < 25 && !(await ask("state"))?.on?.[key]; i++) await new Promise((done) => setTimeout(done, 80));
    })();
    return waking;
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
    await wake("videoSpeed");
    dial(speed);
    const said = await ask("speed", { to: speed });
    playing = said?.speed?.speed || 0;
    if (!playing) save({ speedPreferred: speed });
  }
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
    if (chosen === "videoSpeed" && root.checkVisibility() && settings()?.videoSpeed) tell();
  }, 700);

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || !settings()) return;
    const { kind, word, speed, by, do: what } = b.dataset;
    const now = settings();
    if (kind) save({ hideKinds: now.hideKinds.includes(kind) ? without(now.hideKinds, kind) : [...now.hideKinds, kind] });
    if (word) save({ hideWords: without(now.hideWords, word) });
    if (what === "back") back();
    if (speed) goTo(Number(speed));
    if (by) {
      const key = b.parentElement.dataset.step;
      const all = STEPS[key];
      const next = by > 0 ? all.find((v) => v > now[key]) : all.findLast((v) => v < now[key]);
      if (next) save({ [key]: next });
    }
    if (what === "pick") await wake("hideLive");
    if (what === "pick") leaveFor("smart-ask", { does: "pick" });
    if (what === "keys") leaveFor("open-settings", { hash: "set-speed" });
  });
  root.addEventListener("input", (e) => {
    if (e.target.dataset.range === "hideBlur" && settings()) save({ hideBlur: Number(e.target.value) });
  });
  root.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const words = input.value.split(",").map((w) => w.trim()).filter(Boolean);
    input.value = "";
    if (words.length) save({ hideWords: [...new Set([...settings().hideWords, ...words])] });
  });
  for (const type of ["keydown", "keypress", "keyup"]) for (const field of [input, slider]) field.addEventListener(type, (e) => e.key !== "Escape" && e.stopPropagation());
  return { open: choose, now: () => chosen };
}
