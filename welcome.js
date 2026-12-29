/**
 * The practice page: opened once, after the install, and whenever it is
 * asked for. SwiftSelect runs on it as on any web page, so each step is
 * done for real, and ticked when it has really happened.
 */
import { hydrateIcons, bead, send } from "./src/pageKit.js";
import { getCapture, isText, onGalleryChange } from "./src/storage.js";
import { isRecording } from "./src/record/video.js";
import * as clips from "./src/clips/store.js";
import { play } from "./src/icons/index.js";
import { jellyIn, softKeys, wobble } from "./src/jelly.js";
import { turnInto } from "./src/motion.js";
import { keysToHtml } from "./src/shared.js";
import { FILM, LINKS } from "./src/links.js";
import { cheer } from "./src/cheer.js";
import { readDrop } from "./src/clips/catch.js";
import { openFeedback } from "./src/gallery/feedback.js";

const $ = (id) => document.getElementById(id);
const steps = [...document.querySelectorAll(".wl-step")];
const done = new Set(JSON.parse(sessionStorage.getItem("tour") || "[]"));

function openStep(step, { still = false } = {}) {
  for (const other of steps) {
    const open = other === step;
    if (open && !other.classList.contains("is-open") && !still) wobble(other, { x: 0.015 });
    other.classList.toggle("is-open", open);
    other.querySelector(".wl-line").setAttribute("aria-expanded", String(open));
    other.querySelector(".wl-more").inert = !open;
  }
}

function show(step) {
  step.classList.add("is-done");
  const tile = step.querySelector(".wl-tile");
  tile.outerHTML = bead("check", "wl-tile", "green");
  step.querySelector(".wl-name").dataset.said = "done";
  return step.querySelector(".wl-tile");
}

function tell() {
  const dots = $("wl-dots");
  dots.setAttribute("aria-label", `${done.size} of ${steps.length} done`);
  [...dots.children].forEach((dot, i) => dot.classList.toggle("is-on", i < done.size));
}

function tick(name) {
  if (done.has(name)) return;
  done.add(name);
  sessionStorage.setItem("tour", JSON.stringify([...done]));
  tell();
  const step = steps.find((s) => s.dataset.step === name);
  jellyIn(show(step), { from: "0.4 0.4" });
  const next = steps.find((s) => !done.has(s.dataset.step));
  // What the step gave is read first; the next one waits a moment.
  setTimeout(() => (next ? openStep(next) : finish()), 900);
}

function finish({ still = false } = {}) {
  openStep(null);
  $("wl-new").hidden = true;
  const change = () => {
    $("wl-title").textContent = "That is all of it";
    $("wl-sub").textContent = "You know enough for every page on the web. The rest shows itself as you go.";
  };
  if (still) change();
  else {
    turnInto($("wl-head"), change);
    cheer($("wl-mark"));
  }
  play($("wl-mark"), 1200);
  $("wl-skip").textContent = "Open the Gallery";
  $("wl-settings").hidden = false;
}

// ─── What has happened ───────────────────────────────────────────────

/** Which step a new capture belongs to; whatever else it is, it is a capture. */
const STEP_OF = { text: "text", fullpage: "full", recording: "record", annotated: "annotate" };

/** The Studio lay over the page and is gone again. */
let marking = false;
const studio = new MutationObserver(() => {
  const open = !!document.getElementById("swiftselect-annotate-root");
  if (marking && !open) tick("annotate");
  marking = open;
});
for (const home of [document.documentElement, document.body]) studio.observe(home, { childList: true });

onGalleryChange(async ({ kind, id }) => {
  if (kind !== "add") return;
  const made = await getCapture(id).catch(() => null);
  // Only what was made here: this page may lie open behind another for days.
  if (!made?.url?.startsWith(location.origin + location.pathname)) return;
  tick(made.areas ? "several" : STEP_OF[made.type] || "capture");
  if (isRecording(made)) return;
  // So that the clipboard has something to show when its turn comes. What was
  // copied has put itself on it by then: added once more, it would come twice.
  setTimeout(async () => {
    if (isText(made)) {
      const text = await made.blob.text();
      if (!(await clips.hasText(text))) clips.addText(text);
      return;
    }
    const image = await createImageBitmap(made.blob);
    const there = await clips.hasPicture(image);
    image.close();
    if (!there) clips.addPicture(made.blob, { name: made.title, width: made.width, height: made.height, scale: made.scale });
  }, 2500);
});

/** The icon hides behind the puzzle piece until it is pinned. */
async function lookForIcon() {
  const { isOnToolbar = true } = (await chrome.action.getUserSettings?.()) || {};
  $("wl-pin").hidden = isOnToolbar;
}

async function showKeys() {
  const commands = await chrome.commands.getAll();
  for (const el of document.querySelectorAll("[data-key]")) {
    const { shortcut } = commands.find((c) => c.name === el.dataset.key) || {};
    if (shortcut) el.innerHTML = `${el.matches("u") ? "" : ", or "}${keysToHtml(shortcut)}`;
  }
}

