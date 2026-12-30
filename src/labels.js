/**
 * Small labels of tinted glass that say what a file is: how large, which
 * format, how many bytes. A format has one colour, the same wherever it is
 * named. Drawn by .ss-label in design/glass.css.
 */
import { formatBytes, formatHue, formatNumber } from "./shared.js";

export function label(text, hue, cls = "") {
  const el = document.createElement("span");
  el.className = `ss-label is-small${cls ? ` ${cls}` : ""}`;
  el.dataset.hue = hue;
  el.textContent = text;
  return el;
}

/** The format, the loudest of them. */
export function paintFormat(el, format) {
  const name = String(format || "").toLowerCase();
  el.classList.add("ss-label", "is-small", "is-format");
  el.dataset.hue = formatHue(name);
  const text = name.toUpperCase();
  if (el.textContent !== text) el.textContent = text;
  return el;
}

/** The format as a sign: a plate in its colour, small enough to lie on a picture beside other words. */
export function fileTag(format) {
  const el = document.createElement("i");
  el.className = "ss-file-tag";
  el.dataset.hue = formatHue(String(format).toLowerCase());
  el.textContent = String(format).toUpperCase();
  return el;
}

/** What is known of a capture or a file, in order: size, length, format, bytes, and a warning. */
export function fileLabels({ width, height, words, length, format, bytes, warn }) {
  return [
    words != null && label(`${formatNumber(words)} word${words === 1 ? "" : "s"}`, "indigo"),
    width && height && label(`${formatNumber(width)} × ${formatNumber(height)}`, "indigo"),
    length && label(length, "red"),
    format && paintFormat(document.createElement("span"), format),
    bytes && label(formatBytes(bytes), "slate"),
    warn && label(warn, "amber"),
  ].filter(Boolean);
}

/** The second line of a message: a few words, or what is known of a file (see fileLabels). */
export function secondLine(detail) {
  const line = document.createElement("small");
  if (typeof detail === "string") line.textContent = detail;
  else {
    line.className = "ss-toast-facts";
    line.append(...fileLabels(detail));
  }
  return line;
}

/** Something is being looked up. */
export const dots = () => '<span class="ss-dots" role="img" aria-label="Looking"><i data-hue="blue"></i><i data-hue="iris"></i><i data-hue="pink"></i></span>';
