/**
 * Toolbar popup.
 *
 * Normally a quick-action menu. On a page it cannot work on (Chrome's own, one
 * that has not loaded) it offers the open pages it can (src/usableTabs.js). The popup never captures anything
 * itself; it asks the service worker and closes, so it cannot end up in
 * the screenshot. While a tab is recorded it holds the controls instead.
 */
import { keyDone } from "./src/doneKey.js";
import { getSettings } from "./src/settings.js";
import { ACTIONS } from "./src/actions.js";
import { listCaptures, isText } from "./src/storage.js";
import { ink, white } from "./src/icons/index.js";
import { bead, icon, hydrateIcons, formatNumber, send, siteIcon } from "./src/pageKit.js";
import { clock, isRecording } from "./src/record/video.js";
import { label } from "./src/labels.js";
import { formatBytes, keysToHtml, toPng } from "./src/shared.js";
import { closedBecause, usableTabs } from "./src/usableTabs.js";
import { jellyIn } from "./src/jelly.js";

const $ = (id) => document.getElementById(id);

/** Why this page is closed to it, in the person's words. None of these is an error. */
const CLOSED = {
  own: ["You are in SwiftSelect", "Which page do you want to capture?"],
  store: ["The Chrome Web Store", "Chrome keeps it closed to every extension."],
  browser: ["A page of Chrome itself", "Chrome keeps its own pages closed to every extension."],
  unloaded: ["This page has not loaded", "There is nothing on it to capture yet."],
  policy: ["A managed page", "Your organisation keeps it closed to extensions."],
  other: ["Not possible on this page", "Chrome lets no extension work on it."],
};

function hostOf(url) {
  if (/^chrome-extension:/.test(url)) return "The practice page";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

/** `tone`: "iris" to know something, "amber" when something has to be done first. */
function showNotice({ glyph, tone = "iris", title, sub, body = "", actions, head = "" }) {
  $("notice").dataset.tone = tone;
  $("notice-glyph").innerHTML = bead(glyph, "", tone);
  $("notice-title").textContent = title;
  $("notice-sub").textContent = sub;
  $("notice-body").textContent = body;
  $("notice-body").hidden = !body;
  $("notice-head").textContent = head;
  $("notice-head").hidden = !head;
  $("notice-actions").replaceChildren(...actions);
  $("notice").hidden = false;
  $("actions").hidden = true;
}

/** A page that is open and can be captured, by its own icon and name. */
function tabKey(tab) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "popup-tab";
  b.innerHTML = `<span class="popup-tab-ic">${bead("globe")}</span><span><b></b><small></small></span>${ink("next")}`;
  b.querySelector("b").textContent = tab.title || hostOf(tab.url);
  b.querySelector("small").textContent = `${hostOf(tab.url)}${tab.discarded ? " · asleep" : ""}`;
  siteIcon(b.querySelector(".popup-tab-ic"), tab.favIconUrl);
  b.onclick = async () => {
    await send({ type: "run-capture", mode: "region", tabId: tab.id });
    window.close();
  };
  return b;
}

const ROWS = 5; // as many as fit, so that nothing in the menu scrolls
/** The open pages: those used last, and a field that finds any of the others. */
function openPages(tabs) {
  const box = document.createElement("div");
  box.className = "popup-pages";
  const list = document.createElement("div");
  list.className = "popup-tabs";
  const keys = new Map(tabs.map((tab) => [tab, null]));
  const show = (words = "") => {
    const want = words.toLowerCase().split(/\s+/).filter(Boolean);
    const some = tabs.filter((t) => want.every((w) => `${t.title} ${hostOf(t.url)}`.toLowerCase().includes(w))).slice(0, ROWS);
    list.replaceChildren(...some.map((t) => keys.get(t) || (keys.set(t, tabKey(t)), keys.get(t))));
    if (!some.length) list.innerHTML = "<p>No open page by that name.</p>";
  };
  show();
  if (tabs.length > ROWS) {
    const find = document.createElement("label");
    find.className = "popup-find";
    find.innerHTML = `${ink("search")}<input type="text" placeholder="Find among ${tabs.length} open pages" aria-label="Find an open page" autocomplete="off" spellcheck="false">`;
    const field = find.querySelector("input");
    field.addEventListener("input", () => show(field.value));
    field.addEventListener("keydown", (e) => e.key === "Enter" && list.querySelector("button")?.click());
    list.style.setProperty("--rows", ROWS); // it keeps its height while it finds
    box.append(find);
  }
  box.append(list);
  box.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...box.querySelectorAll("input, button")];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
  });
  return box;
}

