/**
 * Hears what is copied on a page, in whatever way: with the keys or the
 * page's own menu, by a site's Copy button, or with "Copy image" from
 * Chrome's menu. Only while the person wants copies remembered.
 *
 * Chosen text is read from the page itself. What gets on the clipboard any
 * other way the page cannot see: Chrome only says that something is there
 * (clipboardchange), and the service worker reads it, if it was allowed to.
 *
 * Only what someone did here counts. What was copied elsewhere, in another
 * program or a private window, is news here too once the window is used
 * again, and is none of our business.
 */
import { isSecret, isSecretField } from "./rules.js";
import { isOurs } from "./ours.js";
import { takenFrom } from "./taken.js";
import { sendMessage } from "../shared.js";

const RECENT = 15000; // a large picture may take a site that long to copy

/** Who has the focus, inside shadow roots too. */
function focused() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

function chosenText() {
  const field = focused();
  if (field?.matches?.("input, textarea")) {
    try {
      return field.value.slice(field.selectionStart, field.selectionEnd);
    } catch {
      return ""; // kinds of input that have no selection
    }
  }
  return String(getSelection());
}

/** Where the chosen text is: in a field, the field itself. */
function chosenAt() {
  const field = focused();
  if (field?.matches?.("input, textarea")) return field.getBoundingClientRect();
  const chosen = getSelection();
  return chosen.rangeCount ? chosen.getRangeAt(0).getBoundingClientRect() : null;
}

/** The picture under the pointer, or what lies over one. */
const pictureAt = (e) => [e.composedPath()[0], ...document.elementsFromPoint(e.clientX, e.clientY)].find((n) => n?.matches?.("img, canvas"));

/** What a picture is called: its description, or its file. */
function nameOf(img) {
  if (!img?.matches?.("img")) return "";
  const file = /([^/?#]+)\.\w{3,4}(?:[?#]|$)/.exec(img.currentSrc || img.src || "")?.[1] || "";
  let name = img.alt.trim();
  if (!name && !/^data:/.test(img.src)) {
    try {
      name = decodeURIComponent(file).replace(/[-_+]+/g, " ").trim();
    } catch {}
  }
  return name.slice(0, 60);
}

export function listen(wanted) {
  // ── Chosen with the pointer or the keys ──
  // What is chosen is read before the page acts on the event; what the page
  // puts on the clipboard instead, after it has.
  let chosen = "";
  let heard = 0; // when, so that the news of it below is not taken for another
  const before = () => {
    heard = Date.now();
    chosen = wanted() && !isSecretField(focused()) ? chosenText() : "";
  };
  const after = (e) => {
    if (!wanted() || isOurs() || isSecretField(focused())) return;
    const text = e.clipboardData?.getData("text/plain") || chosen;
    if (!text.trim() || isSecret(text)) return;
    takenFrom(chosenAt());
    sendMessage({ type: "clips-add-text", text });
  };
  for (const type of ["copy", "cut"]) {
    addEventListener(type, before, true);
    addEventListener(type, after);
  }

  // ── In any other way ──
  let act = null; // the last thing done on this page: { at, menu, img }
  const tells = !!navigator.clipboard && "onclipboardchange" in navigator.clipboard;
  const did = (e) => {
    if (!e.isTrusted || !wanted()) return;
    // The menu has just closed: something may have been chosen in it.
    if (act?.menu && !tells && act.img && e.type !== "contextmenu") look();
    if (e.type === "contextmenu") {
      act = { at: Date.now(), menu: true, img: pictureAt(e) };
      // Chrome does not say when the clipboard changes here (an http page),
      // so what is on it now is compared with what is on it afterwards.
      if (!tells && act.img) sendMessage({ type: "clips-copied", before: true });
    } else if (e.type !== "pointermove") act = { at: Date.now() };
    else if (act?.menu && !tells) act = null;
  };
  for (const type of ["contextmenu", "pointerdown", "keydown", ...(tells ? [] : ["pointermove"])]) addEventListener(type, did, { capture: true, passive: true });
  addEventListener("blur", () => act && !act.menu && (act = null));

  function look(picture = true) {
    const name = nameOf(act?.img);
    if (picture) takenFrom(act?.img?.getBoundingClientRect());
    setTimeout(() => wanted() && sendMessage({ type: "clips-copied", picture, name }), picture ? 60 : 0);
  }
  if (!tells) return;
  navigator.clipboard.addEventListener("clipboardchange", ({ types = [] }) => {
    if (!wanted() || isOurs() || !act || Date.now() - act.at > RECENT) return;
    const words = types.includes("text/plain");
    if (!words && types.some((t) => t.startsWith("image/"))) look();
    else if (words && Date.now() - heard > 700 && !isSecretField(focused())) look(false);
  });
}

