/**
 * The text window on a web page: what the words of a capture are shown in,
 * and where they go from there.
 */
import { openTextWindow } from "../textWindow.js";
import { makeShadowOverlay } from "../overlay.js";
import { applyElementTheme, currentUserTheme } from "../theme.js";
import { currentToolbarLook, getSmartFilename, writeTextToClipboard } from "./utils.js";
import { downloadBlob } from "./download.js";
import { toPlainText, mainWords } from "../words.js";
import { sendMessage } from "../shared.js";
import { shelveText } from "../clips/send.js";
import { bead } from "../icons/index.js";

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Keep a text in the Gallery, or change the one that is there. Resolves to its id, or 0. */
export async function keepText(text, { id = 0, title = document.title, url = location.href, byItself = false } = {}) {
  const saved = await sendMessage({ type: "text-save", id, text, title, url, byItself });
  return saved?.success ? saved.id : 0;
}

let open = null;

/**
 * Show a text.
 *   words     the words of a capture; or
 *   text      any text
 *   main      begin with what the page is about, when the rest is only menus
 *   id        it is in the Gallery already, under this id
 *   loose     it was closed with changes in it, and is open again
 */
export function showText({ words = null, text = "", main = false, id = 0, loose = false, title = document.title, url = location.href } = {}) {
  open?.close();
  // A selection that waits would take the window's clicks and keys.
  window.SwiftSelect.events.cleanup();
  window.SwiftSelect.ui.cleanup(true);
  const { host, el } = makeShadowOverlay("qs-text");
  const all = words ? toPlainText(words) : text;
  const about = words ? mainWords(words) : null;
  const ways = [["Everything", all]];
  if (about && about !== words) ways.splice(main ? 0 : 1, 0, ["Main text", toPlainText(about)]);
  open = openTextWindow(el, {
    text: all,
    ways,
    title: title || hostOf(url) || "Text",
    about: hostOf(url),
    dark: applyElementTheme(el, currentUserTheme, { left: innerWidth / 2 - 300, top: innerHeight / 2 - 200, width: 600, height: 400 }),
    look: currentToolbarLook(),
    kept: id > 0,
    loose,
    async copy(what) {
      const good = await writeTextToClipboard(what);
      if (good) shelveText(what);
      return good;
    },
    download: async (what) => (await downloadBlob(new Blob([what], { type: "text/plain" }), getSmartFilename("text", "txt", { title, url }))) !== false,
    async keep(what) {
      const saved = await keepText(what, { id, title, url });
      id = saved || id;
      return saved > 0;
    },
    onLeft: (left) =>
      window.SwiftSelect.ui.setStatus("Closed with your changes", 8000, "info", false, {
        icon: "words",
        detail: "They are still here for a moment",
        keys: [{ label: "Open again", icon: bead("words"), wide: true, onClick: () => showText({ text: left, id, loose: true, title, url }) }],
      }),
    onClosed: () => host.remove(),
  });
}
