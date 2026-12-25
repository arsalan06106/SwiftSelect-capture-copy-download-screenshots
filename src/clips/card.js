/**
 * What is on the clipboard, as a card: its title, how to find something, the
 * entries, and what it asks once. Where it lies is not its business: on the
 * glass at a page's edge (shelf.js), in SwiftSelect's own menu, or in a
 * window of its own (inside.js).
 *
 * A press on an entry copies it, and writes a text into the field that was
 * being typed in. Entries can be dragged out, too.
 */
import { bead, tabSign, icon, ink } from "../icons/index.js";
import { readPicture } from "./read.js";
import { button, make } from "./parts.js";
import { makeRow, noteOn, tellRow } from "./row.js";
import { markOurs } from "./ours.js";
import { blobToDataUrl } from "../capture/utils.js";
import { setSettings } from "../settings.js";
import { remember, sendMessage, toPng } from "../shared.js";
import { flip } from "../motion.js";
import { clock } from "../record/video.js";
import { glide, jellyIn, jellyOut } from "../jelly.js";

const TABS = [["all", "All", "all"], ["picture", "Pictures", "camera"], ["text", "Text", "words"], ["gallery", "Gallery", "gallery"]]; // id, name, sign
const ASKS = {
  all: ["Make it your clipboard?", "It can remember what you copy on web pages, on this computer only. Passwords, keys and card numbers are left out. Chrome asks once if it may read the clipboard.", "Yes, remember"],
  read: ["Copied pictures too?", "Chrome asks once if SwiftSelect may read the clipboard. Then pictures and what Copy buttons put there show up here as well.", "Allow"],
};

const hostOf = (url) => URL.parse(url)?.hostname.replace(/^www\./, "") || "";

/** The field being typed in, and where in it, before a press here takes the focus away. */
function writingSpot() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  const isField = el?.matches?.("textarea, input:not([type]), input:is([type=text], [type=search], [type=url], [type=email], [type=tel])") && !el.readOnly && !el.disabled;
  if (!isField && !el?.isContentEditable) return null;
  const chosen = getSelection();
  return { el, range: !isField && chosen.rangeCount ? chosen.getRangeAt(0).cloneRange() : null };
}

function writeInto(spot, text) {
  if (!spot?.el.isConnected) return false;
  spot.el.focus({ preventScroll: true });
  if (spot.range) {
    getSelection().removeAllRanges();
    getSelection().addRange(spot.range);
  }
  // Editors that keep a text of their own lose the lines of what is typed into
  // them all at once. They take a paste, as they do from the keys.
  if (text.includes("\n") && spot.el.isContentEditable) {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    if (!spot.el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true }))) return true;
  }
  // The old command, because it goes on the page's undo and tells the page.
  return document.execCommand("insertText", false, text);
}

/**
 * `root` is what holds the focus (a shadow root), `changed` is told when the
 * card has got another length, `into(clip, how)` opens an entry elsewhere,
 * `can` says which of "pin", "annotate" and "text" are possible there, and
 * `left` is told when it led away, to the Gallery.
 */
