/**
 * Swift Gallery: full-tab dashboard over the IndexedDB capture store.
 *
 * Library   All, Favorites, Recent, Earlier, one view per capture type.
 * Trash     Soft delete with restore; purged after the configured days.
 * Gestures  Drag cards onto the dock or sidebar to favorite or trash them,
 *           or out of the browser to save the file. Ctrl/⌘-click and
 *           Shift-click select, dragging across empty space draws a
 *           selection box; the bulk bar acts on the selection.
 * Search    By title, address, kind, size, and any word in the captures.
 * Sizes     Small, medium and large thumbnails (−/+ keys, Ctrl+wheel).
 */
import { EASE } from "./src/jelly.js";
import {
  addCapture,
  addText,
  updateText,
  isText,
  deleteCapture,
  getCapture,
  listCaptures,
  listCollections,
  trashCaptures,
  restoreCaptures,
  deleteCaptures,
  setFavorite,
  updateCapture,
  applyRetention,
  onGalleryChange,
  getText,
  searchTexts,
  isRecent,
  formatBytes,
} from "./src/storage.js";
import { getSettings, buildFilename } from "./src/settings.js";
import { currentToolbarLook, getOutputSettings, getOutputSettingsSync, writeImageBlobToClipboard } from "./src/capture/utils.js";
import { imageToPdf } from "./src/pdf.js";
import { foldText, searchTerms, findWords, packText, toPlainText, mainWords, countWords, placeOf } from "./src/words.js";
import { openTextWindow } from "./src/textWindow.js";
import { openFeedback } from "./src/gallery/feedback.js";
import { factsHtml, factsLine } from "./src/gallery/facts.js";
import { showError, showNote } from "./src/gallery/noteCard.js";
import { fileLabels } from "./src/labels.js";
import { LINKS } from "./src/links.js";
import { downloadBlobFile } from "./src/downloadFile.js";
import { showWhole } from "./src/gallery/whole.js";
import { createCardWindow } from "./src/gallery/cardWindow.js";
import { clock, isRecording } from "./src/record/video.js";
import { closePlayer, fullScreen, isPlayerOpen, openPlayer, playerKey } from "./src/gallery/player.js";
import { createCollections, collectionOf, inCollectionView } from "./src/gallery/collections.js";
import { openCompare, isCompareOpen } from "./src/gallery/compare.js";
import { mountCaptureMenu } from "./src/gallery/captureMenu.js";
import { reportLinks, siteOfIssue } from "./src/gallery/report.js";
import { listIssues, dismissIssue, clearIssues, ISSUES_KEY } from "./src/issues.js";
import { TYPE_LABEL, keysToHtml, placePopover } from "./src/shared.js";
import { keyDone } from "./src/doneKey.js";
import { bead, hueOf, kindIcon, kindMark } from "./src/icons/index.js";
import { logo } from "./src/icons/logo.js";
import { JELLY_BIG } from "./src/jelly.js";
import {
  icon,
  hydrateIcons,
  mountPill,
  toast,
  playLogo,
  confirmDialog,
  formatNumber,
  formatDateTime,
  formatRelative,
  send,
  confirmButton,
  motion,
  reducedMotion,
  morph,
  keyIcon,
} from "./src/pageKit.js";

const $ = (id) => document.getElementById(id);
const DAY = 24 * 60 * 60 * 1000;
/** Something to look at, mark up and convert: neither a recording nor a text. */
const isPicture = (r) => !!r && !isRecording(r) && !isText(r);


// Each type has its own colour of glass; the sidebar tiles match.
const FILTER_TITLE = {
  all: "All Captures",
  images: "Images",
  favorites: "Favorites",
  recent: "Recent",
  earlier: "Earlier",
  region: "Region Captures",
  visible: "Visible Captures",
  fullpage: "Full Page Captures",
  horizontal: "Full Width Captures",
  panel: "Panel Captures",
  recording: "Videos",
  text: "Text",
  annotated: "Annotated",
  converted: "Converted",
  trash: "Trash",
};

/** Views that are tools in this window rather than lists of captures. */
const TOOL_VIEWS = {
  settings: { el: "settings-view", title: "Settings" },
  convert: { el: "convert-view", title: "Batch Converter", sub: "Images in any format, and videos to MP3. Nothing leaves this device." },
};
const isToolView = (filter = state.filter) => filter in TOOL_VIEWS;
const isAnnotateOpen = () => !$("annotate-view")?.hidden;

/** Title for a library view; Settings (and anything unknown) reads as All. */
const filterTitle = (filter) => FILTER_TITLE[filter] || collections.title(filter) || FILTER_TITLE.all;

const state = {
  records: [],
  collections: [], // the ones people made, by name
  shown: [], // what the current view and search leave, in order
  days: new Map(), // the key of a date heading → the ids under it
  filter: "all",
  query: "",
  textHits: new Map(), // id → the terms of the search found in its words
  view: "grid",
  size: "m",
  settings: null,
  lightboxId: null,
  selected: new Set(),
  anchorId: null,
};

const collections = createCollections({
  records: () => state.records,
  all: () => state.collections,
  filter: () => state.filter,
  reload: () => load(),
  open: (view) => setFilter(view),
});

const thumbUrls = new Map();
let lightboxUrl = "";

const grid = $("grid");
const search = $("search");
const lightbox = $("lightbox");

let captureMenu = null;
let syncNavPill = () => {};
let syncViewPill = () => {};
let syncSizePill = () => {};

const SIZES = ["s", "m", "l"];

// ─── Data ────────────────────────────────────────────────────────────

const inTrashView = () => state.filter === "trash";
const byId = (id) => state.records.find((r) => r.id === Number(id)) || null;

function matchesFilter(r, filter) {
  if (filter === "trash") return !!r.deletedAt;
  if (r.deletedAt) return false;
  if (filter === "all") return true;
  if (filter === "images") return isPicture(r);
  if (filter === "favorites") return !!r.favorite;
  if (filter === "recent") return isRecent(r);
  if (filter === "earlier") return !isRecent(r);
  return inCollectionView(r, filter) ?? r.type === filter;
}

/** What a capture can be found by, besides its words. Folded once. */
const hays = new WeakMap();
function hayOf(r) {
  const from = `${r.title} ${r.url} ${TYPE_LABEL[r.type] || ""} ${r.format} ${r.width}x${r.height} ${r.favorite ? "favorite" : ""}`;
  let hay = hays.get(r);
  if (hay?.from !== from) hays.set(r, (hay = { from, text: foldText(from) }));
  return hay.text;
}

function matchesQuery(r, terms) {
  if (!terms.length) return true;
  const hay = hayOf(r);
  const inText = state.textHits.get(r.id);
  return terms.every((term) => hay.includes(term) || inText?.has(term));
}

/** Search for something, or for nothing. The words are looked up first. */
let searchRun = 0;
async function setQuery(query) {
  const mine = ++searchRun;
  let hits = new Map();
  try {
    hits = await searchTexts(searchTerms(query));
  } catch (err) {
    console.warn("SwiftSelect: the kept text could not be searched", err);
  }
  if (mine !== searchRun) return;
  state.query = query;
  state.textHits = hits;
  render();
}

/** The captures of this view, as last drawn. */
const visibleRecords = () => state.shown;

function pickShown() {
  const terms = searchTerms(state.query);
  const list = state.records.filter((r) => matchesFilter(r, state.filter) && matchesQuery(r, terms));
  if (inTrashView()) list.sort((a, b) => b.deletedAt - a.deletedAt);
  return list;
}

async function load() {
  try {
    [state.records, state.collections] = await Promise.all([listCaptures(), listCollections()]);
    state.unread = false;
  } catch (err) {
    // What is on screen stays there: it is still true.
    console.error("SwiftSelect: the Gallery could not be read", err);
    state.unread = !state.records.length;
    toast("Could not read the Gallery", { error: true, action: "Reload", onAction: () => location.reload() });
  }
  // A collection deleted in another tab has no view any more.
  const kept = collectionOf(state.filter);
  if (kept && !state.collections.some((c) => c.id === kept)) return setFilter("all");
  // Drop selections that no longer exist.
  const ids = new Set(state.records.map((r) => r.id));
  for (const id of state.selected) if (!ids.has(id)) state.selected.delete(id);
  if (state.query) await setQuery(state.query);
  else render();
}

// ─── Formatting ──────────────────────────────────────────────────────

function displayTitle(r) {
  if (r.title) return r.title;
  if (isText(r)) return r.excerpt.split("\n")[0].slice(0, 80);
  try {
    return new URL(r.url).hostname;
  } catch {
    return `${TYPE_LABEL[r.type] || "Capture"} screenshot`;
  }
}

function filenameFor(r) {
  return buildFilename(state.settings?.filenameTemplate, {
    title: r.title,
    url: r.url,
    type: r.type,
    ext: r.format || "png",
    date: new Date(r.createdAt),
  });
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Date buckets in the order people scan them. */
let monthName = null;
function bucketOf(ts, today = startOfDay(Date.now())) {
  if (ts >= today) return { key: "today", label: "Today" };
  if (ts >= today - DAY) return { key: "yesterday", label: "Yesterday" };
  if (ts >= today - 7 * DAY) return { key: "week", label: "Previous 7 days" };
  if (ts >= today - 30 * DAY) return { key: "month", label: "Previous 30 days" };
  const d = new Date(ts);
  const lang = document.documentElement.lang || undefined;
  if (monthName?.lang !== lang) monthName = { lang, format: new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }) };
  return {
    key: `${d.getFullYear()}-${d.getMonth()}`,
    get label() {
      return monthName.format.format(d);
    },
  };
}

function thumbUrl(r) {
  let url = thumbUrls.get(r.id);
  if (!url) {
    url = URL.createObjectURL(r.thumb || r.blob);
    thumbUrls.set(r.id, url);
  }
  return url;
}

/** The file itself in place of its small picture. */
async function wholeUrl(r) {
  const blob = r.blob || (await getCapture(r.id))?.blob;
  if (!blob) return null;
  const old = thumbUrls.get(r.id);
  const url = URL.createObjectURL(blob);
  thumbUrls.set(r.id, url);
  if (old) setTimeout(() => URL.revokeObjectURL(old), 5000);
  return url;
}

// ─── Rendering ───────────────────────────────────────────────────────

function trayKey(action, label, name, extra = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `ss-tray-key ${extra}`.trim();
  b.dataset.action = action;
  b.dataset.tip = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = bead(name);
  return b;
}

