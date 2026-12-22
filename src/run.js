/**
 * Start a capture on this page. The keyboard, the toolbar, the right-click
 * menu, the popup and the Gallery all end here, with a mode from actions.js.
 */
import { captureVisible, captureLastArea, captureAfterTimer } from "./capture/region.js";
import { captureFullPage, captureFullWidth } from "./capture/fullpage.js";
import { openAnnotationEditor } from "./capture/annotate.js";
import { getOutputSettings } from "./capture/utils.js";

export const studioOpen = () => !!document.getElementById("swiftselect-annotate-root");

const RUN = {
  region() {
    window.SwiftSelect.ui.ensureUi();
    window.SwiftSelect.events.addListeners();
  },
  last: captureLastArea,
  visible: () => captureVisible(),
  full: captureFullPage,
  horizontal: captureFullWidth,
  timer: async () => captureAfterTimer((await getOutputSettings()).delay || 3),
  annotate: () => openAnnotationEditor(),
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
  const seconds = delay && DELAYED.has(mode) ? (await getOutputSettings()).delay : 0;
  if (seconds > 0) window.SwiftSelect.ui.startTimedCountdown(seconds, start);
  else start();
  return true;
}
