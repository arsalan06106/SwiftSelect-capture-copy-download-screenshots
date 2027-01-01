/**
 * The side panel: SwiftSelect beside whatever page is in front. It follows
 * the tab. What captures or changes the page is asked of the service worker
 * or of the page's own script; the panel holds nothing of its own.
 */
import { mountClipboard } from "./src/clips/inside.js";
import { bead, enableTooltips, hydrateIcons, mountPill, reducedMotion, send, siteIcon } from "./src/pageKit.js";
import { destinationFromToggles, getSettings, setSettings, wantsCopy, wantsDownload } from "./src/settings.js";
import { getStats, onGalleryChange } from "./src/storage.js";
import { softKeys } from "./src/jelly.js";
import { melt } from "./src/melt.js";
import { drawPictures } from "./src/sidePictures.js";
import { mountQuick } from "./src/sideSettings.js";
import { ACTIONS } from "./src/actions.js";
import { keysToHtml } from "./src/shared.js";
import { closedBecause } from "./src/usableTabs.js";
import { flipKey } from "./src/smart/forms.js";
import { mountSmart } from "./src/smart/sideSmart.js";
import { mountSideGallery } from "./src/gallery/sideGallery.js";
import { mountMedia } from "./src/smart/mediaView.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["page", "gallery", "clips", "media", "set"];
const INSIDE = { hide: "set" }; // a view that is a page of another: what works on web pages, of the Settings
// Each part has its name. Three rows of four: a page at once, then in its own way, then its words; the last of each is for drawing.
// Those that belong together melt into each other.
const JOINED = [["visible", "full", "horizontal", "panel"], ["several", "timer", "last"], ["article", "page", "text"]];
const KEYS = [
  ["visible", "Visible"], ["full", "Full page"], ["horizontal", "Full width", "across"], ["panel", "Panel"],
  ["several", "Several"], ["timer", "Delay"], ["last", "Repeat", "repeat"], ["annotate", "Annotate", "annotated"],
  ["article", "Main text", "textMain"], ["page", "All text", "textPage"], ["text", "Pick text", "words"], ["draw", "Draw", "brush"],
];
let tab = null;
let view = "";
let usable = false;

const hostOf = (url) => URL.parse(url || "")?.hostname.replace(/^www\./, "") || "";
// ─── The tabs ────────────────────────────────────────────────────────
const tabs = [...document.querySelectorAll("#side-tabs button")];
let pill = null;
let clips = null;
let media = null;
let gallery = null;
let latest = null;
let smart = null;
/** `name` may say which part of it as well: "media:gif". */
function show(said) {
  let [name, part] = String(said).split(":");
  if (!VIEWS.includes(name) && !INSIDE[name]) name = "page";
  // It comes from the side it lies on in the dock, and stops there.
  const at = (one) => (INSIDE[one] ? VIEWS.indexOf(INSIDE[one]) + 0.5 : VIEWS.indexOf(one));
  const way = view ? Math.sign(at(name) - at(view)) : 0;
  document.body.style.setProperty("--from", `${way * 18}px`);
  view = name;
  if (name === "gallery") gallery ||= mountSideGallery($("view-gallery"));
  if (name === "set") mountSettings();
  for (const b of tabs) {
    const on = b.dataset.view === (INSIDE[name] || name);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    b.dataset.tip = on ? "" : b.textContent.trim();
    $(`view-${b.dataset.view}`).hidden = b.dataset.view !== name;
  }
  for (const one of Object.keys(INSIDE)) $(`view-${one}`).hidden = one !== name;
  pill?.();
  if (name === "gallery") gallery.draw();
  localStorage.setItem("sideView", name);
  if (part && name === "media") (media ||= mountMedia($("view-media"))).show(part);
  if (name === "hide") (smart ||= mountSmart($("view-hide"))).show(part);
  if (name === "clips") clips ||= mountClipboard($("view-clips"), { bare: true }).then((c) => c.swellIn());
  follow();
}
$("side-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  // Pressed again, the one that is open goes back to its top.
  if (b.dataset.view === view) $(`view-${view}`).scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  else show(b.dataset.view);
});
// The way back out of such a page.
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && INSIDE[view] && !e.defaultPrevented && !e.target.matches("input") && !document.querySelector("dialog[open]")) show(INSIDE[view]);
});
document.addEventListener("click", (e) => {
  const to = e.target.closest("[data-go]")?.dataset.go;
  if (to) show(to);
});
$("side-tabs").addEventListener("keydown", (e) => {
  const at = VIEWS.indexOf(INSIDE[view] || view);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: VIEWS.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  show(VIEWS[(to + VIEWS.length) % VIEWS.length]);
  tabs.find((b) => b.dataset.view === view).focus();
});

/**
 * All of the settings, as they are on the Settings page: that page's own part
 * is taken from it, and its own script works it.
 */
let settingsHere = null;
function mountSettings() {
  settingsHere ||= (async () => {
    const page = new DOMParser().parseFromString(await (await fetch("gallery.html")).text(), "text/html");
    const all = document.adoptNode(page.getElementById("settings-view"));
    all.hidden = false;
    all.querySelector("#set-side").closest(".row").hidden = true; // it is open already
    $("view-set").append(all);
    await (await import("./options.js")).mountSettings();
    mountQuick($("set-places"));
  })().catch((err) => console.error("SwiftSelect: the settings could not be shown", err));
}

