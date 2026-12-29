/**
 * What works on the web pages themselves, in the side panel: a page of its own
 * for each, reached from the list of the Settings, with all it can do in reach. It asks the script of the page in
 * front what is hidden there, how fast its video is, which voices are in view.
 *
 *   mountSmart(root) → { look(tab), show(key) }   `key`: "hideLive", "videoSpeed" or "voiceSave"
 */
import { bead, toast } from "../pageKit.js";
import { pointAt } from "../icons/index.js";
import { getSettings, setSettings } from "../settings.js";
import { chordName } from "./chord.js";
import { bindForm, hideForm, speedForm, switchRow } from "./forms.js";
import { mountDial } from "./dial.js";
import { SPEED_LEAST, SPEED_MOST } from "./settings.js";

const FEATURES = { hideLive: ["Hide private details", "hide"], videoSpeed: ["Video speed and save", "speed"], voiceSave: ["Save voice messages", "mic"] };
const hostOf = (url) => URL.parse(url || "")?.hostname.replace(/^www\./, "") || "";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function mountSmart(root) {
  const head = (key) => `<header class="sm-head"><p data-says="${key}" role="status"></p><button type="button" class="ss-switch" role="switch" data-set="${key}" aria-label="${FEATURES[key][0]}"></button></header>`;
  root.innerHTML = `<div class="set-top"><button type="button" class="sg-round" data-go="set" aria-label="All settings">${bead("prev")}</button><h2></h2><span class="sm-sign"></span></div>
    <section class="sm-pane" data-pane="hideLive"><div class="side-plate">${head("hideLive")}</div><div id="hide-form"></div></section>
    <section class="sm-pane" data-pane="videoSpeed"><div class="side-plate">${head("videoSpeed")}<button type="button" class="btn sm-wide" id="speed-back" hidden>${bead("speed")}<span>Hidden on this page. Show it again</span></button><div id="speed-dial"></div></div><div id="speed-form"></div></section>
    <section class="sm-pane" data-pane="voiceSave"><div class="side-plate">${head("voiceSave")}<div class="sm-rows"><button type="button" class="btn sm-wide" id="voice-all">${bead("download")}<span></span></button>${switchRow("voiceWav", "As WAV", "Every program opens it, but it is bigger. Off, they are saved as they were sent.")}</div></div></section>`;
  const says = (key, text) => (root.querySelector(`[data-says="${key}"]`).textContent = text);
  let tab = null;
  let settings = null;
  let chosen = localStorage.getItem("sideSmart");
  if (!FEATURES[chosen]) chosen = "hideLive";
  const ask = (does, more = {}) => (tab?.id ? chrome.tabs.sendMessage(tab.id, { type: "ss-smart", does, ...more }).catch(() => null) : null);

  function choose(key) {
    if (!FEATURES[key]) key = chosen;
    chosen = key;
    localStorage.setItem("sideSmart", key);
    for (const p of root.querySelectorAll("[data-pane]")) p.hidden = p.dataset.pane !== key;
    root.querySelector(".set-top > h2").textContent = FEATURES[key][0];
    root.querySelector(".sm-sign").innerHTML = bead(FEATURES[key][1]);
    root.closest(".side-view").scrollTop = 0;
    tell();
  }

  const hide = hideForm(root.querySelector("#hide-form"));
  speedForm(root.querySelector("#speed-form"));
  const form = bindForm(root, (s) => {
    settings = s;
    for (const key of Object.keys(FEATURES)) root.querySelector(`[data-pane="${key}"]`).classList.toggle("is-off", !s[key]);
    tell();
  });

  // ── The speed: of the video here or, without one, your own (its key goes there) ──
  let playing = 0;
  let sent = 0;
  let last = 0; // when it was last set from here
  /** Its script is on the page only while it is on: turn it on, and wait for it. */
  async function wake() {
    if (settings.videoSpeed) return;
    form.save({ videoSpeed: true });
    for (let i = 0; i < 25 && !(await ask("state"))?.on?.videoSpeed; i++) await wait(80);
  }
  async function go(speed) {
    pointAt(root, speed);
    await wake();
    const said = await ask("speed", { to: speed });
    playing = said?.speed?.speed || 0;
    if (!playing) form.save({ speedPreferred: speed });
    last = Date.now();
  }
  const dial = mountDial(root.querySelector("#speed-dial"), {
    to(speed) {
      last = Date.now() + 200;
      clearTimeout(sent);
      sent = setTimeout(go, 60, speed);
    },
    async step(way) {
      await wake();
      if (playing) await ask("speed", { to: way < 0 ? "slower" : "faster" });
      else form.save({ speedPreferred: Math.min(SPEED_MOST, Math.max(SPEED_LEAST, Number((settings.speedPreferred + way * settings.speedStep).toFixed(2)))) });
      tell();
    },
  });

  let turn = 0;
  /** What there is on the page now. */
  async function tell() {
    if (!settings || !root.checkVisibility()) return;
    const mine = ++turn;
    const [now, host] = [await ask("state"), hostOf(tab?.url)];
    if (mine !== turn) return;
    if (chosen === "hideLive") {
      says("hideLive", now?.hidden && settings.hideLive ? `${now.hidden} hidden here now. Alt and a click hides or shows one box.` : "Blurred as you use a page, for calls and streams.");
      const row = root.querySelector("#hide-here");
      row.closest(".row").hidden = !host;
      row.setAttribute("aria-checked", String(!settings.hideOff.includes(host)));
      root.querySelector("#hide-here-name").textContent = host ? `On ${host}` : "";
    }
    if (chosen === "videoSpeed" && Date.now() - last > 400) {
      playing = now?.speed?.speed || 0;
      const speed = playing || settings.speedPreferred;
      const own = settings.speedKeys.prefer;
      dial.show(speed, playing ? "this video" : "your own speed");
      pointAt(root, speed);
      root.querySelector("#speed-back").hidden = !(settings.videoSpeed && now?.speed?.hidden);
      says("videoSpeed", !settings.videoSpeed ? "Use the dial, and it is on." : playing ? "From 0.07 to 16 times, on almost any site." : `No video here.${own ? ` ${chordName(own)} takes the next one to your own speed.` : ""}`);
    }
    if (chosen === "voiceSave") {
      const n = now?.voices || 0;
      says("voiceSave", "On Messenger, Facebook, Instagram and Telegram: point at a message for its key.");
      root.querySelector("#voice-all").disabled = !n;
      root.querySelector("#voice-all > span").textContent = n ? `Save all ${n} in view` : "No voice messages in view";
    }
  }
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "voice-all") chrome.tabs.sendMessage(tab.id, { type: "ss-voice-save", all: true }).catch(() => {});
    if (b.id === "speed-back") {
      await ask("speed", { to: "show" });
      form.save({ speedBadge: true });
      tell();
    }
    if (b.id === "hide-here") {
      const { hideOff } = await getSettings();
      const host = hostOf(tab.url);
      setSettings({ hideOff: hideOff.includes(host) ? hideOff.filter((h) => h !== host) : [...hideOff, host] });
    }
    if (b.dataset.do === "pick") {
      if (!hide.now().hideLive) form.save({ hideLive: true });
      // The script comes with the setting; it is asked until it is there.
      let there = false;
      for (let i = 0; i < 20 && !(there = await ask("pick")); i++) await wait(100);
      toast(there ? "Point at a box on the page" : "Nothing can be hidden on this page", { error: !there });
    }
  });
  setInterval(() => !document.hidden && tell(), 1200);
  choose(chosen);
  return {
    show: choose,
    look(now) {
      tab = now;
      tell();
    },
  };
}
