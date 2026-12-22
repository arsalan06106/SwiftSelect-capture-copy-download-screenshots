/**
 * Toolbar popup.
 *
 * Normally a quick-action menu. On pages Chrome will not let extensions
 * capture, it becomes a clear notice with a way out: capture the last
 * normal tab in this window instead. The popup never captures anything
 * itself; it asks the service worker and closes, so it cannot end up in
 * the screenshot.
 */
import { getSettings } from "./src/settings.js";
import { ACTIONS } from "./src/actions.js";
import { listCaptures } from "./src/storage.js";
import { icon, hydrateIcons, formatNumber, send } from "./src/pageKit.js";
import { isRestrictedUrl, keysToHtml } from "./src/shared.js";

const $ = (id) => document.getElementById(id);

function pageName(url) {
  if (!url) return "This page";
  if (url.startsWith("chrome-extension://")) return "An extension page";
  if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(url)) return "The Chrome Web Store";
  const m = /^(chrome|edge|about|devtools|view-source):\/*([^/?#]*)/i.exec(url);
  return m ? `${m[1]}://${m[2]}` : "This page";
}

/** Last normal tab in this window, remembered by the service worker. */
async function lastCapturableTab(windowId) {
  try {
    const stored = (await chrome.storage.session.get([`lastTab:${windowId}`, "lastTab"])) || {};
    for (const id of [stored[`lastTab:${windowId}`], stored.lastTab]) {
      if (typeof id !== "number") continue;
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
  $("notice-glyph").innerHTML = icon(glyph);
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
  b.innerHTML = `<span class="ss-notice-main-ic">${icon(iconName)}</span><span class="ss-notice-main-text"><b></b><small></small></span><span class="ss-notice-main-go">${icon("arrow")}</span>`;
  b.querySelector("b").textContent = title;
  b.querySelector("small").textContent = detail;
  b.onclick = onClick;
  return b;
}

/** Quieter ways out: glass keys, side by side under the main one. */
function link(text, onClick, iconName = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ss-notice-alt";
  if (iconName) b.innerHTML = icon(iconName);
  const label = document.createElement("span");
  label.textContent = text;
  b.append(label);
  b.onclick = onClick;
  return b;
}

async function renderRecent() {
  let records = [];
  try {
    records = (await listCaptures()).filter((r) => !r.deletedAt);
  } catch {}
  if (records.length) {
    $("gallery-count").textContent = formatNumber(records.length);
    $("gallery-count").hidden = false;
  }
  const latest = records.slice(0, 3);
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
        overlay.innerHTML = icon("check");
        b.classList.add("is-copied");
        if (headLabel) {
          clearTimeout(headTimer);
          headLabel.textContent = "Copied to clipboard";
          headTimer = setTimeout(() => {
            headLabel.textContent = "Recent · click to copy";
          }, 1400);
        }
        setTimeout(() => {
          overlay.innerHTML = icon("copy");
          b.classList.remove("is-copied");
        }, 1300);
      } catch {
        b.dataset.tip = "Clipboard unavailable";
      }
    };
    gridEl.appendChild(b);
  });
  $("recent").hidden = false;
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

  if (view === "file-access" || (url.startsWith("file://") && !(await chrome.extension.isAllowedFileSchemeAccess()))) {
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
  } else if (view === "restricted" || isRestrictedUrl(url)) {
    const target = await lastCapturableTab(tab?.windowId);
    const actions = [];
    if (target) {
      actions.push(
        cta({
          iconName: "tab",
          title: "Capture your last tab",
          detail: `${target.title || hostOf(target.url)} · ${hostOf(target.url)}`,
          onClick: async () => {
            await send({ type: "run-capture", mode: "region", tabId: target.id });
            window.close();
          },
        }),
      );
    }
    // With no tab to fall back on, the Studio is the way out: it becomes
    // the main (coloured) key instead of a quiet one.
    const row = document.createElement("div");
    row.className = "ss-notice-row";
    if (target) {
      row.append(link("Studio", goStudio, "annotated"), link("Gallery", goGallery, "gallery"));
    } else {
      actions.push(cta({ iconName: "annotated", title: "Annotate Studio", detail: "Mark up any image", onClick: goStudio }));
      row.append(link("Open Gallery instead", goGallery, "gallery"));
    }
    actions.push(row);
    showNotice({
      glyph: "lock",
      title: "Can't capture this page",
      sub: pageName(url),
      body: "Chrome protects its own pages and the Web Store from every extension. Switch to a normal web page and SwiftSelect works as usual.",
      actions,
    });
  }

  // Names come from the one table of captures, keys as Chrome has them now.
  const [commands, { captureDelay }] = await Promise.all([chrome.commands.getAll().catch(() => []), getSettings()]);
  for (const btn of document.querySelectorAll(".action")) {
    const { menu, command, mode } = ACTIONS.find((a) => a.mode === btn.dataset.mode);
    btn.querySelector(".action-text").textContent = mode === "timer" ? `${menu} (${captureDelay || 3} s)` : menu;
    const keys = commands.find((c) => c.name === command)?.shortcut;
    if (keys) btn.querySelector(".action-keys").innerHTML = keysToHtml(keys);
  }

  renderRecent();

  document.querySelectorAll(".action").forEach((btn) => {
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
