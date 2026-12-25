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
 *   Settings  the settings people change most (src/panelSettings.js).
 *
 * Each tab has a small button that opens its full page in a new tab. The pin
 * beside it keeps the toolbar for one capture after another (stay.js). The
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
import { mountSettingsTab } from "./panelSettings.js";
import { pinPicture } from "./pin.js";
import { staying, setStaying } from "./stay.js";
import { attachTooltip } from "./tooltip.js";
import { stepBack } from "./arrange.js";
import { bead, hueOf, kindMark } from "./icons/index.js";
import { JELLY, SPRING, reducedMotion, pullPill, wobbleSkin } from "./jelly.js";
import { clock, isRecording } from "./record/video.js";
import { fileLabels } from "./labels.js";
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

function iconBtn(act, label, name) {
  const b = el("button", "qs-peek-act ss-tray-key", bead(name));
  b.type = "button";
  b.dataset.act = act;
  b.setAttribute("aria-label", label);
  b.dataset.tip = label;
  return b;
}

/** Leave the page for one of the extension's own pages. */
export function leaveFor(type) {
  closePeek({ immediate: true });
  window.SwiftSelect.events.cleanup();
  ui().cleanup();
  send({ type });
}

const TABS = {
  capture: { label: "Capture", open: "Studio", name: "Open the Studio, empty and ready for any picture", message: "open-annotate", icon: "annotate" },
  gallery: { label: "Gallery", open: "See all", name: "Open the Gallery", message: "open-gallery", icon: "external" },
  settings: { label: "Settings", open: "See all", name: "All settings", message: "open-settings", icon: "external" },
};

/**
 * Open the panel on a tab (or switch tabs when it is already open).
 * With no tab, it opens on the last one used (Capture the first time).
 */
export async function openPeek(anchor = s.anchor, tab = null) {
  const want = TABS[tab] ? tab : s.lastTab;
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
  s.open = true;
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
  const drawerH = 452; // the tallest tab, with a little air
  s.up = r.bottom + drawerH > window.innerHeight - 12 && r.top > drawerH;
  // Whatever does not fit in a low window is scrolled to, never cut off.
  guide.style.setProperty("--pn-room", `${Math.round((s.up ? r.top : window.innerHeight - r.bottom) - 84)}px`);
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

  // Head: tabs on the left, "open in a tab" on the right.
  const head = el("div", "qs-peek-head");
  const tabs = el("div", "qs-panel-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.appendChild(el("i", "qs-panel-tab-pill"));
  for (const [key, cfg] of Object.entries(TABS)) {
    const b = el("button", "qs-panel-tab");
    b.type = "button";
    b.dataset.tab = key;
    b.setAttribute("role", "tab");
    b.innerHTML = `${bead(key === "capture" ? "region" : key)}<span>${cfg.label}</span>`;
    b.addEventListener("click", () => showTab(key));
    tabs.appendChild(b);
  }
  const openBtn = el("button", "qs-peek-open");
  openBtn.type = "button";
  openBtn.addEventListener("click", () => {
    const cfg = TABS[s.tab];
    leaveFor(cfg.message);
  });
  const stay = el("button", "qs-peek-open qs-peek-stay", bead("pin"));
  stay.type = "button";
  stay.dataset.hue = hueOf("pin");
  stay.setAttribute("aria-label", "Pin the toolbar");
  stay.setAttribute("aria-pressed", String(staying()));
  attachTooltip(stay, "Pin the toolbar", "It comes back after every capture, until you let it go.", "", 350);
  stay.addEventListener("click", () => setStaying(!staying()));
  head.append(tabs, openBtn, stay);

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
  body.append(capture, gallery, settings);
  s.panes = { capture, gallery, settings, body, tabs, openBtn, mounted: new Set() };

  inner.append(head, body);
  tray.appendChild(inner);
  guide.appendChild(tray);
  guide.classList.add("qs-grow");
  guide.classList.toggle("qs-grow-up", s.up);
  guide.querySelector(".qs-expand-btn")?.setAttribute("aria-expanded", "true");
  wireTray(tray, strip);
  showTab(want, { instant: true });
  // The bar narrows while the tiles fuse; keep the tab highlight on its tab.
  try {
    new ResizeObserver(() => placeTabPill({ still: true })).observe(tabs);
  } catch {}

  // Unfold on the next frame so the folded state is painted first.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (s.tray !== tray) return;
      guide.classList.add("qs-grow-in");
      wobbleSkin(guide.querySelector(".qs-glass-surface"), { w: 90, h: 220, up: s.up });
    }),
  );

  const resp = await send({ type: "gallery-peek", limit: LIMIT });
  if (gen !== s.generation) return;
  renderItems(resp);
  if (resp?.success && resp.items?.length) prefetch(gen);
}

