/**
 * Asks for the microphone, or for the camera (?for=camera), the one time it is
 * turned on without Chrome's yes: the recorder (src/record/recorder.js) has no
 * window Chrome could ask in. What is heard here is let go at once; the camera
 * shows the person to themselves until the window closes.
 */
import { hydrateIcons, bead } from "./src/pageKit.js";
import { jellyIn, softKeys } from "./src/jelly.js";
import { play } from "./src/icons/index.js";
import { setSettings } from "./src/settings.js";

const $ = (id) => document.getElementById(id);
const SETTINGS = `chrome://settings/content/siteDetails?site=${encodeURIComponent(location.origin)}`;

const KINDS = {
  microphone: {
    sign: "mic",
    wants: { audio: true },
    setting: "recordVoice",
    where: "Your voice goes into the recordings you make with Voice on, and stays on this computer.",
    granted: ["Your voice is on", "Turn it off again beside Sound, before you record.", ""],
  },
  camera: {
    sign: "webcam",
    wants: { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } },
    setting: "recordCamera",
    where: "Your picture goes into the recordings you make with Camera on, and stays on this computer.",
    granted: ["This is you in the film", "The key beside Camera chooses the corner.", "Done"],
  },
};
const name = new URLSearchParams(location.search).get("for") === "camera" ? "camera" : "microphone";
const kind = KINDS[name];

const SAYS = {
  prompt: [`Allow the ${name}`, "Chrome asks you at the top of this window. Choose Allow.", "Ask me again"],
  denied: ["Chrome keeps it off", `The ${name} is blocked for SwiftSelect. Set it to Allow in Chrome's settings, then come back.`, "Open the setting"],
  none: [`No ${name} found`, "Connect one, then try again.", "Try again"],
  busy: [`The ${name} is busy`, "Another program is using it. Close that one, then try again.", "Try again"],
  granted: kind.granted,
};
let how = "";
function show(next) {
  if (how === next) return;
  how = next;
  const [title, says, key] = SAYS[next];
  $("title").textContent = title;
  $("says").textContent = says;
  $("yes").textContent = key;
}

/** The voice needs no more than a check mark; a face wants to be looked at. */
function welcome(stream) {
  show("granted");
  $("no").hidden = true;
  if (name === "camera") {
    const video = Object.assign(document.createElement("video"), { srcObject: stream, muted: true, autoplay: true, playsInline: true });
    $("sign").replaceChildren(video);
    $("yes").focus();
    return;
  }
  stream.getTracks().forEach((t) => t.stop());
  $("sign").innerHTML = bead("check", "", "green");
  jellyIn($("sign"), { from: "0.4 0.4" });
  document.querySelector(".mic-keys").hidden = true;
  setTimeout(() => window.close(), 1600);
}

let asking = false;
async function ask() {
  if (asking || how === "granted") return;
  asking = true;
  if (how !== "denied") show("prompt");
  try {
    const stream = await navigator.mediaDevices.getUserMedia(kind.wants);
    await setSettings({ [kind.setting]: true });
    welcome(stream);
  } catch (err) {
    const { state } = await navigator.permissions.query({ name });
    show({ NotFoundError: "none", NotReadableError: "busy" }[err.name] || (state === "denied" ? "denied" : "prompt"));
  } finally {
    asking = false;
  }
}

$("yes").addEventListener("click", () => {
  if (how === "granted") window.close();
  else if (how === "denied") chrome.tabs.create({ url: SETTINGS });
  else ask();
});
$("no").addEventListener("click", () => window.close());
// Allowed in Chrome's settings meanwhile.
navigator.permissions.query({ name }).then((now) => (now.onchange = () => now.state === "granted" && ask()));

$("sign").innerHTML = bead(kind.sign);
$("where").textContent = kind.where;
hydrateIcons();
softKeys(document);
play($("sign"), 1200);
ask();
