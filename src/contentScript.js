/**
 * Content script: injected into a page the first time something is captured
 * there, and kept, so the next capture starts at once.
 *
 * window.SwiftSelect holds the modules that need each other at run time. It
 * lives in the extension's isolated world; the page cannot see it.
 */
import * as theme from "./theme.js";
import * as ui from "./ui.js";
import * as events from "./events.js";
import { run } from "./run.js";
import { handleStreamRequest } from "./capture/fullpage.js";

const HANDLERS = {
  "ss-ping": () => ({ pong: true }),
  "ss-run": async ({ mode }) => ({ success: await run(mode, { delay: true }) }),
  "ss-stream": ({ action, data }) => handleStreamRequest(action, data),
};

if (window === window.top && !window.__swiftSelect) {
  window.__swiftSelect = true;
  window.SwiftSelect = { theme, ui, events };
  theme.init();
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
}