function buildCard(r, index) {
  const trash = !!r.deletedAt;
  const card = document.createElement("article");
  card.className = "card glass has-kind";
  card.dataset.id = r.id;
  card.style.setProperty("--i", index);
  card.draggable = !trash;
  if (r.favorite) card.classList.add("is-favorite");
  if (state.selected.has(r.id)) card.classList.add("is-selected");

  const wrap = document.createElement("div");
  wrap.className = "card-thumb-wrap";

  const thumb = document.createElement("button");
  thumb.type = "button";
  thumb.className = "card-thumb";
  thumb.dataset.action = "preview";
  const words = isText(r);
  thumb.setAttribute("aria-label", `${words ? "Read" : "Preview"} ${displayTitle(r)}`);
  if (words) {
    const sheet = document.createElement("span");
    sheet.className = "card-words";
    sheet.dir = "auto";
    sheet.textContent = r.excerpt;
    thumb.append(sheet);
    card.classList.add("is-text");
    card.classList.toggle("is-short", (r.excerpt || "").length < 90);
  } else {
    const img = document.createElement("img");
    img.decoding = "async";
    img.alt = "";
    img.draggable = false;
    img.src = thumbUrl(r);
    thumb.appendChild(img);
    showWhole(thumb, r, img.src, 3 / 4, () => wholeUrl(r));
  }
  const film = isRecording(r);
  if (film) {
    const length = document.createElement("span");
    length.className = "card-length ss-tray";
    length.innerHTML = `${icon("play")}<span></span>`;
    length.lastChild.textContent = clock(r.duration);
    thumb.append(length);
    card.classList.add("is-film");
  }

  const select = document.createElement("button");
  select.type = "button";
  select.className = "card-select ss-tray ss-tray-key";
  select.dataset.action = "select";
  select.setAttribute("aria-label", "Select");
  select.setAttribute("aria-pressed", String(state.selected.has(r.id)));
  select.innerHTML = '<i class="ss-tick"></i>';

  // The kind of capture as its own icon, the same one the sidebar uses.
  card.dataset.tone = "hue";
  card.dataset.hue = hueOf(kindIcon(r.type));

  const actions = document.createElement("div");
  actions.className = "card-actions ss-tray";
  if (trash) {
    actions.append(
      trayKey("restore", "Restore", "restore"),
      trayKey("purge", "Delete forever", "trash", "is-danger"),
    );
  } else {
    actions.append(
      ...(film ? [trayKey("preview", "Watch and trim", "play")] : [trayKey("copy", "Copy to clipboard", "copy")]),
      trayKey("download", "Download", "download"),
      ...(film ? [] : [words ? trayKey("preview", "Read and edit", "annotated") : trayKey("annotate", "Annotate", "annotated")]),
      trayKey("trash", "Move to Trash", "trash", "is-danger"),
    );
  }

  wrap.append(thumb, select, actions);
  wrap.insertAdjacentHTML("beforeend", kindMark(r.type, TYPE_LABEL[r.type] || "Capture"));

  if (!trash) {
    const fav = document.createElement("button");
    fav.type = "button";
    fav.className = "card-fav ss-tray ss-tray-key";
    fav.dataset.action = "fav";
    const favLabel = r.favorite ? "Remove from Favorites" : "Add to Favorites";
    fav.setAttribute("aria-label", favLabel);
    fav.setAttribute("aria-pressed", String(!!r.favorite));
    fav.dataset.tip = favLabel;
    fav.innerHTML = bead("star");
    wrap.appendChild(fav);
  }

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const row = document.createElement("div");
  row.className = "card-title-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  title.textContent = displayTitle(r);
  title.dataset.tip = trash ? displayTitle(r) : "Double-click to rename";
  const when = document.createElement("span");
  when.className = "card-when";
  when.textContent = formatRelative(r.createdAt);
  when.dataset.tip = formatDateTime(r.createdAt);
  row.append(title, when);

  const sub = document.createElement("p");
  sub.className = "card-sub";
  const dot = () => document.createElement("i");
  const span = (text, cls = "") => {
    const s = document.createElement("span");
    s.textContent = text;
    if (cls) s.className = cls;
    return s;
  };

  if (trash) {
    const left = Math.max(0, Math.ceil((r.deletedAt + (state.settings?.trashDays || 30) * DAY - Date.now()) / DAY));
    sub.append(
      span(
        Date.now() - r.deletedAt < 7 * DAY
          ? `Deleted ${formatRelative(r.deletedAt).toLowerCase()}`
          : `Deleted on ${formatRelative(r.deletedAt)}`,
      ),
      dot(),
      span(left <= 1 ? "Removed within a day" : `Removed in ${left} days`, left <= 3 ? "card-expiry" : ""),
    );
  } else {
    sub.classList.add("has-labels");
    sub.append(
      ...fileLabels(words ? { words: r.wordCount, format: r.format || "txt", bytes: r.blob?.size || r.size } : { width: r.width, height: r.height, format: r.format || "png", bytes: r.blob?.size || r.size }),
      span(formatDateTime(r.createdAt), "card-stamp"),
    );
  }

  meta.append(row, sub);
  card.append(wrap, meta);
  return card;
}

function buildDayHead({ day, label }) {
  const head = document.createElement("h2");
  head.className = "group-head";
  head.textContent = label;
  const c = document.createElement("span");
  c.textContent = formatNumber(state.days.get(day).length);
  head.appendChild(c);
  head.dataset.bucket = day;
  const pick = document.createElement("button");
  pick.type = "button";
  pick.className = "group-pick";
  pick.dataset.bucket = day;
  pick.innerHTML = `${icon("select")}<span>Select</span>`;
  pick.setAttribute("aria-label", `Select everything from ${label}`);
  head.appendChild(pick);
  syncDayHead(head);
  return head;
}

/** The cards around the screen; the rest of a long list is not built. */
const cards = createCardWindow({
  grid,
  scroller: $("canvas"),
  isHead: (entry) => "day" in entry,
  build: (entry, i) => ("day" in entry ? buildDayHead(entry) : buildCard(entry, i)),
  hold: () => !!dragIds,
});

function renderCounts() {
  const counts = { all: 0, images: 0, favorites: 0, recent: 0, earlier: 0, trash: 0 };
  let liveBytes = 0;
  let trashBytes = 0;
  for (const r of state.records) {
    const size = r.size || r.blob?.size || 0;
    if (r.deletedAt) {
      counts.trash += 1;
      trashBytes += size;
      continue;
    }
    counts.all += 1;
    if (isPicture(r)) counts.images += 1;
    liveBytes += size;
    if (r.favorite) counts.favorites += 1;
    if (isRecent(r)) counts.recent += 1;
    else counts.earlier += 1;
    counts[r.type] = (counts[r.type] || 0) + 1;
  }
  // Kinds most people never have stay out of the way until there is one.
  for (const el of document.querySelectorAll("[data-if-any]")) el.hidden = !counts[el.dataset.filter] && state.filter !== el.dataset.filter;
  document.querySelectorAll("[data-count]").forEach((el) => {
    const n = counts[el.dataset.count] || 0;
    el.textContent = n ? formatNumber(n) : "";
  });

  if (collections.draw()) syncNavPill();

  const tel = $("telemetry");
  const n = counts.all;
  tel.textContent = "";
  const space = document.createElement("b");
  space.textContent = formatBytes(liveBytes + trashBytes);
  tel.append(space, " used");
  $("clear-all").disabled = n === 0;

  navigator.storage?.estimate?.().then((est) => {
    const quota = est?.quota || 0;
    const used = liveBytes + trashBytes;
    const pct = quota ? Math.min(100, (used / quota) * 100) : 0;
    $("meter").style.setProperty("--pct", `${used ? Math.max(pct, 1.5) : 0}%`);
    $("meter").dataset.tip = quota ? `${formatBytes(used)} of ${formatBytes(quota)} available to the browser` : "";
  });
  return counts;
}

function renderHead(shown, counts) {
  $("section-title").textContent = filterTitle(state.filter);
  $("section-count").textContent = shown.length ? `${formatNumber(shown.length)} item${shown.length === 1 ? "" : "s"}` : "";

  const actions = $("canvas-actions");
  const note = $("canvas-note");
  actions.replaceChildren();
  note.hidden = true;

  if (inTrashView()) {
    note.hidden = false;
    note.innerHTML = `${icon("info")}<span></span>`;
    note.querySelector("span").textContent =
      `Captures in Trash are deleted for good after ${state.settings?.trashDays || 30} days. Restore anything you want to keep.`;
    if (counts.trash) {
      actions.innerHTML = `
        <button type="button" class="btn" data-head="restore-all">${bead("restore")}Restore all</button>
        <button type="button" class="btn btn-danger" data-head="empty-trash">${bead("trash")}Empty Trash</button>`;
    }
  } else if (collectionOf(state.filter)) {
    actions.innerHTML = `
      <button type="button" class="btn" data-head="rename-collection">${bead("edit")}Rename</button>
      <button type="button" class="btn btn-danger" data-head="delete-collection">${bead("trash")}Delete</button>`;
  } else if (state.filter === "favorites" && counts.favorites) {
    note.hidden = false;
    note.innerHTML = `${icon("star")}<span>Favorites are never auto-deleted.</span>`;
  }
}

function renderEmpty(counts) {
  const glyph = $("empty-glyph");
  const title = $("empty-title");
  const body = $("empty-body");
  const cta = $("empty-cta");
  const hint = $("empty-hint");
  const searching = !!state.query.trim();
  hint.textContent = "";
  cta.hidden = false;

  if (state.unread) {
    glyph.innerHTML = bead("alert");
    title.textContent = "The Gallery did not open";
    body.textContent = "Your captures are still on this computer. Chrome could not read them just now, which can happen when the disk is full.";
    cta.innerHTML = "Try again";
    cta.dataset.mode = "reload";
  } else if (searching) {
    glyph.innerHTML = bead("search");
    title.textContent = "No captures match";
    body.textContent = `Nothing in ${filterTitle(state.filter).toLowerCase()} matches “${state.query.trim()}”.`;
    cta.innerHTML = "Clear search";
    cta.dataset.mode = "clear-search";
  } else if (inTrashView()) {
    glyph.innerHTML = bead("trash");
    title.textContent = "Trash is empty";
    body.textContent = "Deleted captures wait here so you can change your mind.";
    cta.hidden = true;
  } else if (state.filter === "favorites") {
    glyph.innerHTML = bead("star");
    title.textContent = "No favorites yet";
    body.textContent = "Star a capture, or drag it onto Favorites, to keep it close. Favorites are never auto-deleted.";
    cta.hidden = !counts.all;
    cta.innerHTML = "Browse all captures";
    cta.dataset.mode = "show-all";
  } else if (collectionOf(state.filter)) {
    glyph.innerHTML = bead("folder");
    title.textContent = "This collection is empty";
    body.textContent = "Drag captures onto it in the sidebar, or select some and press Collect.";
    cta.innerHTML = "Browse all captures";
    cta.dataset.mode = "show-all";
  } else if (!counts.all) {
    glyph.innerHTML = logo("is-waiting");
    title.textContent = "Time to fill this space!";
    body.textContent = "Every capture you take lands here automatically, ready to copy, download or annotate.";
    cta.innerHTML = `${keyIcon("region", true)}Take Your First Capture`;
    cta.dataset.mode = "capture";
    hint.innerHTML = `Or <button type="button" class="hint-link" id="empty-tour">take the tour</button>, it lasts a minute`;
    $("empty-tour").onclick = HELP.tour;
  } else {
    glyph.innerHTML = bead("gallery");
    title.textContent = "Nothing here yet";
    body.textContent = `You have no ${filterTitle(state.filter).toLowerCase()} right now.`;
    cta.innerHTML = "Show all captures";
    cta.dataset.mode = "show-all";
  }
}

