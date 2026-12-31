/**
 * The GIFs of the page in front: found, looked through, chosen, saved one by
 * one or together. Also by an address, and those saved or liked before.
 *
 *   mountGifs(root, bar) → { look(tab), bar }   `bar`: { label, kinds, pick } of the one bar of the media
 */
import { bead, send, toast } from "../pageKit.js";
import { white } from "../icons/index.js";
import { columnsIn, layOut, mountBar } from "../sideParts.js";
import { formatBytes } from "../shared.js";
import { writeZip } from "../gallery/zip.js";
import { gifName } from "./gifName.js";
import { arrive } from "./videoMotion.js";
import { createWall } from "./wall.js";
import { getImage } from "./imageGet.js";

const key = (cls, label, inner) => Object.assign(document.createElement("button"), { type: "button", className: cls, title: label, ariaLabel: label, innerHTML: inner });

export function mountGifs(root, { label, kinds, pick }) {
  root.className = "gifs";
  root.innerHTML = `<h1 class="sr-only">GIFs</h1>
    <div class="gif-list"></div>
    <div class="gif-bar"><button type="button" class="btn" data-do="all">Select all</button><button type="button" class="btn" data-do="zip" hidden>As a ZIP</button><button type="button" class="btn btn-primary" data-do="save" hidden>Save</button></div>`;
  const $ = (sel) => root.querySelector(sel);
  const top = mountBar(root, { label, kinds, find: "Search, or paste an address", keys: [["scroll", "Scroll the page and find more", "full"], ["history", "What you saved and liked", "recent"]] }, {
    pick,
    typed: () => typed(),
  });
  const past = top.el.querySelector('[data-do="history"]');
  past.addEventListener("click", () => {
    scope = scope === "here" ? "kept" : "here";
    draw();
  });
  const input = top.input;
  const adds = key("btn gif-add", "Add the GIF at this address", "Add");
  adds.hidden = true;
  adds.addEventListener("click", () => byAddress(input.value.trim()));
  input.after(adds);
  const list = $(".gif-list");
  let tab = null;
  let page = "";
  let here = new Map();
  let scope = "here";
  let liked = [];
  let saved = [];
  let scrolling = false;
  const chosen = new Set();
  const shapes = new Map(); // address → how tall for its width
  const pageOf = (g) => g.page || page;
  /** Saved, and not liked as well: those are listed already. */
  const justSaved = () => saved.filter((s) => !liked.some((l) => l.url === s.url));
  function items() {
    const q = /^https?:/.test(input.value) ? "" : input.value.trim().toLowerCase();
    const from = scope === "here" ? [...here.values()] : [...liked, ...justSaved()];
    return q ? from.filter((g) => `${g.url} ${g.alt || ""}`.toLowerCase().includes(q)) : from;
  }
  const save = async (g) => (await send({ type: "smart-save", kind: "gif", gif: g, page: pageOf(g) }).catch(() => null))?.success;

  // Those of this page keep their card, so that they play on while more are found.
  const wall = createWall(list);
  const cards = new Map(); // address → { el, like }
  function cardOf(g) {
    const like = liked.some((l) => l.url === g.url);
    let had = cards.get(g.url);
    if (had?.like !== like) cards.set(g.url, (had = { el: card(g), like }));
    had.el.classList.toggle("is-chosen", chosen.has(g.url));
    had.el.querySelector(".gif-pick").setAttribute("aria-pressed", String(chosen.has(g.url)));
    return had.el;
  }
  function card(g) {
    const el = document.createElement("div");
    el.dataset.url = g.url;
    el.className = "gif";
    el.classList.toggle("is-chosen", chosen.has(g.url));
    const pick = key("gif-pick", "Choose", "");
    pick.setAttribute("aria-pressed", String(chosen.has(g.url)));
    const seen = g.kind === "loop" ? Object.assign(document.createElement("video"), { src: g.url, muted: true, loop: true, autoplay: true, playsInline: true }) : Object.assign(new Image(), { src: g.url, alt: g.alt || "", loading: "lazy", referrerPolicy: "no-referrer" });
    const says = document.createElement("span");
    says.className = "gif-size ss-tray";
    const tick = document.createElement("i");
    tick.className = "gif-tick ss-tray";
    tick.innerHTML = bead("select");
    const size = (w, h) => (says.textContent = [w && h ? `${w}×${h}` : "", g.bytes ? formatBytes(g.bytes) : ""].filter(Boolean).join(" · "));
    size(g.width, g.height);
    // As tall as it is, within reason; known only once it is there, it is kept.
    const shape = (w, h) => {
      if (!w || !h) return;
      shapes.set(g.url, Math.min(1.3, Math.max(0.5, h / w)));
      el.style.setProperty("--tall", shapes.get(g.url).toFixed(3));
    };
    const there = (w, h) => (size(w, h), shape(w, h));
    if (!shapes.has(g.url)) shape(g.width, g.height);
    el.style.setProperty("--tall", (shapes.get(g.url) || 0.7).toFixed(3));
    seen.addEventListener("load", () => there(seen.naturalWidth, seen.naturalHeight));
    seen.addEventListener("loadedmetadata", () => there(seen.videoWidth, seen.videoHeight));
    seen.addEventListener("error", () => el.classList.add("is-lost"));
    pick.append(seen);
    pick.addEventListener("click", () => {
      if (!chosen.delete(g.url)) chosen.add(g.url);
      el.classList.toggle("is-chosen", chosen.has(g.url));
      pick.setAttribute("aria-pressed", String(chosen.has(g.url)));
      bar();
    });
    const keys = document.createElement("div");
    keys.className = "gif-keys ss-tray";
    const add = (label, sign, does, on = null) => {
      const b = key("gif-key ss-tray-key", label, bead(sign));
      if (on !== null) b.dataset.lit = String(on);
      b.addEventListener("click", does);
      keys.append(b);
    };
    add("Save", "download", async () => ((await save(g)) ? toast("Saved to Downloads") : toast("It could not be saved", { error: true })));
    add("Copy its address", "link", async () => {
      await navigator.clipboard.writeText(g.url);
      toast("Address copied");
    });
    const like = liked.some((l) => l.url === g.url);
    add(like ? "Not liked" : "Like", "star", () => chrome.storage.local.set({ gifLiked: like ? liked.filter((l) => l.url !== g.url) : [{ ...g, page: pageOf(g), at: Date.now() }, ...liked].slice(0, 500) }), like);
    if (scope === "kept" && saved.some((s) => s.url === g.url)) add("Take off this list", "trash", () => chrome.storage.local.set({ gifSaved: saved.filter((s) => s.url !== g.url) }));
    else add("Open", "external", () => chrome.tabs.create({ url: g.url }));
    el.append(pick, says, tick, keys);
    return el;
  }
  function bar() {
    const all = items();
    const n = all.filter((g) => chosen.has(g.url)).length;
    $('[data-do="save"]').innerHTML = `${white("download")}<span>${n ? `Save ${n}` : "Save"}</span>`;
    // With nothing chosen there is nothing to do with it yet.
    $('[data-do="save"]').hidden = $('[data-do="zip"]').hidden = !n;
    $('[data-do="all"]').textContent = n && n === all.length ? "Select none" : "Select all";
    $(".gif-bar").hidden = !all.length;
  }
  let drawn = "";
  function draw() {
    const all = items();
    top.note("gif", here.size ? String(here.size) : "");
    past.setAttribute("aria-pressed", String(scope === "kept"));
    past.dataset.tip = scope === "kept" ? "Back to the GIFs of this page" : "What you saved and liked";
    past.setAttribute("aria-label", past.dataset.tip);
    const more = top.el.querySelector('[data-do="scroll"]');
    more.disabled = scope !== "here" || !tab;
    more.classList.toggle("is-running", scrolling);
    more.dataset.tip = scrolling ? "Stop" : "Scroll the page and find more";
    more.setAttribute("aria-label", more.dataset.tip);
    const now = JSON.stringify([scope, all.map((g) => g.url), liked.map((l) => l.url), columnsIn(list)]);
    if (now !== drawn) {
      drawn = now;
      const parts = (some, at) => layOut(some, (g) => [card(g), (shapes.get(g.url) || 0.7) + 0.05], { at, wide: columnsIn(list) });
      const headed = (name, some) => {
        if (some.length) some[0].prepend(Object.assign(document.createElement("h2"), { textContent: name }));
        return some;
      };
      const isLiked = new Set(liked.map((l) => l.url));
      const was = new Set(list.querySelectorAll("[data-url]"));
      if (scope === "here" && all.length) wall.show(all.map((g) => ({ id: g.url, el: cardOf(g), tall: shapes.get(g.url) || 0.7 })), { wide: columnsIn(list), as: `${tab?.id} ${page} ${input.value}` });
      else wall.clear(), list.replaceChildren(...(scope === "here" ? [] : [...headed("Liked", parts(all.filter((g) => isLiked.has(g.url)), null)), ...parts(all.filter((g) => !isLiked.has(g.url)), (g) => g.at)]));
      if (!input.value) arrive(list, was);
      if (!all.length) list.innerHTML = `<div class="gif-none">${bead("gif")}<b>${input.value.trim() ? "Nothing like that here" : { here: "No GIFs here", kept: "Nothing saved or liked yet" }[scope]}</b><p>${{ here: tab ? "Those that load as you scroll come here by themselves." : "Go to a page to find its GIFs.", kept: "The ones you save, or like with their star, are listed here." }[scope]}</p></div>`;
    }
    bar();
  }

  async function find(scroll = false) {
    if (!tab) return;
    const asked = tab.id;
    const said = await send({ type: "smart-gifs", tabId: asked, scroll }).catch(() => null);
    if (!said?.success || asked !== tab?.id) return null;
    if (said.page !== page) {
      here = new Map([...here].filter(([, g]) => g.added));
      cards.clear();
    }
    page = said.page;
    for (const g of said.gifs) if (!here.has(g.url)) here.set(g.url, g);
    draw();
    return said;
  }
  async function scrollOn() {
    scrolling = !scrolling;
    draw();
    for (let still = 0, i = 0; scrolling && still < 3 && i < 80; i++) {
      const said = await find(true);
      if (!said) break;
      still = said.more ? 0 : still + 1;
      await new Promise((r) => setTimeout(r, 900));
    }
    scrolling = false;
    draw();
  }

  /** A GIF by its address, when there is one at it. */
  async function byAddress(url) {
    try {
      const r = await fetch(url);
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !/^(?:image\/(?:gif|webp|apng|png)|video\/(?:mp4|webm))/.test(type)) throw new Error("no GIF");
      const blob = await r.blob();
      here = new Map([[url, { url, kind: type.startsWith("video") ? "loop" : "gif", alt: "", bytes: blob.size, added: true }], ...here]);
      scope = "here";
      top.find(false);
      adds.hidden = true;
      draw();
    } catch {
      toast("There is no GIF at this address", { error: true });
    }
  }
  async function zip(all) {
    const b = $('[data-do="zip"]');
    b.disabled = true;
    const entries = [];
    const names = new Set();
    for (const g of all) {
      (b.querySelector("span") || b).textContent = `${entries.length + 1} of ${all.length}`;
      const blob = await getImage(g, { tabId: tab?.id, page: pageOf(g) });
      if (!blob) continue;
      const own = gifName(g, pageOf(g), "").split("/").pop();
      let name = own;
      for (let i = 2; names.has(name); i++) name = own.replace(/(\.\w+)$/, ` (${i})$1`);
      names.add(name);
      entries.push({ name, blob, date: new Date() });
    }
    b.textContent = "As a ZIP";
    b.disabled = false;
    if (!entries.length) return toast("None of them could be read", { error: true });
    const url = URL.createObjectURL(await writeZip(entries));
    await send({ type: "download-file", url, filename: `GIFs ${new Date().toISOString().slice(0, 10)}.zip` });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(entries.length === all.length ? `${entries.length} in the ZIP` : `${entries.length} of ${all.length} in the ZIP; the others could not be read`);
  }

  const typed = () => {
    adds.hidden = !/^https?:\/\/\S+$/.test(input.value.trim());
    draw();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && /^https?:\/\//.test(input.value.trim())) byAddress(input.value.trim());
  });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const all = items();
    const some = all.filter((g) => chosen.has(g.url));
    if (b.dataset.do === "scroll") scrollOn();
    if (b.dataset.do === "all") {
      const none = some.length === all.length;
      for (const g of all) none ? chosen.delete(g.url) : chosen.add(g.url);
      drawn = "";
      draw();
    }
    if (b.dataset.do === "save") {
      let n = 0;
      for (const g of some) if (await save(g)) n++;
      if (n) toast(`${n}${n < some.length ? ` of ${some.length}` : ""} saved to Downloads`);
      else toast("None of them could be saved", { error: true });
    }
    if (b.dataset.do === "zip") zip(some);
  });

  const read = async () => {
    ({ gifLiked: liked = [], gifSaved: saved = [] } = await chrome.storage.local.get(["gifLiked", "gifSaved"]));
    draw();
  };
  chrome.storage.onChanged.addListener((changes, area) => area === "local" && (changes.gifLiked || changes.gifSaved) && read());
  read();
  setInterval(() => !document.hidden && root.offsetParent && !scrolling && find(), 2500);

  return {
    bar: top,
    look(now) {
      if (now?.id !== tab?.id) {
        here = new Map();
        chosen.clear();
        scrolling = false;
      }
      tab = now;
      tab ? find() : draw();
    },
  };
}
