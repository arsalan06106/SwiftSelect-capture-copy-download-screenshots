/** The form of a text, as tidy HTML, or "" when words are all there is to it. */
import { readHtml, readRich } from "./read.js";
import { hasForm, toHtml, toPreview } from "./write.js";

const LONGEST = 400000;

const formOf = (blocks) => {
  const html = hasForm(blocks) ? toHtml(blocks) : "";
  return html.length > LONGEST ? "" : html;
};

export function tidyHtml(html, base = "") {
  if (!html || html.length > LONGEST * 8) return "";
  try {
    return formOf(readHtml(html, { base }));
  } catch (err) {
    console.debug("SwiftSelect: this text is kept without its form", err);
    return "";
  }
}

/** For the small card it is listed on: words, with what is bold in them. */
export const previewOf = (html) => toPreview(readHtml(html));

/** Of what is chosen on the page. */
export function chosenForm(chosen = getSelection()) {
  if (!chosen?.rangeCount || chosen.isCollapsed) return "";
  try {
    const box = document.createElement("div");
    for (let i = 0; i < chosen.rangeCount; i++) box.append(chosen.getRangeAt(i).cloneContents());
    // Part of one bold or linked word: what it lies in says so.
    const around = chosen.getRangeAt(0).commonAncestorContainer;
    const el = (around.nodeType === 1 ? around : around.parentElement)?.closest("a[href], pre, code, h1, h2, h3, h4, h5, h6, li, b, strong, i, em");
    if (el && !box.firstElementChild) {
      const shell = el.cloneNode(false);
      shell.append(...box.childNodes);
      box.append(shell.matches("li") ? Object.assign(document.createElement("p"), { textContent: shell.textContent }) : shell);
    }
    return formOf(readRich(box, { base: document.baseURI }));
  } catch {
    return "";
  }
}