function renderBulkBar() {
  const n = state.selected.size;
  const bar = $("bulk-bar");
  const wasOpen = bar.classList.contains("is-open");
  bar.classList.toggle("is-open", n > 0);
  grid.classList.toggle("is-selecting", n > 0);
  document.body.classList.toggle("has-selection", n > 0);
  if (!n) return;

  const shown = visibleRecords().length;
  const badge = $("bulk-count");
  const next = formatNumber(n);
  if (badge.textContent !== next) {
    badge.textContent = next;
    if (wasOpen) {
      badge.classList.remove("is-bump");
      void badge.offsetWidth;
      badge.classList.add("is-bump");
    }
  }
  collections.closeMenu();
  $("bulk-noun").textContent = "selected";
  $("bulk-of").textContent = shown ? `of ${formatNumber(shown)}` : "";
  $("bulk-live").hidden = inTrashView();
  $("bulk-trash").hidden = !inTrashView();

  const allShown = shown > 0 && n >= shown && state.shown.every((r) => state.selected.has(r.id));
  bar.querySelector('[data-bulk="all"]').disabled = allShown;
  // The clipboard holds one image at a time. When Copy comes or goes the
  // bar springs to its new width instead of jumping.
  const copyKey = bar.querySelector('[data-bulk="copy"]');
  const compareKey = bar.querySelector('[data-bulk="compare"]');
  // Recordings and texts are only kept, downloaded and thrown away; but
  // several texts can be copied as one.
  const chosen = selectedRecords();
  const pictures = chosen.every(isPicture);
  const away = [
    [copyKey, !(n === 1 && pictures) && !chosen.every(isText)],
    [compareKey, n !== 2 || !pictures],
    [bar.querySelector('[data-bulk="annotate"]'), !pictures],
    [bar.querySelector('[data-bulk="convert"]'), chosen.some(isText)],
  ];
  const swap = () => away.forEach(([key, hidden]) => (key.hidden = hidden));
  if (away.some(([key, hidden]) => key.hidden !== hidden)) {
    if (wasOpen) morph(bar, swap, { duration: 460, contents: false });
    else swap();
  }

  const allFav = [...state.selected].every((id) => byId(id)?.favorite);
  const favBtn = bar.querySelector('[data-bulk="favorite"]');
  favBtn.querySelector(".bulk-fav-label").textContent = allFav ? "Unfavorite" : "Favorite";
  favBtn.dataset.tip = allFav ? "Remove from Favorites" : "Add to Favorites";
  favBtn.dataset.mode = allFav ? "off" : "on";
  favBtn.classList.toggle("is-on", allFav);
}

function render({ animate = false } = {}) {
  const counts = renderCounts();
  // While Settings is open the library is hidden: keep the sidebar counts
  // live and leave the grid for when a library view comes back.
  if (isToolView()) return;
  const shown = (state.shown = pickShown());
  renderHead(shown, counts);

  // Release previews that are no longer in the store.
  const live = new Set(state.records.map((r) => r.id));
  for (const [id, url] of thumbUrls) {
    if (!live.has(id)) {
      URL.revokeObjectURL(url);
      thumbUrls.delete(id);
    }
  }

  state.days = new Map();
  const entries = [];
  const today = startOfDay(Date.now());
  for (const r of shown) {
    if (!inTrashView()) {
      const day = bucketOf(r.createdAt, today);
      if (!state.days.has(day.key)) {
        state.days.set(day.key, []);
        entries.push({ day: day.key, label: day.label });
      }
      state.days.get(day.key).push(r.id);
    }
    entries.push(r);
  }

  // Entrance motion only when the view itself changes, not on every edit.
  grid.classList.toggle("is-settled", !animate);
  grid.classList.toggle("is-list", state.view === "list");
  grid.dataset.size = state.size;
  grid.hidden = shown.length === 0;
  cards.show(entries);

  $("empty").hidden = shown.length !== 0;
  if (!shown.length) renderEmpty(counts);
  renderBulkBar();
  syncGroupPicks();
  if (lightbox.classList.contains("is-open")) syncLightbox();
}

// ─── Actions ─────────────────────────────────────────────────────────

async function toPngBlob(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG encode failed"))), "image/png"));
}

async function copyRecord(r, card) {
  if (isRecording(r)) return toast("A recording cannot be copied. Download it instead", { type: "warn" });
  if (isText(r)) return copyTexts([r], card);
  try {
    // A promise keeps the write inside the click's user activation.
    await navigator.clipboard.write([new ClipboardItem({ "image/png": toPngBlob(r.blob) })]);
    if (card) {
      keyDone(card.querySelector(".card-actions"), "Copied");
    } else {
      toast("Copied to clipboard");
      confirmButton($("lb-copy"), "Copied");
    }
  } catch (err) {
    console.warn("SwiftSelect: copy failed", err);
    toast("Clipboard refused the image", { error: true });
  }
}

/** One text, or several with a blank line between them. */
async function copyTexts(records, card) {
  try {
    const all = await Promise.all(records.map((r) => r.blob.text()));
    await navigator.clipboard.writeText(all.map((t) => t.trim()).join("\n\n"));
    if (card) {
      keyDone(card.querySelector(".card-actions"), "Copied");
    } else toast(records.length === 1 ? "Text copied" : `${formatNumber(records.length)} texts copied as one`);
  } catch (err) {
    console.warn("SwiftSelect: copy failed", err);
    toast("Clipboard refused the text", { error: true });
  }
}

function downloadRecords(records) {
  if (!records?.length) return;
  records.forEach((r, i) => {
    const run = () => downloadBlobFile(r.blob, filenameFor(r));
    // Trigger the first download synchronously inside the click gesture;
    // stagger subsequent files so Chrome does not throttle multi-downloads.
    if (i === 0) run();
    else setTimeout(run, i * 140);
  });
  toast(records.length === 1 ? "Download started" : `Downloading ${formatNumber(records.length)} files`, { type: "saved" });
}

/** A capture as a paged A4 PDF, built on this device. */
let pdfBusy = false;
async function downloadRecordAsPdf(r) {
  if (!r || pdfBusy) return;
  pdfBusy = true;
  const btn = $("lb-pdf");
  btn?.classList.add("is-busy");
  btn?.setAttribute("aria-busy", "true");
  try {
    const pdf = await imageToPdf(r.blob, { title: displayTitle(r), text: await getText(r.id).catch(() => null) });
    const name = filenameFor(r).replace(/\.[a-z0-9]{2,5}$/i, "") + ".pdf";
    await downloadBlobFile(pdf, name);
    toast(`Saved as PDF (${formatBytes(pdf.size)})`, { icon: "pdf" });
    confirmButton(btn);
  } catch (err) {
    console.warn("SwiftSelect: PDF export failed", err);
    toast("Could not make the PDF", { error: true });
  } finally {
    pdfBusy = false;
    btn?.classList.remove("is-busy");
    btn?.removeAttribute("aria-busy");
  }
}

function annotateRecord(r) {
  if (!r) return;
  if (lightbox.classList.contains("is-open")) closeLightbox();
  openAnnotateWith([r.id]);
}

function cardsFor(ids) {
  return ids.map((id) => grid.querySelector(`.card[data-id="${id}"]`)).filter(Boolean);
}

async function animateOut(ids) {
  const leaving = cardsFor(ids);
  leaving.forEach((c) => c.classList.add("is-removing"));
  if (leaving.length) await new Promise((r) => setTimeout(r, 300));
}

async function moveToTrash(ids) {
  if (!ids.length) return;
  await animateOut(ids);
  const now = Date.now();
  await trashCaptures(ids, now);
  ids.forEach((id) => {
    const r = byId(id);
    if (r) r.deletedAt = now;
    state.selected.delete(id);
  });
  if (state.lightboxId && ids.includes(state.lightboxId)) closeLightbox();
  render();
  toast(ids.length === 1 ? "Moved to Trash" : `${formatNumber(ids.length)} moved to Trash`, {
    icon: "trash",
    action: "Undo",
    onAction: async () => {
      await restoreCaptures(ids);
      ids.forEach((id) => {
        const r = byId(id);
        if (r) r.deletedAt = 0;
      });
      render();
    },
  });
}

async function restoreFromTrash(ids) {
  if (!ids.length) return;
  await animateOut(ids);
  await restoreCaptures(ids);
  ids.forEach((id) => {
    const r = byId(id);
    if (r) r.deletedAt = 0;
    state.selected.delete(id);
  });
  render();
  toast(ids.length === 1 ? "Restored" : `${formatNumber(ids.length)} restored`, { icon: "restore" });
}

async function purge(ids, { confirmFirst = true } = {}) {
  if (!ids.length) return;
  if (confirmFirst) {
    const ok = await confirmDialog({
      title: ids.length === 1 ? "Delete forever?" : `Delete ${formatNumber(ids.length)} captures forever?`,
      body: "This cannot be undone. Files already in your Downloads folder are not touched.",
      confirm: "Delete forever",
    });
    if (!ok) return;
  }
  await animateOut(ids);
  await deleteCaptures(ids);
  state.records = state.records.filter((r) => !ids.includes(r.id));
  ids.forEach((id) => state.selected.delete(id));
  render();
  toast(ids.length === 1 ? "Deleted forever" : `${formatNumber(ids.length)} deleted forever`, { icon: "trash" });
}

async function toggleFavorite(ids, value) {
  if (!ids.length) return;
  await setFavorite(ids, value);
  ids.forEach((id) => {
    const r = byId(id);
    if (r) r.favorite = value;
  });
  if (state.filter === "favorites" && !value) {
    await animateOut(ids);
    render();
  } else {
    // Update in place so the star can animate.
    cardsFor(ids).forEach((card) => {
      card.classList.toggle("is-favorite", value);
      const fav = card.querySelector(".card-fav");
      if (fav) {
        const favLabel = value ? "Remove from Favorites" : "Add to Favorites";
        fav.setAttribute("aria-pressed", String(value));
        fav.setAttribute("aria-label", favLabel);
        fav.dataset.tip = favLabel;
        if (value) {
          fav.classList.remove("is-popping");
          void fav.offsetWidth;
          fav.classList.add("is-popping");
        }
      }
    });
    renderCounts();
    renderBulkBar();
    if (lightbox.classList.contains("is-open")) syncLightbox();
  }
  if (ids.length > 1 || !value) {
    toast(value ? `${formatNumber(ids.length)} added to Favorites` : "Removed from Favorites", { icon: "star" });
  }
}


// ─── Selection ───────────────────────────────────────────────────────

function setSelected(ids, on) {
  ids.forEach((id) => (on ? state.selected.add(id) : state.selected.delete(id)));
  cardsFor(ids).forEach((card) => {
    card.classList.toggle("is-selected", on);
    card.querySelector(".card-select")?.setAttribute("aria-pressed", String(on));
  });
  renderBulkBar();
  syncGroupPicks();
}

