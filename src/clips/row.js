/**
 * One entry on the clipboard. It is as tall as what is in it: a word or an
 * address takes one line, a paragraph up to five. A strip of a picture takes
 * the whole width; every other one is a tile as in the Gallery, two beside
 * each other, all of it seen on a ground of its own colours.
 *
 * A press copies it. Its other keys come with the pointer, and it can be
 * dragged out of the card into the page.
 */
import { bead, ink } from "../icons/index.js";
import { covered, kindOfText, placeName, shapeOfPicture } from "./rules.js";
import { previewOf } from "../rich/form.js";
import { ago, button, make, paint } from "./parts.js";
import { jellyIn } from "../jelly.js";
import { fileTag } from "../labels.js";
import { MIME_EXT } from "../smart/imageRules.js";
import { keyDone } from "../doneKey.js";
import { dragDone, dragFile, dragWords } from "../dragOut.js";
import { pictureGhost, textGhost } from "../dragGhost.js";

/** What stands before a text says what kind it is. */
const SIGN = { link: "link", code: "code", words: "words", colour: "palette" };
export const signOf = (clip) => SIGN[kindOfText(clip.text.trim())];

/**
 * `on` is what its keys do: { take, into, can, keep, remove, file, want, words }.
 * A capture of the Gallery (`clip.shot`) is a tile, and is kept there already;
 * a film among them is watched there, and `on.watch` leads to it.
 */