// ─── The page ────────────────────────────────────────────────────────
const capture = (mode) => send({ type: "run-capture", mode, tabId: tab.id });
/** Its sign, and its name under it: they lie together on one plate of glass. */
function tile(mode, name, sign) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "side-key ss-melts";
  Object.assign(b.dataset, { mode, soft: "" });
  b.innerHTML = `${bead(sign)}<span></span>`;
  b.lastElementChild.textContent = name;
  b.dataset.hue = b.querySelector(".ssi-bead").dataset.hue;
  return b;
}
const NAMED = { visible: "The whole page", several: "Your own way", article: "Words and drawing" };
$("side-captures").append(...KEYS.flatMap(([mode, name, sign = mode]) => {
  const key = tile(mode, name, sign);
  if (!NAMED[mode]) return [key];
  const head = document.createElement("h2");
  head.append(NAMED[mode], document.createElement("i"));
  return [head, key];
}));
for (const group of JOINED) {
  const tiles = group.map((mode) => $("side-captures").querySelector(`[data-mode="${mode}"]`));
  tiles.forEach((t, i) => melt(t, tiles[i + 1]));
}
$("side-can").addEventListener("click", (e) => {
  const mode = e.target.closest("[data-mode]")?.dataset.mode;
  if (mode) capture(mode);
});

/** What each does, in full, and the keys that do it anywhere: as they are set in Chrome. */
async function tellKeys() {
  const set = await chrome.commands.getAll().catch(() => []);
  const keysOf = (mode) => set.find((c) => c.name && c.name === ACTIONS.find((a) => a.mode === mode)?.command)?.shortcut || "";
  $("side-main-keys").innerHTML = keysToHtml(keysOf("region"));
  $("side-main-keys").hidden = !keysOf("region");
  for (const b of $("side-can").querySelectorAll(".side-key, .side-record")) {
    const keys = keysOf(b.dataset.mode);
    b.dataset.tip = `${ACTIONS.find((a) => a.mode === b.dataset.mode)?.menu || b.textContent}${keys ? ` · ${keys}` : ""}`;
  }
}
tellKeys();
addEventListener("focus", tellKeys); // they may have been changed since

const AFTER = [["copy", "copy", "Copy"], ["download", "download", "File"], ["saveToGallery", "gallery", "Gallery"]];
$("side-after").innerHTML = AFTER.map(([id, sign, name]) => flipKey(id, sign, name, "data-after")).join("");
async function drawAfter() {
  const s = await getSettings();
  const on = { copy: wantsCopy(s.outputDestination), download: wantsDownload(s.outputDestination), saveToGallery: s.saveToGallery };
  for (const b of $("side-after").children) b.setAttribute("aria-checked", String(!!on[b.dataset.after]));
  return on;
}
$("side-after").addEventListener("click", async (e) => {
  const id = e.target.closest("[data-after]")?.dataset.after;
  if (!id) return;
  const on = await drawAfter();
  on[id] = !on[id];
  await setSettings(id === "saveToGallery" ? { saveToGallery: on[id] } : { outputDestination: destinationFromToggles(on.copy, on.download) });
  drawAfter();
});

/** The newest, as they are in the Gallery: to copy, drag, keep or go on with. */
async function drawShots() {
  const { count = 0 } = (await getStats().catch(() => null)) || {};
  $("side-latest").hidden = !count;
  if (count) (latest ||= mountSideGallery($("side-shots"), { latest: 4 })).draw();
}

// ─── Following the tab ───────────────────────────────────────────────
let turn = 0;
async function follow() {
  const mine = ++turn;
  const [now] = await chrome.tabs.query({ active: true, currentWindow: true });
  const why = now ? await closedBecause(now) : "other";
  if (mine !== turn) return;
  tab = now;
  usable = !why;
  const site = $("side-site");
  site.querySelector("h1").textContent = tab?.title || "No page";
  site.querySelector("h1 + span").textContent = why === "own" ? "SwiftSelect" : hostOf(tab?.url);
  const seat = site.querySelector(".side-site-icon");
  seat.innerHTML = bead("visible");
  siteIcon(seat, tab?.favIconUrl || "");
  $("side-closed").hidden = usable;
  $("side-closed").textContent = { unloaded: "This page has not loaded.", policy: "Your organisation keeps this page closed to extensions.", own: "This is SwiftSelect itself. Go to a page to capture it." }[why] || "Chrome keeps this page closed to every extension. Go to another one to capture it.";
  $("side-can").inert = !usable;
  if (view === "page") {
    drawShots();
    drawAfter();
    drawPictures($("side-pictures"), usable ? tab : null);
  }
  if (view === "media") {
    media ||= mountMedia($("view-media"));
    media.look(usable ? tab : null);
  }
  if (view === "hide") smart.look(usable ? tab : null);
}
let soon = 0;
const later = (ms = 120) => {
  clearTimeout(soon);
  soon = setTimeout(follow, ms);
};
chrome.tabs.onActivated.addListener(() => later());
chrome.tabs.onUpdated.addListener((id, change) => id === tab?.id && (change.status === "complete" || change.title || change.favIconUrl) && later(300));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.sideView?.newValue) {
    show(changes.sideView.newValue);
    chrome.storage.session.remove("sideView"); // or the same asked for again would be no change
  }
  if (area !== "local") return;
  if (Object.keys(changes).some((k) => /^(?:hide|video|speed|voice|output|saveTo)/.test(k))) later(350);
});
onGalleryChange(() => later(400));
hydrateIcons();
enableTooltips();
softKeys(document);
for (const b of tabs) {
  b.dataset.hue = b.querySelector("[data-hue]")?.dataset.hue || "";
}
pill = mountPill($("side-tabs"), '[aria-selected="true"]');
chrome.storage.session.get("sideView").then(({ sideView }) => {
  chrome.storage.session.remove("sideView");
  show(sideView || localStorage.getItem("sideView") || "page");
});
