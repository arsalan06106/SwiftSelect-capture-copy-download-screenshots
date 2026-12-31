/**
 * The capture toolbar's panel: the Gallery and Settings without leaving the
 * page.
 *
 * The Gallery and Settings tiles (or the chevron) grow the toolbar itself:
 * its pill reshapes into a panel that unfolds under the buttons, or above
 * them when the toolbar sits low on the page. While it is open the two
 * tiles fuse into the panel's tabs. (Convert opens the full Batch Converter,
 * where images are dropped and handled in bulk.)
 *
 *   Capture   the ways to capture that have no key on the bar
 *             (src/panelCapture.js).
 *   Gallery   the newest captures: drag one into the page (a file drop, as
 *             if from the desktop), click to copy, download, convert or
 *             annotate.
 *   Media     the images, videos and GIFs of this page, as in the side panel
 *             (src/panelMedia.js).
 *   Settings  what works on the pages, and how it all looks
 *             (src/panelSettings.js).
 *
 * Beside the tabs are the side panel and the pin, which
 * keeps the toolbar for one capture after another (stay.js). The
 * panel closes on Esc, the chevron, a press outside the toolbar, or when a
 * capture starts. Gallery images come from the service worker (see
 * src/peekData.js): small previews up front, full files fetched in the
 * background, nearest first.
 */
import { dragFile, dragDone } from "./dragOut.js";
import { pictureGhost } from "./dragGhost.js";
import { keyDone } from "./doneKey.js";
import { writeImageBlobToClipboard } from "./capture/utils.js";
import { downloadBlob } from "./capture/download.js";
import { openAnnotationEditor, readKept } from "./capture/annotate.js";
import { mountCaptureTab } from "./panelCapture.js";
import { mediaKind, mountMediaTab, showMedia } from "./panelMedia.js";
import { mountSettingsTab } from "./panelSettings.js";
import { pinPicture } from "./pin.js";
import { noteLies, pinToolbar, staying, unpinToolbar } from "./stay.js";
import { attachTooltip } from "./tooltip.js";
import { stepBack } from "./arrange.js";
import { bead, icon, tabSign, hueOf, kindMark } from "./icons/index.js";
import { reducedMotion, glide, resize, slideIn, surface, swell } from "./jelly.js";
import { flip } from "./motion.js";
import { onBar } from "./toolbar.js";
import { clock, isRecording } from "./record/video.js";
import { fileLabels } from "./labels.js";
import { watchSize } from "./watchSize.js";
import { TYPE_LABEL, sendMessage as send, toPng } from "./shared.js";

const LIMIT = 14;
const PREFETCH_BUDGET = 160 * 1024 * 1024;
const PREFETCH_MAX_ITEM = 48 * 1024 * 1024;

/** Kinds of picture whose sign goes by another name. */

const s = {
  guide: null, // the toolbar element that grows
  host: null, // the toolbar's shadow host
  tray: null, // the drawer inside the toolbar
  strip: null,
  saved: null, // the toolbar's inline position before it grew
  open: false,
  closing: false,
  detached: false,
  kept: false, // the person left it open: beside a pinned toolbar the media come back (openKept)
  dragging: false,
  up: false,
  items: [],
  files: new Map(), // id → { file, url }
  pending: new Map(), // id → Promise
  closeTimer: 0,
  tab: "capture",
  lastTab: "capture",
  panes: null,
  anchor: null,
  generation: 0,
  onKey: null,
  onOutside: null,
};

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The full image as a File, fetched once and kept while the tray is open. */
function ensureFile(item) {
  const have = s.files.get(item.id);
  if (have) return Promise.resolve(have);
  if (s.pending.has(item.id)) return s.pending.get(item.id);
  const gen = s.generation;
  const job = (async () => {
    const first = await send({ type: "gallery-peek-chunk", id: item.id, index: 0 });
    if (!first?.success) throw new Error(first?.error || "Could not read the capture");
    const parts = [base64ToBytes(first.data)];
    for (let i = 1; i < first.total; i++) {
      const next = await send({ type: "gallery-peek-chunk", id: item.id, index: i });
      if (!next?.success) throw new Error(next?.error || "Could not read the capture");
      parts.push(base64ToBytes(next.data));
    }
    const file = new File(parts, item.name || `screenshot-${item.id}.png`, { type: first.mime || item.mime || "image/png" });
    const entry = { file, url: URL.createObjectURL(file) };
    if (gen !== s.generation) {
      // The tray closed while this was loading.
      setTimeout(() => URL.revokeObjectURL(entry.url), 1000);
      return entry;
    }
    s.files.set(item.id, entry);
    cardFor(item.id)?.classList.remove("is-loading");
    return entry;
  })();
  s.pending.set(item.id, job);
  job.catch(() => {}).finally(() => s.pending.delete(item.id));
  return job;
}

