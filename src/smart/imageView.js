/**
 * The images of the page in front: found, sorted out from the page's dress,
 * looked at closely, and saved one by one, together or as a ZIP. Finding them
 * is imageFind.js, what they are worth imageRules.js.
 *
 *   mountImages(root, bar) → { look(tab), bar }   `bar`: { label, kinds, pick } of the one bar of the media
 */
import { watchSize } from "../watchSize.js";
import { bead, send, toast } from "../pageKit.js";
import { white } from "../icons/index.js";
import { columnsIn, make, mountBar } from "../sideParts.js";
import { addCapture } from "../storage.js";
import { formatBytes } from "../shared.js";
import { glide } from "../jelly.js";
import { writeZip } from "../gallery/zip.js";
import { getSettings, setSettings } from "../settings.js";
import { asType, drawn, getImage, lend } from "./imageGet.js";
import { fileTag } from "../labels.js";
import { nameOfPage } from "../video/rules.js";
import { arrive } from "./videoMotion.js";
import { createWall } from "./wall.js";
import { bestOf, codeOf, coloursOf, imagePath, kindOfBytes, isFiltered, isGraphic, keysOf, largerOf, MIME_EXT, NO_FILTER, passes, titleOf, typeOf } from "./imageRules.js";

const KINDS = [["best", "Pictures", "picture", "Photos and pictures, each in its largest size"], ["graphic", "Graphics", "palette", "Logos, icons and drawings"], ["all", "All", "all", "Everything on the page, small ones too"]];
const FILTERS = [
  ["size", "Size", [["any", "Any"], ["small", "Small"], ["medium", "Medium"], ["large", "Large"]]],
  ["shape", "Shape", [["any", "Any"], ["wide", "Wide"], ["tall", "Tall"], ["square", "Square"]]],
  ["order", "Order", [["page", "On the page"], ["size", "Largest first"]]],
];
const CODES = [["address", "Address"], ["html", "HTML"], ["css", "CSS"], ["markdown", "Markdown"]];
const TURN = 60; // cards at once
const NEXT = 5; // pages after this one that are read at a press
const AT_ONCE = 4;
const WAITS = 1200; // so long one is not shown whose size is just being asked: it may be a sign, or go again
const area = (it) => (it.width || 0) * (it.height || 0);
const seg = (name, label, options) => `<div class="seg" role="radiogroup" aria-label="${label}" data-seg="${name}">${options.map(([v, t]) => `<button type="button" role="radio" data-value="${v}">${t}</button>`).join("")}</div>`;
const line = (label, control) => `<div class="im-line"><b>${label}</b>${control}</div>`;

/** Marks the chosen one of a row, and lets the drop run there. */
function mark(row, value) {
  for (const b of row.querySelectorAll("[data-value]")) {
    const on = b.dataset.value === value;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  glide(row, row.querySelector('[aria-checked="true"]'));
}
/** Several at a time, in their order. */
async function each(list, does) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
    while (next < list.length) {
      const i = next++;
      await does(list[i], i);
    }
  }));
}

