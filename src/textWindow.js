/**
 * A text, open to be read, changed and used: copied, as a whole or only the
 * part that is marked, kept in the Gallery, or saved as a file.
 *
 * One window for web pages (src/capture/textView.js) and the Gallery. It is
 * a dialog of its own, so nothing under it hears the keys that are typed.
 * Changes are never lost in silence: a press beside it closes it only when
 * there are none, and whoever opened it is handed what was not kept.
 *
 * Its looks are in design/text.css.
 */
import { keyDone, undone } from "./doneKey.js";
import { bead, hueOf, white } from "./icons/index.js";
import { glide, jellyIn, jellyOut, softKeys, wobble } from "./jelly.js";
import { reveal } from "./motion.js";
import { ownTips } from "./ownTips.js";
import { privateIn } from "./private.js";
import { chosenForm, tidyHtml } from "./rich/form.js";
import { readHtml, readRich } from "./rich/read.js";
import { toHtml, toMarkdown, toText } from "./rich/write.js";
import { richPdf } from "./rich/pdf.js";

/** What it can be saved as. */
const FILES = [
  { ext: "txt", name: "Text", icon: "file", says: "Plain words" },
  { ext: "md", name: "Markdown", icon: "markdown", says: "For notes and Git" },
  { ext: "pdf", name: "PDF", icon: "pdf", says: "To print or send" },
  { ext: "html", name: "Web page", icon: "globe", says: "Opens anywhere" },
];
const safe = (s) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
/** Plain words as blocks: an empty line begins a new paragraph. */
const blocksOf = (text) => text.split(/\n{2,}/).filter((p) => p.trim()).map((p) => ({ t: "p", c: p.split("\n").flatMap((line, i) => (i ? [{ t: "br" }, line] : [line])) }));
const pageOf = (html, title) =>
  `<!doctype html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title)}</title><style>body{max-width:44rem;margin:3rem auto;padding:0 1.25rem;font:1.0625rem/1.65 system-ui,sans-serif;color:#1b1d2a}h1,h2,h3{line-height:1.25}pre{padding:1rem;overflow:auto;background:#f3f5fa;border-radius:.75rem}code{font-family:ui-monospace,Consolas,monospace;font-size:.92em}blockquote{margin-inline:0;padding-inline-start:1rem;border-inline-start:3px solid #b9c2ee;color:#454b5c}table{border-collapse:collapse}td,th{padding:.4rem .7rem;border-bottom:1px solid #d5dae6;text-align:start}img{max-width:100%;height:auto}a{color:#2456d6}</style></head><body>\n${html}\n</body></html>\n`;

const wordsIn = (text) => text.match(/\S+/g)?.length || 0;
const many = (n, what) => `${n.toLocaleString()} ${what}${n === 1 ? "" : "s"}`;

/**
 * Open the window in `root` (a shadow root, or a page's body).
 *   text      what is in it
 *   html      the same text with its form: it is shown formatted then, and
 *             can also be had as Markdown or as plain words
 *   ways      other ways to have it: [[label, text], …], the first one shown
 *   source    the address it is from, for the files
 *   saving    the choice of files is open from the start
 *   title, about   what it is of: a name, and a quiet word beside the count
 *   dark, look     the tone and colour of the glass
 *   kept      it is in the Gallery already: keeping it saves the changes
 *   loose     it holds changes already that nobody has kept
 *   copy(text, html), keep(text, html), download(blob, ext)   do it; resolve
 *             to whether it worked. Without `keep` there is no such key.
 *   onLeft    it was closed with changes in it: (text, html)
 *   onClosed  it is gone
 */