export function makeRow(clip, on) {
  const row = make("article", `clip-row is-${clip.kind}`);
  row.draggable = true;
  const act = button("clip-take", "", "");
  act.dataset.gives = ""; // pressed, the whole entry gives
  act.removeAttribute("title");
  const body = make("div", "clip-body");

  if (clip.kind === "picture") {
    const shape = clip.shot ? "shot" : shapeOfPicture(clip);
    row.classList.add(`is-${shape}`);
    if (clip.film) row.classList.add("is-film");
    const canvas = make("canvas");
    if (shape === "wide") canvas.style.aspectRatio = `${clip.width} / ${Math.min(clip.height, clip.width * 0.5)}`;
    body.append(canvas);
    if (shape === "shot") body.append(make("span", "clip-film", clip.film ? `${ink("play")}<b>${clip.film}</b>` : ""));
    if (shape === "tile") {
      const face = make("span", "clip-face-of");
      const ground = make("canvas", "clip-ground");
      face.append(ground, canvas);
      body.prepend(face);
      paint(ground, clip.thumb, 24);
    }
    if (clip.name) act.dataset.tip = clip.name;
    paint(canvas, clip.thumb);
    act.setAttribute("aria-label", clip.film ? `Watch the recording, ${clip.film}, ${clip.name}` : `Copy the picture, ${clip.width} by ${clip.height}${clip.name ? `, ${clip.name}` : ""}`);
  } else {
    const text = clip.text.trim();
    const kind = kindOfText(text);
    const seen = covered(text); // a key or a password in it; what is copied is the whole
    row.dataset.kind = kind;
    act.dataset.tip = clip.rich ? "Copy it with its form. With Shift, only the words" : "";
    const words = make("p");
    if (kind === "colour") {
      const swatch = make("i", "clip-swatch ss-gem");
      swatch.style.setProperty("--gem", text);
      body.append(swatch);
    } else body.insertAdjacentHTML("beforeend", bead(SIGN[kind], "clip-sign"));
    if (kind === "link") {
      const [, host, path] = /^https?:\/\/(?:www\.)?([^/?#]+)(.*)$/i.exec(text);
      words.append(make("b"), make("span"));
      words.firstChild.textContent = host;
      words.lastChild.textContent = path === "/" ? "" : covered(path);
    } else if (clip.html && kind === "words" && seen === text) {
      row.classList.add("is-rich");
      words.innerHTML = previewOf(clip.html); // only its own few tags are in it
    } else words.textContent = seen;
    body.append(words);
    act.setAttribute("aria-label", `Copy: ${seen.slice(0, 80)}`);
  }

  const keys = make("div", "clip-keys ss-tray");
  const key = (label, icon, onClick) => {
    const b = button("clip-key ss-tray-key", label, bead(icon));
    b.addEventListener("click", () => onClick(row));
    keys.append(b);
    return b;
  };
  if (clip.film) key("Watch and cut it", "play", () => on.watch(clip));
  else if (clip.kind === "picture") {
    if (on.can.includes("pin")) key("Pin it on the page", "pin", () => on.into(row, "pin"));
    if (on.can.includes("annotate")) key("Annotate it", "annotate", () => on.into(row, "annotate"));
  } else if (on.can.includes("text") && !["link", "colour"].includes(row.dataset.kind)) key("Read and edit it", "edit", () => on.into(row, "text"));
  if (!clip.shot) {
    key("Keep it", "star", on.keep).classList.add("clip-keep");
    key("Remove it", "trash", on.remove);
  }
  body.append(make("small", "clip-info"));
  row.style.setProperty("--keys", `${keys.children.length * 29 + 12}px`);
  row.append(body, act, keys, make("span", "clip-note"));
  act.addEventListener("click", (e) => (clip.film ? on.watch(clip) : on.take(row, { plain: e.shiftKey })));

  if (clip.film) row.draggable = false;
  else if (clip.kind === "picture" && clip.size < 20e6) row.addEventListener("pointerenter", () => on.want(clip), { once: true });
  // Only its beginning is here; all of it is there when it is dragged.
  if (clip.length > clip.text?.length || (clip.rich && !clip.html)) row.addEventListener("pointerenter", () => on.words(clip).then((all) => (row.words = all), () => {}), { once: true });
  row.addEventListener("dragstart", (e) => {
    const root = row.getRootNode();
    const ours = (el) => el.getRootNode() === root;
    if (clip.kind === "text") {
      const dark = !!row.closest(".qs-theme-glass-dark") || document.documentElement.dataset.theme === "dark";
      const ghost = textGhost(covered(clip.text), root, { sign: SIGN[row.dataset.kind], swatch: row.dataset.kind === "colour" ? clip.text.trim() : "", dark });
      dragWords(e, row.words?.text || clip.text, { html: row.words?.html || clip.html || "", ghost, ours });
    } else {
      const file = on.file(clip.id);
      if (!file) {
        // A drag cannot wait for it. The next one has it.
        e.preventDefault();
        noteOn(row, "Getting it ready", "wait");
        return void on.want(clip)?.then(() => noteOn(row, "Ready, drag again"), () => noteOn(row, "Could not load", false));
      }
      dragFile(e, file, { ghost: pictureGhost(body.querySelector("canvas"), root), ours });
    }
    setTimeout(() => row.classList.add("is-dragged")); // not while Chrome takes hold of it
  });
  row.addEventListener("dragend", (e) => {
    setTimeout(() => row.classList.remove("is-dragged"));
    const landed = dragDone(e);
    if (landed && !row.dataset.binned) noteOn(row, "Dropped");
  });
  return row;
}

/** What may change about an entry: how old it is, and whether it is kept. */
export function tellRow(row, clip) {
  row.clip = clip;
  const tile = row.classList.contains("is-tile");
  const wide = tile || row.classList.contains("is-wide");
  const long = clip.kind === "text" && (clip.length > 60 || clip.text.includes("\n")) && !["link", "colour"].includes(row.dataset.kind);
  row.classList.toggle("is-long", long);
  const facts = [
    wide && `${clip.width.toLocaleString()} × ${clip.height.toLocaleString()}`,
    clip.length > 600 && `${clip.length.toLocaleString()} letters`,
    ((wide && !tile) || long) && placeName(clip.host, chrome.runtime.id),
    ago(clip.at),
  ];
  const info = row.querySelector(".clip-info");
  info.innerHTML = clip.kept ? ink("star") : "";
  const format = wide && MIME_EXT[clip.mime];
  if (format) info.append(fileTag(format));
  const words = make("span");
  words.textContent = facts.filter(Boolean).join(" · ");
  if (clip.host && clip.host !== placeName(clip.host, chrome.runtime.id)) words.dataset.tip = clip.host;
  info.append(words);
  if (clip.shot) return;
  const keep = row.querySelector(".clip-keep");
  const label = clip.kept ? "Kept: let it go with time" : "Keep it";
  keep.setAttribute("aria-pressed", String(clip.kept));
  keep.setAttribute("aria-label", label);
  keep.dataset.tip = label;
}

/** Say on the entry itself how it went. */
export function noteOn(row, words, ok = true) {
  if (ok === true) return void keyDone(row, words, { hold: 1000 });
  const note = row.querySelector(".clip-note");
  note.classList.toggle("is-waiting", !!ok);
  note.innerHTML = ink(ok ? "busy" : "close");
  note.append(words);
  row.classList.add("is-noted");
  jellyIn(note, { from: "0.5 0.5", duration: 560 });
  clearTimeout(row.noted);
  row.noted = setTimeout(() => row.classList.remove("is-noted"), 1300);
}
