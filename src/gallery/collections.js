/**
 * Collections in the Gallery: the ones a person makes, and the sites their
 * captures come from, which fill themselves. Both are views of the sidebar,
 * "collection:<id>" and "site:<host>". A capture can be in several.
 */
import { bead, icon, siteIcon, formatNumber, confirmDialog, askName, toast } from "../pageKit.js";
import { placePopover } from "../shared.js";
import { siteIcons } from "../siteIcons.js";
import { addCollection, renameCollection, deleteCollection, setCollected } from "../storage.js";

const $ = (id) => document.getElementById(id);
const SITES_SHOWN = 6;
/** The sites' own icons, by host (src/siteIcons.js). */
let marks = {};

const hosts = new WeakMap();
/** The site of a capture as people say it, or "". */
export function siteOf(r) {
  if (!hosts.has(r)) {
    let host = "";
    try {
      const url = new URL(r.url);
      if (/^https?:$/.test(url.protocol)) host = url.hostname.replace(/^www\./, "");
    } catch {}
    hosts.set(r, host);
  }
  return hosts.get(r);
}

export const collectionOf = (filter) => (filter.startsWith("collection:") ? Number(filter.slice(11)) : 0);
const siteIn = (filter) => (filter.startsWith("site:") ? filter.slice(5) : "");

/** Is this capture in that view? null when the view is neither kind. */
export function inCollectionView(r, filter) {
  const id = collectionOf(filter);
  if (id) return !!r.collections?.includes(id);
  const site = siteIn(filter);
  return site ? siteOf(r) === site : null;
}

/**
 *   records()    every capture
 *   all()        the collections, by name
 *   filter()     the view that shows now
 *   reload()     read everything again and draw it
 *   open(view)   show a view
 */
