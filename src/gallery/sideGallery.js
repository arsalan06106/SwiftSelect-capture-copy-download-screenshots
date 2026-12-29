/**
 * The Gallery in the side panel: everything kept, small, beside the page it is
 * for. A press copies, a drag takes it into the page; the rest is on the keys
 * of each. What needs room (looking closely, collections, trash) is a press
 * away on the Gallery's own page.
 *
 *   mountSideGallery(root, { latest }) → { draw() }   `latest`: only so many, the newest
 */
import { bead, icon, send, toast } from "../pageKit.js";
import { columnsIn, layOut, make, mountBar } from "../sideParts.js";
import { getCapture, isText, listCaptures, onGalleryChange, restoreCaptures, setFavorite, trashCaptures } from "../storage.js";
import { buildFilename, getSettings } from "../settings.js";
import { dragDone, dragFile, dragWords } from "../dragOut.js";
import { pictureGhost } from "../dragGhost.js";
import { showWhole } from "./whole.js";
import { hueOf, kindIcon } from "../icons/index.js";
import { TYPE_LABEL } from "../shared.js";
import { clock } from "../record/video.js";
import { downloadBlobFile } from "../downloadFile.js";

const KINDS = [
  ["all", "All", "all", () => true, "everything"],
  ["picture", "Pictures", "gallery", (r) => !isText(r) && !isFilm(r), "pictures"],
  ["text", "Text", "words", isText, "text"],
  ["film", "Videos", "film", (r) => isFilm(r), "videos"],
  ["star", "Liked", "star", (r) => r.favorite, "what you like"],
];
const TURN = 40; // cards at once
const isFilm = (r) => r.type === "recording" || /^video\//.test(r.blob?.type || "");
const SHORT = new Intl.RelativeTimeFormat(undefined, { style: "narrow" });
/** Short, for a narrow strip; the day stands above. */
function ago(at) {
  const min = Math.round((Date.now() - at) / 6e4);
  if (min < 1) return "Now";
  if (min < 60) return SHORT.format(-min, "minute");
  if (min < 1440) return SHORT.format(-Math.round(min / 60), "hour");
  if (min < 10080) return SHORT.format(-Math.round(min / 1440), "day");
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function mountSideGallery(root, { latest = 0 } = {}) {
  root.innerHTML = `${latest ? "" : '<h1 class="sr-only">Gallery</h1>'}<div class="sg-list"></div>`;
  const list = root.querySelector(".sg-list");
  const again = () => {
    shown = TURN;
    draw();
  };
  const bar = latest ? null : mountBar(root, { label: "What is shown", kinds: KINDS, find: "Search the Gallery", keys: [["open", "Open in a tab", "external"]] }, {
    pick(id) {
      kind = id;
      again();
    },
    typed: again,
  });
  const pictures = new Map(); // id → address of its small picture
  const files = new Map(); // id → the whole of it, once the pointer has been there
  let all = [];
  let kind = "all";
  let shown = TURN;
  let settings = null;

  const nameOf = (r) => buildFilename(settings?.filenameTemplate, { title: r.title, url: r.url, type: r.type, ext: r.format || "png", date: new Date(r.createdAt) });
  const titleOf = (r) => r.title || (isText(r) ? r.excerpt?.split("\n")[0].slice(0, 80) : "") || URL.parse(r.url || "")?.hostname || "Capture";
  const pictureOf = (r) => {
    if (!pictures.has(r.id)) pictures.set(r.id, URL.createObjectURL(r.thumb || r.blob));
    return pictures.get(r.id);
  };
  async function fileOf(r) {
    if (files.has(r.id)) return files.get(r.id);
    const blob = r.blob || (await getCapture(r.id))?.blob;
    const got = isText(r) ? { text: await blob.text(), html: r.html || "" } : { file: new File([blob], nameOf(r), { type: blob.type }) };
    files.set(r.id, got);
    return got;
  }

  /** "Seven valleys · Northbound": the name, and where it is from. */
  function saidOf(r) {
    const title = titleOf(r);
    const [, name, site] = /^(.{3,}?)\s+[·|–—-]\s+([^·|–—]{2,40})$/.exec(title) || [];
    return [name || title, site || (/^http/.test(r.url || "") ? URL.parse(r.url)?.hostname.replace(/^www\./, "") : "") || TYPE_LABEL[r.type] || "Capture"];
  }
  /**
   * The capture itself, to its edges. Its foot goes soft under its name; under
   * the pointer the Gallery's keys take the name's place.
   */
  const made = new WeakMap(); // record → its card, so that more of them, or another kind, builds only what is new
  function card(r) {
    if (!made.has(r)) made.set(r, build(r));
    return made.get(r);
  }
  function build(r) {
    const [words, film] = [isText(r), isFilm(r)];
    const el = make("article", "sg-card");
    el.dataset.id = r.id;
    el.dataset.soft = "";
    el.dataset.hue = hueOf(kindIcon(r.type)); // the light in its foot
    el.tabIndex = 0;
    el.setAttribute("aria-label", `${titleOf(r)}. ${film ? "Press to play" : "Press to copy, or drag it into the page"}`);
    el.draggable = !film;
    el.classList.toggle("is-text", words);
    if (words) el.append(Object.assign(make("p"), { dir: "auto", textContent: r.excerpt || "" }));
    else {
      // Its small picture is cut at four fifths of its width; taller, it would lose its sides.
      const tall = r.width && r.height ? Math.min(0.8, Math.max(0.6, r.height / r.width)) : 0.68;
      el.style.setProperty("--tall", tall.toFixed(3));
      const src = pictureOf(r);
      el.append(Object.assign(new Image(), { src, alt: "", draggable: false, decoding: "async" }));
      showWhole(el, r, src, tall - 0.001, async () => {
        const blob = r.blob || (await getCapture(r.id))?.blob;
        if (!blob) return null;
        pictures.set(r.id, URL.createObjectURL(blob));
        setTimeout(() => URL.revokeObjectURL(src), 5000);
        return pictures.get(r.id);
      });
    }
    if (film) {
      el.append(make("span", "sg-length ss-tray", `${icon("play")}<span></span>`));
      el.lastElementChild.lastElementChild.textContent = clock(r.duration);
    }
    const [name, from] = saidOf(r);
    const strip = make("div", "sg-name", `<h3></h3><p>${bead(kindIcon(r.type))}<span></span></p>`);
    strip.querySelector("h3").textContent = name;
    strip.querySelector("span").textContent = `${ago(r.createdAt)} · ${from}`;
    const key = (does, label, sign, extra = "") => {
      const b = make("button", `ss-tray-key ${extra}`.trim(), bead(sign));
      b.type = "button";
      b.dataset.do = does;
      b.dataset.tip = label;
      b.setAttribute("aria-label", label);
      return b;
    };
    const keys = make("div", "sg-keys ss-tray");
    const star = key("star", r.favorite ? "Remove from Favorites" : "Add to Favorites", "star");
    star.setAttribute("aria-pressed", String(!!r.favorite));
    keys.append(star, key("save", "Save file", "download"));
    if (!words && !film) keys.append(key("annotate", "Annotate", "annotated"));
    keys.append(key("open", film ? "Watch and trim" : "Open in the Gallery", film ? "play" : "external"), key("bin", "Move to Trash", "trash", "is-danger"));
    el.append(strip, keys);
    return el;
  }

  function found() {
    const words = (bar?.input.value || "").toLowerCase().split(/\s+/).filter(Boolean);
    const [, , , fits] = KINDS.find(([id]) => id === kind);
    return all.filter((r) => fits(r) && words.every((w) => `${r.title} ${r.url} ${r.excerpt || ""}`.toLowerCase().includes(w)));
  }
  /** What came each day, in columns. */
  function draw() {
    const some = found();
    if (bar) {
      for (const [id, , , fits] of KINDS) bar.note(id, all.filter(fits).length.toLocaleString());
      bar.choose(kind);
      bar.input.placeholder = `Search ${KINDS.find(([id]) => id === kind)[4]}`;
    }
    if (!some.length) {
      const empty = all.length ? ["Nothing like that here", "Other words, or another kind."] : ["No captures yet", "What you capture waits here, ready to drag into any page."];
      return list.replaceChildren(make("div", "gif-none", `${bead("gallery")}<b>${empty[0]}</b><p>${empty[1]}</p>`));
    }
    // At the start of the panel the newest picture leads, as wide as the panel.
    const lead = latest && !isText(some[0]) ? some[0] : null;
    const out = layOut(some.slice(lead ? 1 : 0, latest || shown), (r) => {
      const el = card(r);
      return [el, isText(r) ? 0.84 : Number(el.style.getPropertyValue("--tall"))];
    }, { at: latest ? null : (r) => r.createdAt, wide: columnsIn(list) });
    if (lead) {
      const first = make("div", "sg-lead");
      first.append(card(lead));
      first.firstElementChild.style.setProperty("--tall", "0.58");
      out.unshift(first);
    }
    const rest = !latest && some.length > shown;
    if (rest) out.push(make("div", "sg-more"));
    // Whoever is at it with the keys stays where they were.
    const at = list.contains(document.activeElement) ? document.activeElement : null;
    const [id, does] = [at?.closest(".sg-card")?.dataset.id, at?.dataset.do];
    list.replaceChildren(...out);
    const same = id && list.querySelector(`.sg-card[data-id="${id}"]`);
    if (same) (does ? same.querySelector(`[data-do="${does}"]`) : same)?.focus({ preventScroll: true });
    if (rest) more.observe(list.lastElementChild);
  }
  const more = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    more.disconnect();
    shown += TURN;
    draw();
  }, { rootMargin: "300px" });

  async function read() {
    [all, settings] = [(await listCaptures()).filter((r) => !r.deletedAt), await getSettings()];
    const there = new Set(all.map((r) => r.id));
    for (const [id, url] of pictures) if (!there.has(id)) URL.revokeObjectURL(url), pictures.delete(id);
    draw();
  }

  const of = (e) => {
    const el = e.target.closest?.(".sg-card");
    return { el, r: el && all.find((x) => x.id === Number(el.dataset.id)) };
  };
  const told = (el, text) => {
    el.dataset.told = text;
    clearTimeout(el.told);
    el.told = setTimeout(() => delete el.dataset.told, 1100);
  };
  async function asPng(r) {
    const { file } = await fileOf(r);
    if (file.type === "image/png") return file;
    const bitmap = await createImageBitmap(file);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type: "image/png" });
  }
  async function copy(r, el) {
    try {
      if (isText(r)) await navigator.clipboard.writeText((await fileOf(r)).text);
      else await navigator.clipboard.write([new ClipboardItem({ "image/png": asPng(r) })]);
      told(el, "Copied");
    } catch {
      toast("The clipboard did not take it", { error: true });
    }
  }
  const look = (r) => send({ type: "open-gallery", id: r.id });

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    const { el, r } = of(e);
    if (b?.dataset.do === "open" && !el) return send({ type: "open-gallery" });
    if (!r) return;
    const does = b?.dataset.do || (isFilm(r) ? "open" : "copy");
    if (does === "copy") copy(r, el);
    if (does === "open") look(r);
    if (does === "annotate") send({ type: "open-annotate", id: r.id });
    if (does === "star") setFavorite([r.id], !r.favorite);
    if (does === "save") {
      await downloadBlobFile(r.blob, nameOf(r));
      told(el, "Saved");
    }
    if (does === "bin") {
      await trashCaptures([r.id]);
      toast("Moved to Trash", { action: "Undo", onAction: () => restoreCaptures([r.id]) });
    }
  });
  root.addEventListener("keydown", (e) => {
    const { el, r } = of(e);
    if (!r || e.target !== el) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      isFilm(r) ? look(r) : copy(r, el);
    }
    if (e.key === "Delete") trashCaptures([r.id]);
  });
  // It has to be at hand the moment it is dragged.
  root.addEventListener("pointerover", (e) => {
    const { r } = of(e);
    if (r && !isFilm(r) && !files.has(r.id)) fileOf(r).catch(() => {});
  });
  let given = "";
  root.addEventListener("dragstart", (e) => {
    const { el, r } = of(e);
    const got = r && files.get(r.id);
    if (!got) return e.preventDefault();
    if (got.file) {
      given = URL.createObjectURL(got.file);
      const img = el.querySelector("img");
      dragFile(e, got.file, { url: given, ghost: img?.complete ? pictureGhost(img, document) : null, ours: () => true });
    } else dragWords(e, got.text, { html: got.html, ours: () => true });
    setTimeout(() => el.classList.add("is-dragged"));
  });
  root.addEventListener("dragend", (e) => {
    const { el } = of(e);
    el?.classList.remove("is-dragged");
    if (dragDone(e) && el) told(el, "Dropped");
    setTimeout(URL.revokeObjectURL, 60000, given);
  });
  onGalleryChange(read);
  read();
  return { draw };
}