/** The way out: a key of coloured glass with a title, a second line and an arrow. */
function cta({ iconName, title, detail, onClick }) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ss-notice-main";
  b.innerHTML = `<span class="ss-notice-main-ic">${bead(iconName)}</span><span class="ss-notice-main-text"><b></b><small></small></span><span class="ss-notice-main-go">${icon("arrow")}</span>`;
  b.querySelector("b").textContent = title;
  b.querySelector("small").textContent = detail;
  b.onclick = onClick;
  return b;
}

async function renderRecent({ pictures = true } = {}) {
  let records = [];
  try {
    records = (await listCaptures()).filter((r) => !r.deletedAt);
  } catch {}
  if (records.length) {
    $("gallery-count").textContent = records.length < 1000 ? formatNumber(records.length) : new Intl.NumberFormat(undefined, { notation: "compact" }).format(records.length);
    $("gallery-count").hidden = false;
  }
  // A click copies, and a recording cannot be copied.
  const latest = records.filter((r) => !isRecording(r) && !isText(r)).slice(0, 3);
  if (!pictures || !latest.length) return;

  const gridEl = $("recent-grid");
  const headLabel = document.querySelector(".recent-head span");
  let headTimer = 0;
  latest.forEach((r, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "recent-item";
    b.style.setProperty("--i", idx);
    const label = r.title || "Capture";
    b.setAttribute("aria-label", `Copy ${label}`);
    b.dataset.tip = `Copy · ${label}`;
    const img = document.createElement("img");
    img.alt = "";
    img.src = URL.createObjectURL(r.thumb || r.blob);
    const overlay = document.createElement("i");
    overlay.innerHTML = icon("copy");
    b.append(img, overlay);
    b.onclick = async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": toPng(r.blob) })]);
        keyDone(b);
        if (headLabel) {
          clearTimeout(headTimer);
          headLabel.textContent = "Copied to clipboard";
          headTimer = setTimeout(() => {
            headLabel.textContent = "Recent · click to copy";
          }, 1700);
        }
      } catch {
        b.dataset.tip = "Clipboard unavailable";
      }
    };
    gridEl.appendChild(b);
  });
  $("recent").hidden = false;
}

/** The controls of a recording that is going on. False when there is none. */
async function showRecording() {
  let now = await send({ type: "recording-now" });
  if (!now?.success || ["idle", "choosing"].includes(now.state)) return false;
  // The menu itself is in a film of the whole screen: "Stop" ends it before.
  const at = now.of === "monitor" ? now.seconds : undefined;
  const openedAt = performance.now();
  let since = performance.now();
  const button = $("recording-pause");
  const mute = $("recording-mute");
  const hide = $("recording-hide");
  /** A key that leaves the person's voice or face out for a while. */
  const away = (key, how, sign, name, leave, comeBack) => {
    key.hidden = !["on", "muted", "off", "coming"].includes(how);
    if (key.hidden || key.dataset.how === how) return;
    key.dataset.how = how;
    key.innerHTML = bead(sign);
    key.setAttribute("aria-pressed", String(how === "on"));
    key.setAttribute("aria-label", name);
    key.dataset.tip = how === "on" ? leave : comeBack;
  };
  const show = () => {
    const paused = now.state === "paused";
    const running = now.state === "recording" ? (performance.now() - since) / 1000 : 0;
    $("recording-time").textContent = clock(now.seconds + running);
    $("recording").dataset.state = now.state;
    const facts = [
      label({ area: "An area", monitor: "Whole screen", window: "A window", browser: "A tab" }[now.of] || "Whole tab", "indigo"),
      label(`${formatNumber(now.width)} × ${formatNumber(now.height)}`, "indigo"),
      label(now.sound ? "With sound" : "No sound", now.sound ? "teal" : "slate"),
      ...(now.voice === "lost" ? [label("Microphone gone", "amber")] : []),
      ...(now.face === "lost" ? [label("Camera missing", "amber")] : []),
      ...(now.bytes ? [label(formatBytes(now.bytes), "slate")] : []),
    ];
    $("recording-facts").replaceChildren(...facts);
    away(mute, now.voice, "mic", "Your voice", "Mute your voice", "Let your voice in again");
    away(hide, now.face, "webcam", "Your camera", "Hide yourself", "Show yourself again");
    button.disabled = $("recording-again").disabled = now.state === "ready";
    if (button.dataset.does === (paused ? "resume" : "pause")) return;
    button.dataset.does = paused ? "resume" : "pause";
    button.innerHTML = `${bead(paused ? "record" : "pause")}${paused ? "Resume" : "Pause"}`;
  };
  const tab = await chrome.tabs.get(now.tabId).catch(() => null);
  $("recording-of").textContent = now.wide ? "Go anywhere: it films on" : tab?.title || "";
  button.onclick = async () => {
    now = await send({ type: "offscreen-record", does: button.dataset.does });
    since = performance.now();
    show();
  };
  for (const [key, does] of [[mute, "mute"], [hide, "camera"]]) {
    key.onclick = async () => {
      now = await send({ type: "offscreen-record", does });
      since = performance.now();
      show();
    };
  }
  $("recording-stop").onclick = async () => {
    // Somebody who left the menu open for long was filming with it.
    send({ type: "offscreen-record", does: "stop", ...(performance.now() - openedAt < 10000 && { at }) });
    window.close();
  };
  // The first press asks, the second one does it.
  const sure = (key, sign, asks, does) => {
    key.innerHTML = bead(sign);
    key.onclick = async () => {
      if (!key.classList.contains("is-sure")) {
        key.classList.add("is-sure");
        key.innerHTML = `${white(sign)}<span>${asks}</span>`;
        setTimeout(() => {
          key.classList.remove("is-sure");
          key.innerHTML = bead(sign);
        }, 3000);
        return;
      }
      await send({ type: "offscreen-record", does });
      window.close();
    };
  };
  sure($("recording-drop"), "trash", "Throw away?", "discard");
  sure($("recording-again"), "restore", "Start over?", "again");
  show();
  setInterval(show, 200);
  // How large it is by now, and whether it was paused from the page.
  setInterval(async () => {
    const said = await send({ type: "recording-now" });
    if (!said?.success) return;
    if (said.state === "idle") return window.close();
    now = said;
    since = performance.now();
    show();
  }, 1000);
  $("actions").hidden = true;
  $("recording").hidden = false;
  $("recording-stop").focus();
  return true;
}

