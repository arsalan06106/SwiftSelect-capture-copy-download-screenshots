/**
 * Content script: injected into a page the first time something is captured
 * there, and kept, so the next capture starts at once.
 *
 * window.SwiftSelect holds the modules that need each other at run time. It
 * lives in the extension's isolated world; the page cannot see it.
 */
import { heardMedia } from "./panelMedia.js";
import * as theme from "./theme.js";
import * as ui from "./ui.js";
import * as events from "./events.js";
import { run } from "./run.js";
import { setStaying, stayOnSite } from "./stay.js";
import { putAt } from "./toolbar.js";
import { putPanel } from "./peek.js";
import { drawOnPage, stopDrawing } from "./capture/drawBar.js";
import { handleStreamRequest } from "./capture/fullpage.js";
import { filming, sayRecorded } from "./capture/record.js";
import { useClip } from "./clips/use.js";
import { shelveText } from "./clips/send.js";
import { writeTextToClipboard } from "./capture/utils.js";
import { readHtml } from "./rich/read.js";
import { toMarkdown } from "./rich/write.js";
import { stillHere, whenGone } from "./shared.js";
import { bead } from "./icons/index.js";

const HANDLERS = {
  "ss-ping": () => ({ pong: true }),
  "ss-run": async ({ mode }) => ({ success: await run(mode, { delay: true }) }),
  "ss-draw": () => drawOnPage({ quiet: true }),
  "ss-recorded": (saved) => sayRecorded(saved),
  "ss-filming": filming,
  "ss-clip": useClip,
  // Chosen text with its form, as Markdown (the right-click menu)
  "ss-smart-markdown": async ({ html, text }) => {
    const made = toMarkdown(readHtml(html, { base: location.href })) || text;
    const ok = await writeTextToClipboard(made);
    if (ok) shelveText(made);
    ui.setStatus(ok ? "Copied as Markdown" : "The clipboard refused the text", 3500, ok ? "success" : "error", false, { icon: "markdown" });
  },
  "ss-media": heardMedia,
  "ss-stream": ({ action, data }) => handleStreamRequest(action, data),
};

const FRESH = "swiftselect-fresh";
/** What a version before that one can have left; pictures pinned to the page stay. */
const LEFT = ["guide", "ovl", "status", "countdown-card", "record", "film", "dock", "face", "ink", "veils", "draw"].map((role) => `[data-qs-role="qs-${role}"]`).join();

if (window === window.top && !window.__swiftSelect) {
  window.__swiftSelect = true;
  window.SwiftSelect = { theme, ui, events };
  // An earlier version may have left its script here: it puts its things away.
  document.dispatchEvent(new Event(FRESH));
  for (const old of document.querySelectorAll(LEFT)) old.remove();
  document.addEventListener(FRESH, () => {
    if (stillHere()) return;
    setStaying(false);
    stopDrawing();
    events.cleanup();
    ui.cleanup();
    ui.removeStatus();
  });
  theme.init();
  let said = false;
  whenGone(() => {
    if (said) return;
    said = true;
    // After whatever the caller has to say about it.
    setTimeout(() => {
      said = false;
      const reload = { label: "Reload", icon: bead("reload"), wide: true, onClick: () => location.reload() };
      ui.setStatus("SwiftSelect was updated", 9000, "info", false, { icon: "reload", detail: "Reload the page to go on using it here", keys: [reload] });
    }, 300);
  });
  ui.loadStyles();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const handler = HANDLERS[message?.type];
    if (!handler) return false;
    (async () => {
      try {
        sendResponse(await handler(message));
      } catch (err) {
        sendResponse({ success: false, error: err?.message });
      }
    })();
    return true;
  });

  stayOnSite((pin) => {
    putAt(pin.place);
    putPanel(pin);
  });
}