function toggleSelect(id, { range = false } = {}) {
  const shown = visibleRecords().map((r) => r.id);
  if (range && state.anchorId !== null && shown.includes(state.anchorId)) {
    const a = shown.indexOf(state.anchorId);
    const b = shown.indexOf(id);
    setSelected(shown.slice(Math.min(a, b), Math.max(a, b) + 1), true);
    return;
  }
  setSelected([id], !state.selected.has(id));
  state.anchorId = id;
}

function clearSelection() {
  if (!state.selected.size) return;
  setSelected([...state.selected], false);
  state.anchorId = null;
}

function invertSelection() {
  const shown = visibleRecords().map((r) => r.id);
  const on = shown.filter((id) => !state.selected.has(id));
  const off = shown.filter((id) => state.selected.has(id));
  off.forEach((id) => state.selected.delete(id));
  on.forEach((id) => state.selected.add(id));
  cardsFor(shown).forEach((card) => {
    const sel = state.selected.has(Number(card.dataset.id));
    card.classList.toggle("is-selected", sel);
    card.querySelector(".card-select")?.setAttribute("aria-pressed", String(sel));
  });
  renderBulkBar();
  syncGroupPicks();
}

/** Reflect the selection on each card's checkbox and on the day headings. */
function syncGroupPicks() {
  grid.querySelectorAll(".group-head[data-bucket]").forEach(syncDayHead);
}

function syncDayHead(head) {
  const ids = state.days.get(head.dataset.bucket) || [];
  const all = ids.length > 0 && ids.every((id) => state.selected.has(id));
  head.classList.toggle("is-all", all);
  const label = head.querySelector(".group-pick span");
  if (label) label.textContent = all ? "Deselect" : "Select";
}

// ─── Marquee selection ───────────────────────────────────────────────
// Press on empty space and drag: every card the box touches is selected.
// Shift or Ctrl/⌘ adds to what is already selected; Ctrl/⌘ toggles.
// The view scrolls on its own near the top and bottom edges.

function wireMarquee() {
  const canvas = $("canvas");
  const box = document.createElement("div");
  box.className = "marquee";
  box.hidden = true;
  canvas.appendChild(box);

  let m = null;

  const isBlank = (target) =>
    !target.closest(".card, button, a, input, textarea, select, label, [contenteditable], .canvas-head .btn, .empty");

  const toCanvas = (x, y) => {
    const r = canvas.getBoundingClientRect();
    // Never outside of what is there, or the box itself makes it longer.
    const inside = (v, most) => Math.max(0, Math.min(most, v));
    return {
      x: inside(x - r.left, canvas.clientWidth) + canvas.scrollLeft,
      y: inside(y - r.top, canvas.clientHeight) + canvas.scrollTop,
    };
  };

  function update() {
    if (!m) return;
    const p = toCanvas(m.cx, m.cy);
    const left = Math.min(m.sx, p.x);
    const top = Math.min(m.sy, p.y);
    const w = Math.abs(p.x - m.sx);
    const h = Math.abs(p.y - m.sy);
    box.style.transform = `translate(${left}px, ${top}px)`;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;

    const next = new Set(m.base);
    for (const { id } of cards.hits({ left, top, right: left + w, bottom: top + h })) {
      if (m.toggle && m.base.has(id)) next.delete(id);
      else next.add(id);
    }
    // Only touch cards whose state changes.
    for (const card of grid.querySelectorAll(".card")) {
      const id = Number(card.dataset.id);
      const on = next.has(id);
      if (card.classList.contains("is-selected") !== on) {
        card.classList.toggle("is-selected", on);
        card.querySelector(".card-select")?.setAttribute("aria-pressed", String(on));
      }
    }
    state.selected = next;
    renderBulkBar();
  }

  // The page goes along at the edges, by the time that has passed: as fast on
  // a busy computer as on one that draws 144 frames a second.
  function tick(now = 0) {
    if (!m) return;
    const frames = Math.min(150, now - (m.at || now)) / 16.7;
    m.at = now;
    const r = canvas.getBoundingClientRect();
    const edge = 56;
    let dy = 0;
    if (m.cy < r.top + edge) dy = -Math.ceil(((r.top + edge - m.cy) / edge) * 18);
    else if (m.cy > r.bottom - edge) dy = Math.ceil(((m.cy - (r.bottom - edge)) / edge) * 18);
    if (dy) {
      canvas.scrollTop += Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) * frames));
      update();
    }
    m.raf = requestAnimationFrame(tick);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.pointerType === "touch" || isToolView() || state.filter === "settings") return;
    if (lightbox.classList.contains("is-open") || !isBlank(e.target)) return;
    // The scrollbar is not empty space.
    if (e.clientX - canvas.getBoundingClientRect().left > canvas.clientLeft + canvas.clientWidth) return;
    const p = toCanvas(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    m = {
      id: e.pointerId,
      sx: p.x,
      sy: p.y,
      cx: e.clientX,
      cy: e.clientY,
      active: false,
      toggle: e.ctrlKey || e.metaKey,
      base: additive ? new Set(state.selected) : new Set(),
      raf: 0,
    };
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!m || e.pointerId !== m.id) return;
    m.cx = e.clientX;
    m.cy = e.clientY;
    if (!m.active) {
      const p = toCanvas(e.clientX, e.clientY);
      if (Math.hypot(p.x - m.sx, p.y - m.sy) < 6) return;
      m.active = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      document.body.classList.add("is-marquee");
      box.hidden = false;
      getSelection()?.removeAllRanges();
      m.raf = requestAnimationFrame(tick);
    }
    e.preventDefault();
    update();
  });

  const end = (e) => {
    if (!m || (e && e.pointerId !== m.id)) return;
    const wasActive = m.active;
    cancelAnimationFrame(m.raf);
    const base = m.base;
    m = null;
    box.hidden = true;
    document.body.classList.remove("is-marquee");
    if (wasActive) {
      syncGroupPicks();
      return;
    }
    // A plain click on empty space puts the selection down.
    if (!base.size && e?.type === "pointerup") clearSelection();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("lostpointercapture", (e) => m?.active && end(e));
}

// ─── Rename ──────────────────────────────────────────────────────────

function beginRename(card, r) {
  const title = card.querySelector(".card-title");
  if (!title || r.deletedAt) return;
  const original = title.textContent;
  card.draggable = false;
  title.contentEditable = "true";
  title.focus();
  const range = document.createRange();
  range.selectNodeContents(title);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const finish = async (commit) => {
    title.removeEventListener("keydown", onKey);
    title.removeEventListener("blur", onBlur);
    title.contentEditable = "false";
    card.draggable = true;
    const next = title.textContent.replace(/\s+/g, " ").trim();
    if (!commit || !next || next === original) {
      title.textContent = original;
      return;
    }
    r.title = next.slice(0, 300);
    title.textContent = r.title;
    await updateCapture(r.id, { title: r.title });
    toast("Renamed", { icon: "edit" });
  };
  const onKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    }
  };
  const onBlur = () => finish(true);
  title.addEventListener("keydown", onKey);
  title.addEventListener("blur", onBlur);
}

// ─── Drag and drop ───────────────────────────────────────────────────

let dragIds = null;
let dragUrl = "";
let overZone = null;

function setOver(zone) {
  if (overZone === zone) return;
  overZone?.classList.remove("is-over");
  overZone = zone;
  overZone?.classList.add("is-over");
}

function buildGhost(ids) {
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ids.slice(0, 3).forEach((id) => {
    const r = byId(id);
    if (!r) return;
    const img = document.createElement(isText(r) ? "p" : "img");
    if (isText(r)) img.textContent = r.excerpt.slice(0, 160);
    else img.src = thumbUrl(r);
    ghost.prepend(img);
  });
  if (ids.length > 1) {
    const b = document.createElement("b");
    b.textContent = formatNumber(ids.length);
    ghost.appendChild(b);
  }
  document.body.appendChild(ghost);
  return ghost;
}

function wireDragAndDrop() {
  // A drop needs the whole text at once: a card shows only its beginning.
  grid.addEventListener("pointerdown", (e) => {
    const r = byId(e.target.closest?.(".card")?.dataset.id);
    if (isText(r) && r.whole === undefined) r.blob.text().then((t) => (r.whole = t)).catch(() => {});
  });
  grid.addEventListener("dragstart", (e) => {
    const card = e.target.closest?.(".card");
    const id = Number(card?.dataset.id);
    const r = byId(id);
    if (!card || !r || r.deletedAt) {
      e.preventDefault();
      return;
    }
    dragIds = state.selected.has(id) ? [...state.selected] : [id];
    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.setData("application/x-swiftselect", JSON.stringify(dragIds));
    e.dataTransfer.setData("text/plain", dragIds.map((x) => byId(x)?.whole ?? displayTitle(byId(x))).join("\n"));

    // A single capture can be dropped onto the desktop or another app as a file.
    if (dragIds.length === 1) {
      dragUrl = URL.createObjectURL(r.blob);
      e.dataTransfer.setData("DownloadURL", `${r.blob.type}:${filenameFor(r)}:${dragUrl}`);
    }

    const ghost = buildGhost(dragIds);
    e.dataTransfer.setDragImage(ghost, 66, 42);
    setTimeout(() => ghost.remove(), 0);

    // Changing layout inside dragstart can cancel the drag; defer it.
    setTimeout(() => {
      document.body.classList.add("is-dragging");
      cardsFor(dragIds).forEach((c) => c.classList.add("is-dragging"));
      document.querySelectorAll("[data-drop]").forEach((n) => n.classList.add("is-drop-ready"));
    }, 0);
  });

  grid.addEventListener("dragend", () => {
    document.body.classList.remove("is-dragging");
    grid.querySelectorAll(".card.is-dragging").forEach((c) => c.classList.remove("is-dragging"));
    document.querySelectorAll(".is-drop-ready").forEach((n) => n.classList.remove("is-drop-ready"));
    setOver(null);
    dragIds = null;
    if (dragUrl) {
      const url = dragUrl;
      dragUrl = "";
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  });

  // On the way in as well: let go at once, and there is no "over" any more.
  const overZone = (e) => {
    if (!dragIds) return;
    const zone = e.target.closest?.("[data-drop]");
    setOver(zone || null);
    if (zone) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
    }
  };
  document.addEventListener("dragenter", overZone);
  document.addEventListener("dragover", overZone);

  document.addEventListener("drop", async (e) => {
    const zone = e.target.closest?.("[data-drop]");
    if (!zone || !dragIds) return;
    e.preventDefault();
    const ids = dragIds;
    zone.classList.remove("is-gulp");
    void zone.offsetWidth;
    zone.classList.add("is-gulp");
    if (zone.dataset.drop === "trash") await moveToTrash(ids);
    else if (zone.dataset.drop === "favorite") await toggleFavorite(ids, true);
    else if (zone.dataset.drop === "new-collection") await collections.make(ids);
    else if (collectionOf(zone.dataset.drop)) await collections.put(ids, collectionOf(zone.dataset.drop));
    clearSelection();
  });
}

