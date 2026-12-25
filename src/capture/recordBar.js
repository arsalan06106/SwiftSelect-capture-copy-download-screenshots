/**
 * What to record, asked once before it begins: three pictures to choose from,
 * what goes into it, and one red key. Enter begins at once, so for most
 * recordings it is one key. With the camera on you are on the page already,
 * where you will be in the film (bubble.js), and a bar moves when you speak.
 *
 *   const how = await askHow(settings);
 *   how   { way, recordSound, recordVoice, recordCamera, recordClicks,
 *         recordCount, recordSmooth }; null when called off, and undefined
 *         when something else began meanwhile
 */
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { bead, white } from "../icons/index.js";
import { jellyIn } from "../jelly.js";
import { liquidLeave } from "../motion.js";
import { sendMessage } from "../shared.js";
import { COUNT_CHOICES, setSettings } from "../settings.js";
import { FACE_SHAPES, FACE_SIZES, pathOf } from "../record/blob.js";
import { changeFace, dropBubble, showBubble } from "./bubble.js";
import { filmRoom } from "./film.js";
import { hangUp, hears, tell } from "./line.js";

let open = null;

const WAYS = [
  { id: "tab", icon: "tab", label: "This tab", says: "Only this page", go: "Start recording" },
  { id: "area", icon: "region", label: "Part of it", says: "You draw a box", go: "Draw the box" },
  { id: "screen", icon: "screen", label: "Whole screen", says: "Or a window. Goes where you go", go: "Choose the screen" },
];
/** Chrome on Linux has no sound of a screen or a window to give. */
const SILENT = /linux/i.test(navigator.userAgentData?.platform || navigator.platform) && !/android/i.test(navigator.userAgent);
const SCREEN_SOUND = SILENT ? "Linux gives only a tab's sound" : "Turn it on in Chrome's window too";
/** Voice and Camera are the settings themselves: they only stay on when Chrome allows it. */
const ASKED = ["recordVoice", "recordCamera"];
const PARTS = [
  { id: "recordCamera", icon: "webcam", label: "You", on: "In a round picture", off: "Camera off" },
  { id: "recordVoice", icon: "mic", label: "Your voice", on: "Say something", off: "Microphone off" },
  { id: "recordSound", icon: "sound", label: "Tab sound", on: "What it plays", off: "Without sound" },
];
const SHAPE_NAMES = { round: "Round", drop: "Drop", soft: "Soft square", wide: "Wide" };
const SIZE_NAMES = ["Small", "Medium", "Large", "Very large"];

const pick = (name, label, all) => `<div class="qs-record-pick" role="radiogroup" aria-label="${label}">${all.map(([value, says, inner]) => `<button type="button" role="radio" data-${name}="${value}" aria-label="${says}">${inner}</button>`).join("")}</div>`;

