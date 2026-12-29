/**
 * Voice messages as files, on Messenger, Facebook, Instagram and
 * Telegram. A small key comes beside the message the pointer is on. Its sound
 * is asked of voiceHook.js; one that was not played yet is started without a
 * sound for a moment, so that the site brings it.
 */
import { toWav } from "./wav.js";
import { sendMessage } from "../shared.js";
import { raise } from "../top.js";
import { whileSaved } from "./saveKey.js";

const SITES = /(^|\.)(?:facebook\.com|messenger\.com|instagram\.com|telegram\.org)$/;
const LONGEST = 3600;
const PLAY = 'button, [role="button"], .play, [data-icon*="play"]';

/** "1:07" → 67 */
const secondsOf = (text) => {
  const m = /(?:^|\D)(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?!\d)/.exec(text || "");
  return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
};

/** The slider of a film, its sound or its time: that is no voice message. A chat lying over a film is not part of it. */
function isOfFilm(slider) {
  if (/volume/i.test(slider.getAttribute("aria-label") || "") || slider.getAttribute("aria-orientation") === "vertical") return true;
  const r = slider.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  for (let up = slider.parentElement; up && up !== document.body; up = up.parentElement) {
    for (const v of up.getElementsByTagName("video")) {
      const film = v.getBoundingClientRect();
      if (x >= film.left && x <= film.right && y >= film.top && y <= film.bottom) return true;
    }
    if (getComputedStyle(up).position === "fixed") return false;
  }
  return false;
}

/** The voice message an element belongs to: { box, seconds, play }, or null. */
export function voiceAt(el) {
  for (let box = el, i = 0; box?.nodeType === 1 && i < 9; box = box.parentElement, i++) {
    const r = box.getBoundingClientRect();
    if (r.width > 620 || r.height > 220) return null;
    if (box.querySelector("video")) return null;
    const slider = box.matches('[role="slider"], audio-element, .voice-message, .audio') ? box : box.querySelector('[role="slider"], input[type="range"], audio, .waveform, .audio-waveform');
    const play = slider && [...box.querySelectorAll(PLAY)].find((b) => b !== slider);
    if (!slider || !play || r.width < 90) continue;
    if (isOfFilm(slider)) return null;
    const said = Number(slider.getAttribute("aria-valuemax"));
    const written = secondsOf(slider.getAttribute("aria-valuetext")?.split("/").pop()) || secondsOf(box.innerText);
    const seconds = said > 0 && said <= LONGEST && said !== 100 ? said : written;
    if (seconds > 0) return { box, seconds, play: play.closest('button, [role="button"]') || play };
  }
  return null;
}

export function mountVoice() {
  let on = false;
  let wav = false;
  let key = null;
  let at = null;
  let under = null;
  let leaving = 0;
  let saved = 0;

  const ask = (seconds, quiet) =>
    new Promise((done) => {
      const hear = (e) => {
        const said = JSON.parse(e.detail || "{}");
        if ("asked" in said ? said.asked !== seconds || quiet : Math.abs(said.seconds - seconds) > 1.05) return;
        finish(said.url || "");
      };
      const finish = (url) => {
        clearTimeout(late);
        document.removeEventListener("ss-voice-have", hear);
        done(url);
      };
      const late = setTimeout(finish, quiet ? 6000 : 600, "");
      document.addEventListener("ss-voice-have", hear);
      document.dispatchEvent(new CustomEvent("ss-voice-ask", { detail: JSON.stringify({ seconds, quiet }) }));
    });

  async function save(voice, number = 0) {
    let url = await ask(voice.seconds, false);
    if (!url) {
      const came = ask(voice.seconds, true);
      voice.play.click();
      url = await came;
    }
    if (!url) return false;
    const day = new Date();
    const stamp = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")} ${String(day.getHours()).padStart(2, "0")}.${String(day.getMinutes()).padStart(2, "0")}.${String(day.getSeconds()).padStart(2, "0")}`;
    const name = `Voice message ${stamp}${number ? ` (${number})` : ""}`;
    const own = url.startsWith("blob:") || wav ? await fetch(url).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null;
    if (!own) return !!(await sendMessage({ type: "smart-save", url, name, kind: "voice" }))?.success;
    const blob = wav ? await toWav(own).catch(() => own) : own;
    const data = await new Promise((done) => {
      const r = new FileReader();
      r.onload = () => done(r.result);
      r.readAsDataURL(blob);
    });
    return !!(await sendMessage({ type: "smart-save", url: data, name, kind: "voice" }))?.success;
  }

  function show(voice) {
    clearTimeout(leaving);
    if (at?.box === voice.box && key?.host.isConnected) return;
    at = voice;
    key ||= whileSaved({ label: "Save this voice message", onPress: () => save(at).then((ok) => (ok && saved++, ok)) });
    const r = voice.box.getBoundingClientRect();
    const x = r.right + 44 < innerWidth ? r.right + 6 : r.left - 42;
    key.place(Math.max(4, x), r.top + r.height / 2 - 18);
    raise(key.host);
    key.come();
  }
  const over = (e) => {
    if (e.composedPath()[0]?.closest?.('[data-qs-role="qs-save-key"]')) return clearTimeout(leaving);
    const voice = voiceAt(e.composedPath()[0]);
    if (voice) return show(voice);
    clearTimeout(leaving);
    leaving = setTimeout(hide, 380);
  };
  const hide = () => {
    at = null;
    key?.go();
  };
  const menu = (e) => (under = voiceAt(e.composedPath()[0]));

  function every() {
    const found = new Map();
    for (const s of document.querySelectorAll('[role="slider"], audio-element, .voice-message')) {
      const voice = voiceAt(s);
      if (voice) found.set(voice.box, voice);
    }
    return [...found.values()];
  }

  function stop() {
    if (!on) return;
    on = false;
    removeEventListener("pointerover", over, true);
    removeEventListener("contextmenu", menu, true);
    removeEventListener("scroll", hide, true);
    key?.host.remove();
    key = null;
  }
  return {
    stop,
    update(settings) {
      wav = settings.voiceWav;
      if (!settings.voiceSave || !SITES.test(location.hostname)) return stop();
      if (on) return;
      on = true;
      addEventListener("pointerover", over, true);
      addEventListener("contextmenu", menu, true);
      addEventListener("scroll", hide, { capture: true, passive: true });
    },
    count: () => (on ? every().length : 0),
    async saveAt(all) {
      if (!on) return;
      if (!all) {
        if (!under) return;
        show(under);
        return key.press();
      }
      let n = 0;
      for (const voice of every()) await save(voice, ++n);
    },
  };
}
