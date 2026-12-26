/**
 * Toolbar popup.
 *
 * Normally a quick-action menu. On pages Chrome will not let extensions
 * capture, it becomes a clear notice with a way out: capture the last
 * normal tab in this window instead. The popup never captures anything
 * itself; it asks the service worker and closes, so it cannot end up in
 * the screenshot. While a tab is recorded it holds the controls instead.
 */
import { keyDone } from "./src/doneKey.js";
import { getSettings } from "./src/settings.js";
import { ACTIONS } from "./src/actions.js";
import { listCaptures, isText } from "./src/storage.js";
import { white } from "./src/icons/index.js";
import { bead, icon, hydrateIcons, formatNumber, send } from "./src/pageKit.js";
import { clock, isRecording } from "./src/record/video.js";
import { label } from "./src/labels.js";
import { formatBytes, isRestrictedUrl, keysToHtml, toPng } from "./src/shared.js";

const $ = (id) => document.getElementById(id);

function pageName(url) {
  if (!url) return "This page";
  if (url.startsWith("chrome-extension://")) return "An extension page";
  if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(url)) return "The Chrome Web Store";
  const m = /^(chrome|edge|about|devtools|view-source):\/*([^/?#]*)/i.exec(url);
  return m ? `${m[1]}://${m[2]}` : "This page";
}

/** Last normal tab in this window, remembered by the service worker. */
async function lastCapturableTab(windowId, not = 0) {
  try {
    const stored = (await chrome.storage.session.get([`lastTab:${windowId}`, "lastTab"])) || {};
    for (const id of [stored[`lastTab:${windowId}`], stored.lastTab]) {
      if (typeof id !== "number" || id === not) continue;
      const tab = await chrome.tabs.get(id).catch(() => null);
      if (tab && !isRestrictedUrl(tab.url || "")) return tab;
    }
  } catch {}
  return null;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

async function showNotice({ glyph, title, sub, body, actions }) {
  $("notice-glyph").innerHTML = bead(glyph, "", "amber");
  $("notice-title").textContent = title;
  $("notice-sub").textContent = sub;
  $("notice-body").textContent = body;
  $("notice-actions").replaceChildren(...actions);
  $("notice").hidden = false;
  $("actions").hidden = true;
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

async function renderRecent() {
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
  if (!latest.length) return;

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
  if (on) made.show();
  else $("open-clipboard").focus();
}

async function init() {
  hydrateIcons();

  const view = new URLSearchParams(location.search).get("view");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || "";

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

  if (await showRecording()) {
    // Nothing else to say.
  } else if (view === "file-access" || (url.startsWith("file://") && !(await chrome.extension.isAllowedFileSchemeAccess()))) {
    showNotice({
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
  } else if (view === "restricted" || view === "refused" || isRestrictedUrl(url)) {
    // With no tab to fall back on, the Studio is the way out. The Gallery and
    // the clipboard have their keys below, on every page.
    const target = await lastCapturableTab(tab?.windowId, tab?.id);
    const actions = [];
    if (target) {
      actions.push(
        cta({
          iconName: "tab",
          title: "Capture your last tab",
          detail: [...new Set([target.title, hostOf(target.url)])].filter(Boolean).join(" · "),
          onClick: async () => {
            await send({ type: "run-capture", mode: "region", tabId: target.id });
            window.close();
          },
        }),
      );
    } else actions.push(cta({ iconName: "annotated", title: "Open the Studio", detail: "Mark up a picture", onClick: goStudio }));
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
    showNotice({
      glyph: "lock",
      title: "Can't capture this page",
      sub: pageName(url),
      body:
        view === "refused"
          ? "Chrome does not let extensions work here. The page may not have loaded, or your organisation keeps it closed. Reload it and try again."
          : "Chrome protects its own pages and the Web Store from every extension. Switch to a normal web page and SwiftSelect works as usual.",
      actions,
    });
  }

  // Names come from the one table of captures, keys as Chrome has them now.
  const [commands, { captureDelay }] = await Promise.all([chrome.commands.getAll().catch(() => []), getSettings()]);
  for (const btn of document.querySelectorAll(".action")) {
    const { menu, short = menu, command, mode } = ACTIONS.find((a) => a.mode === btn.dataset.mode);
    btn.querySelector(".action-text").textContent = mode === "timer" ? `${short} (${captureDelay || 3} s)` : short;
    const keys = commands.find((c) => c.name === command)?.shortcut;
    // Half-width rows have no room for keys; pointing at them says it.
    const room = btn.querySelector(".action-keys");
    if (keys && room) room.innerHTML = keysToHtml(keys);
    else btn.title = keys ? `${menu} (${keys})` : menu;
  }

  renderRecent();

  if ($("actions").hidden) readyClips();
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
    const next = e.key === "ArrowDown" ? (i + 1) % actionEls.length : (i - 1 + actionEls.length) % actionEls.length;
    actionEls[next].focus();
  });
}

init();
