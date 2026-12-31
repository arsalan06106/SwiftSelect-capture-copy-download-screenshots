/**
 * Start a capture on this page. The keyboard, the toolbar, the right-click
 * menu, the popup and the Gallery all end here, with a mode from actions.js.
 */
import { captureVisible, captureLastArea, captureAfterTimer } from "./capture/region.js";
import { captureFullPage, captureFullWidth } from "./capture/fullpage.js";
import { openAnnotationEditor } from "./capture/annotate.js";
import { recordTab } from "./capture/record.js";
import { drawOnPage } from "./capture/drawBar.js";
import { copyArticle, copyPage } from "./capture/article.js";
import { closeHow } from "./capture/recordBar.js";
import { getOutputSettings } from "./capture/utils.js";
import { sendMessage } from "./shared.js";
import { hideShelf } from "./clips/stage.js";
import { learnHabit, noteStep } from "./habit.js";

export const studioOpen = () => !!document.getElementById("swiftselect-annotate-root");

async function select(purpose) {
  // The page is photographed as the toolbar opens, and it opens complete.
  await Promise.all([hideShelf(), getOutputSettings(), learnHabit()]);
  window.SwiftSelect.ui.ensureUi();
  window.SwiftSelect.events.addListeners(purpose);
}

const RUN = {
  region: () => select("picture"),
  text: () => select("text"),
  several: () => select("several"),
  panel: () => select("panel"),
  last: captureLastArea,
  visible: () => captureVisible(),
  full: captureFullPage,
  horizontal: captureFullWidth,
  timer: async () => captureAfterTimer((await getOutputSettings()).delay || 3),
  record: recordTab,
  clipboard: () => sendMessage({ type: "clips-show" }),
  annotate: () => openAnnotationEditor(),
  studio: () => openAnnotationEditor(null, { empty: true }),
  draw: () => drawOnPage(),
  article: () => copyArticle(),
  page: () => copyPage(),
};

/** Modes that wait out the "Delay before capture" setting when asked to. */
const DELAYED = new Set(["visible", "full", "horizontal"]);

/**
 *   delay   honour the delay setting (commands and menus do; a press on the
 *           toolbar or a single key means now)
 */
export async function run(mode, { delay = false } = {}) {
  const start = RUN[mode];
  if (!start) return false;
  // The Studio fills the window: there is no page to capture behind it.
  if (studioOpen()) return true;
  if (mode !== "clipboard") closeHow();
  // An area is noted where it is taken, with its place.
  if (!["region", "text", "last", "clipboard", "draw", "article", "page", "studio"].includes(mode)) noteStep(mode);
  const seconds = delay && DELAYED.has(mode) ? (await getOutputSettings()).delay : 0;
  if (seconds > 0) window.SwiftSelect.ui.startTimedCountdown(seconds, start);
  else start();
  return true;
}