// ─── Lightbox ────────────────────────────────────────────────────────

/** What the arrows step through: everything but the texts, which have a window of their own. */
const lightboxRecords = () => visibleRecords().filter((r) => !isText(r));

function currentLightboxRecord() {
  return byId(state.lightboxId);
}

function syncLightbox() {
  const r = currentLightboxRecord();
  if (!r) return;
  const fav = $("lb-fav");
  const favLabel = r.favorite ? "Remove from Favorites" : "Add to Favorites";
  fav.classList.toggle("is-on", !!r.favorite);
  fav.setAttribute("aria-label", favLabel);
  fav.dataset.tip = favLabel;
  fav.hidden = !!r.deletedAt;
  $("lb-trash").hidden = !!r.deletedAt;
  $("lb-annotate").hidden = !!r.deletedAt;
  $("lb-convert").hidden = !!r.deletedAt;
  $("lb-convert").dataset.tip = isRecording(r) ? "Take its sound, as MP3" : "Optimize or change format";
  if (isRecording(r)) for (const id of ["lb-copy", "lb-pdf", "lb-annotate"]) $(id).hidden = true;
  else for (const id of ["lb-copy", "lb-pdf"]) $(id).hidden = false;
  $("lb-fit").dataset.tip = isRecording(r) ? "Full screen" : "Fit / actual size";
  const shown = lightboxRecords();
  const i = shown.findIndex((x) => x.id === r.id);
  $("lb-prev").hidden = i <= 0;
  $("lb-next").hidden = i === -1 || i >= shown.length - 1;
}

/**
 * What the capture says: the text key when there is any, and a mark on
 * every word that was searched for. A long page opens at the first one.
 */
async function showText(r) {
  const layer = $("lb-marks");
  layer.replaceChildren();
  $("lb-text").hidden = true;
  const text = await getText(r.id).catch(() => null);
  if (state.lightboxId !== r.id || !text) return;
  // Its page opens where it was taken; a whole page begins at the top.
  if ($("lb-url").href && !["fullpage", "horizontal"].includes(r.type)) $("lb-url").href = placeOf(r.url, text.words);
  $("lb-text").hidden = false;
  $("lb-text").dataset.tip = `Read and copy its text · ${countWords(text.words)}`;
  const found = findWords(text.words, state.query);
  if (!found.length) return;
  for (const w of found.slice(0, 2000)) {
    const mark = document.createElement("i");
    mark.style.left = `${(w.x / text.width) * 100}%`;
    mark.style.top = `${(w.y / text.height) * 100}%`;
    mark.style.width = `${(w.width / text.width) * 100}%`;
    mark.style.height = `${(w.height / text.height) * 100}%`;
    layer.append(mark);
  }
  if (text.height > text.width * 1.6) {
    lightbox.classList.remove("is-fit");
    await $("lb-img").decode().catch(() => {});
    if (state.lightboxId === r.id) layer.firstChild.scrollIntoView({ block: "center" });
  }
}

// ─── Texts ───────────────────────────────────────────────────────────

/** A text on the clipboard, with its form when it has one. */
const writeText = (text, html = "") =>
  (html ? navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]) : navigator.clipboard.writeText(text)).then(() => true, () => false);

/** Read a kept text, or the words of a picture, and go on with it. */
async function openText(r, { left = "", form = "" } = {}) {
  let ways = [];
  let text = left;
  const own = isText(r);
  try {
    if (!text && own) text = await r.blob.text();
    else if (!text) {
      const { words } = await getText(r.id);
      const main = mainWords(words);
      text = toPlainText(words);
      if (main !== words) ways = [["Everything", text], ["Main text", toPlainText(main)]];
      if (main !== words && r.type !== "region") ways.reverse();
    }
  } catch (err) {
    console.warn("SwiftSelect: the text could not be read", err);
    return toast("This text could not be read", { error: true });
  }
  let id = own ? r.id : 0;
  let host = "";
  try {
    host = new URL(r.url).hostname.replace(/^www\./, "");
  } catch {}
  openTextWindow(document.body, {
    text,
    html: left ? form : own ? r.html || "" : "",
    source: r.url,
    ways,
    title: displayTitle(r),
    about: [host, formatRelative(r.createdAt)].filter(Boolean).join(" · "),
    dark: document.documentElement.dataset.theme === "dark",
    look: currentToolbarLook(),
    kept: own,
    loose: !!left,
    copy: (what, form) => writeText(what, form),
    download: async (file, ext) => downloadBlobFile(file, filenameFor({ ...r, type: "text", format: ext })),
    async keep(what, form) {
      try {
        if (!id || !(await updateText(id, what, form))) id = await addText({ text: what, html: form, title: r.title, url: r.url });
        return true;
      } catch (err) {
        console.warn("SwiftSelect: the text could not be kept", err);
        return false;
      }
    },
    onLeft: (left, form) => toast("Closed with your changes", { type: "info", icon: "words", action: "Open again", duration: 8000, onAction: () => openText(r, { left, form }) }),
  });
}

function fillLightbox(r) {
  state.lightboxId = r.id;
  closePlayer();
  const film = isRecording(r);
  lightbox.classList.toggle("is-film", film);
  if (lightboxUrl) URL.revokeObjectURL(lightboxUrl);
  lightboxUrl = URL.createObjectURL(r.blob);
  const img = $("lb-img");
  const setSize = (w, h) => {
    img.parentElement.style.setProperty("--w", w);
    img.parentElement.style.setProperty("--h", h);
  };
  setSize(r.width || 1200, r.height || 800);
  // Old and imported captures may not know their size.
  if (!r.width || !r.height) img.onload = () => setSize(img.naturalWidth, img.naturalHeight);
  else img.onload = null;
  img.src = film ? thumbUrl(r) : lightboxUrl;
  $("lb-img").alt = displayTitle(r);
  $("lb-title").textContent = displayTitle(r);
  const link = $("lb-url");
  $("lb-facts").replaceChildren(...fileLabels({ width: r.width, height: r.height, length: film && clock(r.duration), format: r.format, bytes: r.blob.size }));
  link.textContent = r.url || formatDateTime(r.createdAt);
  if (/^https?:\/\//i.test(r.url || "")) link.href = r.url;
  else link.removeAttribute("href");
  lightbox.classList.add("is-open", "is-fit");
  showText(r);
  syncLightbox();
  $("lb-close").focus();
  if (film) openPlayer($("lb-stage"), r, { title: displayTitle(r), poster: thumbUrl(r), reload: load, open: (id) => openLightbox(byId(id)) });
}

/**
 * A View Transition with something to tidy up. One that is overtaken by the
 * next, or by the tab going away, says so by refusing `ready`: the page has
 * changed all the same, so that is no error. What fails in the change itself
 * still is.
 */
function carry(change, tidy) {
  const vt = document.startViewTransition(change);
  vt.ready.catch(() => {});
  vt.finished.catch(() => {}).then(tidy);
}

/**
 * Open the preview. From a card, the thumbnail grows into the preview (a
 * shared-element View Transition); stepping with the arrows just swaps.
 */
function openLightbox(r, { hero = null } = {}) {
  if (isText(r)) return void openText(r);
  const img = $("lb-img");
  if (!hero || isRecording(r) || !document.startViewTransition || reducedMotion()) {
    fillLightbox(r);
    return;
  }
  hero.style.viewTransitionName = "lb-hero";
  // Open at once. A full-page capture can take a long moment to decode, and
  // waiting for it made the preview feel stuck. When the card's thumbnail
  // has the image's own shape it stands in (already decoded) and the full
  // image swaps in when ready; otherwise the wait is capped.
  const sameShape =
    hero.naturalWidth > 0 &&
    r.width > 0 &&
    Math.abs(hero.naturalWidth / hero.naturalHeight - r.width / r.height) < 0.02;
  const change = async () => {
    hero.style.viewTransitionName = "";
    fillLightbox(r);
    img.style.viewTransitionName = "lb-hero";
    if (sameShape) {
      const full = lightboxUrl;
      img.src = hero.currentSrc || hero.src;
      const loader = new Image();
      loader.src = full;
      loader
        .decode()
        .catch(() => {})
        .then(() => {
          if (state.lightboxId === r.id && lightboxUrl === full) img.src = full;
        });
    }
    try {
      await Promise.race([img.decode(), new Promise((res) => setTimeout(res, 200))]);
    } catch {}
  };
  carry(change, () => {
    img.style.viewTransitionName = "";
    hero.style.viewTransitionName = "";
  });
}

function closeLightbox() {
  if (!lightbox.classList.contains("is-open")) return;
  const id = state.lightboxId;
  const img = $("lb-img");
  const thumb = grid.querySelector(`[data-id="${id}"] .card-thumb img`);
  const film = isPlayerOpen();
  closePlayer();
  const finish = () => {
    lightbox.classList.remove("is-open");
    state.lightboxId = null;
    setTimeout(() => {
      if (state.lightboxId === null && lightboxUrl) {
        URL.revokeObjectURL(lightboxUrl);
        lightboxUrl = "";
        img.removeAttribute("src");
      }
    }, 320);
    grid.querySelector(`[data-id="${id}"] .card-thumb`)?.focus({ preventScroll: true });
  };
  // Shrink back into the card when it is on screen.
  const r = thumb?.getBoundingClientRect();
  const visible = r && r.bottom > 0 && r.top < innerHeight && r.width > 0;
  if (film || !visible || !document.startViewTransition || reducedMotion() || !lightbox.classList.contains("is-fit")) {
    finish();
    return;
  }
  img.style.viewTransitionName = "lb-hero";
  const change = () => {
    img.style.viewTransitionName = "";
    thumb.style.viewTransitionName = "lb-hero";
    finish();
  };
  carry(change, () => {
    thumb.style.viewTransitionName = "";
    img.style.viewTransitionName = "";
  });
}

function stepLightbox(delta) {
  const shown = lightboxRecords();
  const i = shown.findIndex((r) => r.id === state.lightboxId);
  const next = shown[i + delta];
  if (next) openLightbox(next);
}

// ─── Wiring ──────────────────────────────────────────────────────────

// ─── Tool views and section motion ───────────────────────────────────
// Settings and the Batch Converter are views of this window rather than
// separate tabs: the same sidebar, the same top bar, the same glass. Every
// switch between sections runs as a View Transition: the stage slides and
// fades in the direction of travel in the sidebar while the sidebar itself
// stays put and its pill glides.

let settingsModule = null;
let converterModule = null;
let unifiedEditorModule = null;


/**
 * Swap sections with motion that never blocks input: the new stage glides
 * and fades in from the direction of travel in the sidebar, the top bar's
 * contents cross-fade. (View Transitions hold clicks while they play, which
 * made quick hops down the sidebar drop clicks, so they are kept for the
 * preview morph only.)
 */
let stageAnim = null;
function transition(update, direction = "down") {
  const result = update();
  if (reducedMotion() || document.hidden) return Promise.resolve(result);
  const stage = [$("canvas"), $("settings-view"), $("convert-view")].find((el) => el && !el.hidden);
  const dy = direction === "up" ? -18 : 18;
  stageAnim?.cancel();
  stageAnim = stage?.animate(
    [
      { opacity: 0, transform: `translateY(${dy}px) scale(0.99, 0.95)` },
      { opacity: 1, transform: "none" },
    ],
    { duration: 620, easing: JELLY_BIG },
  );
  document.querySelector(".topbar")?.animate([{ opacity: 0.55 }, { opacity: 1 }], motion(3, "out"));
  return Promise.resolve(result);
}

function navIndex(filter) {
  return [...document.querySelectorAll(".nav-item")].findIndex((n) => n.dataset.filter === filter);
}

function showStage(filter) {
  for (const [key, cfg] of Object.entries(TOOL_VIEWS)) $(cfg.el).hidden = key !== filter;
  $("canvas").hidden = isToolView(filter);
  const tool = TOOL_VIEWS[filter];
  document.body.classList.toggle("is-tool", !!tool);
  document.body.classList.toggle("is-settings", filter === "settings");
  document.body.classList.toggle("is-convert", filter === "convert");
  if (tool) {
    $("topbar-title").textContent = tool.title;
    const sub = $("topbar-sub");
    if (tool.sub) sub.textContent = tool.sub;
    else sub.innerHTML = `<span id="version" class="ss-label is-small" data-hue="indigo">v${chrome.runtime.getManifest().version}</span>`;
  }
}

async function mountTool(filter, section = "") {
  if (filter === "settings") {
    settingsModule ||= await import("./options.js");
    await settingsModule.mountSettings();
    const view = $("settings-view");
    // Scroll only the settings pane. scrollIntoView would also scroll every
    // ancestor, nudging the whole window (sidebar included) out of place.
    const target = section && document.getElementById(section);
    const go = () => {
      let top = 0;
      for (let el = target; el && el !== view; el = el.offsetParent) top += el.offsetTop;
      view.scrollTo({ top: target ? Math.max(0, top - 8) : 0, behavior: target ? "smooth" : "auto" });
      return top;
    };
    const at = go();
    // What fills itself on the way (shortcuts, tags) moves the place.
    if (target) setTimeout(() => target.offsetTop && Math.abs(target.getBoundingClientRect().top - view.getBoundingClientRect().top - 8) > 40 && !view.matches(":hover:active") && go() !== at, 700);
  } else if (filter === "convert") {
    converterModule ||= await import("./convert.js");
    await converterModule.mountConverter();
    const ids = String(section || "").split(",").map(Number).filter(Boolean);
    if (ids.length) await converterModule.addCaptureIds(ids);
  }
}

async function openConverterWith(ids) {
  ids = ids.filter((id) => byId(id) && !isText(byId(id)));
  clearSelection();
  setFilter("convert");
  converterModule ||= await import("./convert.js");
  await converterModule.mountConverter();
  await converterModule.addCaptureIds(ids);
}

function closeAnnotateOverlay() {
  const overlay = $("annotate-view");
  if (!overlay || overlay.hidden) return;
  overlay.classList.remove("is-open");
  // The gallery comes back underneath first, then the studio's field fades
  // off it, so there is never a blank frame between the two.
  document.body.classList.remove("is-annotate");
  const hide = () => {
    if (!overlay.classList.contains("is-open")) overlay.hidden = true;
  };
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !overlay.animate) hide();
  else overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EASE.inOut }).finished.then(hide, hide);
  try {
    const cleanHash = state.filter === "all" ? location.pathname : `${location.pathname}#${state.filter}`;
    if (location.hash.startsWith("#annotate")) history.replaceState(null, "", cleanHash);
  } catch {}
  load();
}