/** Switch tabs; the panel eases to the new pane's height. */
function showTab(tab, { instant = false } = {}) {
  const p = s.panes;
  if (!p || !TABS[tab]) return;
  const before = p.body.offsetHeight;
  s.tab = tab;
  s.lastTab = tab;
  for (const key of Object.keys(TABS)) {
    const on = key === tab;
    p[key].hidden = !on;
    const b = p.tabs.querySelector(`[data-tab="${key}"]`);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  placeTabPill();
  p.openBtn.innerHTML = `${bead(TABS[tab].icon)}<span>${TABS[tab].open}</span>`;
  p.openBtn.dataset.opens = tab;
  p.openBtn.setAttribute("aria-label", TABS[tab].name);

  if (!p.mounted.has(tab)) {
    p.mounted.add(tab);
    if (tab === "capture") {
      mountCaptureTab(p.capture);
      ui().showMode(window.SwiftSelect.events.purpose);
    }
    if (tab === "settings") mountSettingsTab(p.settings);
  }

  if (instant || reducedMotion()) return;
  // The glass takes the new pane's height and swings to rest, the pane
  // glides in from the side of the tab it came from.
  const after = p.body.offsetHeight;
  if (before && after && before !== after) {
    p.body.animate([{ height: `${before}px` }, { height: `${after}px` }], { duration: 560, easing: SPRING });
    wobbleSkin(s.guide?.querySelector(".qs-glass-surface"), { h: after - before, up: s.up });
  }
  const order = Object.keys(TABS);
  const dir = order.indexOf(tab) > order.indexOf(s.prevTab ?? tab) ? 1 : -1;
  s.prevTab = tab;
  p[tab].animate(
    [
      { opacity: 0, transform: `translateX(${dir * 22}px) scale(0.97, 1)` },
      { opacity: 1, transform: "none" },
    ],
    { duration: 620, easing: JELLY },
  );
}

function placeTabPill({ still = false } = {}) {
  const p = s.panes;
  if (!p) return;
  const active = p.tabs.querySelector(`[data-tab="${s.tab}"]`);
  const pill = p.tabs.querySelector(".qs-panel-tab-pill");
  if (!active || !pill) return;
  const far = active.offsetLeft - (parseFloat(pill.style.getPropertyValue("--x")) || 0);
  pill.style.setProperty("--x", `${active.offsetLeft}px`);
  pill.style.setProperty("--w", `${active.offsetWidth}px`);
  // The row itself is changing size: the pill goes along, it does not follow.
  pill.style.setProperty("transition-duration", still ? "0s" : "", "important");
  if (!still) pullPill(pill, far);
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
      p.textContent = "Turn on “Keep in Gallery” in the Settings tab and every capture will wait here.";
    } else {
      t.textContent = "No captures yet";
      p.textContent = "Take one with the buttons above. It will wait here, ready to drag into any page.";
    }
    text.append(t, p);
    empty.append(art, text);
    if (resp?.success && resp.enabled === false) {
      const go = el("button", "qs-peek-cta", "Turn it on");
      go.type = "button";
      go.addEventListener("click", () => showTab("settings"));
      empty.appendChild(go);
    }
    strip.appendChild(empty);
    return;
  }

  s.panes.gallery.classList.remove("is-empty");
  s.items.forEach((item, i) => strip.appendChild(buildCard(item, i)));
  if (resp.more) {
    const more = el("button", "qs-peek-more", `<span class="qs-peek-more-ic">${bead("arrow")}</span><b>See all</b><span>in the Gallery</span>`);
    more.type = "button";
    more.style.setProperty("--i", String(s.items.length));
    more.addEventListener("click", () => {
      leaveFor("open-gallery");
    });
    strip.appendChild(more);
  }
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
  if (film) acts.append(iconBtn("watch", "Watch and trim", "play"), iconBtn("download", "Download", "download"));
  else acts.append(
    iconBtn("copy", "Copy", "copy"),
    iconBtn("download", "Download", "download"),
    // Four keys fit a narrow card; Convert also has a tile on the bar.
    ...(fit.width < 158 ? [] : [iconBtn("convert", "Convert", "convert")]),
    iconBtn("annotate", "Annotate", "annotate"),
    iconBtn("pin", "Pin to page", "pin"),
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
  try {
    new ResizeObserver(markStripEdges).observe(strip);
  } catch {}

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
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    closePeek({ finish: s.detached });
  };
  window.addEventListener("keydown", s.onKey, true);

  // A press anywhere else puts the tray away (selection starts, or the
  // person clicks into the page to paste).
  s.onOutside = (e) => {
    if (!s.open || s.dragging) return;
    const path = e.composedPath?.() || [];
    if (path.includes(s.guide) || (s.host && path.includes(s.host))) return;
    closePeek({ finish: s.detached });
  };
  window.addEventListener("pointerdown", s.onOutside, true);
}

/**
 * Fold the drawer away. `finish` also puts the toolbar away: used once the
 * person has taken something out of the drawer, since capture mode has
 * already ended by then.
 */
export function closePeek({ immediate = false, finish = false } = {}) {
  if (!s.open || s.closing) return;
  // Arranging is left first, the panel after that.
  if (stepBack({ all: immediate }) && !immediate) return;
  s.closing = true;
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
  wobbleSkin(guide.querySelector(".qs-glass-surface"), { w: -70, h: -70, up: s.up, duration: 560 });
  const drawer = s.tray;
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
  s.onKey = null;
  s.onOutside = null;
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
