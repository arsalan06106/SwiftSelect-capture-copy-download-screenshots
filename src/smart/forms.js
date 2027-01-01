/**
 * The controls of the smart features, once: the side panel and the Settings
 * page put them where they like. Each form shows what is set, in this tab or
 * any other, and saves what is changed at once.
 *
 *   hideForm(root)    what is hidden, own words, what was learned
 *   speedForm(root)   keys, steps, the badge, sites
 */
import { getSettings, setSettings } from "../settings.js";
import { bead, icon } from "../pageKit.js";
import { hueOf, pointAt } from "../icons/index.js";
import { glide } from "../jelly.js";
import { rangeFill } from "../shared.js";
import { HIDE, HIDE_BLUR, SPEED_KEYS, SPEED_LEAST, SPEED_MOST, SMART } from "./settings.js";
import { chordName, chordOf } from "./chord.js";

/** In the side panel itself, not among its Settings. */
const isNarrow = (root) => !!root.closest(".side") && !root.closest("#view-set");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const flipKey = (id, sign, name, attr = "data-kind") => `<button type="button" class="ss-flip" role="switch" ${attr}="${id}" data-hue="${hueOf(sign)}">${bead(sign)}<b>${name}</b></button>`;
export const switchRow = (key, name, says = "") => `<div class="row"><div class="row-label"><b id="sm-${key}">${name}</b>${says ? `<span>${says}</span>` : ""}</div><button type="button" class="ss-switch" role="switch" data-set="${key}" aria-labelledby="sm-${key}"></button></div>`;
const seg = (key, name, options) => `<div class="seg" role="radiogroup" aria-label="${name}" data-seg="${key}">${options.map(([v, t]) => `<button type="button" role="radio" data-value="${v}">${t}</button>`).join("")}</div>`;
const field = (key, name, says, unit, step, least, most) => `<div class="row"><div class="row-label"><b id="sm-${key}">${name}</b>${says ? `<span>${says}</span>` : ""}</div><label class="sm-number"><input type="number" class="input" data-number="${key}" aria-labelledby="sm-${key}" step="${step}" min="${least}" max="${most}"><i>${unit}</i></label></div>`;

/** A number with a key on either side of it; it can be written, too. */
const stepper = (key, name, says, unit, step, least, most) => `<div class="row"><div class="row-label"><b id="sm-${key}">${name}</b>${says ? `<span>${says}</span>` : ""}</div><div class="sm-stepper" role="group" aria-labelledby="sm-${key}"><button type="button" class="ss-tray-key" data-by="-1" aria-label="Less">${bead("minus")}</button><label><input type="number" data-number="${key}" aria-labelledby="sm-${key}" step="${step}" min="${least}" max="${most}"><i>${unit}</i></label><button type="button" class="ss-tray-key" data-by="1" aria-label="More">${bead("plus")}</button></div></div>`;
const range = (key, name, least, most, step) => `<div class="row"><div class="row-label"><b id="sm-${key}">${name}</b></div><div class="sm-range"><input type="range" class="ss-range" data-range="${key}" min="${least}" max="${most}" step="${step}" aria-labelledby="sm-${key}"><output></output></div></div>`;

/**
 * Keeps `root` and the settings the same. `draw(settings)` after every change.
 * A switch that is not simply its setting has a way in `read`, (settings) => is
 * it on, and in `write`, (settings) => what to save when it is pressed.
 */