async function openAnnotateWith(ids = []) {
  clearSelection();
  if (lightbox.classList.contains("is-open")) closeLightbox();
  const overlay = $("annotate-view");
  if (!overlay) return;
  overlay.getAnimations().forEach((anim) => anim.cancel());
  overlay.hidden = false;
  document.body.classList.add("is-annotate");
  requestAnimationFrame(() => overlay.classList.add("is-open"));
  try {
    history.replaceState(null, "", `${location.pathname}#annotate`);
  } catch {}
  // The editor ships once, as the bundle the content script also loads.
  unifiedEditorModule ||= await import("./unified-editor.js");
  const list = (Array.isArray(ids) ? ids : ids ? [ids] : []).map(Number).filter((n) => n > 0);
  const initialItems = [];
  const transientIds = [];
  if (list.length) {
    for (const id of list) {
      try {
        const record = await getCapture(id);
        if (!record?.blob || !isPicture(record)) continue;
        initialItems.push({ blob: record.blob, name: record.title || `Capture ${id}`, url: record.url || "", text: await getText(id), scale: record.scale, marks: record.marks });
        if (record.type === "annotate-draft") transientIds.push(record.id);
      } catch {}
    }
  }
  const applyElementTheme = (toolbar, crop) => {
    const pageTheme = document.documentElement.dataset.theme;
    const dark = pageTheme === "dark" ||
      (pageTheme !== "light" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
    for (const element of [toolbar, crop].filter(Boolean)) {
      element.classList.remove("qs-theme-glass", "qs-theme-glass-dark");
      element.classList.add("qs-theme-glass");
      if (dark) element.classList.add("qs-theme-glass-dark");
    }
    return !!dark;
  };
  await unifiedEditorModule.openUnifiedEditor({
    inlineHost: overlay,
    initialItems,
    mode: "open",
    getOutputSettings,
    getOutputSettingsSync,
    getLook: currentToolbarLook,
    applyElementTheme,
    getFilename: (type, ext, meta) => buildFilename(state.settings?.filenameTemplate, {
      title: meta?.title || "Annotated Capture",
      url: meta?.url || "",
      type,
      ext,
    }),
    downloadBlob: (blob, filename) => downloadBlobFile(blob, filename),
    copyToClipboard: writeImageBlobToClipboard,
    saveToGallery: async (blob, meta) => {
      try {
        const { text, ...rest } = meta;
        await addCapture({ blob, ...rest, text: text && state.settings?.keepText !== false ? packText(text) : "" });
        return true;
      } catch { return false; }
    },
    listGallery: async () => (await listCaptures()).filter((record) => !record.deletedAt && isPicture(record)),
    loadGalleryItem: async (id) => {
      const record = await getCapture(id);
      return record?.blob ? { blob: record.blob, title: record.title, url: record.url, text: await getText(id), scale: record.scale, marks: record.marks } : null;
    },
    onClose: closeAnnotateOverlay,
    onSaved: () => load(),
  });
  if (transientIds.length) await Promise.all(transientIds.map((id) => deleteCapture(id).catch(() => {})));
}

/** #settings, #settings/shortcuts, #convert, #convert/3,7, #annotate, #annotate/3,7, #trash … */
function routeFromHash() {
  const [view, section] = location.hash.replace(/^#/, "").split("/");
  if (view === "capture") {
    // #capture/<id>: opened from a web page's recent-captures tray.
    if (state.filter !== "all") setFilter("all", { fromHash: true });
    const r = byId(section);
    if (r && !r.deletedAt) openLightbox(r);
    try {
      history.replaceState(null, "", location.pathname);
    } catch {}
    return;
  }
  if (view === "annotate") {
    const ids = String(section || "").split(",").map(Number).filter((n) => n > 0);
    openAnnotateWith(ids);
    return;
  }
  if (isAnnotateOpen()) closeAnnotateOverlay();
  const known = [...document.querySelectorAll(".nav-item")].map((n) => n.dataset.filter);
  if (view && known.includes(view)) setFilter(view, { section, fromHash: true });
  if (view === "convert" && section) {
    try {
      history.replaceState(null, "", `${location.pathname}#${view}`);
    } catch {}
  }
}

function setFilter(filter, { section = "", fromHash = false } = {}) {
  const from = state.filter;
  const same = from === filter;
  if (!same) clearSelection();
  if (!fromHash) {
    try {
      history.replaceState(null, "", filter === "all" ? location.pathname : `#${filter}`);
    } catch {}
  }
  state.filter = filter;
  document.querySelectorAll(".nav-item").forEach((el) => {
    if (el.dataset.filter === filter) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
  });
  syncNavPill();
  // The sidebar can be longer than the window: keep the current view in it.
  document.querySelector('.sidebar-scroll .nav-item[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });

  const direction = navIndex(filter) >= navIndex(from) ? "down" : "up";
  const swap = () => {
    showStage(filter);
    if (isToolView(filter)) return mountTool(filter, section);
    $("canvas").scrollTop = 0;
    // The transition carries the motion; cards only stagger on first paint.
    render({ animate: same || !document.startViewTransition });
  };
  if (same && !isToolView(filter)) {
    swap();
    return;
  }
  transition(swap, direction);
}

function setView(view) {
  state.view = view === "list" ? "list" : "grid";
  document.querySelectorAll("#view-toggle button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.view === state.view));
  });
  syncViewPill();
  try {
    localStorage.setItem("ss-gallery-view", state.view);
  } catch {}
  render({ animate: true });
}

function setSize(size, { announce = false } = {}) {
  const next = SIZES.includes(size) ? size : "m";
  if (next === state.size && grid.dataset.size === next) return;
  // Keep the card under the middle of the view in place while the grid reflows.
  const canvas = $("canvas");
  const mid = canvas.getBoundingClientRect();
  const anchor = Number(document.elementFromPoint(mid.left + mid.width / 2, mid.top + mid.height / 2)?.closest?.(".card")?.dataset.id);

  state.size = next;
  grid.dataset.size = next;
  document.querySelectorAll("#size-toggle button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.size === next));
  });
  syncSizePill();
  try {
    localStorage.setItem("ss-gallery-size", next);
  } catch {}
  cards.place();
  if (anchor && canvas.scrollTop > 0) cards.reveal((entry) => entry.id === anchor);
  if (announce) toast({ s: "Small thumbnails", m: "Medium thumbnails", l: "Large thumbnails" }[next], { duration: 1100, icon: `size-${next}` });
}

function stepSize(delta) {
  const i = SIZES.indexOf(state.size);
  const next = SIZES[Math.max(0, Math.min(SIZES.length - 1, i + delta))];
  if (next !== state.size) setSize(next, { announce: true });
}

function selectedRecords() {
  return [...state.selected].map(byId).filter(Boolean);
}

function wireGrid() {
  grid.addEventListener("click", (e) => {
    const pick = e.target.closest(".group-pick");
    if (pick) {
      const ids = state.days.get(pick.dataset.bucket) || [];
      const allOn = ids.length && ids.every((id) => state.selected.has(id));
      setSelected(ids, !allOn);
      return;
    }
    const target = e.target.closest("[data-action]");
    const card = e.target.closest(".card");
    const r = byId(card?.dataset.id);
    if (!r) return;
    const action = target?.dataset.action;

    if (action === "select") {
      toggleSelect(r.id, { range: e.shiftKey });
      return;
    }
    if (action === "fav") {
      toggleFavorite([r.id], !r.favorite);
      return;
    }
    if (action === "preview" || (!action && e.target.closest(".card-thumb-wrap"))) {
      if (e.metaKey || e.ctrlKey || (e.shiftKey && state.anchorId !== null) || state.selected.size) {
        toggleSelect(r.id, { range: e.shiftKey });
      } else {
        openLightbox(r, { hero: card.querySelector(".card-thumb img") });
      }
      return;
    }
    if (action === "copy") copyRecord(r, card);
    else if (action === "download") downloadRecords([r]);
    else if (action === "annotate") annotateRecord(r);
    else if (action === "trash") moveToTrash([r.id]);
    else if (action === "restore") restoreFromTrash([r.id]);
    else if (action === "purge") purge([r.id]);
  });

  grid.addEventListener("dblclick", (e) => {
    const title = e.target.closest(".card-title");
    const card = e.target.closest(".card");
    const r = byId(card?.dataset.id);
    if (title && r) beginRename(card, r);
  });
}

function wireHeaderAndBulk() {
  $("canvas-actions").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-head]");
    if (!b) return;
    const id = collectionOf(state.filter);
    if (b.dataset.head === "rename-collection") collections.rename(id);
    if (b.dataset.head === "delete-collection") collections.remove(id);
    const trashIds = state.records.filter((r) => r.deletedAt).map((r) => r.id);
    if (b.dataset.head === "restore-all") restoreFromTrash(trashIds);
    if (b.dataset.head === "empty-trash") {
      const ok = await confirmDialog({
        title: "Empty Trash?",
        body: `${formatNumber(trashIds.length)} capture${trashIds.length === 1 ? "" : "s"} will be deleted forever. This cannot be undone.`,
        confirm: "Empty Trash",
      });
      if (ok) purge(trashIds, { confirmFirst: false });
    }
  });

  $("bulk-bar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bulk]");
    if (!b) return;
    const ids = [...state.selected];
    const kind = b.dataset.bulk;
    if (kind === "clear") clearSelection();
    else if (kind === "all") setSelected(visibleRecords().map((r) => r.id), true);
    else if (kind === "invert") invertSelection();
    else if (kind === "copy" && ids.length > 1) copyTexts(selectedRecords());
    else if (kind === "copy") {
      const r = byId(ids[0]);
      if (r) copyRecord(r, cardsFor([r.id])[0] || null);
    }
    else if (kind === "favorite") toggleFavorite(ids, b.dataset.mode !== "off");
    else if (kind === "download") downloadRecords(selectedRecords());
    else if (kind === "collect") collections.openMenu(b, ids);
    else if (kind === "compare") openCompare(...ids.map(byId), displayTitle);
    else if (kind === "annotate") openAnnotateWith(ids);
    else if (kind === "convert") openConverterWith(ids);
    else if (kind === "trash") moveToTrash(ids);
    else if (kind === "restore") restoreFromTrash(ids);
    else if (kind === "purge") purge(ids);
  });

  $("clear-all").addEventListener("click", async () => {
    const live = state.records.filter((r) => !r.deletedAt);
    const ids = live.filter((r) => !r.favorite).map((r) => r.id);
    const favs = live.length - ids.length;
    if (!ids.length) {
      toast("Only favorites are left. Unstar them to clear them.", { type: "info", icon: "star" });
      return;
    }
    const ok = await confirmDialog({
      title: "Move everything to Trash?",
      body: `${formatNumber(ids.length)} screenshot${ids.length === 1 ? "" : "s"} move to Trash, where you can restore them for ${state.settings?.trashDays || 30} days.${favs ? ` ${formatNumber(favs)} favorite${favs === 1 ? " stays" : "s stay"} where ${favs === 1 ? "it is" : "they are"}.` : ""}`,
      confirm: "Move to Trash",
    });
    if (ok) moveToTrash(ids);
  });
}

