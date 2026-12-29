/**
 * A picture or words dragged out of SwiftSelect: into a page, another program, or a
 * folder.
 *
 * Chrome hands a drag that began on a page to that page as mere text: the
 * file on it is not named until the drop, and then often missing. A page that
 * waits for a file (Gemini opens its drop area only for one) does nothing. So
 * for as long as such a drag lasts, the page is handed the whole of it again
 * with the file on it: that it comes, moves, leaves and is dropped.
 */
import { sendMessage } from "./shared.js";

const KINDS = ["dragenter", "dragover", "dragleave", "drop"];
const EDITABLE = '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
const FIELD = `textarea:not(:disabled, :read-only), input:is(:not([type]), [type="text"], [type="search"], [type="url"], [type="email"], [type="tel"]):not(:disabled, :read-only), ${EDITABLE}`;

let going = null; // { file or words, ours, data, on, open, lost }

const carrying = (file) => {
  const data = new DataTransfer();
  data.items.add(file);
  return data;
};

/** The same event with the file on it. Returns whether the page took it. */
function pass(target, type, e, dataTransfer) {
  const { clientX = 0, clientY = 0, screenX = 0, screenY = 0, ctrlKey, shiftKey, altKey, metaKey, buttons, relatedTarget = null } = e;
  const said = new DragEvent(type, { bubbles: true, cancelable: type !== "dragleave", composed: true, clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey, buttons, relatedTarget, dataTransfer });
  return !target.dispatchEvent(said);
}

const fileField = (el) => (el.closest?.('input[type="file"]:not(:disabled)') || null);
const textField = (el) => (el.closest?.(FIELD) || null);

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
/**
 * Words with their lines as a page understands them. Given as mere text, an
 * editor makes one paragraph of them all.
 */
export const linesAsHtml = (words) => words.replace(/\r\n?/g, "\n").split("\n").map((line) => `<div>${line.trim() ? esc(line).replace(/\t/g, "&emsp;").replace(/ {2}/g, " &nbsp;") : "<br>"}</div>`).join("");

/** An editor takes a paste with its lines; one that does not listen is written into. */
function pasteInto(field, words, html) {
  const data = new DataTransfer();
  data.setData("text/plain", words);
  if (html) data.setData("text/html", html);
  if (!field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true }))) return true;
  if (field.contentEditable === "plaintext-only") return document.execCommand("insertText", false, words);
  return document.execCommand("insertHTML", false, html || linesAsHtml(words));
}

/** Words go into a field where they are let go, also where the page refuses every drag (Gemini). */
function write(field, words, x, y, html = "") {
  field.focus({ preventScroll: true });
  const at = document.caretPositionFromPoint?.(x, y);
  if (at && field.matches("input, textarea")) {
    if (at.offsetNode === field) field.setSelectionRange(at.offset, at.offset);
  } else if (at && field.contains(at.offsetNode)) getSelection().collapse(at.offsetNode, at.offset);
  if (field.isContentEditable && (html || words.includes("\n"))) return pasteInto(field, words, html);
  // The old command, because it goes on the page's undo and tells the page.
  return document.execCommand("insertText", false, words);
}

function relayWords(e, target) {
  const field = textField(target);
  if (!field || e.type === "dragleave") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.type === "drop") going.lost = !write(field, going.words, e.clientX, e.clientY, going.html);
  else e.dataTransfer.dropEffect = "copy";
}

/** Where the page does not listen for drops: into its file field, or pasted into its text field. */
function putInto(target) {
  const field = fileField(target);
  if (field) {
    field.files = carrying(going.file).files;
    for (const type of ["input", "change"]) field.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  }
  const text = textField(target);
  if (!text) return false;
  text.focus();
  return !text.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true, clipboardData: carrying(going.file) }));
}

function relay(e) {
  if (!going) return;
  const drop = e.type === "drop";
  const target = e.composedPath()[0] || e.target;
  if (!target || going.ours(target)) return;
  if (going.words) return relayWords(e, target);
  // It has the file already: Chrome's own doing, or what was passed on here.
  if (e.dataTransfer?.types.includes("Files") && (!drop || e.dataTransfer.files.length)) return;
  e.stopImmediatePropagation();
  try {
    if (!drop) {
      const took = pass(target, e.type, e, going.data);
      if (e.type === "dragleave") return void (going.on === target && (going.on = null));
      going.on = target;
      going.open = took;
      if (!took && !fileField(target) && !textField(target)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      return;
    }
    e.preventDefault(); // or its name would be typed there
    going.on = null;
    // Its own data: a page may read this one after the drag is over.
    const took = pass(target, "drop", e, carrying(going.file));
    if (!took && !going.open) going.lost = !putInto(target);
  } catch (err) {
    console.debug("SwiftSelect: the drag could not be passed on", err);
  }
}

/**
 * In a dragstart.
 *   url    an address of the file, for a drop outside the browser
 *   ghost  what is under the pointer (dragGhost.js)
 *   ours   says whether a target is a surface of SwiftSelect's own
 */
export function dragFile(e, file, { url = "", ghost = null, ours = () => false } = {}) {
  const out = e.dataTransfer;
  out.effectAllowed = "copy";
  try {
    out.items.add(file);
    if (url) out.setData("DownloadURL", `${file.type}:${file.name}:${url}`);
    ghost?.under(e);
  } catch {}
  follow({ file, ours, data: carrying(file) });
  if (/^https?:|^file:/.test(location.protocol)) sendMessage({ type: "file-dragged" }); // src/fileEntry.js
}

/** The same for words. */
export function dragWords(e, words, { html = "", ghost = null, ours = () => false } = {}) {
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("text/plain", words);
  // For other programs, and pages in a frame: the lines stay lines there, too.
  if (html || words.includes("\n")) e.dataTransfer.setData("text/html", html || linesAsHtml(words));
  ghost?.under(e);
  follow({ words, html, ours });
}

function follow(what) {
  dragDone();
  going = { on: null, open: false, lost: false, ...what };
  for (const kind of KINDS) addEventListener(kind, relay, true);
}

/**
 * In the dragend, or when what it came from is gone. Returns whether it was
 * dropped somewhere that took it.
 */
export function dragDone(e) {
  const was = going;
  going = null;
  for (const kind of KINDS) removeEventListener(kind, relay, true);
  // A page still showing its drop area is told that it is over.
  if (was?.on?.isConnected) pass(was.on, "dragleave", {}, was.data);
  return !!e && e.dataTransfer?.dropEffect !== "none" && !was?.lost;
}