export function createCard({ settings, root, changed = () => {}, into, can, left = () => {} }) {
  const el = make("section", "clip-card");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Clipboard");
  const head = make("header", "clip-head", `${icon("clipboard", "clip-badge")}<h2>Clipboard</h2><small class="ss-label is-small" data-hue="indigo"></small>`);
  const tools = make("div", "clip-tools");
  head.append(tools);

  const ways = make("div", "clip-ways");
  const tabs = make("div", "clip-tabs", TABS.map(([id, name, sign]) => `<button type="button" role="tab" data-tab="${id}" aria-label="${name}" title="${name}">${tabSign(sign)}<span>${name}</span></button>`).join(""));
  tabs.setAttribute("role", "tablist");
  const seek = button("clip-round clip-seek", "Find something", bead("search"));
  const field = make("label", "clip-field", ink("search"));
  const words = make("input");
  Object.assign(words, { type: "text", placeholder: "Find in the clipboard", spellcheck: false, autocomplete: "off" });
  words.setAttribute("aria-label", "Find in the clipboard");
  const stop = button("clip-round clip-stop", "Stop looking", bead("close"));
  field.append(words, stop);
  field.hidden = true;
  ways.append(tabs, seek, field);

  const list = make("div", "clip-list");
  const shots = make("div", "clip-list clip-shots"); // the newest of the Gallery
  shots.hidden = true;
  const ask = make("div", "clip-ask");
  ask.hidden = true;
  el.append(head, ways, list, shots, ask);

  let clips = [];
  let tab = "all";
  let wanted = ""; // what is looked for
  let spot = null; // where a text would be written
  let may = {}; // { reads, asked, askedRead }: what was allowed, and asked
  const files = new Map(); // id → Promise<File>
  const rows = new Map(); // id → its row
  const shown = () => [...(tab === "gallery" ? shots : list).querySelectorAll(".clip-row:not([hidden])")];

  // ── Which of them ──
  const matches = (clip) => !wanted || `${clip.text || ""} ${clip.name || ""} ${clip.host || ""}`.toLowerCase().includes(wanted);
  const fits = (clip) => (tab === "all" || clip.kind === tab) && matches(clip);

  function choose() {
    if (tab === "gallery") {
      for (const row of shots.querySelectorAll(".clip-row")) row.hidden = !matches(row.clip);
      sayNoShots();
      return changed();
    }
    for (const clip of clips) if (rows.has(clip.id)) rows.get(clip.id).hidden = !fits(clip);
    // Those kept on purpose first; said so only where there are others, too.
    for (const title of list.querySelectorAll(".clip-part")) title.hidden = !clips.some((c) => fits(c) && c.kept === (title.dataset.part === "kept")) || !clips.some((c) => fits(c) && c.kept);
    sayEmpty();
    changed();
  }
  function showTab(id) {
    tab = id;
    for (const b of tabs.children) if (b.dataset.tab) b.setAttribute("aria-selected", String(b.dataset.tab === id));
    glide(tabs, tabs.querySelector('[aria-selected="true"]'));
    list.hidden = id === "gallery";
    shots.hidden = id !== "gallery";
    words.placeholder = id === "gallery" ? "Find in the newest captures" : "Find in the clipboard";
    if (id === "gallery") drawShots();
    choose();
  }

  // ── The Gallery's newest, to copy, drag or go on with ──
  let gallery = null; // the answer it was drawn from
  async function drawShots() {
    const got = await sendMessage({ type: "gallery-peek", limit: 30 });
    const known = String(gallery?.items?.map((i) => i.id));
    const first = !gallery;
    gallery = got;
    if (String(got?.items?.map((i) => i.id)) === known) return;
    const rows = (got?.items || []).map(({ id, title, url, type, duration, ...item }) => {
      const clip = { ...item, id: `g${id}`, capture: id, shot: true, kind: "picture", name: title, at: item.createdAt, kept: item.favorite, host: hostOf(url), film: type === "recording" ? clock(duration) : "" };
      const row = makeRow(clip, { ...doing, watch: ({ capture }) => leave(capture) });
      tellRow(row, clip);
      return row;
    });
    const all = button("clip-all", "Open the Gallery", `${bead("gallery")}<b>Open the Gallery</b>`);
    all.addEventListener("click", () => leave());
    shots.replaceChildren(...rows, all);
    if (tab !== "gallery") return;
    choose();
    if (first) rows.slice(0, 8).forEach((row, i) => jellyIn(row, { from: "0.9 0.9", duration: 420, delay: i * 22 }));
  }
  async function leave(id) {
    await sendMessage({ type: "open-gallery", ...(id && { id }) });
    left();
  }
  function sayNoShots() {
    shots.querySelector(".clip-empty")?.remove();
    if (!gallery || shown().length) return;
    const [sign, what, how] = wanted ? ["search", "Nothing like that", "Try another word, or look in all of the Gallery."] : ["gallery", "No captures yet", "Whatever you capture or record waits here."];
    shots.prepend(make("div", "clip-empty", `${bead(sign)}<b>${what}</b><span>${how}</span>`));
  }
  tabs.addEventListener("click", (e) => {
    const next = e.target.closest("[data-tab]")?.dataset.tab;
    if (!next || next === tab) return;
    list.scrollTop = 0;
    showTab(next);
    shown().slice(0, 9).forEach((row, i) => jellyIn(row, { from: "0.94 0.84", duration: 520, delay: i * 22 }));
  });
  function look(on) {
    if (on === !field.hidden) return;
    field.hidden = !on;
    ways.classList.toggle("is-seeking", on);
    if (on) {
      jellyIn(field, { from: "0.2 0.9", duration: 560 });
      words.focus({ preventScroll: true });
      return;
    }
    words.value = "";
    wanted = "";
    choose();
    seek.focus({ preventScroll: true });
  }
  seek.addEventListener("click", () => look(true));
  stop.addEventListener("click", () => look(false));
  words.addEventListener("input", () => {
    wanted = words.value.trim().toLowerCase();
    list.scrollTop = 0;
    choose();
  });

  function sayEmpty() {
    list.querySelector(".clip-empty")?.remove();
    if (clips.some(fits)) return;
    const [sign, what, how] = wanted
      ? ["search", "Nothing like that", "Try another word."]
      : [tab === "picture" ? "gallery" : tab === "text" ? "text" : "clipboard", { all: "Nothing here yet", picture: "No pictures yet", text: "No text yet" }[tab], "Pin a capture, or copy something."];
    list.append(make("div", "clip-empty", `${bead(sign)}<b>${what}</b><span>${how}</span>`));
  }

  function onKey(e) {
    if (e.key === "Escape" && !field.hidden) {
      e.preventDefault();
      look(false);
      return true;
    }
    if (e.key === "/" && field.hidden) {
      e.preventDefault();
      look(true);
      return true;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const row = root.activeElement?.closest?.(".clip-row");
    const all = shown();
    if (!step || !all.length || !(row || root.activeElement === words)) return false;
    e.preventDefault();
    all.at(row ? (all.indexOf(row) + step) % all.length : 0)?.querySelector(".clip-take").focus();
    return true;
  }

  // ── Entries ──
  const want = (clip) => {
    if (!files.has(clip.id)) {
      const file = readPicture(clip.id, clip.name);
      file.catch(() => files.delete(clip.id));
      file.then((f) => (file.ready = f), () => {});
      files.set(clip.id, file);
    }
    return files.get(clip.id);
  };

  /** All of a text: a long one is listed with its beginning only. */
  const wholeText = async (clip) => (clip.length > clip.text.length ? (await sendMessage({ type: "clips-text", id: clip.id })).text : clip.text);

  async function take(row) {
    const { clip } = row;
    markOurs();
    if (clip.kind === "text") {
      const text = await wholeText(clip);
      const written = writeInto(spot, text);
      let copied = await navigator.clipboard?.writeText(text).then(() => true, () => false);
      if (!copied) copied = (await sendMessage({ type: "write-text-to-clipboard", text })).success;
      noteOn(row, written ? "Pasted" : copied ? "Copied" : "The clipboard refused", written || copied);
      return;
    }
    row.classList.add("is-busy");
    try {
      const png = want(clip).then(toPng);
      try {
        // A promise keeps the write inside this press, however long it takes.
        await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      } catch {
        const dataUrl = await blobToDataUrl(await png);
        if (!(await sendMessage({ type: "write-image-to-clipboard", dataUrl })).success) throw new Error("refused");
      }
      markOurs();
      noteOn(row, "Copied");
    } catch {
      noteOn(row, "Could not copy", false);
    }
    row.classList.remove("is-busy");
  }

  const doing = {
    take,
    want,
    words: wholeText,
    file: (id) => files.get(id)?.ready,
    can,
    into: (row, how) => into(row.clip, how),
    keep: (row) => sendMessage({ type: "clips-keep", id: row.clip.id, kept: !row.clip.kept }),
    async remove(row) {
      await jellyOut(row, { to: "0.86 0.3" });
      sendMessage({ type: "clips-remove", id: row.clip.id });
    },
  };

  /** The entries as they are now, in their order. Returns those that are new. */
  function draw() {
    const fresh = [];
    for (const [id, row] of rows) {
      if (clips.some((c) => c.id === id)) continue;
      row.remove();
      rows.delete(id);
      files.delete(id);
    }
    for (const clip of clips) {
      if (!rows.has(clip.id)) {
        rows.set(clip.id, makeRow(clip, doing));
        fresh.push(rows.get(clip.id));
      }
      const row = rows.get(clip.id);
      tellRow(row, clip);
    }
    list.replaceChildren();
    for (const [id, title] of [["kept", "Kept"], ["rest", "Latest"]]) {
      const some = clips.filter((c) => c.kept === (id === "kept"));
      if (!some.length) continue;
      const name = make("h3", "clip-part", title);
      name.dataset.part = id;
      list.append(name, ...some.map((c) => rows.get(c.id)));
    }
    head.querySelector("small").textContent = clips.length || "";
    choose();
    return fresh;
  }

  async function refresh() {
    const got = await sendMessage({ type: "clips-list" });
    if (!got?.success) return null;
    const known = clips.length;
    clips = got.clips;
    may.reads = got.reads;
    return { ...got, known };
  }
  /** Show what has changed since; the rest glides to its new place. */
  function update({ known = 0 } = {}) {
    const at = list.scrollTop;
    const focus = root.activeElement?.closest?.(".clip-list") ? root.activeElement : null;
    let fresh = [];
    flip(shown(), () => (fresh = draw()));
    list.scrollTop = at;
    if (focus?.isConnected && root.activeElement !== focus) focus.focus({ preventScroll: true }); // moved, it lost it
    drawAsk();
    changed();
    if (known) for (const row of fresh) jellyIn(row, { from: "0.8 0.4" });
  }

  // ── What it may do, asked once ──
  function drawAsk() {
    const { clipAll } = settings() || {};
    const what = !clipAll && !may.asked ? "all" : clipAll && may.reads === false && !may.askedRead ? "read" : "";
    ask.hidden = !what;
    if (!what || ask.dataset.what === what) return;
    ask.dataset.what = what;
    const [title, words, yes] = ASKS[what];
    ask.innerHTML = `<b>${title}</b><p>${words}</p><div><button type="button" class="clip-yes ss-tinted" data-hue="iris">${yes}</button><button type="button" class="clip-no">Not now</button></div>`;
  }
  /** On, and with the one permission it takes. Chrome wants a press for that. */
  function allow() {
    const answer = sendMessage({ type: "clips-allow" });
    asked({ clipAsked: true, clipReadAsked: true });
    if (!settings()?.clipAll) setSettings({ clipShelf: true, clipAll: true });
    return answer;
  }
  function asked(kept) {
    may = { ...may, asked: true, askedRead: may.askedRead || !!kept.clipReadAsked };
    remember(kept);
  }
  ask.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.matches(".clip-yes")) allow();
    else asked(ask.dataset.what === "read" ? { clipReadAsked: true } : { clipAsked: true, clipReadAsked: true });
    await jellyOut(ask, { to: "0.86 0.4" });
    drawAsk();
    for (const a of ask.getAnimations()) a.cancel();
    changed();
  });

  return {
    el,
    head,
    tools,
    list,
    rows,
    refresh,
    update,
    onKey,
    draw() {
      draw();
      drawAsk();
      showTab(tab);
    },
    drawAsk,
    allow,
    asking(kept) {
      may = { ...may, ...kept };
    },
    /** A press in here is about to take the focus from the page. */
    noteSpot: () => (spot = writingSpot() || (spot?.el.isConnected && root.activeElement ? spot : null)),
    swellIn: () => shown().slice(0, 9).forEach((row, i) => jellyIn(row, { from: "0.86 0.7", shift: "0 14px", delay: 50 + i * 32 })),
    remove: (row) => doing.remove(row),
    first: () => list.querySelector(".clip-take"),
    get clips() {
      return clips;
    },
    /** As tall as it would like to be. */
    natural() {
      const at = list.scrollTop;
      const shotsAt = shots.scrollTop;
      el.style.height = "auto";
      const tall = el.offsetHeight;
      el.style.height = "";
      list.scrollTop = at;
      shots.scrollTop = shotsAt;
      return tall;
    },
  };
}
