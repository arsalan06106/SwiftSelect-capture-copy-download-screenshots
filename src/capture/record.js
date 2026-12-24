/**
 * Recording this tab, seen from the page: a question before it (recordBar.js),
 * a short countdown, and a message after it. In between, nothing of
 * SwiftSelect is in the picture but the rings that show clicks (film.js).
 */
import { sendMessage } from "../shared.js";
import { getSettings, setSettings } from "../settings.js";
import { clock } from "../record/video.js";
import { filmWithoutShelf, hideShelf } from "../clips/stage.js";
import { bead } from "../icons/index.js";
import { askHow } from "./recordBar.js";
import { clearStage, showFilming } from "./film.js";

const ui = () => window.SwiftSelect.ui;

const WHY_NOT = {
  "no-access": ["Click the SwiftSelect icon first", "Chrome asks for that before a tab can be recorded"],
  busy: ["Already recording", "Click the SwiftSelect icon to stop it"],
  "no-type": ["This Chrome cannot record", "Update Chrome, then try again"],
  "no-voice": ["The microphone cannot be used", "Connect it and allow it, or turn Voice off"],
  "no-area": ["This Chrome cannot record an area", "Record the whole tab instead"],
};
function refuse({ reason }) {
  const [says, detail] = WHY_NOT[reason] || ["This tab could not be recorded", "Reload the page, then try again"];
  ui().setStatus(says, 5000, "error", false, { detail });
}

export async function recordTab() {
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
  const may = await sendMessage({ type: "record-may" });
  if (!may.success) return refuse(may);
  const { recordSound, recordVoice, recordClicks } = await getSettings();
  const how = await askHow({ recordSound, recordVoice, recordClicks });
  if (how === undefined) return;
  if (!how) return ui().setStatus("Recording Canceled", 1200, "info", false, { icon: "close" });
  setSettings({ recordSound: how.recordSound, recordClicks: how.recordClicks });
  if (!how.area) return begin(how);
  // Chosen like any other area; what comes of it is recordArea().
  chosen = how;
  await hideShelf();
  ui().ensureUi({ toolbar: false });
  window.SwiftSelect.events.addListeners("film");
}

let chosen = null; // how it was asked for, while the area is being chosen
export const recordArea = (area) => begin(chosen, area);

async function begin({ recordSound, recordVoice, recordClicks }, area = null) {
  const px = devicePixelRatio;
  const page = { area, clicks: recordClicks };
  const ready = await sendMessage({
    type: "record-open",
    width: innerWidth * px,
    height: innerHeight * px,
    area: area && { left: area.left * px, top: area.top * px, width: area.width * px, height: area.height * px },
    sound: recordSound,
    voice: recordVoice,
    title: document.title,
    page,
  });
  if (!ready.success) return refuse(ready);
  showFilming({ state: "ready", ...page });
  ui().startTimedCountdown(
    3,
    async () => {
      filmWithoutShelf(true);
      await ui().hideUiForCapture();
      const begun = await sendMessage({ type: "record-begin" });
      if (begun.success) return;
      clearStage();
      filmWithoutShelf(false);
      ui().setStatus("This tab could not be recorded", 5000, "error");
    },
    {
      title: "Recording Starts",
      says: "Click the SwiftSelect icon to pause or stop",
      canceled: "Recording Canceled",
      onCancel: () => {
        clearStage();
        sendMessage({ type: "record-cancel" });
      },
    },
  );
}

/** How the recording of this page goes, as the service worker tells it. */
export function filming(how) {
  showFilming(how);
  return { success: true };
}

/** The recorder is done: { id, seconds, size, file, kept, why } or { failed }. */
export function sayRecorded({ failed, id, seconds, size, file, kept, why }) {
  clearStage();
  filmWithoutShelf(false);
  if (failed) {
    ui().setStatus("The recording could not be saved", 5000, "error");
    return { success: true };
  }
  const open = { label: "Watch and trim", icon: bead("play"), onClick: () => sendMessage({ type: "open-gallery", id }) };
  const save = { label: "Download", icon: bead("download"), onClick: () => sendMessage({ type: "save-recording", id }) };
  ui().setStatus(file ? "Recording Saved" : "Saved to Gallery", 7000, "saved", false, {
    icon: file ? "" : "film",
    detail: { length: clock(seconds), format: "mp4", bytes: size, warn: why === "disk" && "Disk full" },
    keys: [...(file ? [] : [save]), ...(kept ? [open] : [])],
  });
  return { success: true };
}
