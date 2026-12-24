/**
 * Asks for the microphone, the one time Voice is turned on without it: the
 * recorder (src/record/recorder.js) has no window Chrome could ask in. What
 * is heard here is let go at once.
 */
import { hydrateIcons, bead } from "./src/pageKit.js";
import { jellyIn, softKeys } from "./src/jelly.js";
import { play } from "./src/icons/index.js";
import { setSettings } from "./src/settings.js";

const $ = (id) => document.getElementById(id);
const SETTINGS = `chrome://settings/content/siteDetails?site=${encodeURIComponent(location.origin)}`;

const SAYS = {
  prompt: ["Allow the microphone", "Chrome asks you at the top of this window. Choose Allow.", "Ask me again"],
  denied: ["Chrome keeps it off", "The microphone is blocked for SwiftSelect. Set it to Allow in Chrome's settings, then come back.", "Open the setting"],
  none: ["No microphone found", "Connect one, then try again.", "Try again"],
  granted: ["Your voice is on", "Turn it off again beside Sound, before you record.", ""],
};
let how = "";
function show(next) {
  if (how === next) return;
  how = next;
  const [title, says, key] = SAYS[next];
  $("title").textContent = title;
  $("says").textContent = says;
  $("yes").textContent = key;
  if (next !== "granted") return;
  $("sign").innerHTML = bead("check", "", "green");
  jellyIn($("sign"), { from: "0.4 0.4" });
  document.querySelector(".mic-keys").hidden = true;
}

let asking = false;
async function ask() {
  if (asking || how === "granted") return;
  asking = true;
  if (how !== "denied") show("prompt");
  try {
    const heard = await navigator.mediaDevices.getUserMedia({ audio: true });
    heard.getTracks().forEach((t) => t.stop());
    await setSettings({ recordVoice: true });
    show("granted");
    setTimeout(() => window.close(), 1600);
  } catch (err) {
    const { state } = await navigator.permissions.query({ name: "microphone" });
    show(err.name === "NotFoundError" ? "none" : state === "denied" ? "denied" : "prompt");
  } finally {
    asking = false;
  }
}

$("yes").addEventListener("click", () => (how === "denied" ? chrome.tabs.create({ url: SETTINGS }) : ask()));
$("no").addEventListener("click", () => window.close());
// Allowed in Chrome's settings meanwhile.
navigator.permissions.query({ name: "microphone" }).then((now) => (now.onchange = () => now.state === "granted" && ask()));

hydrateIcons();
softKeys(document);
play($("sign"), 1200);
ask();