export function createCollections({ records, all, filter, reload, open }) {
  let everySite = false;
  let drawn = "";

  const nameOf = (id) => all().find((c) => c.id === id)?.name || "";
  const title = (view) => siteIn(view) || nameOf(collectionOf(view));

  function item(view, label, glyph, count, drop = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nav-item";
    b.dataset.filter = view;
    if (drop) b.dataset.drop = drop;
    b.innerHTML = `${glyph === "globe" ? `<i class="nav-site">${bead(glyph)}</i>` : bead(glyph)}<span></span><b class="nav-count"></b>`;
    if (glyph === "globe") siteIcon(b.querySelector(".nav-site"), marks[label]);
    b.querySelector("span").textContent = b.dataset.tip = label;
    b.querySelector("b").textContent = count ? formatNumber(count) : "";
    if (view === filter()) b.setAttribute("aria-current", "true");
    return b;
  }

  /** The two sections of the sidebar. Gives true when they changed. */
  function draw() {
    const inside = new Map();
    const sites = new Map();
    for (const r of records()) {
      if (r.deletedAt) continue;
      for (const id of r.collections || []) inside.set(id, (inside.get(id) || 0) + 1);
      const site = siteOf(r);
      if (site) sites.set(site, (sites.get(site) || 0) + 1);
    }
    const here = siteIn(filter());
    const many = [...sites].filter(([site, n]) => n > 1 || site === here).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (here && !sites.has(here)) many.push([here, 0]);
    const shown = many.filter(([site], i) => everySite || i < SITES_SHOWN || site === here);
    const now = JSON.stringify([filter(), all(), [...inside], shown, many.length, everySite, shown.map(([site]) => marks[site]?.length)]);
    if (now === drawn) return false;
    drawn = now;

    $("nav-collections").replaceChildren(
      ...all().map((c) => item(`collection:${c.id}`, c.name, "folder", inside.get(c.id), `collection:${c.id}`)),
    );
    $("sites-label").hidden = !shown.length;
    $("nav-sites").replaceChildren(...shown.map(([site, n]) => item(`site:${site}`, site, "globe", n)));
    $("more-sites").hidden = many.length <= SITES_SHOWN;
    $("more-sites").textContent = everySite ? "Show fewer" : `Show all ${formatNumber(many.length)}`;
    return true;
  }

  siteIcons().then((all) => {
    marks = all;
    draw();
  });

  async function make(ids = []) {
    const name = await askName({
      title: "New collection",
      body: ids.length ? `${formatNumber(ids.length)} capture${ids.length === 1 ? " goes" : "s go"} into it.` : "Drag captures onto it afterwards.",
      placeholder: "Name",
      confirm: "Create",
      glyph: "folder",
    });
    if (!name) return;
    const id = await addCollection(name);
    if (ids.length) await setCollected(ids, id);
    await reload();
    if (ids.length) toast(`Added to ${nameOf(id)}`, { icon: "folder" });
    else open(`collection:${id}`);
  }

  async function put(ids, id, on = true) {
    await setCollected(ids, id, on);
    await reload();
    toast(on ? `Added to ${nameOf(id)}` : `Taken out of ${nameOf(id)}`, {
      icon: "folder",
      action: "Undo",
      onAction: async () => {
        await setCollected(ids, id, !on);
        await reload();
      },
    });
  }

  async function rename(id) {
    const name = await askName({ title: "Rename collection", value: nameOf(id), confirm: "Rename", glyph: "folder" });
    if (!name || name === nameOf(id)) return;
    await renameCollection(id, name);
    await reload();
  }

  async function remove(id) {
    const ok = await confirmDialog({
      title: `Delete “${nameOf(id)}”?`,
      body: "Only the collection goes. The captures in it stay in your Gallery.",
      confirm: "Delete collection",
    });
    if (!ok) return;
    await deleteCollection(id);
    open("all");
    await reload();
    toast("Collection deleted", { icon: "trash" });
  }

  // ── The menu of the selection bar: which collections these are in ──
  const menu = document.createElement("div");
  menu.className = "issues-pop is-portaled glass glass-dense collect-pop";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Collections");
  document.body.append(menu);
  let opener = null;

  function closeMenu({ focus = false } = {}) {
    if (!opener) return;
    menu.classList.remove("is-open");
    opener.setAttribute("aria-expanded", "false");
    if (focus) opener.focus();
    opener = null;
  }

  function openMenu(button, ids) {
    if (opener) return closeMenu();
    const chosen = ids.map((id) => records().find((r) => r.id === id)).filter(Boolean);
    const list = document.createElement("div");
    list.className = "collect-list";
    for (const c of all()) {
      const on = chosen.every((r) => r.collections?.includes(c.id));
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitemcheckbox");
      b.setAttribute("aria-checked", String(on));
      b.innerHTML = `${bead("folder")}<span></span>${icon("check", "icon collect-tick")}`;
      b.querySelector("span").textContent = c.name;
      b.addEventListener("click", () => {
        closeMenu({ focus: true });
        put(ids, c.id, !on);
      });
      list.append(b);
    }
    const fresh = document.createElement("button");
    fresh.type = "button";
    fresh.setAttribute("role", "menuitem");
    fresh.innerHTML = `${bead("plus")}<span>New collection</span>`;
    fresh.addEventListener("click", () => {
      closeMenu({ focus: true });
      make(ids);
    });
    list.append(fresh);
    menu.replaceChildren(list);
    opener = button;
    button.setAttribute("aria-expanded", "true");
    placePopover(menu, button.getBoundingClientRect(), { gap: 14, margin: 14 });
    menu.classList.add("is-open");
    list.firstElementChild.focus({ preventScroll: true });
  }

  menu.addEventListener("keydown", (e) => {
    const keys = [...menu.querySelectorAll("button")];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      keys[(keys.indexOf(document.activeElement) + step + keys.length) % keys.length].focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu({ focus: true });
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (opener && !menu.contains(e.target) && !opener.contains(e.target)) closeMenu();
  });
  window.addEventListener("resize", () => closeMenu());

  $("new-collection").addEventListener("click", () => make());
  $("more-sites").addEventListener("click", () => {
    everySite = !everySite;
    draw();
  });

  return { draw, title, make, put, rename, remove, openMenu, closeMenu };
}