document.addEventListener("click", async (e) => {
  const line = e.target.closest(".wl-line");
  if (line) return openStep(line.parentElement);
  const { run, open } = e.target.closest("[data-run], [data-open]")?.dataset || {};
  if (open === "side") chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT }).catch(() => {});
  if (open === "hide") send({ type: "open-settings", hash: "set-hide" });
  if (run === "give") {
    $("wl-post").scrollIntoView({ block: "center", behavior: "smooth" });
    wobble($("wl-post"), { x: 0.02, delay: 350 });
    await send({ type: "clips-show" });
  } else if (run === "clipboard") {
    await send({ type: "clips-show" });
    tick("clipboard");
  } else if (run) {
    const tab = await chrome.tabs.getCurrent();
    send({ type: "run-capture", mode: run, tabId: tab?.id });
  }
  if (open === "gallery") {
    if (e.target.closest(".wl-step")) tick("gallery");
    send({ type: "open-gallery" });
  }
  if (open === "settings") send({ type: "open-settings" });
  if (open === "feedback") openFeedback({ dark: document.documentElement.dataset.theme === "dark" });
  if (open === "keys") send({ type: "open-shortcuts" });
  if (open === "convert") send({ type: "open-convert", ids: [] });
  if (open === "annotate") send({ type: "open-annotate" });
  const link = e.target.closest("[data-link]")?.dataset.link;
  if (link) chrome.tabs.create({ url: LINKS[link] });
});

// ─── The postcard ────────────────────────────────────────────────────
// Something dragged out of a message or the clipboard lands here, as it
// would in a chat or a letter.

const post = $("wl-post");
let gone = 0;
post.addEventListener("dragover", (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  post.classList.add("is-near");
  clearTimeout(gone);
  gone = setTimeout(() => post.classList.remove("is-near"), 200);
});
post.addEventListener("drop", (e) => {
  e.preventDefault();
  post.classList.remove("is-near");
  const { files, text, picture } = readDrop(e.dataTransfer);
  const image = files.find((f) => f.type.startsWith("image/"));
  const got = document.createElement(image || picture ? "img" : "p");
  if (image) got.src = URL.createObjectURL(image);
  else if (picture) got.src = picture.url;
  else if (text.trim()) got.textContent = text.trim().slice(0, 220);
  else return;
  if ("alt" in got) got.alt = "What you dropped";
  $("wl-post-got").replaceChildren(got);
  jellyIn(got, { from: "0.6 0.6" });
  tick("drag");
});

// ─── The film ────────────────────────────────────────────────────────

const PLAYER = "www.youtube-nocookie.com";
/**
 * YouTube plays only where it is told who asks ("Error 153" otherwise), and
 * Chrome does not say that from an extension's page. So this page says it, for
 * its own player and nothing else, and only while the browser is open.
 */
const introduce = () =>
  chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1],
    addRules: [
      {
        id: 1,
        action: { type: "modifyHeaders", requestHeaders: [{ header: "referer", operation: "set", value: `https://${chrome.runtime.id}/` }] },
        condition: { initiatorDomains: [chrome.runtime.id], requestDomains: [PLAYER], resourceTypes: ["sub_frame"] },
      },
    ],
  });

/** Nothing is asked of YouTube before this. `from` is in seconds. */
async function playFilm(from = 0) {
  const screen = $("wl-film-screen");
  if (!navigator.onLine) return void chrome.tabs.create({ url: LINKS.film });
  await introduce();
  const player = document.createElement("iframe");
  player.title = "SwiftSelect, the film";
  player.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
  player.src = `https://${PLAYER}/embed/${FILM}?${new URLSearchParams({ autoplay: 1, rel: 0, playsinline: 1, start: from })}`;
  screen.replaceChildren(player);
  player.focus();
}
$("wl-film").addEventListener("click", () => playFilm());
document.querySelector(".wl-film-parts").addEventListener("click", (e) => {
  const part = e.target.closest("[data-at]");
  if (!part) return;
  for (const other of document.querySelectorAll(".wl-film-parts [aria-current]")) other.removeAttribute("aria-current");
  part.setAttribute("aria-current", "true");
  $("wl-film-screen").scrollIntoView({ block: "nearest", behavior: "smooth" });
  playFilm(Number(part.dataset.at));
});

hydrateIcons();
tell();
softKeys(document);
chrome.storage.local.set({ tourSeen: true });
for (const step of steps) if (done.has(step.dataset.step)) show(step);
// Opened by the install itself (background.js), not by "Take the tour".
if (location.hash === "#installed" && !done.size) {
  $("wl-new").hidden = false;
  jellyIn($("wl-new"), { from: "0.92 0.7", shift: "0 -10px" });
}
const next = steps.find((s) => !done.has(s.dataset.step));
if (next) openStep(next, { still: true });
else finish({ still: true });
showKeys().catch(() => {});
lookForIcon().catch(() => {});
chrome.action.onUserSettingsChanged?.addListener(() => lookForIcon().catch(() => {}));
document.addEventListener("visibilitychange", () => document.hidden || lookForIcon().catch(() => {}));