async function prefetch(gen) {
  let budget = PREFETCH_BUDGET;
  for (const item of s.items) {
    if (gen !== s.generation) return;
    if (isRecording(item) || item.size > PREFETCH_MAX_ITEM || item.size > budget) continue;
    budget -= item.size;
    try {
      await ensureFile(item);
    } catch {}
  }
}

// ─── Formatting ──────────────────────────────────────────────────────

function ago(ts) {
  const d = Date.now() - ts;
  const min = Math.round(d / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

function titleOf(item) {
  if (item.title) return item.title;
  try {
    return new URL(item.url).hostname;
  } catch {
    return `${TYPE_LABEL[item.type] || "Capture"} screenshot`;
  }
}

// ─── Tray ────────────────────────────────────────────────────────────

export function isPeekOpen() {
  return s.open && !s.closing;
}

function ui() {
  return window.SwiftSelect?.ui;
}

function cardFor(id) {
  return s.strip?.querySelector(`.qs-peek-card[data-id="${id}"]`) || null;
}

function el(tag, cls, html) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html) node.innerHTML = html;
  return node;
}

function iconBtn(act, label, name, says = "") {
  const b = el("button", "qs-peek-act ss-tray-key", bead(name));
  b.type = "button";
  b.dataset.act = act;
  b.setAttribute("aria-label", label);
  attachTooltip(b, label, says, "", 700);
  return b;
}

/** Leave the page for one of the extension's own pages. */
export function leaveFor(type, more = {}) {
  send({ type, ...more }); // first: the side panel needs the press still warm
  if (staying()) return window.SwiftSelect.events.rest(); // pinned, it stays as it is
  closePeek({ immediate: true });
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
}

/** The tabs: their names and signs. */
const TABS = {
  capture: ["Capture", "camera", "More ways to capture, and what happens after one."],
  gallery: ["Gallery", "gallery", "Your newest captures: drag one into the page, copy it, mark it up."],
  media: ["Media", "addImage", "The images, videos and GIFs of this page, to save."],
  settings: ["Settings", "settings", "What SwiftSelect does on pages by itself, and its theme."],
};
/** The side panel; from the media it goes on with the same ones there. */
const toSide = () => leaveFor("open-side-panel", s.tab === "media" ? { view: `media:${mediaKind()}` } : {});

/**
 * Open the panel on a tab (or switch tabs when it is already open).
 * With no tab, it opens on Capture, or on the media if those were open last:
 * they are gone through again and again, the other tabs are looked into once.
 */