export function bindForm(root, draw = () => {}, { read = {}, write = {} } = {}) {
  let now = null;
  const show = () => {
    for (const b of root.querySelectorAll("[data-set]")) b.setAttribute("aria-checked", String(!!(read[b.dataset.set] || ((s) => s[b.dataset.set]))(now)));
    for (const g of root.querySelectorAll("[data-seg]")) {
      for (const b of g.querySelectorAll("[data-value]")) {
        const on = b.dataset.value === String(now[g.dataset.seg]);
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      }
      glide(g, g.querySelector('[aria-checked="true"]'));
    }
    for (const i of root.querySelectorAll("[data-number]")) if (document.activeElement !== i) i.value = now[i.dataset.number];
    for (const i of root.querySelectorAll("[data-range]")) {
      if (document.activeElement !== i) i.value = now[i.dataset.range];
      i.nextElementSibling.textContent = i.value;
      rangeFill(i);
    }
    draw(now);
  };
  const save = (patch) => {
    now = { ...now, ...patch };
    show();
    setSettings(patch);
  };
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !now) return;
    if (b.dataset.set) save(write[b.dataset.set]?.(now) || { [b.dataset.set]: !now[b.dataset.set] });
    const number = b.dataset.by && b.parentElement.querySelector("[data-number]");
    if (number) {
      const v = now[number.dataset.number] + Number(b.dataset.by) * Number(number.step);
      save({ [number.dataset.number]: Number(Math.min(Number(number.max), Math.max(Number(number.min), v)).toFixed(2)) });
    }
    const group = b.closest("[data-seg]");
    if (group && b.dataset.value !== undefined) save({ [group.dataset.seg]: b.dataset.value });
  });
  // A slider is saved as it moves: what it changes is seen on the page at once.
  root.addEventListener("input", (e) => {
    const key = e.target.dataset.range;
    if (key && now) save({ [key]: Number(e.target.value) });
  });
  root.addEventListener("change", (e) => {
    const key = e.target.dataset.number;
    if (!key || !now) return;
    const v = Number(e.target.value);
    if (e.target.value && Number.isFinite(v)) save({ [key]: Math.min(Number(e.target.max), Math.max(Number(e.target.min), v)) });
    e.target.value = now[key];
  });
  const load = async () => {
    now = await getSettings();
    if (root.isConnected) show();
  };
  const heard = (changes, area) => {
    if (!root.isConnected) return chrome.storage.onChanged.removeListener(heard);
    if (area === "local" && Object.keys(changes).some((k) => now && k in now)) load();
  };
  chrome.storage.onChanged.addListener(heard);
  load();
  return { save, now: () => now };
}

/** Small tags that can be taken away; the input before them adds one. */
function tags(list, items, take) {
  list.replaceChildren(
    ...items.map(({ label, value }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sm-tag";
      b.innerHTML = `<span></span>${icon("close")}`;
      b.querySelector("span").textContent = label;
      b.setAttribute("aria-label", `Remove ${label}`);
      b.addEventListener("click", () => take(value));
      return b;
    }),
  );
}

export function hideForm(root) {
  const kinds = Object.entries(HIDE);
  const words = `<form class="sm-add"><input type="text" class="input" maxlength="120" placeholder="A name, a company, any words" aria-label="Words to hide" autocomplete="off" spellcheck="false"><button type="submit" class="btn">Hide</button></form>
    <div class="sm-tags" data-list="words"></div>`;
  const others = `<div class="sm-off" hidden><b>Not on these sites</b><div class="sm-tags" data-list="off"></div></div>
    <div class="sm-off" data-boxes hidden><b>Boxes you pointed at</b><div class="sm-tags" data-list="boxes"></div></div>`;
  const look = `<div class="row"><div class="row-label"><b>How it looks</b></div>${seg("hideLook", "How it looks", [["blur", "Blurred"], ["solid", "Covered"]])}</div>`;
  // In the side panel: signs with their names under them, and what is done by hand as the last of these.
  if (isNarrow(root)) root.innerHTML = `
    <div class="side-plate side-keys" role="group" aria-label="What is hidden by itself">${kinds.map(([id, { name, short = name, sign }]) => `<button type="button" class="side-key" role="switch" data-kind="${id}" data-soft aria-label="${name}">${bead(sign)}<span>${short}</span></button>`).join("")}<button type="button" class="side-key" data-do="pick" data-soft data-tip="Point at any part of the page: it stays hidden there">${bead("region")}<span>By hand</span></button></div>
    <div class="side-plate sm-rows">${words}</div>
    <div class="side-plate sm-rows">
      <div class="row"><div class="row-label"><b id="hide-here-name"></b></div><button type="button" class="ss-switch" role="switch" id="hide-here" aria-labelledby="hide-here-name"></button></div>
      ${switchRow("hideLearn", "Learn names by itself", "What a page greets you with, and the logo beside it.")}
      <div class="sm-tags" data-list="learned"></div>
      ${look}
      <div data-blur>${range("hideBlur", "Blur strength", HIDE_BLUR.least, HIDE_BLUR.most, 1)}</div>
      ${others}
    </div>`;
  else root.innerHTML = `
    <div class="sm-flips" role="group" aria-label="What is hidden by itself">${kinds.map(([id, { name, sign }]) => flipKey(id, sign, name)).join("")}</div>
    ${words}
    ${switchRow("hideLearn", "Learn names by itself", "The name and code a page greets you with, and the logo beside it.")}
    <div class="sm-tags" data-list="learned"></div>
    ${look}
    <div data-blur>${range("hideBlur", "Blur strength", HIDE_BLUR.least, HIDE_BLUR.most, 1)}</div>
    ${others}`;
  const list = (name) => root.querySelector(`[data-list="${name}"]`);
  const form = bindForm(root, (s) => {
    for (const b of root.querySelectorAll("[data-kind]")) b.setAttribute("aria-checked", String(s.hideKinds.includes(b.dataset.kind)));
    tags(list("words"), s.hideWords.map((w) => ({ label: w, value: w })), (w) => form.save({ hideWords: s.hideWords.filter((x) => x !== w) }));
    const learned = s.hideLearn ? s.hideLearned : [];
    tags(list("learned"), learned.map((l, i) => ({ label: l.what === "logo" ? `Logo ${i + 1}` : l.word, value: l })), (l) => form.save({ hideLearned: s.hideLearned.filter((x) => x !== l) }));
    tags(list("off"), s.hideOff.map((h) => ({ label: h, value: h })), (h) => form.save({ hideOff: s.hideOff.filter((x) => x !== h) }));
    list("off").parentElement.hidden = !s.hideOff.length;
    const boxes = Object.entries(s.hideBoxes);
    tags(list("boxes"), boxes.map(([h, all]) => ({ label: `${h} (${all.length})`, value: h })), (h) => form.save({ hideBoxes: Object.fromEntries(boxes.filter(([x]) => x !== h)) }));
    root.querySelector("[data-boxes]").hidden = !boxes.length;
    root.querySelector("[data-blur]").hidden = s.hideLook !== "blur";
  });
  root.addEventListener("click", (e) => {
    const id = e.target.closest("[data-kind]")?.dataset.kind;
    if (!id) return;
    const { hideKinds } = form.now();
    form.save({ hideKinds: hideKinds.includes(id) ? hideKinds.filter((k) => k !== id) : [...hideKinds, id] });
  });
  root.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = e.target.querySelector("input");
    const words = input.value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
    input.value = "";
    if (words.length) form.save({ hideWords: [...new Set([...form.now().hideWords, ...words])] });
  });
  return form;
}