export function askHow(settings) {
  closeHow();
  return new Promise((resolve) => {
    const { host, el } = makeShadowOverlay("qs-record");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Record");
    el.innerHTML = `
      <button type="button" class="qs-record-no" aria-label="Cancel">${bead("close")}</button>
      <h2>What do you want to record?</h2>
      <div class="qs-record-ways" role="radiogroup" aria-label="What to record">
        ${WAYS.map(({ id, icon, label, says }) => `<button type="button" role="radio" data-way="${id}">${bead(icon)}<b>${label}</b><small>${says}</small></button>`).join("")}
      </div>
      <div class="qs-record-with">
        ${PARTS.map(({ id, icon, label }) => `<button type="button" role="switch" data-with="${id}" aria-label="${label}">${bead(icon)}<b>${label}</b><small></small>${id === "recordVoice" ? '<i class="qs-record-level"></i>' : ""}<i class="qs-record-switch"></i></button>`).join("")}
      </div>
      <div class="qs-record-you">
        ${pick("shape", "Your shape", FACE_SHAPES.map((s) => [s, SHAPE_NAMES[s], `<svg viewBox="-2 -2 28 28"><path d="${pathOf(s, ...(s === "wide" ? [24, 15] : [21, 21]))}" transform="translate(${s === "wide" ? "0 4.5" : "1.5 1.5"})"/></svg>`]))}
        ${pick("size", "Your size", FACE_SIZES.map((s, i) => [s, SIZE_NAMES[i], ["S", "M", "L", "XL"][i]]))}
        <span>Drag yourself anywhere</span>
      </div>
      <div class="qs-record-fine" hidden>
        <button type="button" role="switch" data-with="recordClicks">Show my clicks<i class="qs-record-switch"></i></button>
        <button type="button" role="switch" data-with="recordSmooth">Extra smooth, 60 a second<i class="qs-record-switch"></i></button>
        <div>Countdown${pick("count", "Countdown", COUNT_CHOICES.map((n) => [n, n ? `${n} seconds` : "None", n ? `${n} s` : "Off"]))}</div>
      </div>
      <div class="qs-record-foot">
        <button type="button" class="qs-record-more" aria-expanded="false">${bead("settings")}<span>More</span></button>
        <button type="button" class="qs-record-go ss-tinted" data-hue="red">${white("record")}<span></span><kbd>Enter</kbd></button>
      </div>`;
    const $ = (sel) => el.querySelector(sel);
    const { recordSound, recordVoice, recordCamera, recordClicks, recordWay, recordCount, recordSmooth } = settings;
    const how = { way: recordWay, recordSound, recordVoice, recordCamera, recordClicks, recordCount, recordSmooth };
    let face = settings.recordFace;
    let level = 0;
    let camera = "";
    const ways = [...el.querySelectorAll("[data-way]")];
    const chosen = (name, value) => {
      for (const b of el.querySelectorAll(`[data-${name}]`)) b.setAttribute("aria-checked", String(b.dataset[name] === String(value)));
    };
    const saysOf = ({ id, on, off }) => {
      if (id === "recordSound" && how.way === "screen" && how[id]) return SCREEN_SOUND;
      if (!how[id]) return off;
      if (id === "recordVoice" && level < 0) return "No microphone found";
      if (id === "recordVoice" && level > 0.12) return "We hear you";
      if (id === "recordCamera" && camera === "lost") return "No camera found";
      return on;
    };
    const show = () => {
      for (const way of ways) {
        const on = way.dataset.way === how.way;
        way.setAttribute("aria-checked", String(on));
        way.tabIndex = on ? 0 : -1;
      }
      for (const b of el.querySelectorAll("[data-with]")) b.setAttribute("aria-checked", String(how[b.dataset.with]));
      for (const part of PARTS) {
        const small = $(`[data-with="${part.id}"] > small`);
        if (small.textContent !== saysOf(part)) small.textContent = saysOf(part);
      }
      $(".qs-record-you").hidden = !how.recordCamera;
      chosen("shape", face.shape);
      chosen("size", face.size);
      chosen("count", how.recordCount);
      $(".qs-record-go > span").textContent = WAYS.find((w) => w.id === how.way).go;
    };

    // ── You, before it begins ──
    let looks = false;
    async function look() {
      const wants = { camera: how.recordCamera, voice: how.recordVoice };
      if (!wants.camera) dropBubble({ gently: true });
      if (!wants.camera && !wants.voice && !looks) return;
      if (!looks) {
        looks = true;
        await sendMessage({ type: "record-look" });
        if (open !== end) return;
        hears.level = (now) => {
          level = now < 0 ? now : Math.max(now, level * 0.8);
          $(".qs-record-level").style.setProperty("--level", String(Math.max(0, level)));
          show();
        };
        hears.camera = (now) => {
          camera = now;
          if (["coming", "on"].includes(now) && how.recordCamera) showBubble({ room: filmRoom, onAway: () => flip("recordCamera") });
          else dropBubble({ gently: true });
          show();
        };
        return look();
      }
      tell({ look: wants });
    }

    const end = (answer) => {
      if (open !== end) return;
      open = null;
      window.removeEventListener("keydown", onKey, true);
      chrome.storage.onChanged.removeListener(onSettings);
      hears.level = hears.camera = null;
      host.inert = true;
      // Going on, the camera stays on: to the recording it is the same one.
      if (!answer || answer.way === "area") {
        dropBubble({ gently: !!answer });
        if (looks) tell({ over: true });
        hangUp();
      }
      // At once when a picture is about to be taken: it must not be in it.
      if (answer === undefined) host.remove();
      else liquidLeave(el).then(() => host.remove());
      resolve(answer);
    };
    function onSettings(changes) {
      let mine = false;
      for (const id of ASKED)
        if (changes[id] && how[id] !== (changes[id].newValue === true)) {
          how[id] = changes[id].newValue === true;
          camera = "";
          mine = true;
        }
      if (changes.recordFace) face = changes.recordFace.newValue;
      if (mine) look();
      show();
    }
    function onKey(e) {
      const here = host.shadowRoot.activeElement;
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === "Escape") end(null);
      else if (e.key === "Enter" && !(here && here.matches("button:not([data-way], .qs-record-go)"))) end(how);
      else if (by && here?.dataset.way) {
        const at = WAYS.findIndex((w) => w.id === how.way);
        how.way = WAYS[(at + by + WAYS.length) % WAYS.length].id;
        show();
        ways.find((w) => w.tabIndex === 0).focus();
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    function flip(id) {
      how[id] = !how[id];
      level = 0;
      if (id === "recordCamera") camera = "";
      show();
      if (!ASKED.includes(id)) return;
      setSettings({ [id]: how[id] });
      look();
    }
    el.addEventListener("click", (e) => {
      const { way, with: id, shape, size, count } = e.target.closest("button")?.dataset || {};
      if (way) how.way = way;
      if (count) how.recordCount = Number(count);
      if (shape || size) {
        face = { ...face, ...(shape ? { shape } : { size: Number(size) }) };
        changeFace(shape ? { shape } : { size: Number(size) });
      }
      if (id) return flip(id);
      show();
    });
    for (const way of ways) way.ondblclick = () => end(how);
    $(".qs-record-more").onclick = () => {
      const fine = $(".qs-record-fine");
      fine.hidden = !fine.hidden;
      $(".qs-record-more").setAttribute("aria-expanded", String(!fine.hidden));
      $(".qs-record-foot").scrollIntoView({ block: "nearest" }); // in a low window
    };
    $(".qs-record-go").onclick = () => end(how);
    $(".qs-record-no").onclick = () => end(null);
    window.addEventListener("keydown", onKey, true);
    chrome.storage.onChanged.addListener(onSettings);
    open = end;
    show();
    applyElementTheme(el, currentUserTheme);
    jellyIn(el);
    $(".qs-record-go").focus({ preventScroll: true });
    look();
  });
}

/** Something else begins: it goes away without a word. */
export const closeHow = () => open?.();