export function mountImages(root, { label, kinds, pick: turn }) {
  root.className = "images";
  root.innerHTML = `<h2 class="sr-only">Images</h2>
    <div class="im-all">
      <div class="im-sheet" id="im-filter" hidden>
        ${line("Show", seg("show", "Show", KINDS))}
        ${FILTERS.map(([id, label, options]) => line(label, seg(id, label, options))).join("")}
        ${line("File", '<div class="im-types" role="group" aria-label="Kind of file"></div>')}
        <button type="button" class="btn im-clear" data-do="clear">Clear the filter</button>
      </div>
      <div class="gif-list"></div>
      <div class="gif-bar im-foot">
        <button type="button" class="btn" data-do="every">Select all</button>
        <button type="button" class="sg-round" data-do="how" aria-label="How they are saved" data-tip="How they are saved" data-tip-desc="Folder, names and format" aria-expanded="false">${bead("folder")}</button>
        <button type="button" class="btn" data-do="zip" hidden>ZIP</button>
        <button type="button" class="btn btn-primary" data-do="save" hidden>Save</button>
      </div>
      <div class="im-sheet im-how" id="im-how" hidden>
        ${line("As", seg("imageType", "Kind of file", [["same", "As it is"], ["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]]))}
        ${line("Names", seg("imageNames", "Names", [["site", "As on site"], ["number", "1, 2, 3"], ["own", "Your word"]]))}
        <input type="text" class="input" data-field="imageWord" aria-label="Your word for their names" placeholder="Your word, then 001, 002 …" maxlength="60" spellcheck="false" hidden>
        ${line("Folder", '<input type="text" class="input" data-field="imageFolder" aria-label="Folder in Downloads" maxlength="80" spellcheck="false">')}
        <div class="im-line"><b id="im-by">Several go in their site's folder</b><button type="button" class="ss-switch" role="switch" data-flip="imageBySite" aria-labelledby="im-by"></button></div>
      </div>
    </div>
    <article class="im-look" tabindex="-1" hidden aria-label="One image"></article>`;
  const $ = (sel) => root.querySelector(sel);
  const all = $(".im-all");
  const list = $(".gif-list");
  const look = $(".im-look");
  const bar = mountBar(all, { label, kinds, find: "Search by name or address", keys: [["filter", "Filter", "sliders", "By size, shape and format"], ["more", "Find more: scroll, then the next pages", "full"]] }, {
    pick: turn,
    typed: () => again(),
  });
  const filterKey = bar.el.querySelector('[data-do="filter"]');
  const moreKey = bar.el.querySelector('[data-do="more"]');
  filterKey.setAttribute("aria-expanded", "false");

  // ── What is known, for each tab by itself ──
  const tabs = new Map(); // tab id → { page, title, who, here, chosen, dead }
  const start = () => ({ page: "", title: "", who: crypto.randomUUID(), here: new Map(), chosen: new Set(), saved: new Set(), dead: new Set(), asked: new Set(), looked: new Set(), cards: new Map() }); // cards: picture, whatever its version → its card
  let now = start();
  let tab = null;
  let kind = "best";
  let filter = { ...NO_FILTER };
  let settings = null;
  let shown = TURN;
  let searching = 0; // the tab that is scrolled through
  let open = ""; // the address of the one looked at closely
  const where = () => ({ tabId: tab?.id, page: now.page });

  let sorted = null; // { best, graphic, all }, until something is known better
  function sort() {
    if (sorted) return sorted;
    const every = [...now.here.values()];
    // What the page only names is not on it: it counts where it is a larger one of what is.
    const best = bestOf(every);
    const worthy = new Set(best);
    sorted = { best, graphic: every.filter((i) => i.kind !== "told" && isGraphic(i)), all: every.filter((i) => i.kind !== "told" || worthy.has(i)) };
    // A larger one took the place of one that was chosen, or is looked at.
    const here = new Set(sorted[kind].map((i) => i.url));
    const lost = [...now.chosen, open].filter((url) => url && !here.has(url) && now.here.has(url));
    if (lost.length && kind === "best") {
      const keys = keysOf(every);
      for (const url of lost) {
        const next = best.find((i) => keys.get(i) === keys.get(now.here.get(url)));
        if (!next) continue;
        if (now.chosen.delete(url)) now.chosen.add(next.url);
        if (url === open) instead = next;
      }
    }
    return sorted;
  }
  let instead = null; // the larger one of what is looked at closely
  function items() {
    const some = sort()[kind].filter((i) => !(i.waits && !i.width) && passes(i, filter, bar.input.value));
    return filter.order === "size" ? some.toSorted((a, b) => area(b) - area(a)) : some;
  }
  const picked = () => items().filter((i) => now.chosen.has(i.url));

  /** Known better than the page said. */
  let soon = 0;
  function learn(it, more) {
    if (!Object.entries(more).some(([k, v]) => v && it[k] !== v)) return;
    Object.assign(it, more);
    sorted = null;
    clearTimeout(soon);
    soon = setTimeout(draw, 180);
  }
  /** How large the file is, where the page shows a smaller one or none. */
  function measure(it, hold = false) {
    if (it.width || now.asked.has(it.url) || it.url.startsWith("blob:")) return;
    now.asked.add(it.url);
    if (hold) {
      it.waits = 1;
      setTimeout(() => it.waits && ((it.waits = 0), (sorted = null), draw()), WAITS);
    }
    const img = Object.assign(new Image(), { referrerPolicy: "no-referrer" });
    img.onload = () => ((it.waits = 0), learn(it, { width: img.naturalWidth, height: img.naturalHeight }));
    img.onerror = () => ((it.waits = 0), drop(it));
    img.src = it.url;
  }

  /** The size of what lies there, as soon as its first bytes tell; 0 when nothing does. */
  const sizeAt = (url) => new Promise((done) => {
    const img = Object.assign(new Image(), { referrerPolicy: "no-referrer" });
    const end = (size) => {
      clearInterval(look);
      clearTimeout(late);
      img.onload = img.onerror = null;
      img.removeAttribute("src"); // the rest of it is not needed
      done(size);
    };
    const tell = () => img.naturalWidth && end([img.naturalWidth, img.naturalHeight]);
    const look = setInterval(tell, 40);
    const late = setTimeout(() => end(null), 12000);
    img.onload = () => tell() || end(null);
    let tries = 0;
    img.onerror = async () => ((!tries++ && (await lend(url, now.page))) ? (img.src = url) : end(null));
    img.src = url;
  });
  /**
   * Is there a larger one? What the page's data says is checked, and where the
   * host has a way to ask for the whole picture, it is asked. A few at a time.
   */
  const queue = [];
  let running = 0;
  function deeper(it) {
    if (now.looked.has(it.url) || !/^https?:/.test(it.url) || isGraphic(it)) return;
    now.looked.add(it.url);
    queue.push([it, now]);
    nextOne();
  }
  function nextOne() {
    while (running < 4 && queue.length) {
      const [it, state] = queue.shift();
      if (state !== now) {
        state.looked.delete(it.url); // when its tab is looked at again
        continue;
      }
      running++;
      dig(it, state).catch(() => {}).finally(() => {
        running--;
        nextOne();
      });
    }
  }
  async function dig(it, state) {
    if (it.kind === "told") {
      const size = await sizeAt(it.url);
      if (state !== now) return;
      if (!size) return void drop(it);
      if (size[0] !== it.width || size[1] !== it.height) learn(it, { width: size[0], height: size[1] });
    }
    for (const url of largerOf(it.url)) {
      if (state.here.has(url) || state.dead.has(url)) continue;
      const size = await sizeAt(url);
      if (state !== now) return;
      if (!size || size[0] < it.width * 1.05 || size[1] < it.height * 0.95) continue;
      state.here.set(url, { ...it, url, kind: "told", of: it.url, width: size[0], height: size[1], thumb: "", bytes: 0, print: undefined });
      state.looked.add(url);
      sorted = null;
      clearTimeout(soon);
      soon = setTimeout(draw, 180);
      return;
    }
  }
  const own = (it) => it.kind === "img" || it.kind === "back" || it.kind === "svg";
  /** What only might have been a picture, and is none, goes. */
  function drop(it) {
    if (own(it) && !it.thumb && it.width) return; // the page has it, whatever its site says to us
    const at = tabs.get(tab?.id);
    if (!at?.here.delete(it.url)) return;
    at.dead.add(it.url);
    at.chosen.delete(it.url);
    sorted = null;
    clearTimeout(soon);
    soon = setTimeout(draw, 180);
  }

  // ── The cards ──
  const wall = createWall(list);
  const key = (does, label, sign) => {
    const b = make("button", "gif-key ss-tray-key", bead(sign));
    b.type = "button";
    Object.assign(b.dataset, { do: does, tip: label });
    b.setAttribute("aria-label", label);
    return b;
  };
  const sayOf = (it) => [it.width && it.height ? `${it.width}×${it.height}` : "", typeOf(it).toUpperCase()].filter(Boolean).join(" · ");
  const tallOf = (it) => Math.min(1.5, Math.max(0.5, it.width && it.height ? it.height / it.width : it.ratio || 0.75));
  /**
   * One card for a picture for as long as it is there. A larger version of it takes
   * the card over: what is seen stays, and is changed for the larger one only
   * where it is too small for its place, once that is loaded.
   */
  const NEEDS = 340; // pixels a card shows, on a usual screen
  function card(it, id = it.url) {
    let el = now.cards.get(id);
    if (!el) {
      el = make("div", "gif im");
      const pick = make("button", "gif-pick");
      pick.type = "button";
      const img = Object.assign(new Image(), { loading: "lazy", decoding: "async", draggable: false, referrerPolicy: "no-referrer" });
      el.tries = 0;
      img.addEventListener("load", () => {
        const { it } = el;
        el.classList.remove("is-lost");
        el.tries = 0;
        it.ratio ||= img.naturalHeight / img.naturalWidth;
        if (img.src === it.url || !it.thumb) learn(it, { width: Math.max(it.width, img.naturalWidth), height: Math.max(it.height, img.naturalHeight) });
        else measure(it);
      });
      img.addEventListener("error", async () => {
        const { it } = el;
        if (el.tries++ === 0 && (await lend(img.src, now.page))) return void (img.src = `${it.thumb || it.url}`);
        if (el.tries < 3 && it.thumb && img.src !== it.url) return void (img.src = it.url);
        el.classList.add("is-lost");
        drop(it);
      });
      const keys = make("div", "gif-keys ss-tray");
      keys.append(key("look", "Look closer", "magnifier"), key("copy", "Copy", "copy"), key("keep", "Add to the Gallery", "gallery"), key("one", "Save", "download"));
      pick.append(img);
      el.append(pick, make("span", "gif-size ss-tray"), make("i", "gif-tick ss-tray", bead("select")), make("i", "gif-had", bead("check")), keys);
      now.cards.set(id, el);
    }
    if (el.it !== it) {
      const img = el.querySelector("img");
      const src = it.thumb || it.url;
      const first = !el.it;
      const old = el.it;
      el.it = it;
      el.dataset.url = it.url;
      img.alt = it.alt || "";
      el.firstElementChild.setAttribute("aria-label", `Choose ${titleOf(it)}`);
      el.classList.toggle("is-sign", isGraphic(it));
      if (first) img.src = src;
      else if (img.src !== src) {
        // Of another shape it is not the whole picture: then the new one is shown.
        const cut = img.naturalWidth && it.width && Math.abs((img.naturalHeight / img.naturalWidth) / (it.height / it.width) - 1) > 0.03;
        if (!img.naturalWidth || cut || img.naturalWidth < NEEDS) {
          const next = Object.assign(new Image(), { referrerPolicy: "no-referrer", src });
          next.decode().then(() => el.it === it && (img.src = src), () => el.it === it && el.classList.contains("is-lost") && (img.src = src));
        } else it.thumb ||= old.thumb || old.url;
      }
    }
    if (kind === "best") deeper(it);
    const on = now.chosen.has(it.url);
    const had = now.saved.has(it.url);
    const save = el.querySelector(".gif-keys").lastElementChild;
    if (had !== (save.dataset.had === "true")) {
      save.dataset.had = had;
      save.innerHTML = bead(had ? "check" : "download");
      save.dataset.tip = had ? "Saved. Save it again" : "Save";
      save.setAttribute("aria-label", save.dataset.tip);
      el.classList.toggle("is-saved", had);
    }
    el.classList.toggle("is-chosen", on);
    el.firstElementChild.setAttribute("aria-pressed", String(on));
    const says = el.querySelector(".gif-size");
    const size = it.width && it.height ? `${it.width}×${it.height}` : "";
    if (says.dataset.says !== sayOf(it)) {
      says.dataset.says = sayOf(it);
      says.replaceChildren(...[typeOf(it) && fileTag(typeOf(it)), size].filter(Boolean));
    }
    return el;
  }

  /** Its card, if it has one, says again whether it is chosen. */
  function remark(it) {
    for (const [id, el] of now.cards) if (el.it === it) card(it, id);
  }

  function foot() {
    const some = items();
    const n = picked().length;
    $('[data-do="save"]').innerHTML = `${white("download")}<span>${n ? `Save ${n}` : "Save"}</span>`;
    $('[data-do="save"]').hidden = $('[data-do="zip"]').hidden = !n;
    $('[data-do="every"]').textContent = n && n === some.length ? "Select none" : "Select all";
    $(".im-foot").hidden = !some.length || busy;
    if (!some.length) sheet("how", false);
  }
  const NOTHING = {
    best: ["No pictures here yet", "Icons and drawings are under Graphics. More may load as you scroll."],
    graphic: ["No graphics here", "Icons, logos and drawings of a page are listed here."],
    all: ["No images here", "Those that load as you scroll come here by themselves."],
  };
  let drawnAs = "";
  const tail = make("div", "sg-more");
  function draw() {
    const some = items();
    const those = sort()[kind];
    bar.note("image", those.length ? those.length.toLocaleString() : "");
    filterKey.classList.toggle("is-set", isFiltered(filter) || kind !== "best");
    moreKey.disabled = !tab;
    moreKey.classList.toggle("is-running", !!searching);
    moreKey.dataset.tip = searching ? "Stop" : "Find more: scroll, then the next pages";
    moreKey.setAttribute("aria-label", moreKey.dataset.tip);
    const keys = keysOf([...now.here.values()]);
    const ids = new Set();
    const laid = some.slice(0, shown).map((it) => {
      // Two of one kind can stand side by side under All: each has its own card then.
      let id = kind === "best" ? keys.get(it) || it.url : it.url;
      if (ids.has(id)) id = it.url;
      ids.add(id);
      return { id, it, tall: tallOf(it) };
    });
    const as = JSON.stringify([kind, laid.map(({ id, it, tall }) => [id, it.url, tall.toFixed(2)]), some.length > shown, columnsIn(list)]);
    if (as === drawnAs) for (const { it, id } of laid) card(it, id);
    else {
      drawnAs = as;
      more.disconnect();
      const out = [];
      if (some.length > shown) out.push(tail);
      if (!some.length) {
        const [title, says] = !tab ? ["No page to look at", "Go to a page to find its images."] : now.here.size && (isFiltered(filter) || bar.input.value) ? ["Nothing like that here", "Change the filter or the words."] : NOTHING[kind];
        out.push(make("div", "gif-none", `${bead(KINDS.find(([id]) => id === kind)[2])}<b>${title}</b><p>${says}</p>`));
      }
      const at = list.contains(document.activeElement) ? document.activeElement : null;
      const was = new Set(list.querySelectorAll("[data-url]"));
      if (some.length) wall.show(laid.map(({ id, it, tall }) => ({ id, el: card(it, id), tall })), { wide: columnsIn(list), as: JSON.stringify([tab?.id, kind, filter, bar.input.value]), tail: out });
      else {
        wall.clear();
        list.replaceChildren(...out);
      }
      if (!bar.input.value) arrive(list, was);
      if (at?.isConnected) at.focus({ preventScroll: true });
      if (some.length > shown) more.observe(list.lastElementChild);
    }
    types();
    foot();
    if (instead) {
      const next = instead;
      instead = null;
      closer(next); // it came while the small one was looked at
    }
  }
  const again = () => {
    shown = TURN;
    draw();
  };
  const more = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    shown += TURN;
    draw();
  }, { rootMargin: "400px" });

  // ── The filter ──
  function types() {
    const row = $(".im-types");
    const count = new Map();
    for (const it of sort()[kind]) count.set(typeOf(it) || "other", (count.get(typeOf(it) || "other") || 0) + 1);
    for (const t of filter.types) if (!count.has(t)) count.set(t, 0);
    row.parentElement.hidden = count.size < 2 && !filter.types.length;
    const want = [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    if (row.dataset.has !== String(want)) {
      row.dataset.has = String(want);
      row.replaceChildren(...want.map((t) => {
        const b = make("button", "ss-flip");
        b.type = "button";
        b.dataset.type = t;
        b.setAttribute("role", "switch");
        b.innerHTML = `<b>${t === "other" ? "Other" : t.toUpperCase()}</b>`;
        return b;
      }));
    }
    for (const b of row.children) b.setAttribute("aria-checked", String(filter.types.includes(b.dataset.type)));
    $(".im-clear").hidden = !isFiltered(filter) && kind === "best";
  }
  function sheet(which, on = $(`#im-${which}`).hidden) {
    const el = $(`#im-${which}`);
    el.hidden = !on;
    root.querySelector(`[data-do="${which}"]`).setAttribute("aria-expanded", String(on));
    if (on && which === "filter") {
      sheet("how", false);
      mark(el.querySelector('[data-seg="show"]'), kind);
      for (const [id] of FILTERS) mark(el.querySelector(`[data-seg="${id}"]`), filter[id]);
      types();
    }
    if (on && which === "how") options();
  }

  // ── How they are saved ──
  function options() {
    if (!settings) return;
    for (const id of ["imageType", "imageNames"]) mark($(`[data-seg="${id}"]`), settings[id]);
    for (const input of root.querySelectorAll("[data-field]")) if (document.activeElement !== input) input.value = settings[input.dataset.field];
    $('[data-field="imageWord"]').hidden = settings.imageNames !== "own";
    $('[data-flip="imageBySite"]').setAttribute("aria-checked", String(settings.imageBySite));
  }
  async function set(patch) {
    settings = { ...settings, ...patch };
    options();
    await setSettings(patch);
    settings = await getSettings();
    options();
  }

  // ── Finding ──
  async function find(how = {}) {
    if (!tab) return null;
    const [asked, state] = [tab.id, now];
    const said = await send({ type: "smart-images", tabId: asked, who: state.who, ...how }).catch(() => null);
    if (!said?.success) return null;
    // Another page in the same tab: what was found on the one before goes.
    if (said.page && said.page !== state.page) {
      if (state.page) for (const part of [state.here, state.chosen, state.dead, state.asked, state.looked, state.cards]) part.clear();
      state.page = said.page;
      sorted = null;
    }
    state.title = said.title;
    const before = state.here.size;
    for (const it of said.all) {
      if (state.dead.has(it.url)) continue;
      const was = state.here.get(it.url);
      if (was) Object.assign(was, it, { width: Math.max(was.width, it.width), height: Math.max(was.height, it.height) });
      else state.here.set(it.url, it);
    }
    if (said.all.length) {
      sorted = null;
      // The larger ones a page only names: worth asking how large, when it shows them smaller.
      if (state === now) {
        const keys = keysOf([...state.here.values()]);
        const shown = new Set([...keys].filter(([i]) => i.kind !== "told").map(([, key]) => key));
        for (const [it, key] of keys) if (!it.width && (it.kind === "met" || (it.kind === "told" && shown.has(key)))) measure(it, true);
      }
    }
    if (state === now && (said.all.length || !drawnAs)) draw();
    return { more: said.more, fresh: state.here.size - before };
  }
  /** All the way down the page, then the pages after it, and back to where it was. */
  async function findMore() {
    if (searching) return void (searching = 0);
    const id = tab.id;
    searching = id;
    const going = () => searching === id && tab?.id === id && !document.hidden;
    const had = now.here.size;
    draw();
    for (let still = 0, i = 0; going() && still < 2 && i < 120; i++) {
      const said = await find({ scroll: true });
      if (!said) break;
      still = said.more || said.fresh ? 0 : still + 1;
    }
    let pages = 0;
    for (let on = true; on && going() && pages < NEXT; ) {
      const said = await find({ next: true });
      if (said?.fresh) pages++;
      on = !!said?.more;
    }
    await send({ type: "smart-images", tabId: id, who: "", back: true }).catch(() => {});
    searching = 0;
    draw();
    const n = tab?.id === id ? now.here.size - had : 0;
    if (tab?.id === id) toast(n ? `${n} more found${pages ? `, on this and ${pages} more page${pages > 1 ? "s" : ""}` : ""}` : "No more were found");
  }

  // ── What is done with them ──
  let busy = false;
  const lost = (n = 1) => toast(n === 1 ? "The site does not give this image away" : `${n} could not be read`, { error: true });
  /** One by itself lies in the images' folder, as a video does in that of the videos; several get the folder of their site in it. */
  const nameFor = async (it, blob, at, several = false) => {
    const ext = kindOfBytes(new Uint8Array(await blob.slice(0, 64).arrayBuffer())) || MIME_EXT[blob.type] || typeOf(it) || "jpg";
    return imagePath(it, { page: now.page, title: nameOfPage(now.title, now.page), folder: settings.imageFolder, bySite: several && settings.imageBySite, names: settings.imageNames, word: settings.imageWord, at, ext });
  };
  /** The larger one may be named and still not be given: then the one the page shows is taken. */
  async function fileOf(it, said = {}) {
    let blob = await getImage(it, where());
    const own = !blob && [it.of && now.here.get(it.of), it.thumb && it.thumb !== it.url && { ...it, url: it.thumb }];
    for (const one of own || []) if (one && !blob) said.small = !!(blob = await getImage(one, where()));
    if (!blob) return null;
    return settings.imageType === "same" ? blob : asType(blob, settings.imageType).catch(() => blob);
  }
  async function download(blob, name) {
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return (await send({ type: "smart-save", kind: "image", url, name }).catch(() => null))?.success;
  }
  const no = (it) => items().indexOf(it) + 1 || 1;
  /** What was saved shows it: one knows where one was. */
  function marked(it) {
    now.saved.add(it.url);
    remark(it);
  }
  async function saveOne(it) {
    const said = {};
    const blob = await fileOf(it, said);
    const done = blob && (await download(blob, await nameFor(it, blob, no(it))));
    if (done) marked(it);
    if (done) toast("Saved to Downloads", { detail: said.small ? "As the page shows it. The site does not give the larger one away." : "" });
    else lost();
  }
  async function saveAll(zip) {
    const some = picked();
    const b = $(`[data-do="${zip ? "zip" : "save"}"]`);
    const keys = [...$(".im-foot").querySelectorAll("button")];
    for (const k of keys) k.disabled = true;
    const files = [];
    const left = new Set(); // these did not come: they stay chosen, to be tried again
    let done = 0;
    try {
      await each(some, async (it, i) => {
        const blob = await fileOf(it).catch(() => null);
        if (!blob) left.add(it.url);
        else if (zip) files[i] = { name: (await nameFor(it, blob, i + 1)).split("/").pop(), blob, date: new Date() };
        else if (!(await download(blob, await nameFor(it, blob, i + 1, some.length > 1)))) left.add(it.url);
        if (!left.has(it.url)) marked(it);
        (b.querySelector("span") || b).textContent = `${++done} of ${some.length}`;
      });
      if (zip) {
        const names = new Set();
        const entries = files.filter(Boolean);
        for (const f of entries) {
          const own = f.name;
          for (let i = 2; names.has(f.name.toLowerCase()); i++) f.name = own.replace(/(\.\w+)$/, ` (${i})$1`);
          names.add(f.name.toLowerCase());
        }
        if (entries.length) {
          const site = URL.parse(now.page)?.hostname.replace(/^www\./, "") || "page";
          const at = settings.imageFolder ? `${settings.imageFolder}/` : "";
          await download(await writeZip(entries), `${at}Images from ${site} ${new Date().toISOString().slice(0, 10)}.zip`);
        }
      }
    } finally {
      for (const k of keys) k.disabled = false;
      b.textContent = "ZIP";
      foot();
    }
    const bad = left.size;
    const n = some.length - bad;
    if (bad && n) {
      now.chosen = left;
      for (const it of some) remark(it);
      foot();
    }
    if (!n) return lost(some.length);
    toast(`${n}${bad ? ` of ${some.length}` : ""} ${zip ? "in the ZIP" : "saved to Downloads"}`, { detail: bad ? "The others could not be read. They are still chosen: press again to try." : "" });
  }
  async function copy(it) {
    try {
      const png = getImage(it, where()).then((blob) => (blob ? asType(blob, "png") : Promise.reject(new Error("not given"))));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      toast("Copied");
    } catch {
      lost();
    }
  }
  async function keep(it) {
    const blob = await getImage(it, where());
    if (!blob) return lost(), 0;
    // The Gallery holds pictures of points; a drawing is drawn for it.
    const made = /^image\/(?:png|jpeg|webp|gif|avif)$/.test(blob.type) ? blob : await asType(blob, "png").catch(() => null);
    if (!made) return lost(), 0;
    const { id } = await addCapture({ blob: made, title: titleOf(it), url: now.page, type: "imported" });
    return id;
  }

  // ── One, closely ──
  let held = ""; // the address of the file shown there
  async function closer(it) {
    open = it.url;
    all.hidden = true;
    look.hidden = false;
    const some = items();
    const at = some.indexOf(it);
    const go = (does, label, sign, off = false) => `<button type="button" class="sg-round" data-do="${does}" aria-label="${label}" data-tip="${label}"${off ? " disabled" : ""}>${bead(sign)}</button>`;
    const act = (does, label, sign) => `<button type="button" class="side-key" data-do="${does}" data-soft>${bead(sign)}<span>${label}</span></button>`;
    look.innerHTML = `
      <div class="im-top">${go("before", "The one before", "prev", at < 1)}${go("after", "The next one", "next", at >= some.length - 1)}<span class="im-at">${at + 1} of ${some.length}</span>${go("shut", "Back to all of them", "close")}</div>
      <div class="im-stage"><img alt=""></div>
      <h3></h3><p class="im-facts" role="status"></p>
      <button type="button" class="btn btn-primary im-save" data-do="one">${white("download")}<span>Save</span></button>
      <div class="side-keys im-acts">${act("copy", "Copy", "copy")}${act("keep", "Gallery", "gallery")}${act("annotate", "Annotate", "annotated")}${act("choose", "Choose", "select")}</div>
      <div class="im-line"><b>Colours</b><div class="im-colours"></div></div>
      <div class="im-line"><b>Copy as</b><div class="im-codes">${CODES.map(([id, name]) => `<button type="button" class="ss-flip" data-code="${id}"><b>${name}</b></button>`).join("")}</div></div>
      <div class="side-keys im-acts">${act("open", "Open", "external")}${act("lens", "Look alike", "search")}</div>`;
    const img = look.querySelector("img");
    Object.assign(img, { alt: it.alt || "", referrerPolicy: "no-referrer", src: it.thumb || it.url });
    look.querySelector("h3").textContent = titleOf(it);
    const facts = (more = "") => (look.querySelector(".im-facts").textContent = [sayOf(it), more || (it.bytes ? formatBytes(it.bytes) : "")].filter(Boolean).join(" · "));
    facts();
    chosenHere(it);
    const web = /^https?:/.test(it.url);
    for (const does of ["lens"]) look.querySelector(`[data-do="${does}"]`).hidden = !web;
    for (const b of look.querySelectorAll("[data-code]")) b.hidden = !web && b.dataset.code !== "html" && b.dataset.code !== "address";
    root.closest(".side-view").scrollTop = 0;
    look.focus({ preventScroll: true }); // the arrows and Escape are for it now
    const blob = await getImage(it, where());
    if (open !== it.url) return;
    if (!blob) return facts("only a small one can be read");
    URL.revokeObjectURL(held);
    held = URL.createObjectURL(blob);
    img.src = held;
    await img.decode().catch(() => {});
    if (open !== it.url) return;
    if (blob.type !== "image/svg+xml") Object.assign(it, { width: img.naturalWidth || it.width, height: img.naturalHeight || it.height });
    it.bytes = blob.size;
    facts();
    const small = await drawn(blob, 96).catch(() => null);
    if (!small || open !== it.url) return;
    small.ctx.drawImage(small.img, 0, 0, small.w, small.h);
    look.querySelector(".im-colours").replaceChildren(...coloursOf(small.ctx.getImageData(0, 0, small.w, small.h).data).map((c) => {
      const b = make("button", "im-colour");
      b.type = "button";
      b.style.setProperty("--c", c);
      Object.assign(b.dataset, { colour: c, tip: `Copy ${c}` });
      b.setAttribute("aria-label", `Copy ${c}`);
      return b;
    }));
  }
  function chosenHere(it) {
    const on = now.chosen.has(it.url);
    const b = look.querySelector('[data-do="choose"]');
    b.setAttribute("aria-pressed", String(on));
    b.querySelector("span").textContent = on ? "Chosen" : "Choose";
  }
  function shut() {
    if (!open) return;
    const back = open;
    open = "";
    look.hidden = true;
    look.replaceChildren();
    all.hidden = false;
    URL.revokeObjectURL(held);
    held = "";
    draw();
    const el = list.querySelector(`[data-url="${CSS.escape(back)}"]`);
    el?.scrollIntoView({ block: "center" });
    el?.firstElementChild.focus({ preventScroll: true });
  }
  function step(way) {
    const some = items();
    const next = some[some.findIndex((i) => i.url === open) + way];
    if (next) closer(next);
  }
  const words = async (text, said) => {
    await navigator.clipboard.writeText(text);
    toast(said);
  };

  function choose(it) {
    if (!now.chosen.delete(it.url)) now.chosen.add(it.url);
    if (open) return chosenHere(it);
    remark(it);
    foot();
  }
  /** With Shift, all from the last one that was pressed to this one. */
  let last = "";
  function pick(it, many) {
    const some = items();
    const from = some.findIndex((i) => i.url === last);
    const to = some.indexOf(it);
    if (many && from >= 0) {
      const on = !now.chosen.has(it.url);
      for (const i of some.slice(Math.min(from, to), Math.max(from, to) + 1)) on ? now.chosen.add(i.url) : now.chosen.delete(i.url), remark(i);
      foot();
    } else choose(it);
    last = it.url;
  }

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const it = now.here.get(open || b.closest(".im")?.dataset.url);
    const { do: does, value, type, colour, code, flip } = b.dataset;
    const row = b.closest("[data-seg]");
    if (row && value) {
      if (row.dataset.seg === "show") {
        kind = value;
        mark(row, value);
        again();
      } else if (FILTERS.some(([id]) => id === row.dataset.seg)) {
        filter = { ...filter, [row.dataset.seg]: value };
        mark(row, value);
        again();
      } else set({ [row.dataset.seg]: value });
      return;
    }
    if (flip) return set({ [flip]: !settings[flip] });
    if (type) {
      filter = { ...filter, types: filter.types.includes(type) ? filter.types.filter((t) => t !== type) : [...filter.types, type] };
      return again();
    }
    if (colour) return words(colour, `${colour} copied`);
    if (code && it) return words(codeOf(it, code), "Copied");
    if (b.classList.contains("gif-pick") && it) return pick(it, e.shiftKey);
    if (does === "filter" || does === "how") return sheet(does);
    if (does === "clear") {
      filter = { ...NO_FILTER, order: filter.order };
      kind = "best";
      sheet("filter", true);
      return again();
    }
    if (does === "more") return findMore();
    if (does === "every") {
      const some = items();
      const none = picked().length === some.length;
      for (const i of some) none ? now.chosen.delete(i.url) : now.chosen.add(i.url);
      return draw();
    }
    if (does === "save" || does === "zip") return saveAll(does === "zip");
    if (does === "shut") return shut();
    if (does === "before") return step(-1);
    if (does === "after") return step(1);
    if (!it) return;
    if (does === "look") closer(it);
    if (does === "one") saveOne(it);
    if (does === "copy") copy(it);
    if (does === "choose") choose(it);
    if (does === "keep" && (await keep(it))) toast("In the Gallery");
    if (does === "annotate") {
      const id = await keep(it);
      if (id) send({ type: "open-annotate", id });
    }
    if (does === "open") chrome.tabs.create({ url: held && !/^https?:/.test(it.url) ? held : it.url });
    // The address of the picture goes to Google, and only at this press.
    if (does === "lens") chrome.tabs.create({ url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(it.url)}` });
  });
  list.addEventListener("dblclick", (e) => {
    const it = now.here.get(e.target.closest(".gif-pick")?.parentElement.dataset.url);
    if (it) closer(it);
  });
  root.addEventListener("change", (e) => {
    const field = e.target.dataset.field;
    if (field) set({ [field]: e.target.value }).then(() => (e.target.value = settings[field]));
  });
  root.addEventListener("keydown", (e) => {
    const row = e.target.closest("[data-seg]");
    const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!row || !way) return;
    e.preventDefault();
    e.stopPropagation();
    const those = [...row.querySelectorAll("[data-value]")];
    const to = those[(those.indexOf(e.target) + way + those.length) % those.length];
    to.click();
    to.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (!open || !look.checkVisibility() || e.target.matches("input, textarea")) return;
    if (e.key === "Escape") shut();
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else return;
    e.preventDefault();
  });

  const read = async () => {
    settings = await getSettings();
    if (!$("#im-how").hidden) options();
  };
  chrome.storage.onChanged.addListener((changes, area) => area === "local" && Object.keys(changes).some((k) => k.startsWith("image")) && read());
  read();
  let wide = 0;
  watchSize(() => {
    const n = list.clientWidth && columnsIn(list);
    if (n && n !== wide) wide && draw(), (wide = n);
  }, list);
  setInterval(() => !document.hidden && root.checkVisibility() && !searching && find(), 2500);

  return {
    bar,
    look(to) {
      if (to?.id !== tab?.id || !tabs.has(to?.id)) {
        shut();
        tab = to;
        if (tab && !tabs.has(tab.id)) tabs.set(tab.id, start());
        if (tabs.size > 8) tabs.delete(tabs.keys().next().value);
        now = tabs.get(tab?.id) || start();
        sorted = null;
        drawnAs = "";
        again();
      }
      tab = to;
      if (tab && !searching) find();
    },
  };
}
