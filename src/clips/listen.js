/**
 * Hears what is copied, in whatever way: with the keys or the page's own
 * menu, by a site's Copy button, with "Copy image" from Chrome's menu, or in
 * another program altogether. Only while the person wants copies remembered.
 *
 * Chosen text is read from the page itself, with its form. What gets on the
 * clipboard any other way the page cannot see: Chrome only says that something
 * is there (clipboardchange), and the service worker reads it, if it was
 * allowed to. Whatever comes from outside of the page is asked for when the
 * window is used again: Chrome does not say so on every page, or only later.
 */
import { isSecretField } from "./rules.js";
import { isOurs } from "./ours.js";
import { takenFrom } from "./taken.js";
import { chosenForm, tidyHtml } from "../rich/form.js";
import { sendMessage } from "../shared.js";

const WRITES = 160; // a page that puts it there by itself is done by then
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

/**
 * Where the picture itself is, for when the clipboard may not be read: its
 * address, or for one that only this page has, what is in it.
 */
function whereIs(img) {
  const src = img?.matches?.("img") ? img.currentSrc || img.src : "";
  if (/^(?:https?|data):/i.test(src)) return src;
  try {
    if (img.matches("canvas")) return img.toDataURL();
    const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL();
  } catch {
    return ""; // from another site: the page may not look into it
  }
}

/**
 * `wanted()`: copies are remembered. `outside()`: those of other programs,
 * too. `refused(why)`: one was copied here and is not kept.
 */
export function listen(wanted, outside = () => false, refused = () => {}) {
  const send = async (message) => {
    const said = await sendMessage(message).catch(() => null);
    if (said?.private && said.why) refused(said.why);
  };
  // ── Chosen with the pointer or the keys ──
  // What is chosen is read before the page acts on the event; what the page
  // puts on the clipboard instead, after it has.
  let chosen = null; // { text, html, at }
  let heard = 0; // when, so that the news of it below is not taken for another
  const add = (text, html) => {
    if (!text.trim()) return;
    takenFrom(chosen?.at);
    send({ type: "clips-add-text", text, html });
  };
  const before = () => {
    heard = Date.now();
    chosen = null;
    if (!wanted() || isOurs() || isSecretField(focused())) return;
    const inField = focused()?.matches?.("input, textarea");
    const mine = (chosen = { text: chosenText(), html: inField ? "" : chosenForm(), at: chosenAt() });
    // Some pages (WhatsApp) stop the event on its way: then nothing below
    // hears of it. It was copied all the same, but often a moment later, and
    // not what is chosen: a message's own Copy has nothing chosen at all. So
    // the clipboard is read when that is done, and Chrome's own news of it is
    // not taken for this one.
    setTimeout(() => {
      if (chosen !== mine || mine.heard) return;
      heard = 0;
      if (!mine.text.trim()) return tells ? undefined : void setTimeout(look, WRITES, false);
      takenFrom(mine.at);
      setTimeout(() => send({ type: "clips-copied", picture: false, instead: { text: mine.text, html: mine.html } }), WRITES);
    });
  };
  const after = (e) => {
    if (!chosen) return;
    chosen.heard = true;
    const data = e.clipboardData;
    const text = data?.getData("text/plain") || chosen.text;
    add(text, data?.getData("text/html") ? tidyHtml(data.getData("text/html"), document.baseURI) : chosen.html);
  };
  for (const type of ["copy", "cut"]) {
    addEventListener(type, before, true);
    addEventListener(type, after);
  }

  // ── In any other way ──
  let act = null; // the last thing done on this page: { at, menu, img, x, y, told }
  const tells = !!navigator.clipboard && "onclipboardchange" in navigator.clipboard;
  const did = (e) => {
    if (!e.isTrusted || !wanted()) return;
    // The menu has just closed: "Copy image" may have been chosen in it. Chrome
    // says so on most pages, not on http ones, and not on each of the others:
    // where it says nothing, what is on the clipboard now is compared with
    // what was on it when the menu opened.
    if (act?.menu && act.img && e.type !== "contextmenu") {
      if (e.type === "pointermove" && Math.hypot(e.clientX - act.x, e.clientY - act.y) < 5) return;
      const it = act;
      setTimeout(() => it.told || look(true, it, false), tells ? 500 : 0);
    }
    if (e.type === "contextmenu") {
      act = { at: Date.now(), menu: true, img: pictureAt(e), x: e.clientX, y: e.clientY };
      if (act.img) sendMessage({ type: "clips-copied", before: true });
    } else if (e.type !== "pointermove") act = { at: Date.now() };
    else if (act?.menu) act = { at: act.at, was: act }; // the news of it may still be on its way
  };
  for (const type of ["contextmenu", "pointerdown", "keydown", "pointermove"]) addEventListener(type, did, { capture: true, passive: true });
  addEventListener("blur", () => act && !act.menu && (act = null));

  /** `sure`: Chrome said that something was copied. */
  function look(picture = true, from = act?.was || act, sure = true) {
    if (from) from.told = true;
    const name = nameOf(from?.img);
    if (picture) takenFrom(from?.img?.getBoundingClientRect());
    const menu = !!from?.menu; // "Copy image" was chosen: meant, also if it is here already
    const url = picture && sure && menu ? whereIs(from.img) : "";
    setTimeout(() => wanted() && send({ type: "clips-copied", picture, name, menu, sure, url }), picture ? 60 : 0);
  }

  // ── In another program, or where no script of ours can be ──
  // Asked for as soon as this window is used again, by the one page that is.
  let asked = 0;
  let later = 0;
  const ask = (after = 0) => {
    if (!outside() || document.visibilityState !== "visible" || isOurs()) return;
    clearTimeout(later);
    later = setTimeout(() => {
      asked = Date.now();
      if (outside() && !isOurs()) sendMessage({ type: "clips-outside" });
    }, Math.max(after, asked + 800 - Date.now()));
  };
  if (window === window.top) {
    addEventListener("focus", () => ask(60));
    document.addEventListener("visibilitychange", () => ask(120));
    // Beside another window: the pointer comes over from there.
    document.documentElement.addEventListener("pointerenter", () => !document.hasFocus() && ask(80));
    if (document.hasFocus()) ask(400);
  }

  if (!tells) return;
  navigator.clipboard.addEventListener("clipboardchange", ({ types = [] }) => {
    if (!wanted() || isOurs()) return;
    if (!act || Date.now() - act.at > RECENT) return void ask(40);
    const words = types.includes("text/plain");
    if (!words && types.some((t) => t.startsWith("image/"))) look();
    else if (words && Date.now() - heard > 700 && !isSecretField(focused())) look(false);
  });
}
