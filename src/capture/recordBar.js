/**
 * What to record, asked once before it begins: the whole tab, an area, or the
 * screen or a window (Chrome then asks which), with its sound, your voice and your clicks, or without. Enter begins at once,
 * so for most recordings it is one key.
 *
 *   const how = await askHow({ recordSound, recordVoice, recordClicks, recordWay });
 *   how  { way, recordSound, recordVoice, recordClicks }; null when called off, and
 *        undefined when something else began meanwhile
 */
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { attachTooltip, hideCustomTooltip } from "../tooltip.js";
import { bead, white } from "../icons/index.js";
import { jellyIn } from "../jelly.js";
import { liquidLeave } from "../motion.js";
import { setSettings } from "../settings.js";

let open = null;

const WAYS = [
  { id: "tab", icon: "tab", label: "Whole tab", says: "This tab, also when you look at another", go: "Record" },
  { id: "area", icon: "region", label: "An area", says: "A part of this tab", go: "Choose the area" },
  { id: "screen", icon: "screen", label: "Screen or window", says: "Goes with you: other tabs, other programs", go: "Choose what" },
];
/** Chrome on Linux has no sound of a screen or a window to give. */
const SILENT = /linux/i.test(navigator.userAgentData?.platform || navigator.platform) && !/android/i.test(navigator.userAgent);
const SCREEN_SOUND = SILENT ? "On Linux only a tab has sound: choose one in Chrome's window" : "Turn on the sound in Chrome's window as well";
/** Voice is the setting itself: it only stays on when Chrome allows the microphone. */
const SWITCHES = [
  { id: "recordSound", icon: "sound", label: "Sound", says: "What the tab plays goes into it" },
  { id: "recordVoice", icon: "mic", label: "Voice", says: "Your microphone goes into it" },
  { id: "recordClicks", icon: "cursor", label: "Clicks", says: "A ring shows where you click" },
];

export function askHow(settings) {
  closeHow();
  return new Promise((resolve) => {
    const { host, el } = makeShadowOverlay("qs-record");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Record");
    el.innerHTML = `
      <div class="qs-record-ways" role="radiogroup" aria-label="What to record">
        ${WAYS.map(({ id, icon, label }) => `<button type="button" role="radio" data-way="${id}">${bead(icon)}<span>${label}</span></button>`).join("")}
      </div>
      <div class="qs-record-with">
        ${SWITCHES.map(({ id, icon, label }) => `<button type="button" role="switch" data-with="${id}">${bead(icon)}<span>${label}</span></button>`).join("")}
      </div>
      <button type="button" class="qs-record-go ss-tinted" data-hue="red">${white("record")}<span>Record</span><kbd>Enter</kbd></button>
      <button type="button" class="qs-record-no" aria-label="Cancel">${bead("close")}</button>`;
    const { recordSound, recordVoice, recordClicks, recordWay } = settings;
    const how = { way: recordWay, recordSound, recordVoice, recordClicks };
    const ways = [...el.querySelectorAll("[data-way]")];
    const show = () => {
      for (const way of ways) {
        const on = way.dataset.way === how.way;
        way.setAttribute("aria-checked", String(on));
        way.tabIndex = on ? 0 : -1;
      }
      for (const { id } of SWITCHES) el.querySelector(`[data-with="${id}"]`).setAttribute("aria-checked", String(how[id]));
      el.querySelector(".qs-record-go > span").textContent = WAYS.find((w) => w.id === how.way).go;
    };
    const end = (answer) => {
      if (open !== end) return;
      open = null;
      hideCustomTooltip();
      window.removeEventListener("keydown", onKey, true);
      chrome.storage.onChanged.removeListener(onSettings);
      host.inert = true;
      // At once when a picture is about to be taken: it must not be in it.
      if (answer === undefined) host.remove();
      else liquidLeave(el).then(() => host.remove());
      resolve(answer);
    };
    function onSettings({ recordVoice }) {
      if (!recordVoice) return;
      how.recordVoice = recordVoice.newValue === true;
      show();
    }
    function onKey(e) {
      const here = host.shadowRoot.activeElement;
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === "Escape") end(null);
      else if (e.key === "Enter" && !here?.matches("[data-with], .qs-record-no")) end(how);
      else if (by && here?.dataset.way) {
        const at = WAYS.findIndex((w) => w.id === how.way);
        how.way = WAYS[(at + by + WAYS.length) % WAYS.length].id;
        show();
        ways.find((w) => w.tabIndex === 0).focus();
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    for (const way of ways) {
      const { label, says } = WAYS.find((w) => w.id === way.dataset.way);
      attachTooltip(way, label, says, "", 450);
      way.onclick = () => {
        how.way = way.dataset.way;
        show();
      };
    }
    for (const { id, label, says } of SWITCHES) {
      const key = el.querySelector(`[data-with="${id}"]`);
      attachTooltip(key, label, () => (id === "recordSound" && how.way === "screen" ? SCREEN_SOUND : says), "", 450);
      key.onclick = () => {
        how[id] = !how[id];
        show();
        if (id === "recordVoice") setSettings({ recordVoice: how.recordVoice });
      };
    }
    el.querySelector(".qs-record-go").onclick = () => end(how);
    el.querySelector(".qs-record-no").onclick = () => end(null);
    window.addEventListener("keydown", onKey, true);
    chrome.storage.onChanged.addListener(onSettings);
    open = end;
    show();
    applyElementTheme(el, currentUserTheme);
    jellyIn(el, { from: "0.7 0.5" });
    el.querySelector(".qs-record-go").focus({ preventScroll: true });
  });
}

/** Something else begins: it goes away without a word. */
export const closeHow = () => open?.();
