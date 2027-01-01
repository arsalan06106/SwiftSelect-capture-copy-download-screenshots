/**
 * Recording this tab, or the screen, seen from the page: a question before it (recordBar.js),
 * a short countdown, and a message after it. What is on the page in between,
 * and what of it goes into the film, is film.js.
 */
import { sendMessage } from "../shared.js";
import { getSettings, setSettings } from "../settings.js";
import { clock } from "../record/video.js";
import { filmWithoutShelf, hideShelf } from "../clips/stage.js";
import { bead } from "../icons/index.js";
import { askHow } from "./recordBar.js";
import { clearStage, filmRoom, showFilming } from "./film.js";
import { dropBubble, showBubble } from "./bubble.js";
import { hangUp } from "./line.js";

const ui = () => window.SwiftSelect.ui;

const WHY_NOT = {
  "no-access": ["Click the SwiftSelect icon first", "Chrome asks for that before a tab can be recorded"],
  busy: ["Already recording", "Click the SwiftSelect icon to stop it"],
  "no-type": ["This Chrome cannot record", "Update Chrome, then try again"],
  "no-voice": ["The microphone cannot be used", "Connect it and allow it, or turn Voice off"],
  "no-screen": ["This Chrome cannot record the screen", "Record the whole tab instead"],
  "no-screen-system": ["The system keeps the screen from Chrome", "Allow screen recording for Chrome in the system's settings"],
  "no-picture": ["Nothing came from that window", "Bring it to the front, then try again"],
  "no-area": ["This Chrome cannot record an area", "Record the whole tab instead"],
};
function refuse({ reason }) {
  const [says, detail] = WHY_NOT[reason] || ["This tab could not be recorded", "Reload the page, then try again"];
  ui().setStatus(says, 5000, "error", false, { detail });
}

const FACELESS = "Without you: the camera cannot be used";

const canceled = () => ui().setStatus("Recording Canceled", 1200, "info", false, { icon: "close" });

/** What the recorder has to know, from what was chosen. */
const askedOf = (how) => ({ sound: how.recordSound, voice: how.recordVoice, camera: how.recordCamera, smooth: how.recordSmooth });

/** A film of the screen goes on with whichever page is in front: the one left behind shows nobody. */
let counting = false;
document.addEventListener("visibilitychange", () => {
  if (!counting || document.visibilityState !== "hidden") return;
  counting = false;
  dropBubble();
  hangUp();
});

/** Called off before it began: you are off the page as well. */
function letGo() {
  counting = false;
  clearStage();
  dropBubble();
  hangUp();
  filmWithoutShelf(false);
}

/** The countdown somebody chose, then the film. */
function countDown(seconds, { says, failed, now = false }) {
  const begin = async () => {
    filmWithoutShelf(true);
    await ui().hideUiForCapture();
    const begun = await sendMessage({ type: "record-begin" });
    if (begun.success) return;
    letGo();
    failed();
  };
  if (!seconds) return begin();
  ui().startTimedCountdown(seconds, begin, {
    title: "Recording Starts",
    says,
    canceled: "Recording Canceled",
    now,
    onCancel: () => {
      letGo();
      sendMessage({ type: "record-cancel" });
    },
  });
}

/**
 * Chrome's own picker says what is filmed. The countdown here is for whoever
 * stays on this page; the recorder begins by itself if it was left.
 */
async function beginScreen(how) {
  const ready = await sendMessage({ type: "record-screen", ...askedOf(how), clicks: how.recordClicks, seconds: how.recordCount });
  if (!ready.success) {
    letGo();
    return ready.reason === "called-off" ? canceled() : refuse(ready);
  }
  counting = true;
  if (how.recordCamera && ready.face !== "lost") showBubble({ room: filmRoom });
  const mute = how.recordSound && !ready.sound;
  countDown(how.recordCount, {
    says: ready.face === "lost" ? FACELESS : mute ? "Without sound: Chrome gave none" : "Go anywhere: it films on. Enter begins now",
    failed: canceled, // the sharing was stopped meanwhile
    now: true,
  });
}

export async function recordTab() {
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
  const may = await sendMessage({ type: "record-may" });
  if (!may.success) return refuse(may);
  const how = await askHow(await getSettings());
  if (how === undefined) return;
  if (!how) return canceled();
  const { way, recordSound, recordClicks, recordCount, recordSmooth } = how;
  setSettings({ recordSound, recordClicks, recordCount, recordSmooth, recordWay: way });
  if (way === "screen") return beginScreen(how);
  if (way === "tab") return begin(how);
  // Chosen like any other area; what comes of it is recordArea().
  chosen = how;
  await hideShelf();
  ui().ensureUi({ toolbar: false });
  window.SwiftSelect.events.addListeners("film");
}

let chosen = null; // how it was asked for, while the area is being chosen
export const recordArea = (area) => begin(chosen, area);

async function begin(how, area = null) {
  const px = devicePixelRatio;
  const page = { area, clicks: how.recordClicks };
  const ready = await sendMessage({
    type: "record-open",
    width: innerWidth * px,
    height: innerHeight * px,
    area: area && { left: area.left * px, top: area.top * px, width: area.width * px, height: area.height * px },
    ...askedOf(how),
    title: document.title,
    page,
  });
  if (!ready.success) {
    letGo();
    return refuse(ready);
  }
  showFilming({ state: "ready", ...page });
  if (how.recordCamera && ready.face !== "lost") showBubble({ room: filmRoom });
  countDown(how.recordCount, {
    says: ready.face === "lost" ? FACELESS : "Stop and draw from the bar that comes. It is not in the film",
    failed: () => ui().setStatus("This tab could not be recorded", 5000, "error"),
  });
}

/** How the recording of this page goes, as the service worker tells it. */
export async function filming(how) {
  if (how.faceless) ui().sayInCountdown(FACELESS);
  else await showFilming(how);
  return { success: true };
}

/** The recorder is done, or `part` of the way there: { id, seconds, size, file, kept, why, faceless } or { failed }. */
export function sayRecorded({ part, failed, id, seconds, size, file, kept, why, faceless }) {
  if (part) {
    ui().showProgressStatus({ title: "Finishing the recording", words: "So that every phone plays it" });
    ui().updateProgressStatus(Math.min(99, part * 100), 100);
    return { success: true };
  }
  letGo();
  if (failed) {
    ui().setStatus("The recording could not be saved", 5000, "error");
    return { success: true };
  }
  const open = { label: "Watch and trim", icon: bead("play"), onClick: () => sendMessage({ type: "open-gallery", id }) };
  const save = { label: "Download", icon: bead("download"), onClick: () => sendMessage({ type: "save-recording", id }) };
  ui().setStatus(file ? "Recording Saved" : "Saved to Gallery", 7000, "saved", false, {
    icon: file ? "" : "film",
    detail: { length: clock(seconds), format: "mp4", bytes: size, warn: why === "disk" ? "Disk full" : faceless && "Camera missing" },
    keys: [...(file ? [] : [save]), ...(kept ? [open] : [])],
  });
  return { success: true };
}