export async function openPeek(anchor = s.anchor, tab = null) {
  const want = TABS[tab] ? tab : s.lastTab === "media" ? "media" : "capture";
  if (s.open && !s.closing) {
    showTab(want);
    return;
  }
  const U = ui();
  if (document.getElementById("swiftselect-annotate-root")) return;
  const guide = anchor?.closest?.(".qs-guide");
  if (!guide) return;

  clearTimeout(s.closeTimer);
  teardown(true);
  s.generation++;
  const gen = s.generation;
  s.open = s.kept = true;
  noteLies({ panel: true });
  s.closing = false;
  s.detached = false;
  s.anchor = anchor;
  s.guide = guide;
  s.host = guide.getRootNode()?.host || null;

  U?.hideCustomTooltip?.();
  // Tooltips of the tiles that fused into tabs must not linger.
  U?.setTooltipGuard?.((btn) => !(s.open && btn.closest?.(".qs-fuse, .qs-expand-btn")));

  // Grow downward, or upward when the toolbar sits in the lower part of the
  // page (pin its bottom edge so the buttons stay where the pointer is).
  const r = guide.getBoundingClientRect();
  const drawerH = 560; // the tallest tab, with a little air
  s.up = r.bottom + drawerH > window.innerHeight - 12 && r.top > drawerH;
  // Whatever does not fit in a low window is scrolled to, never cut off.
  const room = () => {
    const now = guide.querySelector(".qs-guide-buttons").getBoundingClientRect();
    guide.style.setProperty("--pn-room", `${Math.round((s.up ? now.top : window.innerHeight - now.bottom) - 96)}px`);
  };
  room();
  s.onRoom = () => (room(), fitTabs(), placeTabPill({ still: true })); // the window, or how far the page is zoomed
  window.addEventListener("resize", s.onRoom);
  s.saved = {
    top: guide.style.getPropertyValue("top"),
    topP: guide.style.getPropertyPriority("top"),
    bottom: guide.style.getPropertyValue("bottom"),
    bottomP: guide.style.getPropertyPriority("bottom"),
    radius: guide.style.getPropertyValue("border-radius"),
  };
  if (s.up) {
    guide.style.setProperty("top", "auto", "important");
    guide.style.setProperty("bottom", `${Math.round(window.innerHeight - r.bottom)}px`, "important");
  }
  // Start the corner morph from the pill's real radius, not 999px, so the
  // shape eases instead of snapping.
  guide.style.setProperty("border-radius", `${Math.round(r.height / 2)}px`, "important");
  void guide.offsetWidth;

  const tray = el("div", "qs-peek-drawer");
  tray.setAttribute("role", "region");
  tray.setAttribute("aria-label", "Toolbar panel");
  s.tray = tray;
  const inner = el("div", "qs-peek-inner");

  // Head: the tabs, the side panel and the pin.
  const head = el("div", "qs-peek-head");
  const tabs = el("div", "qs-panel-tabs");
  tabs.setAttribute("role", "tablist");
  for (const [key, [name, sign, says]] of Object.entries(TABS)) {
    const b = el("button", "qs-panel-tab");
    b.type = "button";
    b.dataset.tab = key;
    b.setAttribute("role", "tab");
    b.innerHTML = `${tabSign(sign)}<span>${name}</span>`;
    b.setAttribute("aria-label", name);
    attachTooltip(b, name, says, "", () => (b.lastElementChild.offsetWidth ? { own: 1600 } : 700));
    b.addEventListener("click", () => showTab(key));
    tabs.appendChild(b);
  }
  // It has its place here on every tab, as the pin has.
  // Moved to the bar it is only there, and Settings has this place (placeHead).
  const beside = el("button", "qs-peek-open qs-peek-side", `${bead("sidePanel")}<span>Sidebar</span>`);
  beside.type = "button";
  beside.dataset.hue = hueOf("sidePanel");
  beside.dataset.key = "side";
  beside.setAttribute("aria-label", "Open the side panel");
  attachTooltip(beside, "Side Panel", () => (s.tab === "media" ? "The same images and videos, beside the page." : "SwiftSelect beside the page: Gallery, clipboard, media and settings."), "", 700);
  beside.addEventListener("click", toSide);
  const stay = el("button", "qs-peek-open qs-peek-stay ss-pin", bead("pin"));
  stay.type = "button";
  stay.dataset.hue = hueOf("pin");
  stay.setAttribute("aria-label", "Pin the toolbar");
  stay.setAttribute("aria-pressed", String(staying()));
  attachTooltip(stay, "Pin the toolbar", "It stays while you are on this website, also when you reload or open its next page. Go to another site, and it is gone.", "", 700);
  stay.addEventListener("click", () => {
    if (staying()) return unpinToolbar();
    s.detached = false; // it is pinned now: the panel shuts by itself, the bar stays
    s.guide.classList.remove("qs-grow-detached");
    // Set up in Capture or Settings, it is wanted small on the page. The Gallery stays
    // until the page is pressed, the media until they are shut.
    const folds = s.tab === "capture" || s.tab === "settings";
    pinToolbar();
    if (folds) closePeek({ byHand: true });
  });
  head.append(tabs, beside, stay);
  s.head = head;
  placeHead({ still: true });

  // Panes: built once per opening, kept while switching tabs.
  const body = el("div", "qs-panel-body");
  const gallery = el("div", "qs-pane qs-pane-gallery");
  gallery.dataset.tab = "gallery";
  const strip = el("div", "qs-peek-strip");
  strip.setAttribute("role", "list");
  s.strip = strip;
  for (let i = 0; i < 4; i++) {
    const sk = el("div", "qs-peek-skeleton");
    sk.style.setProperty("--i", String(i));
    strip.appendChild(sk);
  }
  gallery.appendChild(strip);
  const settings = el("div", "qs-pane qs-pane-settings");
  settings.dataset.tab = "settings";
  const capture = el("div", "qs-pane qs-pane-settings");
  capture.dataset.tab = "capture";
  const media = el("div", "qs-pane qs-pane-media");
  media.dataset.tab = "media";
  body.append(capture, gallery, media, settings);
  s.panes = { capture, gallery, media, settings, body, tabs, head, mounted: new Set() };

  inner.append(head, body);
  tray.appendChild(inner);
  guide.appendChild(tray);
  guide.classList.add("qs-grow");
  guide.classList.toggle("qs-grow-up", s.up);
  guide.querySelector(".qs-expand-btn")?.setAttribute("aria-expanded", "true");
  wireTray(tray, strip);
  showTab(want, { instant: true });
  // The bar narrows while the tiles fuse; keep the tab highlight on its tab.
  watchSize(() => {
    fitTabs();
    placeTabPill({ still: true });
  }, head);

  // Unfold on the next frame so the folded state is painted first.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (s.tray !== tray) return;
      guide.classList.add("qs-grow-in");
      const glass = guide.querySelector(".qs-glass-surface");
      swell(glass, { y: inner.offsetHeight }, { origin: s.up ? "50% 100%" : "50% 0", duration: 860, size: [guide.offsetWidth, guide.offsetHeight + inner.offsetHeight] });
      surface([head, ...(body.querySelector(".qs-pane:not([hidden])")?.children.length > 1 ? body.querySelector(".qs-pane:not([hidden])").children : [body])], { from: s.up ? 14 : -14 });
    }),
  );

  const resp = await send({ type: "gallery-peek", limit: LIMIT });
  if (gen !== s.generation) return;
  renderItems(resp);
  if (resp?.success && resp.items?.length) prefetch(gen);
}

