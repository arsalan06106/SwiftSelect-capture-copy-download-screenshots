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
import { bead, white } from "./icons/index.js";
import { jellyIn, jellyOut, softKeys, wobble } from "./jelly.js";
import { slidePill } from "./shared.js";
import { privateIn } from "./private.js";

const wordsIn = (text) => text.match(/\S+/g)?.length || 0;
const many = (n, what) => `${n.toLocaleString()} ${what}${n === 1 ? "" : "s"}`;

/**
 * Open the window in `root` (a shadow root, or a page's body).
 *   text      what is in it
 *   ways      other ways to have it: [[label, text], …], the first one shown
 *   title, about   what it is of: a name, and a quiet word beside the count
 *   dark, look     the tone and colour of the glass
 *   kept      it is in the Gallery already: keeping it saves the changes
 *   loose     it holds changes already that nobody has kept
 *   copy, download, keep   do it with a text; resolve to whether it worked.
 *             Without `keep` there is no such key.
 *   onLeft    it was closed with changes in it: (text)
 *   onClosed  it is gone
 */
export function openTextWindow(root, { text = "", ways = [], title = "", about = "", dark = false, look = "", kept = false, loose = false, copy, download, keep, onLeft, onClosed } = {}) {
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
    <textarea class="ss-read-area" dir="auto" spellcheck="false" autocomplete="off" aria-label="The text"></textarea>
    <footer class="ss-read-foot">
      <p class="ss-read-note" role="status"></p>
      <button type="button" class="ss-read-key" data-do="only" hidden>${bead("fit")}<span>Keep only this</span></button>
      <button type="button" class="ss-read-key is-round" data-do="download" aria-label="Save as a text file" title="Save as a text file">${bead("download")}</button>
      <button type="button" class="ss-read-key" data-do="keep">${bead("gallery")}<span></span></button>
      <button type="button" class="ss-read-key is-main ss-tinted" data-hue="iris" data-do="copy">${white("copy")}<span>Copy</span></button>
    </footer>`;
  const $ = (sel) => win.querySelector(sel);
  const key = (name) => $(`[data-do="${name}"]`);
  const area = $("textarea");
  const say = (el, words) => el.textContent !== words && (el.textContent = words);

  area.value = ways[0]?.[1] ?? text;
  let held = loose ? null : area.value; // the text as it was last kept, or came
  let closing = false;
  $("h1").textContent = title || "Text";
  $(".ss-read-about").textContent = about ? ` · ${about}` : "";
  key("keep").hidden = !keep;

  const changed = () => area.value !== held;
  const marked = () => area.value.slice(area.selectionStart, area.selectionEnd);

  /** The words on a key, not those of the green sign that may lie over it. */
  const label = (name) => key(name).querySelector(":scope > span:not(.ss-done)");

  /** What the keys say follows what is in the window and what is marked. */
  function tell() {
    const some = marked();
    const part = some.trim() && some.length < area.value.length;
    say($(".ss-read-count"), part ? `${many(wordsIn(some), "word")} of ${wordsIn(area.value).toLocaleString()}` : many(wordsIn(area.value), "word"));
    say(label("copy"), part ? "Copy selection" : "Copy");
    key("only").hidden = !part;
    const empty = !area.value.trim();
    for (const name of ["copy", "download", "keep"]) key(name).disabled = empty;
    say(label("keep"), kept ? "Save changes" : "Save to Gallery");
    if (kept && !changed()) key("keep").disabled = true;
    else if (kept) undone(key("keep"));
  }

  // Looking for private details takes a while in a long text.
  let looking = 0;
  function lookForPrivate(delay = 500) {
    clearTimeout(looking);
    looking = setTimeout(() => {
      const n = area.value.length < 200000 ? privateIn(area.value).length : 0;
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
    const left = changed() && area.value.trim() ? area.value : "";
    clearTimeout(looking);
    await jellyOut(win, { to: "0.9 0.86", shift: "0 14px" });
    if (win.open) win.close();
    win.remove();
    if (left) onLeft?.(left);
    onClosed?.();
  }

  const DO = {
    close,
    async copy(button) {
      const part = marked();
      const what = part.trim() ? part : area.value;
      const good = await copy(what);
      if (good) keyDone(button, "Copied");
      note(good ? `Copied ${many(wordsIn(what), "word")}` : "The clipboard refused the text", good);
    },
    async download(button) {
      const good = await download(area.value);
      if (good) keyDone(button, "Saved");
      note(good ? "Saved to Downloads" : "The file could not be saved", good);
    },
    async keep(button) {
      const now = area.value;
      const good = await keep(now);
      if (good) {
        held = now;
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

  if (ways.length > 1) {
    const row = $(".ss-read-ways");
    row.hidden = false;
    const pick = (button) => {
      for (const b of row.querySelectorAll("button")) {
        b.setAttribute("aria-checked", String(b === button));
        b.tabIndex = b === button ? 0 : -1;
      }
      slidePill(row, button);
    };
    ways.forEach(([label, words]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "radio");
      button.textContent = label;
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-checked") === "true") return;
        const fresh = !changed();
        replace(words);
        if (fresh) held = words; // only looked at in another way
        tell();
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
      const target = key("keep").hidden ? key("download") : key("keep");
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
  win.showModal();
  area.focus();
  area.setSelectionRange(0, 0);
  area.scrollTop = 0;
  tell();
  lookForPrivate(0);
  jellyIn(win, { from: "0.86 0.72", shift: "0 26px" });
  return { close, isOpen: () => win.isConnected && !closing };
}
