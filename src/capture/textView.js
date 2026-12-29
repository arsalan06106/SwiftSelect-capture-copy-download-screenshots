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
export async function keepText(text, { id = 0, html = "", title = document.title, url = location.href, byItself = false } = {}) {
  const saved = await sendMessage({ type: "text-save", id, text, html, title, url, byItself });
  return saved?.success ? saved.id : 0;
}

let open = null;

/**
 * Show a text.
 *   words     the words of a capture; or
 *   text      any text
 *   html      the same with its form
 *   saving    ask at once what kind of file it is to be saved as
 *   main      begin with what the page is about, when the rest is only menus
 *   id        it is in the Gallery already, under this id
 *   loose     it was closed with changes in it, and is open again
 */
export function showText({ words = null, text = "", html = "", saving = false, main = false, id = 0, loose = false, title = document.title, url = location.href } = {}) {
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
    html,
    saving,
    ways,
    source: url,
    title: title || hostOf(url) || "Text",
    about: hostOf(url),
    dark: applyElementTheme(el, currentUserTheme, { left: innerWidth / 2 - 300, top: innerHeight / 2 - 200, width: 600, height: 400 }),
    look: currentToolbarLook(),
    kept: id > 0,
    loose,
    async copy(what, form) {
      const good = await writeTextToClipboard(what, form);
      if (good) shelveText(what, { html: form });
      return good;
    },
    download: async (file, ext) => (await downloadBlob(file, getSmartFilename("text", ext, { title, url }))) !== false,
    async keep(what, form) {
      const saved = await keepText(what, { id, html: form, title, url });
      id = saved || id;
      return saved > 0;
    },
    onLeft: (left, form) =>
      window.SwiftSelect.ui.setStatus("Closed with your changes", 8000, "info", false, {
        icon: "words",
        detail: "They are still here for a moment",
        keys: [{ label: "Open again", icon: bead("words"), wide: true, onClick: () => showText({ text: left, html: form, id, loose: true, title, url }) }],
      }),
    onClosed: () => host.remove(),
  });
}