export function speedForm(root) {
  const narrow = isNarrow(root);
  const sites = `<p class="sm-says">A part of the address, or /an expression/. Off, or a speed to start with.</p><div class="sm-rules"></div><button type="button" class="btn" data-do="rule">${icon("plus")}Add a site</button>`;
  const remember = `${switchRow("speedRemember", "Remember the speed", "The next video starts at the last one.")}
    ${switchRow("speedAudio", "Sound without a picture too")}
    ${switchRow("speedAlone", "Keep the keys from the page", "For players that use the same ones.")}`;
  const keys = Object.entries(SPEED_KEYS);
  // In the side panel all of it lies open: what is changed most first, the keys after it.
  if (narrow) root.innerHTML = `
    <div class="sm-rows">
      ${stepper("speedStep", "One press", "", "×", 0.05, 0.01, 2)}
      ${stepper("speedSkip", "One jump", "", "s", 5, 1, 600)}
      ${stepper("speedPreferred", "Your own speed", "", "×", 0.05, SPEED_LEAST, SPEED_MOST)}
      ${switchRow("speedRemember", "Remember the speed")}
      ${switchRow("speedArrows", "← and → jump")}
      ${switchRow("speedAudio", "Sound without a picture too")}
    </div>
    <h3>On the video</h3>
    <div class="sm-rows">
      <div class="sm-film" aria-hidden="true"><i>${bead("speed")}<b></b></i></div>
      ${switchRow("speedBadge", "Show the control")}
      ${range("speedSize", "Size", 10, 28, 1)}
      ${range("speedOpacity", "At rest", 0.1, 1, 0.05)}
    </div>
    <h3>Keys</h3>
    <div class="sm-rows">
      <div class="sm-caps" role="group" aria-label="Keys for videos">${keys.map(([id, { name, short = name }]) => `<div class="sm-cap"><button type="button" class="sm-chord" data-chord="${id}" aria-label="Key for ${name}"></button><span>${short}</span></div>`).join("")}</div>
      <p class="sm-says">Press one, then its new key. Esc leaves it, Backspace takes it away.</p>
      ${switchRow("speedAlone", "Keep the keys from the page", "For players that use the same ones.")}
    </div>
    <h3>On some sites</h3>
    <div class="sm-rows">${sites}</div>`;
  else root.innerHTML = `
    <div class="sm-keys" role="group" aria-label="Keys for videos">${keys.map(([id, { name }]) => `<div class="sm-key"><span>${name}</span><button type="button" class="sm-chord" data-chord="${id}" aria-label="Key for ${name}"></button></div>`).join("")}</div>
    <p class="sm-says">Press a key here, then the new one. Esc leaves it, Backspace takes it away. The wheel works with Ctrl, Alt or Shift held.</p>
    ${field("speedStep", "Step", "How much one press changes.", "×", 0.05, 0.01, 2)}
    ${field("speedSkip", "Back and on", "How far one press goes.", "s", 1, 1, 600)}
    ${field("speedPreferred", "Your own speed", "", "×", 0.05, SPEED_LEAST, SPEED_MOST)}
    ${remember}
    ${switchRow("speedArrows", "← and → jump", "Back and on by the arrow keys, wherever the player does not do that itself.")}
    ${switchRow("speedBadge", "Show the badge", "The speed on the video itself; click it for the next speed, twice for normal, drag it anywhere.")}
    ${field("speedSize", "Badge size", "", "px", 1, 10, 28)}
    ${field("speedOpacity", "Badge at rest", "From 0.1, barely there, to 1.", "", 0.05, 0.1, 1)}
    <div class="sm-sites"><b>On some sites</b>${sites}</div>`;
  let waiting = null;
  const rules = root.querySelector(".sm-rules");
  const form = bindForm(root, (s) => {
    for (const b of root.querySelectorAll("[data-chord]")) b.innerHTML = b === waiting ? "Press a key" : chordName(s.speedKeys[b.dataset.chord]).map((k) => `<kbd class="kbd">${esc(k)}</kbd>`).join("");
    const film = root.querySelector(".sm-film");
    if (film) {
      film.classList.toggle("is-off", !s.speedBadge);
      film.style.setProperty("--size", `${s.speedSize}px`);
      film.style.setProperty("--rest", (s.speedOpacity ** 0.3).toFixed(2)); // as in speed.js
      pointAt(film, s.speedPreferred);
      film.querySelector("b").textContent = Number(s.speedPreferred.toFixed(2));
    }
    if (rules.contains(document.activeElement)) return;
    rules.replaceChildren(
      ...s.speedRules.map((r, i) => {
        const line = document.createElement("div");
        line.className = "sm-rule";
        line.innerHTML = `<input type="text" class="input" data-part="site" aria-label="Site" spellcheck="false"><label class="sm-number"><input type="number" class="input" data-part="speed" min="0" max="16" step="0.05" aria-label="Speed" placeholder="any"><i>×</i></label><button type="button" class="ss-switch" role="switch" data-part="on" aria-label="Works here" aria-checked="${!r.off}"></button><button type="button" class="sm-gone" data-part="gone" aria-label="Remove">${icon("close")}</button>`;
        line.querySelector('[data-part="site"]').value = r.site;
        line.querySelector('[data-part="speed"]').value = r.speed || "";
        line.dataset.at = i;
        return line;
      }),
    );
  });
  const change = (i, patch) => form.save({ speedRules: form.now().speedRules.map((r, n) => (n === i ? { ...r, ...patch } : r)).filter((r) => r.site) });
  rules.addEventListener("change", (e) => {
    const i = Number(e.target.closest(".sm-rule").dataset.at);
    if (e.target.dataset.part === "site") change(i, { site: e.target.value.trim() });
    if (e.target.dataset.part === "speed") change(i, { speed: Number(e.target.value) || 0 });
  });
  const stopWaiting = () => {
    const was = waiting;
    waiting = null;
    removeEventListener("keydown", heard, true);
    removeEventListener("wheel", heard, true);
    if (was) form.save({});
  };
  const heard = (e) => {
    if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
    if (e.type === "wheel" && !(e.ctrlKey || e.altKey || e.shiftKey)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const id = waiting.dataset.chord;
    if (e.key !== "Escape") {
      const chord = e.key === "Backspace" ? "" : chordOf(e);
      // One key does one thing: whoever had it, has none now.
      const keys = Object.fromEntries(Object.entries(form.now().speedKeys).map(([k, v]) => [k, chord && v === chord ? "" : v]));
      form.save({ speedKeys: { ...keys, [id]: chord } });
    }
    stopWaiting();
  };
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.chord) {
      if (waiting) stopWaiting();
      waiting = b;
      b.textContent = "Press a key";
      addEventListener("keydown", heard, true);
      addEventListener("wheel", heard, { capture: true, passive: false });
    }
    if (b.dataset.do === "rule") {
      form.save({ speedRules: [...form.now().speedRules, { site: "example.com", off: false, speed: 0 }] });
      const last = rules.lastElementChild?.querySelector("input");
      last?.focus();
      last?.select();
    }
    if (b.dataset.part === "on") change(Number(b.closest(".sm-rule").dataset.at), { off: b.getAttribute("aria-checked") === "true" });
    if (b.dataset.part === "gone") form.save({ speedRules: form.now().speedRules.filter((_, i) => i !== Number(b.closest(".sm-rule").dataset.at)) });
  });
  return form;
}