function wireLightbox() {
  $("lb-close").addEventListener("click", closeLightbox);
  $("lb-fit").addEventListener("click", () => (isPlayerOpen() ? fullScreen() : lightbox.classList.toggle("is-fit")));
  $("lb-img").addEventListener("click", () => lightbox.classList.toggle("is-fit"));
  $("lb-stage").addEventListener("click", (e) => {
    if (e.target === e.currentTarget || e.target.classList.contains("lightbox-picture")) closeLightbox();
  });
  $("lb-text").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (r) openText(r);
  });
  $("lb-prev").addEventListener("click", () => stepLightbox(-1));
  $("lb-next").addEventListener("click", () => stepLightbox(1));
  $("lb-copy").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (r) copyRecord(r, null);
  });
  $("lb-download").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (!r) return;
    downloadRecords([r]);
    confirmButton($("lb-download"), "Downloaded");
  });
  $("lb-pdf")?.addEventListener("click", () => downloadRecordAsPdf(currentLightboxRecord()));
  $("lb-convert")?.addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (!r) return;
    closeLightbox();
    openConverterWith([r.id]);
  });
  $("lb-annotate").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (r) annotateRecord(r);
  });
  $("lb-fav").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (r) toggleFavorite([r.id], !r.favorite);
  });
  $("lb-trash").addEventListener("click", () => {
    const r = currentLightboxRecord();
    if (!r) return;
    const shown = lightboxRecords();
    const next = shown[shown.findIndex((x) => x.id === r.id) + 1];
    moveToTrash([r.id]).then(() => {
      if (next) openLightbox(next);
    });
  });
}

function wireKeyboard() {
  document.addEventListener("keydown", (e) => {
    const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (document.querySelector(".modal-root.is-open")) return;
    if (isAnnotateOpen() || isCompareOpen()) return;
    if (isToolView()) return;

    if (lightbox.classList.contains("is-open")) {
      const r = currentLightboxRecord();
      if (playerKey(e)) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowRight") stepLightbox(1);
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c" && r && !getSelection()?.toString()) {
        e.preventDefault();
        copyRecord(r, null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && r && !r.deletedAt) {
        e.preventDefault();
        $("lb-trash").click();
      }
      return;
    }

    if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
      e.preventDefault();
      search.focus();
      search.select();
      return;
    }
    if (typing) {
      if (e.key === "Escape" && document.activeElement === search) {
        search.value = "";
        if ($("search-clear")) $("search-clear").hidden = true;
        setQuery("");
        search.blur();
      }
      return;
    }
    if (e.key === "Escape") {
      clearSelection();
    } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "-" || e.key === "_")) {
      e.preventDefault();
      stepSize(-1);
    } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "=" || e.key === "+")) {
      e.preventDefault();
      stepSize(1);
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c" && state.selected.size === 1 && !getSelection()?.toString()) {
      e.preventDefault();
      const r = byId([...state.selected][0]);
      if (r && !r.deletedAt) copyRecord(r, cardsFor([r.id])[0] || null);
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i" && state.selected.size) {
      e.preventDefault();
      invertSelection();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setSelected(
        visibleRecords().map((r) => r.id),
        true,
      );
    } else if ((e.key === "Delete" || e.key === "Backspace") && state.selected.size) {
      e.preventDefault();
      if (inTrashView()) purge([...state.selected]);
      else moveToTrash([...state.selected]);
    }
  });
}

async function init() {
  hydrateIcons();

  state.settings = await getSettings();

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  document.querySelector(".search-hint").innerHTML =
    keysToHtml(isMac ? "⌘+K" : "Ctrl+K");

  const navPills = ["nav", "nav-foot"].map((id) => mountPill($(id), '.nav-item[aria-current="true"]'));
  syncNavPill = () => navPills.forEach((sync) => sync());
  syncViewPill = mountPill($("view-toggle"), '[aria-checked="true"]');
  syncSizePill = mountPill($("size-toggle"), '[aria-checked="true"]');
  try {
    state.size = SIZES.includes(localStorage.getItem("ss-gallery-size")) ? localStorage.getItem("ss-gallery-size") : "m";
  } catch {}
  grid.dataset.size = state.size;
  document.querySelectorAll("#size-toggle button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.size === state.size));
  });
  syncSizePill();
  $("size-toggle").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-size]");
    if (b) setSize(b.dataset.size);
  });
  // Ctrl/⌘ + wheel over the captures resizes the thumbnails instead of the page.
  let wheelAt = 0;
  $("canvas").addEventListener(
    "wheel",
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || isToolView()) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelAt < 220 || Math.abs(e.deltaY) < 4) return;
      wheelAt = now;
      stepSize(e.deltaY < 0 ? 1 : -1);
    },
    { passive: false },
  );

  try {
    state.view = localStorage.getItem("ss-gallery-view") === "list" ? "list" : "grid";
  } catch {}
  document.querySelectorAll("#view-toggle button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.view === state.view));
  });
  syncViewPill();

  // The clipboard lies on this page as on any other (clipPage.js).
  window.__swiftClipsInto = {
    can: ["annotate", "text"],
    async into(clip, how) {
      if (how !== "text") return send({ type: "clips-into", id: clip.id, into: how });
      const { text } = await send({ type: "clips-text", id: clip.id });
      openText({ title: clip.name || "From the clipboard", url: clip.host ? `https://${clip.host}` : "", createdAt: clip.at }, { left: text });
    },
  };
  $("open-clips").addEventListener("click", () => window.__swiftClips?.show({ open: true }));

  for (const nav of [$("nav"), $("nav-foot")]) {
    nav.addEventListener("click", (e) => {
      const view = e.target.closest(".nav-item")?.dataset.filter;
      if (view === "annotate") openAnnotateWith([]);
      else if (view) setFilter(view);
    });
  }
  $("view-toggle").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (b && b.dataset.view !== state.view) setView(b.dataset.view);
  });

  const searchClear = $("search-clear");
  const syncSearchClear = () => {
    if (searchClear) searchClear.hidden = !search.value.length;
  };
  let searchTimer = 0;
  search.addEventListener("input", () => {
    syncSearchClear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setQuery(search.value), 90);
  });
  searchClear?.addEventListener("click", () => {
    search.value = "";
    setQuery("");
    syncSearchClear();
    search.focus();
  });
  syncSearchClear();

  const files = $("add-files");
  files.addEventListener("change", () => {
    if (files.files.length) importFiles([...files.files]);
    files.value = "";
  });
  captureMenu = mountCaptureMenu($("open-capture"), { add: () => files.click() });
  $("open-settings").addEventListener("click", () => setFilter("settings"));
  window.addEventListener("hashchange", routeFromHash);

  $("empty-cta").addEventListener("click", (e) => {
    const mode = e.currentTarget.dataset.mode;
    if (mode === "clear-search") {
      search.value = "";
      setQuery("");
      syncSearchClear();
      search.focus();
    } else if (mode === "show-all") {
      setFilter("all");
    } else if (mode === "reload") {
      location.reload();
    } else {
      captureMenu.open($("empty-cta"));
    }
  });

  wireGrid();
  wireHeaderAndBulk();
  wireLightbox();
  wireKeyboard();
  wireDragAndDrop();
  wireMarquee();
  wireImport();
  wireIssues();
  wireDevInfo();

  // Stay live: captures from other tabs, retention runs, other gallery tabs.
  let reloadTimer = 0;
  onGalleryChange((change) => {
    if (change?.kind === "add") playLogo();
    // Opening Annotate is an editor launch, not a gallery refresh. In
    // particular, the temporary image handoff must not trigger a full scan of
    // the user's capture library while the canvas is starting.
    if (location.hash.startsWith("#annotate")) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(load, 150);
  });
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    state.settings = await getSettings();
    if (changes.trashDays) render();
  });
  // Relative times and the Recent/Earlier split drift with the clock.
  setInterval(() => {
    if (!document.hidden && !lightbox.classList.contains("is-open") && !dragIds) render();
  }, 5 * 60 * 1000);

  // Apply retention before the first paint so expired captures never flash.
  const launchingAnnotate = location.hash.startsWith("#annotate");
  if (!launchingAnnotate) {
    try {
      await applyRetention(state.settings);
    } catch {}
    try {
      [state.records, state.collections] = await Promise.all([listCaptures(), listCollections()]);
    } catch (err) {
      console.error("SwiftSelect: the Gallery could not be read", err);
      state.unread = true; // never to be shown as an empty one
    }
  }
  render({ animate: !launchingAnnotate });
  routeFromHash();
  // A recording that was cut short joins the list when it is finished.
  send({ type: "recover-recording" });
  setTimeout(sayNote, 2500);
}

