/**
 * Everything SwiftSelect can capture, in one table.
 *
 * The keyboard commands, the right-click menu, the popup, the Gallery, the
 * toolbar and the message that starts a capture on a page all read this
 * list, so a mode is added or renamed here and nowhere else.
 *
 *   mode      how the rest of the code names it ("ss-run" carries it)
 *   command   the chrome.commands id in manifest.json
 *   menu      its right-click menu title (no title, no menu entry)
 *   short     the same where there is little room
 *   keys      single keys while the toolbar is open (opt-in in Settings)
 *   alt       the letter that, with Alt, mirrors Chrome's own command
 */
export const ACTIONS = Object.freeze([
  { mode: "region", command: "activate-selection", menu: "Select Area" },
  { mode: "last", command: "capture-last-region", menu: "Repeat Last Area", short: "Repeat Last", keys: ["r"] },
  { mode: "text", command: "copy-text", menu: "Copy Text in an Area", short: "Text in Area", keys: ["w"] },
  { mode: "article", command: "copy-article", menu: "Copy the Main Text", short: "Main Text", keys: ["e"] },
  { mode: "page", command: "", menu: "Copy the Whole Page", short: "Whole Page" },
  { mode: "several", command: "capture-several", menu: "Several Areas", keys: ["m"] },
  { mode: "panel", command: "capture-panel", menu: "Whole Panel", keys: ["p"] },
  { mode: "visible", command: "capture-visible-download", menu: "Visible Area", keys: ["v", "s"], alt: "s" },
  { mode: "full", command: "capture-full-page", menu: "Full Page", keys: ["f"], alt: "f" },
  { mode: "horizontal", command: "capture-horizontal", menu: "Full Width", keys: ["h"], alt: "h" },
  { mode: "timer", command: "capture-timer", menu: "Delayed Capture", short: "Delay", keys: ["t", "3"], alt: "t" },
  { mode: "record", command: "record-tab", menu: "Record", short: "Record", keys: ["o"] },
  { mode: "clipboard", command: "open-clipboard", menu: "Clipboard", keys: ["b"] },
  { mode: "annotate", command: "", menu: "Annotate This Page", short: "Annotate", keys: ["a"], pageOnly: true },
  { mode: "draw", command: "draw-on-page", menu: "Draw on the Page", short: "Draw", keys: ["d"], pageOnly: true },
]);

export const MODES = Object.freeze(ACTIONS.map((a) => a.mode));

export function actionForCommand(command) {
  return ACTIONS.find((a) => a.command && a.command === command) || null;
}

/** The mode a key press asks for while the toolbar is open, or "". */
export function modeForKey(e, { singleKeys = false } = {}) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return "";
  const key = String(e.key || "").toLowerCase();
  const hit = ACTIONS.find((a) => (e.altKey ? a.alt === key : singleKeys && a.keys?.includes(key)));
  return hit ? hit.mode : "";
}

/** Radio groups in the right-click menu: one setting each. */
export const MENU_CHOICES = Object.freeze([
  {
    key: "outputFormat",
    title: "Format",
    options: [
      ["jpg", "JPG (small file)"],
      ["png", "PNG (lossless)"],
      ["webp", "WebP (smallest)"],
    ],
  },
  {
    key: "outputDestination",
    title: "Auto After Capture",
    options: [
      ["both", "Copy and Save"],
      ["clipboard", "Copy Only"],
      ["download", "Save Only"],
      ["none", "Gallery Only"],
    ],
  },
  {
    key: "userTheme",
    title: "Theme",
    options: [
      ["system", "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ],
  },
]);
