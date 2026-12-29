/**
 * The smart features on a page: a script of its own, which only is where one
 * of them is turned on (worker.js puts it there). It runs in every frame.
 */
import { getSettings } from "../settings.js";
import { stillHere, whenGone } from "../shared.js";
import { mountGifCount } from "./gifs.js";
import { mountHide } from "./hide.js";
import { mountImageKey } from "./imageKey.js";
import { mountSpeed } from "./speed.js";
import { mountVoice } from "./voice.js";

/**
 * After an update a page that stayed open has the old script as well, and two
 * would set one video's speed. The new one says it is here; the old one goes.
 */
const HERE = "ss-smart-here";

function begin() {
  dispatchEvent(new CustomEvent(HERE));
  const hide = mountHide();
  const speed = mountSpeed();
  const voice = mountVoice();
  const parts = [hide, speed, voice, mountGifCount(), mountImageKey()];
  let on = {}; // which of them it has been told are on
  const read = async () => {
    if (!stillHere()) return;
    const settings = await getSettings();
    for (const part of parts) {
      try {
        part.update(settings);
      } catch (err) {
        console.debug("SwiftSelect: not on this page", err);
      }
    }
    on = { hideLive: settings.hideLive, videoSpeed: settings.videoSpeed };
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && stillHere() && Object.keys(changes).some((k) => /^(?:hide|speed|video|voice|imageKey|gif(?:Count|Auto))/.test(k) && k !== "speedLast")) read();
  });
  whenGone(() => parts.forEach((part) => part.stop()));
  addEventListener(HERE, () => {
    if (!stillHere()) parts.forEach((part) => part.stop({ handed: true }));
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type === "ss-smart") {
      const { does } = message;
      if (does === "pick" && window === top) hide.pick();
      if (does === "speed") speed.set(message.to);
      const now = speed.now();
      if (does === "state" && window !== top && !now && !voice.count() && !hide.count()) return false; // another frame knows more
      reply({ hidden: hide.count(), speed: now, voices: voice.count(), on });
    }
    if (message?.type === "ss-voice-save") voice.saveAt(message.all);
    return false;
  });
  read();
  return { parts };
}

if (stillHere()) window.__swiftSmart ||= begin();