/** On a page of the same site that has just come: as it was on the one before. */
export function putPanel({ panel, tab }) {
  s.kept = !!panel;
  if (TABS[tab]) s.lastTab = tab;
}

/**
 * Beside a pinned toolbar the media come back as they were left open. Any
 * other tab does not: the next page, and what follows a capture, start with
 * the bar alone.
 */
export function openKept() {
  if (staying() && s.kept && s.lastTab === "media" && !isPeekOpen()) openPeek(ui().guideEl?.querySelector(".qs-expand-btn"), "media");
}

/** The media of this page in the panel, of one kind ("image", "video", "gif"). Asked for again, it shuts. */
export function openMedia(kind, anchor = s.anchor) {
  if (isPeekOpen() && s.tab === "media" && mediaKind() === kind) return closePeek({ finish: s.detached, byHand: true });
  showMedia(kind);
  openPeek(anchor, "media");
}

/** Switch tabs; the panel eases to the new pane's height. */
function showTab(tab, { instant = false } = {}) {
  const p = s.panes;
  if (!p || !TABS[tab]) return;
  const before = p.body.offsetHeight;
  s.tab = tab;
  s.lastTab = tab;
  noteLies({ tab });
  for (const key of Object.keys(TABS)) {
    const on = key === tab;
    p[key].hidden = !on;
    const b = p.head.querySelector(`[data-tab="${key}"]`);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  fitTabs();
  placeTabPill();

  if (!p.mounted.has(tab)) {
    p.mounted.add(tab);
    if (tab === "capture") {
      mountCaptureTab(p.capture);
      ui().showMode(window.SwiftSelect.events.purpose);
    }
    if (tab === "media") mountMediaTab(p.media, { close: () => closePeek({ finish: s.detached, byHand: true }), away: detach, side: toSide });
    if (tab === "settings") mountSettingsTab(p.settings);
  }

  if (instant || reducedMotion()) return;
  // The glass takes the new pane's height, the pane
  // glides in from the side of the tab it came from.
  const after = p.body.offsetHeight;
  if (before && after && before !== after) {
    const size = [s.guide.offsetWidth, s.guide.offsetHeight]; // it is laid out at its new height already
    resize(p.body, { height: before }, { height: after });
    swell(s.guide.querySelector(".qs-glass-surface"), { y: after - before }, { origin: s.up ? "50% 100%" : "50% 0", size });
  }
  const order = Object.keys(TABS);
  const dir = order.indexOf(tab) > order.indexOf(s.prevTab ?? tab) ? 1 : -1;
  s.prevTab = tab;
  slideIn([p[tab]], dir * 18, 0, { fade: true });
}

/**
 * The panel is as wide as the keys on the bar make it: the tabs say all their
 * names, or the open one's, or none. Only beside all of them does the side
 * panel say its own, on the tab whose view goes on there.
 */
function fitTabs() {
  const { tabs, head } = s.panes || {};
  if (!tabs?.offsetWidth) return;
  const over = () => {
    const all = [...tabs.children].filter((b) => b.matches(".qs-panel-tab"));
    const { paddingRight } = getComputedStyle(tabs);
    const last = all.at(-1);
    return last.offsetLeft + last.offsetWidth > tabs.clientWidth - parseFloat(paddingRight) + 1 || all.some((b) => b.scrollWidth > b.clientWidth + 1);
  };
  head.classList.remove("is-few", "is-none");
  head.classList.toggle("is-named", s.tab === "media");
  if (over()) head.classList.remove("is-named");
  if (over()) head.classList.add("is-few");
  if (over()) head.classList.add("is-none");
}

/** The side panel's key stands in the head or on the bar, never on both; off the head, Settings takes its place there. */
export function placeHead({ still = false } = {}) {
  const head = s.head;
  if (!head) return;
  const [side, tabs] = [head.querySelector(".qs-peek-side"), head.querySelector(".qs-panel-tabs")];
  const set = head.querySelector('[data-tab="settings"]');
  const away = onBar().includes("side");
  if (side.hidden === away && !!set.parentNode.matches(".qs-peek-head") === away) return;
  const lay = () => {
    side.hidden = away;
    set.classList.toggle("qs-peek-open", away);
    set.classList.toggle("qs-peek-set", away);
    set.firstElementChild.outerHTML = away ? bead("settings") : tabSign("settings");
    away ? side.before(set) : tabs.append(set);
  };
  still ? lay() : flip([...tabs.querySelectorAll(".qs-panel-tab"), set], lay);
  if (still) return;
  fitTabs();
  placeTabPill();
}

function placeTabPill(how) {
  const p = s.panes;
  if (p) glide(p.tabs, p.tabs.querySelector(`[data-tab="${s.tab}"]`), how);
}

function renderItems(resp) {
  const strip = s.strip;
  if (!strip) return;
  strip.replaceChildren();
  s.items = resp?.success ? resp.items || [] : [];

  if (!resp?.success || !s.items.length) {
    s.panes.gallery.classList.add("is-empty");
    const empty = el("div", "qs-peek-empty");
    const art = el("span", "qs-peek-empty-art", bead("gallery"));
    const text = el("div", "qs-peek-empty-text");
    const t = el("b");
    const p = el("span");
    if (!resp?.success) {
      t.textContent = "The gallery could not be read";
      p.textContent = "Try again in a moment, or open the Gallery.";
    } else if (resp.enabled === false) {
      t.textContent = "Your gallery is empty, and saving is off";
      p.textContent = "Turn on “Gallery” after capture in the Capture tab and every capture will wait here.";
    } else {
      t.textContent = "No captures yet";
      p.textContent = "Take one with the buttons above. It will wait here, ready to drag into any page.";
    }
    text.append(t, p);
    empty.append(art, text);
    if (resp?.success && resp.enabled === false) {
      const go = el("button", "qs-peek-cta", "Turn it on");
      go.type = "button";
      go.addEventListener("click", () => showTab("capture"));
      empty.appendChild(go);
    }
    strip.appendChild(empty);
    return;
  }

  s.panes.gallery.classList.remove("is-empty");
  s.items.forEach((item, i) => strip.appendChild(buildCard(item, i)));
  // Its own page, always at the end of them.
  const more = el("button", "qs-peek-more", `<span class="qs-peek-more-ic">${bead("arrow")}</span><b>Open gallery</b><span>All captures</span>`);
  more.type = "button";
  more.style.setProperty("--i", String(s.items.length));
  more.addEventListener("click", () => {
    leaveFor("open-gallery");
  });
  strip.appendChild(more);
  requestAnimationFrame(markStripEdges);
}

function buildCard(item, i) {
  const card = el("div", isRecording(item) ? "qs-peek-card has-kind" : "qs-peek-card has-kind is-loading");
  card.dataset.soft = ""; // it gives under a press, like a key (jelly.js)
  card.dataset.id = item.id;
  card.setAttribute("role", "listitem");
  card.tabIndex = 0;
  const film = isRecording(item);
  card.draggable = !film;
  card.style.setProperty("--i", String(i));
  const fit = cardFit(item);
  card.style.setProperty("--w", `${fit.width}px`);
  if (fit.wide) card.classList.add("is-wide");
  if (fit.small) card.classList.add("is-small");
  card.title = "";
  card.setAttribute("aria-label", film ? `${titleOf(item)}. Press Enter to watch it.` : `${titleOf(item)}. Drag into the page, or press Enter to copy.`);

  const thumb = el("div", "qs-peek-thumb");
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  if (item.thumb) img.src = item.thumb;
  thumb.appendChild(img);
  thumb.insertAdjacentHTML("beforeend", kindMark(item.type, TYPE_LABEL[item.type] || "Capture"));
  const flag = el("span", "qs-peek-flag");
  thumb.appendChild(flag);
  const spin = el("span", "qs-peek-spin");
  thumb.appendChild(spin);

  const acts = el("div", "qs-peek-acts ss-tray");
  if (film) acts.append(iconBtn("watch", "Watch and trim", "play", "Opens in the Gallery: cut it, or make a GIF."), iconBtn("download", "Download", "download", "The video, into your Downloads."));
  else acts.append(
    iconBtn("copy", "Copy", "copy", "The picture, ready to paste anywhere."),
    iconBtn("download", "Download", "download", "The file as it was captured."),
    // Four keys fit a narrow card; Convert also has a tile on the bar.
    ...(fit.width < 158 ? [] : [iconBtn("convert", "Convert", "convert", "To JPG, WebP, PDF and others, or smaller.")]),
    iconBtn("annotate", "Annotate", "annotate", "Arrows, steps, blur. What you drew before is still there to change."),
    iconBtn("pin", "Pin to page", "pin", "It floats over this page while you work."),
  );
  thumb.appendChild(acts);

  const meta = el("div", "qs-peek-meta");
  const t = el("b");
  t.textContent = titleOf(item);
  const sub = el("span", "qs-peek-facts");
  const [first] = fileLabels(film ? { length: clock(item.duration) } : item);
  if (first) sub.append(first);
  // A narrow card has room for one fact; the size says more than the age.
  if (fit.width >= 150) sub.append(ago(item.createdAt));
  meta.append(t, sub);

  card.append(thumb, meta);
  return card;
}

/**
 * How wide a card should be: the picture at the strip's thumbnail height,
 * kept within limits. A capture close to those limits shows whole; a long
 * page keeps its top; a banner or a tiny picture is fitted, not cropped.
 */
const THUMB_H = 104;
const CARD_PAD = 10;
const CARD_MIN = 132;
const CARD_MAX = 212;
function cardFit(item) {
  const w = Number(item.width) || 0;
  const h = Number(item.height) || 0;
  if (!w || !h) return { width: 148, wide: false, small: false };
  const natural = (THUMB_H * w) / h + CARD_PAD;
  return {
    width: Math.round(Math.max(CARD_MIN, Math.min(CARD_MAX, natural))),
    wide: natural > CARD_MAX * 1.5,
    small: w < CARD_MIN && h < THUMB_H,
  };
}

/** Fade the strip's edges only where there is more to scroll to. */
function markStripEdges() {
  const strip = s.strip;
  if (!strip) return;
  const max = strip.scrollWidth - strip.clientWidth;
  strip.classList.toggle("can-left", strip.scrollLeft > 4);
  strip.classList.toggle("can-right", max - strip.scrollLeft > 4);
}

function flash(card, text, kind = "ok") {
  if (!card) return;
  const flag = card.querySelector(".qs-peek-flag");
  if (kind === "ok" || !flag) return void keyDone(card.querySelector(".qs-peek-thumb") || card, text);
  flag.textContent = text;
  flag.dataset.hue = kind === "error" ? "red" : "blue";
  card.classList.remove("is-flash");
  void card.offsetWidth;
  card.classList.add("is-flash");
  clearTimeout(card._flashTimer);
  card._flashTimer = setTimeout(() => card.classList.remove("is-flash"), 1600);
}

/**
 * Leave capture mode but keep the tray: after a copy or a drag the person
 * wants the page back (to paste, to drop), with the other captures still
 * at hand.
 */
function detach() {
  // Pinned, the page is theirs already.
  if (staying()) return void setTimeout(() => window.SwiftSelect.events.selecting() && window.SwiftSelect.events.rest());
  if (s.detached || !s.open) return;
  s.detached = true;
  s.guide?.classList.add("qs-grow-detached");
  // Leave capture mode so the page is usable again (click to paste, drop
  // targets react), but keep the toolbar and its drawer on screen.
  setTimeout(() => {
    window.SwiftSelect?.events?.cleanup?.();
    const U = ui();
    U?.removeCrosshairCursor?.();
    if (U?.overlayHost) U.overlayHost.style.display = "none";
    U?.setTooltipGuard?.(null);
  }, 0);
}

async function copyItem(item, card) {
  card?.classList.add("is-busy");
  const png = ensureFile(item).then((entry) => toPng(entry.file));
  let ok = false;
  try {
    // Handing the clipboard a promise keeps the write inside this click's
    // user activation even while the file is still arriving.
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    ok = true;
  } catch {
    try {
      ok = await writeImageBlobToClipboard(await png);
    } catch {
      ok = false;
    }
  }
  card?.classList.remove("is-busy");
  flash(card, ok ? "Copied" : "Copy blocked", ok ? "ok" : "error");
  if (ok) detach();
}

/** A recording is too large to bring here: the Gallery plays it. */
const watchItem = (item) => {
  send({ type: "open-gallery", id: item.id });
};

async function downloadItem(item, card) {
  card?.classList.add("is-busy");
  let ok = false;
  if (isRecording(item)) ok = !!(await send({ type: "save-recording", id: item.id }))?.success;
  else try {
    const entry = await ensureFile(item);
    ok = await downloadBlob(entry.file, item.name);
  } catch {}
  card?.classList.remove("is-busy");
  flash(card, ok ? "Saved" : "Download failed", ok ? "ok" : "error");
}

/** Open the Batch Converter in the Gallery with this capture in it. */
function convertItem(item, card) {
  flash(card, "Opening converter", "ok");
  send({ type: "open-convert", ids: [item.id] });
}

async function annotateItem(item, card) {
  card?.classList.add("is-busy");
  try {
    const [{ file }, kept] = await Promise.all([ensureFile(item), readKept(item.id)]);
    closePeek({ immediate: true });
    window.SwiftSelect?.events?.cleanup?.();
    ui()?.cleanup?.();
    openAnnotationEditor(file, { title: item.title, url: item.url, ...kept });
  } catch {
    card?.classList.remove("is-busy");
    flash(card, "Could not open", "error");
  }
}

/** Pin it to the page, and give the page back. */
async function pinItem(item, card) {
  card?.classList.add("is-busy");
  const kept = await readKept(item.id);
  const ok = await ensureFile(item).then(({ file }) => pinPicture(file, { scale: kept.scale, name: item.title })).catch(() => false);
  card?.classList.remove("is-busy");
  flash(card, ok ? "Pinned" : "Could not pin", ok ? "ok" : "error");
  if (ok) detach();
}

function itemFor(node) {
  const card = node?.closest?.(".qs-peek-card");
  if (!card) return {};
  const id = Number(card.dataset.id);
  return { card, item: s.items.find((x) => x.id === id) };
}

function wireTray(tray, strip) {
  // Nothing in the tray may start a region selection underneath it.
  ["pointerdown", "mousedown", "click", "dblclick", "contextmenu"].forEach((type) =>
    tray.addEventListener(type, (e) => e.stopPropagation()),
  );

  // A vertical wheel scrolls the strip sideways.
  strip.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      strip.scrollLeft += e.deltaY;
    },
    { passive: false },
  );

  strip.addEventListener("scroll", markStripEdges, { passive: true });
  watchSize(markStripEdges, strip);

  strip.addEventListener("pointerover", (e) => {
    const { item } = itemFor(e.target);
    if (item && !isRecording(item)) ensureFile(item).catch(() => {});
  });

  strip.addEventListener("click", (e) => {
    const { card, item } = itemFor(e.target);
    if (!item) return;
    const act = e.target.closest?.(".qs-peek-act")?.dataset.act || (isRecording(item) ? "watch" : "copy");
    if (act === "download") downloadItem(item, card);
    else if (act === "convert") convertItem(item, card);
    else if (act === "annotate") annotateItem(item, card);
    else if (act === "pin") pinItem(item, card);
    else if (act === "watch") watchItem(item);
    else copyItem(item, card);
  });

  strip.addEventListener("keydown", (e) => {
    const { card, item } = itemFor(e.target);
    if (!item || e.target !== card) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (isRecording(item)) watchItem(item);
      else copyItem(item, card);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = e.key === "ArrowRight" ? card.nextElementSibling : card.previousElementSibling;
      next?.focus?.();
    }
  });

  strip.addEventListener("dragstart", (e) => {
    const { card, item } = itemFor(e.target);
    if (!item) return;
    const entry = s.files.get(item.id);
    if (!entry) {
      // The full file is not here yet; a drag cannot wait for it.
      e.preventDefault();
      card.classList.add("is-loading");
      flash(card, "Getting it ready…", "wait");
      ensureFile(item)
        .then(() => flash(card, "Ready, drag again", "ok"))
        .catch(() => flash(card, "Could not load", "error"));
      return;
    }
    const img = card.querySelector(".qs-peek-thumb img");
    // Dropped outside the browser (desktop, another app) it saves as a file.
    dragFile(e, entry.file, {
      url: entry.url,
      ghost: img?.complete ? pictureGhost(img, card.getRootNode()) : null,
      ours: (el) => el === s.host || (s.guide && el.getRootNode?.() === s.guide.getRootNode()),
    });
    s.dragging = true;
    // Changing layout inside dragstart can cancel the drag; defer it.
    setTimeout(() => {
      s.guide?.classList.add("qs-grow-dragging");
      card.classList.add("is-dragged");
      detach();
    }, 0);
  });

  strip.addEventListener("dragend", (e) => {
    const { card } = itemFor(e.target);
    s.dragging = false;
    const landed = dragDone(e);
    s.guide?.classList.remove("qs-grow-dragging");
    card?.classList.remove("is-dragged");
    if (card && landed) flash(card, "Dropped", "ok");
  });

  s.onKey = (e) => {
    if (e.key !== "Escape" || !s.open) return;
    // Beside a pinned toolbar Escape is the page's, unless one is in the panel.
    if (staying() && (window.SwiftSelect.events.selecting() || !(e.composedPath().includes(s.guide) || s.guide.matches(":hover")))) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    closePeek({ finish: s.detached, byHand: true });
  };
  window.addEventListener("keydown", s.onKey, true);

  // A press anywhere else puts the tray away (selection starts, or the
  // person clicks into the page to paste).
  s.onOutside = (e) => {
    if (!s.open || s.dragging) return;
    // Pinned, only the media are used beside the page: the rest shuts, and the bar stays.
    if (staying() && s.tab === "media") return;
    const path = e.composedPath?.() || [];
    if (path.includes(s.guide) || (s.host && path.includes(s.host))) return;
    closePeek({ finish: s.detached, byHand: staying() });
  };
  window.addEventListener("pointerdown", s.onOutside, true);
  // A press into a frame of the page is only heard as the focus going there.
  s.onAway = () => staying() && document.activeElement?.tagName === "IFRAME" && s.onOutside({});
  window.addEventListener("blur", s.onAway);
}

