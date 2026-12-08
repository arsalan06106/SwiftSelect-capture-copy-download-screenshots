/**
 * main content script entry point (source)
 */
import * as theme from "./theme.js";
import * as ui from "./ui.js";
import * as events from "./events.js";
import * as region from "./capture/region.js";
import * as fullpage from "./capture/fullpage.js";
import { openAnnotationEditor } from "./capture/annotate.js";
import * as peek from "./peek.js";
import { getOutputSettings, getOutputSettingsSync } from "./capture/utils.js";

/**
 * Run a capture now, or after the countdown the user chose in Settings.
 * Region selection is interactive and is never delayed.
 */
async function afterDelay(ui, run) {
  const { delay } = await getOutputSettings();
  if (delay > 0 && ui.startTimedCountdown) {
    ui.startTimedCountdown(delay, run);
  } else {
    run();
  }
}

if (typeof window !== "undefined" && window === window.top && !window.__swiftSelectInjected_v2) {
  window.SwiftSelect = window.SwiftSelect || {};
  window.__swiftSelectInjected_v2 = true;

  window.SwiftSelect.theme = theme;
  window.SwiftSelect.ui = ui;
  window.SwiftSelect.events = events;
  window.SwiftSelect.capture = { ...region, ...fullpage };
  window.SwiftSelect.peek = peek;
  theme.init();
  // Warm the bundled editor styles before the first Annotate click.
  ui.loadStyles().catch(() => {});
  const warmUnifiedEditor = () => {
    const editorUrl = chrome.runtime.getURL("unified-editor.js");
    import(editorUrl).catch(() => {});
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(warmUnifiedEditor, { timeout: 1200 });
  } else {
    window.setTimeout(warmUnifiedEditor, 900);
  }

  function getModules() {
    return Promise.resolve({ theme, ui, events, region, fullpage });
  }

  // Synchronous listener registration so zero messages are dropped
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "ss-ping") {
      sendResponse({ pong: true });
      return false;
    }
    getModules().then(({ theme, ui, events, region, fullpage }) => {
      if (message.type === "start-selection") {
        if (document.getElementById("swiftselect-annotate-root")) {
          sendResponse({ success: true });
          return;
        }
        ui.ensureUi();
        events.addListeners();
        sendResponse({ success: true });
      } else if (message.type === "start-annotate") {
        // Quick menu → Annotate: straight into the editor on the visible page.
        if (!document.getElementById("swiftselect-annotate-root")) {
          events.cleanup?.();
          ui.cleanup?.();
          openAnnotationEditor();
        }
        sendResponse({ success: true });
      } else if (
        message.type === "capture-visible" ||
        message.type === "capture-download"
      ) {
        afterDelay(ui, () => region.handleCaptureVisible());
        sendResponse({ success: true });
      } else if (message.type === "capture-timer") {
        region.handleTimedCapture(getOutputSettingsSync().delay || 3);
        sendResponse({ success: true });
      } else if (message.type === "capture-horizontal") {
        afterDelay(ui, () => fullpage.handleCaptureHorizontal());
        sendResponse({ success: true });
      } else if (message.type === "capture-full") {
        afterDelay(ui, () => fullpage.handleCaptureFullPage());
        sendResponse({ success: true });
      } else if (message.type === "show-help-modal") {
        ui.showShortcutsHelpModal();
        sendResponse({ success: true });
      } else if (message.type === "show-settings-modal") {
        ui.showSettingsModal();
        sendResponse({ success: true });
      } else if (message.type === "fullpage-progress") {
        if (message.total) fullpage.handleRemoteProgress(message.current, message.total);
        const ps = ui.guideShadow?.querySelector(".qs-progress-text");
        if (ps) {
          ps.textContent = `${message.progress}%`;
        }
        const isDone = message.progress >= 100;
        chrome.runtime.sendMessage({
          type: "update-badge",
          text: isDone ? "✓" : `${message.progress}%`,
          color: isDone ? "#10B981" : "#BA4B5C",
        });
        sendResponse({ success: true });
      } else if (message.type === "fullpage-action") {
        const { action, data } = message;
        if (action === "unroll-page") {
          sendResponse(fullpage.handleUnrollPage(data));
        } else if (action === "update-unroll") {
          Promise.resolve(fullpage.handleUpdateUnroll(data.scrollTop, data.scrollLeft)).then(sendResponse, () => sendResponse({ success: false }));
        } else if (action === "restore-unroll") {
          fullpage.handleRestoreUnroll();
          sendResponse({ success: true });
        }
      }
    }).catch((err) => {
      sendResponse({ success: false, error: err?.message });
    });

    return true; // Keep channel open for async response
  });
}