export function openTextWindow(root, { text = "", html = "", source = "", saving = false, ways = [], title = "", about = "", dark = false, look = "", kept = false, loose = false, copy, download, keep, onLeft, onClosed } = {}) {
  const win = document.createElement("dialog");
  win.className = `ss-read ${dark ? "qs-theme-glass-dark" : ""}`;
  if (look) win.dataset.look = look;
  win.setAttribute("aria-labelledby", "ss-read-title");
  win.innerHTML = `
    <header class="ss-read-head">
      <span class="ss-read-tile">${bead("words")}</span>
      <div class="ss-read-names"><h1 id="ss-read-title"></h1><p><span class="ss-read-count"></span><span class="ss-read-about"></span></p></div>
      <button type="button" class="ss-read-key is-round" data-do="close" aria-label="Close">${bead("close")}</button>
    </header>
    <div class="ss-read-tools">
      <div class="ss-read-ways" role="radiogroup" aria-label="How much of the text" hidden></div>
      <button type="button" class="ss-read-key is-quiet" data-do="hide" hidden>${bead("eyeOff")}<span></span></button>
    </div>
    <div class="ss-read-area ss-read-form" dir="auto" contenteditable="true" role="textbox" aria-multiline="true" aria-label="The text" spellcheck="false" hidden></div>
    <textarea class="ss-read-area" dir="auto" spellcheck="false" autocomplete="off" aria-label="The text"></textarea>
    <div class="ss-read-files" role="group" aria-label="Save as" hidden>
      ${FILES.map((f) => `<button type="button" class="ss-read-file" data-ext="${f.ext}" data-hue="${hueOf(f.icon)}">${bead(f.icon)}<span><b>${f.name}</b><small>${f.says}</small></span></button>`).join("")}
    </div>
    <footer class="ss-read-foot">
      <p class="ss-read-note" role="status"></p>
      <button type="button" class="ss-read-key" data-do="only" hidden>${bead("fit")}<span>Keep only this</span></button>
      <button type="button" class="ss-read-key is-round" data-do="files" aria-expanded="false" aria-label="Save as a file" data-tip="Save as a file">${bead("download")}</button>
      <button type="button" class="ss-read-key" data-do="keep">${bead("gallery")}<span></span></button>
      <button type="button" class="ss-read-key is-main ss-tinted" data-hue="iris" data-do="copy">${white("copy")}<span>Copy</span></button>
    </footer>`;
  const $ = (sel) => win.querySelector(sel);
  const key = (name) => $(`[data-do="${name}"]`);
  const area = $("textarea");
  const say = (el, words) => el.textContent !== words && (el.textContent = words);

  // With its form there are three ways to have it. What is changed in one of
  // them goes along to the others, as long as those are as they were made.
  const form = $(".ss-read-form");
  const rich = html ? tidyHtml(html, source) : "";
  let way = rich ? "form" : "text"; // "form" | "md" | "text"
  if (rich) {
    form.innerHTML = rich; // our own tidy HTML: only headings, lists, links …
    ways = [["Formatted", "form"], ["Markdown", "md"], ["Plain text", "text"]];
  }
  const formBlocks = () => readRich(form, { base: source || document.baseURI });
  const theText = () => (way === "form" ? toText(formBlocks()) : area.value);
  const theForm = () => (way === "form" ? toHtml(formBlocks()) : "");
  if (!rich) area.value = ways[0]?.[1] ?? text;
  let formChanged = false;
  let held = loose ? null : theText(); // the text as it was last kept, or came
  let closing = false;
  $("h1").textContent = title || "Text";
  $(".ss-read-about").textContent = about ? ` · ${about}` : "";
  key("keep").hidden = !keep;

  const changed = () => (way === "form" ? formChanged || held === null : area.value !== held);
  const chosen = () => root.getSelection?.() || document.getSelection();
  const marked = () => {
    if (way !== "form") return area.value.slice(area.selectionStart, area.selectionEnd);
    const some = chosen();
    return some?.rangeCount && form.contains(some.anchorNode) ? some.toString() : "";
  };

  /** The words on a key, not those of the green sign that may lie over it. */
  const label = (name) => key(name).querySelector(":scope > span:not(.ss-done)");

  /** What the keys say follows what is in the window and what is marked. */
  function tell() {
    const some = marked();
    const all = way === "form" ? form.innerText : area.value;
    const part = some.trim() && some.trim().length < all.trim().length;
    say($(".ss-read-count"), part ? `${many(wordsIn(some), "word")} of ${wordsIn(all).toLocaleString()}` : many(wordsIn(all), "word"));
    say(label("copy"), part ? "Copy selection" : "Copy");
    key("only").hidden = !part || way === "form";
    const empty = !all.trim();
    for (const name of ["copy", "files", "keep"]) key(name).disabled = empty;
    say(label("keep"), kept ? "Save changes" : "Save to Gallery");
    if (kept && !changed()) key("keep").disabled = true;
    else if (kept) undone(key("keep"));
  }

  // Looking for private details takes a while in a long text.
  let looking = 0;
  function lookForPrivate(delay = 500) {
    clearTimeout(looking);
    looking = setTimeout(() => {
      const all = way === "form" ? form.textContent : area.value;
      const n = all.length < 200000 ? privateIn(all).length : 0;
      key("hide").hidden = !n;
      say(label("hide"), `Hide ${many(n, "private detail")}`);
    }, delay);
  }

  /** Put another text in, so that Ctrl+Z brings the old one back. */
  function replace(next) {
    area.focus();
    area.select();
    if (next.length > 300000 || !document.execCommand("insertText", false, next)) area.value = next;
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
    tell();
    lookForPrivate(0);
  }

  let noteTimer = 0;
  function note(words, good = true) {
    const el = $(".ss-read-note");
    clearTimeout(noteTimer);
    el.textContent = words;
    el.classList.toggle("is-bad", !good);
    el.classList.add("is-on");
    noteTimer = setTimeout(() => el.classList.remove("is-on"), 2600);
  }

  async function close() {
    if (closing) return;
    closing = true;
    const left = changed() && theText().trim() ? [theText(), theForm()] : null;
    clearTimeout(looking);
    await jellyOut(win, { to: "0.9 0.86", shift: "0 14px" });
    if (win.open) win.close();
    win.remove();
    if (left) onLeft?.(...left);
    onClosed?.();
  }

  const DO = {
    close,
    async copy(button) {
      const part = marked();
      const what = part.trim() ? part : theText();
      const good = await copy(what, way !== "form" ? "" : part.trim() ? chosenForm(chosen()) : theForm());
      if (good) keyDone(button, "Copied");
      note(good ? `Copied ${many(wordsIn(what), "word")}` : "The clipboard refused the text", good);
    },
    files(button, open = $(".ss-read-files").hidden) {
      button.setAttribute("aria-expanded", String(open));
      reveal($(".ss-read-files"), open);
    },
    async keep(button) {
      const now = theText();
      const good = await keep(now, theForm());
      if (good) {
        held = way === "form" ? now : area.value;
        formChanged = false;
        kept = true;
        keyDone(button, "Saved");
      }
      note(good ? "Saved in the Gallery" : "The Gallery could not take it", good);
      tell();
    },
    only() {
      replace(marked().trim());
      note("The rest is gone. Undo with Ctrl+Z");
    },
    hide() {
      if (way === "form") {
        let n = 0;
        const walk = document.createTreeWalker(form, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const node = walk.currentNode;
          for (const { from, to } of privateIn(node.data).reverse()) {
            node.data = `${node.data.slice(0, from)}••••${node.data.slice(to)}`;
            n++;
          }
        }
        formChanged = true;
        tell();
        lookForPrivate(0);
        return note(`${many(n, "private detail")} hidden`);
      }
      let text = area.value;
      const found = privateIn(text);
      for (const { from, to } of found.reverse()) text = `${text.slice(0, from)}••••${text.slice(to)}`;
      replace(text);
      note(`${many(found.length, "private detail")} hidden`);
    },
  };
  win.addEventListener("click", (e) => {
    const button = e.target.closest?.("[data-do]");
    if (button && !button.disabled) Promise.resolve(DO[button.dataset.do](button)).catch(() => note("That did not work", false));
  });

  /** Saved as a file of the chosen kind: the whole text, as it stands now. */
  async function save(button) {
    const { ext } = button.dataset;
    const text = theText();
    const blocks = way === "form" ? formBlocks() : null;
    // A headline and the source go along where the text itself has none.
    const named = blocks?.some((b) => b.t === "h" && b.n === 1) || !title || /^text$/i.test(title);
    const all = [...(named ? [] : [{ t: "h", n: 1, c: [title] }]), ...(blocks || blocksOf(text))];
    button.classList.add("is-busy");
    try {
      const file = {
        txt: () => new Blob([text], { type: "text/plain" }),
        md: () => new Blob([way === "md" ? area.value : `${toMarkdown(all)}\n${source ? `\n[Source](${source})\n` : ""}`], { type: "text/markdown" }),
        html: () => new Blob([pageOf(toHtml(all) + (source ? `\n<p><small>Source: <a href="${safe(source)}">${safe(source)}</a></small></p>` : ""), title)], { type: "text/html" }),
        pdf: () => richPdf(all, { title, source }),
      }[ext]();
      const good = await download(await file, ext);
      if (good) keyDone(button, "Saved");
      note(good ? "Saved to Downloads" : "The file could not be saved", good);
    } catch (err) {
      console.warn("SwiftSelect: the file could not be made", err);
      note("The file could not be made", false);
    }
    button.classList.remove("is-busy");
  }
  $(".ss-read-files").addEventListener("click", (e) => {
    const button = e.target.closest("[data-ext]");
    if (button && !button.classList.contains("is-busy")) save(button);
  });

  /** Formatted, as Markdown, or only the words: the same text another way. */
  function turnTo(next) {
    const was = { way, changed: changed() };
    const now = way === "form" ? formBlocks() : null;
    if (now) made.blocks = now;
    else if (was.changed) made.blocks = way === "md" ? null : blocksOf(area.value);
    way = next;
    const blocks = made.blocks || blocksOf(area.value);
    form.hidden = next !== "form";
    area.hidden = next === "form";
    if (next === "form") {
      if (!now && was.changed) form.innerHTML = toHtml(blocks);
      formChanged = was.changed;
    } else {
      area.value = next === "md" ? toMarkdown(blocks) : toText(blocks);
      held = was.changed ? null : area.value;
      area.scrollTop = 0;
    }
    tell();
    lookForPrivate(0);
  }
  const made = { blocks: rich ? readHtml(rich, { base: source }) : null };
  if (rich) {
    form.hidden = false;
    area.hidden = true;
    form.addEventListener("input", () => {
      formChanged = true;
      tell();
      lookForPrivate();
    });
    // What is put in comes as tidy as the rest.
    form.addEventListener("paste", (e) => {
      const html = tidyHtml(e.clipboardData.getData("text/html"));
      e.preventDefault();
      if (html) document.execCommand("insertHTML", false, html);
      else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    });
    form.addEventListener("click", (e) => {
      const link = e.target.closest?.("a[href]");
      if (link && (e.ctrlKey || e.metaKey)) window.open(link.href, "_blank", "noopener");
    });
    for (const type of ["keyup", "pointerup"]) form.addEventListener(type, tell);
  }

  if (ways.length > 1) {
    const row = $(".ss-read-ways");
    row.hidden = false;
    const pick = (button) => {
      for (const b of row.querySelectorAll("button")) {
        b.setAttribute("aria-checked", String(b === button));
        b.tabIndex = b === button ? 0 : -1;
      }
      glide(row, button);
    };
    ways.forEach(([label, words]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "radio");
      button.textContent = label;
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-checked") === "true") return;
        if (rich) turnTo(words);
        else {
          const fresh = !changed();
          replace(words);
          if (fresh) held = words; // only looked at in another way
          tell();
        }
        pick(button);
        button.focus();
      });
      row.append(button);
    });
    row.addEventListener("keydown", (e) => {
      if (!/^Arrow/.test(e.key)) return;
      const all = [...row.querySelectorAll("button")];
      const next = all[(all.indexOf(e.target) + (/Right|Down/.test(e.key) ? 1 : -1) + all.length) % all.length];
      e.preventDefault();
      next.click();
    });
    requestAnimationFrame(() => pick(row.querySelector("button")));
  }

  area.addEventListener("input", () => {
    tell();
    lookForPrivate();
  });
  for (const type of ["select", "selectionchange", "keyup", "pointerup"]) area.addEventListener(type, tell);
  win.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    // Ctrl+S would save the page underneath.
    if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (e.repeat) return;
      const target = key("keep").hidden ? key("files") : key("keep");
      if (!target.disabled) target.click();
    } else if (e.key === "Enter") {
      e.preventDefault();
      key("copy").click();
    }
  });
  win.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  // Closed by the browser itself, which may not be asked twice
  win.addEventListener("close", close);
  let pressed = false;
  const beside = (e) => {
    const r = win.getBoundingClientRect();
    return e.target === win && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  win.addEventListener("pointerdown", (e) => (pressed = beside(e)));
  win.addEventListener("pointerup", (e) => {
    if (!pressed || !beside(e)) return;
    if (!changed()) return close();
    wobble(win, { x: 0.012, y: -0.012 });
    note("You changed something. Copy it, save it, or close with ×");
  });
  // What is typed here is not for the page: its shortcuts, or its rules
  // about copying.
  for (const type of ["keydown", "keyup", "keypress", "beforeinput", "input", "copy", "cut", "paste", "contextmenu", "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "wheel", "focusin", "focusout"]) {
    win.addEventListener(type, (e) => e.stopPropagation());
  }

  root.append(win);
  if (root === document.body) softKeys(win); // a shadow root of ours has them already
  ownTips(win, { dark });
  win.showModal();
  (rich ? form : area).focus({ preventScroll: true });
  if (!rich) area.setSelectionRange(0, 0);
  area.scrollTop = 0;
  if (saving) DO.files(key("files"), true);
  tell();
  lookForPrivate(0);
  jellyIn(win, { from: "0.86 0.72", shift: "0 26px" });
  return { close, isOpen: () => win.isConnected && !closing };
}
