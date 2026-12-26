/**
 * The clipboard inside SwiftSelect itself: in the menu of its icon, and in a
 * small window of its own that can stay beside any page. It is for the pages
 * Chrome keeps every extension out of, where the glass at the edge
 * (shelf.js) cannot be. The same card, the same entries, the same looks.
 */
import { bead } from "../icons/index.js";
import { createCard } from "./card.js";
import { createMenu } from "./menu.js";
import { button, make } from "./parts.js";
import { getSettings, setSettings } from "../settings.js";
import { sendMessage } from "../shared.js";
import { softKeys } from "../jelly.js";

/**
 * Fills `parent`. `tools` are more keys for its head: [{ label, icon, onClick }];
 * `back` puts the menu back it was opened from; `left` is told when an entry
 * has been opened elsewhere. It moves nothing by itself: where it is made out of
 * sight, it is there in one piece when it is shown.
 */
export async function mountClipboard(parent, { tools = [], back = null, left = () => {} } = {}) {
  let settings = await getSettings();
  const host = make("div", "clips-inside");
  const root = host.attachShadow({ mode: "open" });
  const looks = Object.assign(document.createElement("link"), { rel: "stylesheet", href: chrome.runtime.getURL("src/clips/shelf.css") });
  const dressed = new Promise((resolve) => (looks.onload = looks.onerror = resolve));
  const glass = make("div", "clip is-inside is-still");
  glass.dataset.state = "open";
  glass.dataset.dock = "right";
  root.append(looks, glass);
  parent.append(host);
  await dressed;

  const card = createCard({
    settings: () => settings,
    root,
    can: ["annotate"],
    left,
    async into(clip, how) {
      await sendMessage({ type: "clips-into", id: clip.id, into: how });
      left();
    },
  });
  if (back) {
    const key = button("clip-round clip-back", "Back", bead("prev"));
    key.addEventListener("click", back);
    card.head.prepend(key);
  }
  for (const { label, icon, onClick } of tools) {
    const key = button("clip-round", label, bead(icon));
    key.addEventListener("click", onClick);
    card.tools.append(key);
  }
  const more = button("clip-round clip-more", "More", bead("more"));
  more.dataset.hue = more.firstElementChild.dataset.hue; // lit in it
  card.tools.append(more);
  const menu = createMenu(more, {
    settings: () => settings,
    clear: () => sendMessage({ type: "clips-clear" }),
    open: async () => {
      await sendMessage({ type: "open-settings", hash: "clip-shelf" });
      left();
    },
    flip(what) {
      if (what === "clipFly") return setSettings({ clipFly: !settings.clipFly });
      if (what === "clipAll") return settings.clipAll ? setSettings({ clipAll: false, clipAsked: true }) : card.allow();
      setSettings(settings.clipShelf ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true });
    },
  });
  glass.append(card.el, menu.el);
  softKeys(root);
  root.addEventListener("keydown", (e) => {
    if (card.onKey(e)) e.stopPropagation();
    else if (e.key === "Escape" && back && !menu.isOpen()) {
      e.preventDefault(); // not the whole menu
      back();
    }
  });

  const dress = () => glass.classList.toggle("qs-theme-glass-dark", document.documentElement.dataset.theme === "dark");
  dress();
  new MutationObserver(dress).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  const { clipAsked, clipReadAsked } = await chrome.storage.local.get(["clipAsked", "clipReadAsked"]);
  card.asking({ asked: !!clipAsked, askedRead: !!clipReadAsked });
  const tell = () => menu.tell(card.clips.filter((c) => !c.kept).length);
  await card.refresh();
  tell();
  card.draw();
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    if (changes.clipShelf || changes.clipAll || changes.clipFly) {
      settings = await getSettings();
      menu.tell();
      card.drawAsk();
    }
    if (!changes.clipsAt) return;
    card.update((await card.refresh()) || {});
    tell();
  });
  return { host, card, show: () => card.first()?.focus({ preventScroll: true }), swellIn: card.swellIn };
}

/** In a window of its own; the one that is open already comes to the front. */
export async function openClipboardWindow() {
  const url = chrome.runtime.getURL("clipboard.html");
  const [there] = await chrome.tabs.query({ url }).catch(() => []);
  if (there) {
    await chrome.windows.update(there.windowId, { focused: true });
    return;
  }
  const width = 384;
  const height = 620;
  const now = await chrome.windows.getLastFocused().catch(() => null);
  const place = now?.width ? { left: Math.max(0, now.left + now.width - width - 24), top: Math.max(0, now.top + 96) } : {};
  await chrome.windows.create({ url, type: "popup", width, height, ...place });
}