/**
 * Fold the drawer away. `finish` also puts the toolbar away: used once the
 * person has taken something out of the drawer, since capture mode has
 * already ended by then. `byHand`: the person shut it, so it stays shut.
 */
export function closePeek({ immediate = false, finish = false, byHand = false } = {}) {
  if (!s.open || s.closing) return;
  // Arranging is left first, the panel after that.
  if (stepBack({ all: immediate }) && !immediate) return;
  s.closing = true;
  if (byHand) noteLies({ panel: (s.kept = false) });
  ui()?.setTooltipGuard?.(null);
  const guide = s.guide;
  const done = () => {
    teardown();
    if (finish) ui()?.cleanup();
  };
  if (!guide || !guide.isConnected || immediate) return done();
  // One continuous fold: the drawer, the panel's width, its corners and
  // the tiles all ease on the same curve (.qs-grow-out), and the panel is
  // only taken down once the drawer has finished folding, so nothing is
  // left to snap shut at the end.
  guide.classList.add("qs-grow-out");
  guide.classList.remove("qs-grow-in");
  const drawer = s.tray;
  const glass = guide.querySelector(".qs-glass-surface");
  const deep = drawer?.offsetHeight || 0;
  surface([drawer?.querySelector(".qs-peek-inner")].filter(Boolean), { from: s.up ? 10 : -10, back: true });
  // Shut by hand, the bar takes it all in like a drop: it begins while the last of it still comes, or there are two motions.
  // Folding because a tool was picked, it only folds: the bar also changes its width then, and more looks restless.
  if (!finish && byHand) swell(glass, { x: 60, y: -110 }, { origin: s.up ? "50% 100%" : "50% 0", duration: 660, delay: 190, size: [guide.offsetWidth, guide.offsetHeight - deep] });
  let settled = false;
  const finishFold = () => {
    if (settled) return;
    settled = true;
    drawer?.removeEventListener("transitionend", onEnd);
    clearTimeout(s.closeTimer);
    guide.classList.remove("qs-grow-out");
    done();
  };
  const onEnd = (e) => {
    if (e.target === drawer && e.propertyName === "grid-template-rows") finishFold();
  };
  drawer?.addEventListener("transitionend", onEnd);
  clearTimeout(s.closeTimer);
  s.closeTimer = setTimeout(finishFold, 520);
}