// ─── Notices ─────────────────────────────────────────────────────────
// Capture problems from web pages (a failed capture, a full-page capture cut
// short by a closed tab) wait here behind a small icon, each dismissible.

async function renderIssues({ fresh = false } = {}) {
  const list = await listIssues();
  const wrap = $("issues");
  wrap.hidden = list.length === 0;
  if (!list.length) {
    closeIssues();
    return;
  }
  $("issues-count").textContent = formatNumber(list.length);
  wrap.dataset.kind = ["error", "warn", "info"].find((kind) => list.some((i) => i.kind === kind));
  if (fresh) {
    wrap.classList.remove("is-new");
    void wrap.offsetWidth;
    wrap.classList.add("is-new");
  }
  const ul = $("issues-list");
  ul.replaceChildren(
    ...list.map((i) => {
      const li = document.createElement("li");
      li.className = `issue is-${i.kind}`;
      li.dataset.id = i.id;
      const [sign, hue] = { error: ["bug", "red"], warn: ["warn", "amber"], info: ["info", "blue"] }[i.kind] || ["info", "blue"];
      li.innerHTML = `${bead(sign, "", hue)}
        <div class="issue-text"><b></b><p></p><small></small>${i.kind === "error" ? `<div class="issue-report"><span>Already written, you only send it. A few seconds, and it can be fixed for good.</span><button type="button" data-report="github">${icon("github")}GitHub</button><button type="button" data-report="mail">${icon("mail")}Email</button></div>` : ""}</div>
        <button type="button" class="issue-dismiss" aria-label="Dismiss" data-tip="Dismiss">${icon("close")}</button>`;
      li.querySelector("b").textContent = i.count > 1 ? `${i.title} (×${i.count})` : i.title;
      li.querySelector("p").textContent = i.detail || "";
      li.querySelector("small").textContent = [formatRelative(i.at), siteOfIssue(i)].filter(Boolean).join(" · ");
      return li;
    }),
  );
  if (!document.hidden && !document.querySelector("dialog[open]")) showError(list).catch((err) => console.debug("SwiftSelect: nothing said", err));
}

// Drops under its topbar key with a tail pointing at it (src/shared.js
// placePopover: the one placement every dropdown uses).
function positionTopbarPopover(btn, pop) {
  if (!btn || !pop) return;
  placePopover(pop, btn.getBoundingClientRect(), { align: "end", gap: 12, margin: 14 });
}

function closeIssues() {
  const pop = $("issues-pop");
  if (!pop) return;
  pop.classList.remove("is-open");
  pop.setAttribute("aria-hidden", "true");
  $("issues-btn")?.setAttribute("aria-expanded", "false");
}

function wireIssues() {
  const btn = $("issues-btn");
  const pop = $("issues-pop");
  if (!btn || !pop) return;
  // Portal outside .topbar.glass so backdrop-filter blurs the live page beneath
  if (pop.parentElement !== document.body) {
    pop.classList.add("is-portaled");
    document.body.appendChild(pop);
  }
  const syncPos = () => {
    if (pop.classList.contains("is-open")) positionTopbarPopover(btn, pop);
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = !pop.classList.contains("is-open");
    if (next) positionTopbarPopover(btn, pop);
    pop.classList.toggle("is-open", next);
    pop.setAttribute("aria-hidden", String(!next));
    btn.setAttribute("aria-expanded", String(next));
    $("issues")?.classList.remove("is-new");
  });
  $("issues-list").addEventListener("click", async (e) => {
    const way = e.target.closest("[data-report]")?.dataset.report;
    if (way) {
      const issue = (await listIssues()).find((i) => i.id === e.target.closest(".issue").dataset.id);
      if (issue) chrome.tabs.create({ url: reportLinks(issue, factsLine())[way] });
      return;
    }
    const b = e.target.closest(".issue-dismiss");
    if (!b) return;
    const li = b.closest(".issue");
    li.classList.add("is-leaving");
    await new Promise((r) => setTimeout(r, 180));
    await dismissIssue(li.dataset.id);
  });
  $("issues-clear").addEventListener("click", () => clearIssues());
  document.addEventListener("click", (e) => {
    if (pop.classList.contains("is-open") && !pop.contains(e.target) && !e.target.closest("#issues")) closeIssues();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop.classList.contains("is-open")) {
      e.stopPropagation();
      closeIssues();
    }
  }, true);
  window.addEventListener("resize", syncPos, { passive: true });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[ISSUES_KEY]) {
      const before = changes[ISSUES_KEY].oldValue?.length || 0;
      const after = changes[ISSUES_KEY].newValue?.length || 0;
      renderIssues({ fresh: after > before });
    }
  });
  renderIssues();
}

const HELP = {
  tour: () => chrome.tabs.create({ url: "welcome.html" }),
  feedback: () => openFeedback({ dark: document.documentElement.dataset.theme === "dark", look: currentToolbarLook() }),
  guide: () => chrome.tabs.create({ url: LINKS.guide }),
  review: () => chrome.tabs.create({ url: LINKS.reviews }),
  shortcuts: () => (location.hash = "#settings/shortcuts"),
  privacy: () => chrome.tabs.create({ url: LINKS.privacy }),
};

/** Something to say by itself, once: only in a Gallery that is just being looked at. */
function sayNote() {
  const busy = state.lightboxId || state.selected.size || isToolView() || state.filter === "settings" || document.hidden || document.querySelector("dialog[open], .modal-root");
  if (!busy) showNote(state.records.filter((r) => !r.deletedAt), HELP).catch((err) => console.debug("SwiftSelect: nothing said", err));
}

function wireDevInfo() {
  const wrap = $("cv-info-wrap");
  const btn = $("cv-info-btn");
  const pop = $("cv-info-pop");
  if (!wrap || !btn || !pop) return;
  $("about-facts").innerHTML = factsHtml({ beside: true });
  // Portal outside .topbar.glass so backdrop-filter genuinely refracts & blurs content beneath
  if (pop.parentElement !== document.body) {
    pop.classList.add("is-portaled");
    document.body.appendChild(pop);
  }
  const syncPos = () => {
    if (pop.classList.contains("is-open")) positionTopbarPopover(btn, pop);
  };
  const setOpen = (open) => {
    if (open) positionTopbarPopover(btn, pop);
    pop.classList.toggle("is-open", open);
    pop.setAttribute("aria-hidden", String(!open));
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!pop.classList.contains("is-open"));
  });
  pop.addEventListener("click", (e) => {
    const help = e.target.closest("[data-help]")?.dataset.help;
    if (!help) return;
    setOpen(false);
    HELP[help]();
  });
  $("open-feedback").addEventListener("click", HELP.feedback);
  $("open-tour").addEventListener("click", HELP.tour);
  document.addEventListener("click", (e) => {
    if (pop.classList.contains("is-open") && !pop.contains(e.target) && !wrap.contains(e.target)) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop.classList.contains("is-open")) {
      e.stopPropagation();
      setOpen(false);
      btn.focus();
    }
  }, true);
  window.addEventListener("resize", syncPos, { passive: true });
}

// ─── Import: drop image files or paste an image ──────────────────────

const IMPORT_TYPES = /^image\/(png|jpe?g|webp|gif|bmp|avif)$/;

async function importFiles(files) {
  const backup = [...files].find((f) => /\.zip$/i.test(f.name));
  if (backup) {
    const { runRestore } = await import("./src/gallery/backupKeys.js");
    await runRestore(backup);
    return;
  }
  const images = [...files].filter((f) => IMPORT_TYPES.test(f.type));
  const texts = [...files].filter((f) => f.type === "text/plain" && f.size < 4e6);
  if (!images.length && !texts.length) {
    if (files.length) toast("Only images, plain texts and SwiftSelect backups can be added", { error: true });
    return;
  }
  let added = 0;
  for (const file of texts) {
    try {
      await addText({ text: await file.text(), title: file.name.replace(/\.[a-z0-9]+$/i, "") });
      added++;
    } catch {}
  }
  for (const file of images) {
    try {
      const name = (file.name || "").replace(/\.[a-z0-9]+$/i, "");
      await addCapture({
        blob: file,
        title: name || "Pasted image",
        type: "imported",
        createdAt: Date.now(),
      });
      added++;
    } catch {}
  }
  if (added) {
    if (state.filter === "trash") setFilter("all");
    toast(added === 1 ? `${images.length ? "Image" : "Text"} added to the gallery` : `${formatNumber(added)} files added`, { icon: "gallery" });
  } else {
    toast("Could not add it to the gallery", { error: true });
  }
}

function wireImport() {
  // The Batch Converter takes its own drops and pastes while it is showing.
  const isFileDrag = (e) => !dragIds && !isToolView() && !isAnnotateOpen() && [...(e.dataTransfer?.types || [])].includes("Files");
  let depth = 0;
  // Dropped on the Studio, the drop never gets here: so it also ends with the
  // drag itself, wherever that was, and when nothing is dragged any more.
  let quiet = 0;
  const end = () => {
    depth = 0;
    clearTimeout(quiet);
    document.body.classList.remove("is-importing");
  };

  document.addEventListener("dragenter", (e) => {
    if (!isFileDrag(e)) return;
    depth++;
    document.body.classList.add("is-importing");
  });
  document.addEventListener("dragleave", (e) => {
    if (!isFileDrag(e)) return;
    if (--depth <= 0) end();
  });
  document.addEventListener("dragover", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    clearTimeout(quiet);
    quiet = setTimeout(end, 700);
  });
  document.addEventListener("drop", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    end();
    importFiles(e.dataTransfer.files);
  });
  for (const over of ["drop", "dragend"]) window.addEventListener(over, end, true);
  window.addEventListener("blur", end);

  document.addEventListener("paste", (e) => {
    if (isToolView() || e.target.closest?.("input, textarea, [contenteditable]")) return;
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    importFiles(files);
  });
}

init();