/** The clipboard in here, in place of everything else. */
let clips = null;
let clipsWanted = false;
/** Made ready out of sight, so that it never shows empty first and full after. */
function readyClips() {
  clips ||= (async () => {
    const box = $("clips");
    box.classList.add("is-coming");
    box.hidden = false;
    const { mountClipboard, openClipboardWindow } = await import("./src/clips/inside.js");
    const made = await mountClipboard(box, {
      left: () => window.close(),
      back: () => showClips(false),
      tools: [
        {
          label: "In a window of its own",
          icon: "external",
          onClick: async () => {
            await openClipboardWindow();
            window.close();
          },
        },
      ],
    });
    box.hidden = true;
    box.classList.remove("is-coming");
    return made;
  })();
  return clips;
}
async function showClips(on = true) {
  clipsWanted = on;
  const made = await readyClips();
  if (clipsWanted !== on) return;
  document.body.classList.toggle("has-clips", on);
  $("clips").hidden = !on;
  // It swells in, either way, and does not just change places.
  jellyIn(on ? $("clips") : document.querySelector(".popup-shell"), { shift: "0 14px" });
  if (on) made.show();
  else $("open-clipboard").focus();
}

async function init() {
  hydrateIcons();

  const view = new URLSearchParams(location.search).get("view");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  const goGallery = async () => {
    await send({ type: "open-gallery" });
    window.close();
  };
  // The Studio key opens Annotate Studio itself, empty and ready for any
  // image. Marking up the page you are on is "Annotate Page" in the list.
  const goStudio = async () => {
    await send({ type: "open-annotate" });
    window.close();
  };

  const recording = await showRecording();
  const why = recording || !tab ? "" : (await closedBecause(tab)) || (view === "refused" ? "other" : "");
  if (recording) {
    // Nothing else to say.
  } else if (view === "file-access" || why === "file") {
    showNotice({
      tone: "amber",
      glyph: "lock",
      title: "File access is off",
      sub: "Local files need one permission",
      body: "Turn on “Allow access to file URLs” for SwiftSelect, then reload this file to capture it.",
      actions: [
        cta({
          iconName: "settings",
          title: "Allow file access",
          detail: "Opens SwiftSelect's extension details",
          onClick: () => {
            chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
            window.close();
          },
        }),
      ],
    });
  } else if (why) {
    const tabs = await usableTabs({ not: tab?.id, windowId: tab?.windowId, incognito: !!tab?.incognito, most: 60, patience: 120 });
    const [title, sub] = why === "unloaded" && !navigator.onLine ? ["You are offline", "This page could not load."] : CLOSED[why] || CLOSED.other;
    const actions = tabs.length ? [openPages(tabs)] : [];
    if (!tabs.length) actions.push(cta({ iconName: "annotated", title: "Open the Studio", detail: "Mark up a picture", onClick: goStudio }));
    if (why === "unloaded" && tab?.id) {
      actions.push(
        cta({
          iconName: "reload",
          title: "Try to load it again",
          detail: hostOf(tab.url),
          onClick: async () => {
            await chrome.tabs.reload(tab.id);
            window.close();
          },
        }),
      );
    } else {
      actions.push(
        cta({
          iconName: "screen",
          title: "Record the screen",
          detail: "Works from any page",
          onClick: () => {
            send({ type: "record-screen", tabId: tab?.id });
            window.close();
          },
        }),
      );
    }
    showNotice({
      glyph: why === "unloaded" ? "globe" : why === "own" ? "tab" : "info",
      title,
      sub,
      head: tabs.length ? (tabs.length > 1 ? "Capture an open page instead" : "Capture your open page") : "",
      body: tabs.length ? "" : "No web page is open. Open any website, and SwiftSelect is ready there.",
      actions,
    });
  }

  // Names come from the one table of captures, keys as Chrome has them now.
  const [commands, { captureDelay }] = await Promise.all([chrome.commands.getAll().catch(() => []), getSettings()]);
  for (const btn of document.querySelectorAll(".action[data-mode]")) {
    const { menu, short = menu, command, mode } = ACTIONS.find((a) => a.mode === btn.dataset.mode);
    btn.querySelector(".action-text").textContent = mode === "timer" ? `${short} (${captureDelay || 3} s)` : short;
    const keys = commands.find((c) => c.name === command)?.shortcut;
    // Half-width rows have no room for keys; pointing at them says it.
    const room = btn.querySelector(".action-keys");
    if (keys && room) room.innerHTML = keysToHtml(keys);
    else btn.dataset.tip = keys ? `${menu} · ${keys}` : menu;
  }

  // All of it is there before it shows: nothing comes in late and pushes the
  // rest about. A very full Gallery may take its time, though.
  await Promise.race([renderRecent({ pictures: !why }), new Promise((done) => setTimeout(done, 260))]);
  const shell = document.querySelector(".popup-shell");
  shell.classList.add("is-ready");
  try {
    // A page it turns out to be shut out of says nothing about the next one.
    if (view || !why) localStorage.setItem(`popupHeight:${view || "page"}`, shell.offsetHeight);
  } catch {}

  // It is made ready when somebody goes for its key, not while the menu opens.
  if ($("actions").hidden) for (const type of ["pointerenter", "focus"]) $("open-clipboard").addEventListener(type, readyClips, { once: true });
  // The clipboard opens on the page. Where Chrome lets nothing in, and
  // while a tab is recorded, it opens in here instead.
  $("open-clipboard").addEventListener("click", async () => {
    if ($("actions").hidden) return showClips();
    await send({ type: "run-capture", mode: "clipboard", tabId: tab?.id });
    window.close();
  });
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await send({ type: "run-capture", mode: btn.dataset.mode, tabId: tab?.id });
      window.close();
    });
  });

  // Straight from the press, or Chrome does not open it.
  for (const [id, view] of [["open-side", ""], ["open-media", "media:image"], ["open-videos", "media:video"]]) {
    $(id).addEventListener("click", () => {
      chrome.sidePanel.open({ windowId: tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT }).catch(() => {});
      Promise.resolve(view && chrome.storage.session.set({ sideView: view })).then(() => window.close());
    });
  }
  $("open-settings").addEventListener("click", async () => {
    await send({ type: "open-settings" });
    window.close();
  });
  $("open-gallery").addEventListener("click", goGallery);
  $("open-studio")?.addEventListener("click", goStudio);
  $("open-convert").addEventListener("click", async () => {
    await send({ type: "open-convert" });
    window.close();
  });
  $("recent-all").addEventListener("click", goGallery);

  // Arrow keys move between actions (no single-key shortcuts here).
  const actionEls = [...document.querySelectorAll(".action")];
  document.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if ($("actions").hidden) return;
    e.preventDefault();
    const i = actionEls.indexOf(document.activeElement);
    const next = e.key === "ArrowDown" ? (i + 1) % actionEls.length : (Math.max(i, 0) - 1 + actionEls.length) % actionEls.length;
    actionEls[next].focus();
  });
}

init().finally(() => document.querySelector(".popup-shell").classList.add("is-ready"));