function teardown(silent = false) {
  if (s.onKey) window.removeEventListener("keydown", s.onKey, true);
  if (s.onOutside) window.removeEventListener("pointerdown", s.onOutside, true);
  if (s.onAway) window.removeEventListener("blur", s.onAway);
  if (s.onRoom) window.removeEventListener("resize", s.onRoom);
  s.onKey = s.onOutside = s.onAway = s.onRoom = s.head = null;
  s.tray?.remove();
  const g = s.guide;
  if (g) {
    g.classList.remove("qs-grow", "qs-grow-in", "qs-grow-out", "qs-grow-up", "qs-grow-detached", "qs-grow-dragging");
    const v = s.saved;
    if (v) {
      if (v.top) g.style.setProperty("top", v.top, v.topP);
      else g.style.removeProperty("top");
      if (v.bottom) g.style.setProperty("bottom", v.bottom, v.bottomP);
      else g.style.removeProperty("bottom");
      if (v.radius) g.style.setProperty("border-radius", v.radius);
      else g.style.removeProperty("border-radius");
    }
  }
  g?.querySelector(".qs-expand-btn")?.setAttribute("aria-expanded", "false");
  s.guide = null;
  s.saved = null;
  s.panes = null;
  s.host = null;
  s.tray = null;
  s.strip = null;
  // Revoke late: a file dropped outside the browser is fetched after dragend.
  const urls = [...s.files.values()].map((f) => f.url);
  if (urls.length) setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 60000);
  s.files.clear();
  s.pending.clear();
  s.items = [];
  s.dragging = false;
  dragDone();
  if (!silent) s.generation++;
  s.open = false;
  s.closing = false;
  s.detached = false;
}
