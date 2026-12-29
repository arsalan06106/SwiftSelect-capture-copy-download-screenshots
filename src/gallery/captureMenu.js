/**
 * "Capture" in the Gallery. There is nothing to capture on this page itself,
 * so it asks which open page is meant: those SwiftSelect can work on
 * (src/usableTabs.js), by their own icons, and what works from anywhere.
 */
import { bead, send, siteIcon, toast } from "../pageKit.js";
import { placePopover } from "../shared.js";
import { siteName } from "../siteIcons.js";
import { usableTabs } from "../usableTabs.js";

const row = (glyph, name, sub = "") => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "popup-tab";
  b.setAttribute("role", "menuitem");
  b.innerHTML = `<span class="popup-tab-ic">${bead(glyph)}</span><span><b></b><small></small></span>`;
  b.querySelector("b").textContent = name;
  b.querySelector("small").textContent = sub;
  return b;
};

/** `key` opens it; `add()` lets somebody choose files of their own. Gives { open }. */
export function mountCaptureMenu(key, { add }) {
  const menu = document.createElement("div");
  menu.className = "issues-pop is-portaled glass glass-dense capture-pop";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "What to capture");
  document.body.append(menu);
  let from = null;

  function close({ focus = false } = {}) {
    if (!from) return;
    menu.classList.remove("is-open");
    from.setAttribute("aria-expanded", "false");
    if (focus) from.focus();
    from = null;
  }

  async function open(opener = key) {
    if (from) return close();
    from = opener;
    opener.setAttribute("aria-expanded", "true");
    const me = await chrome.tabs.getCurrent();
    const pages = (await usableTabs({ not: me?.id, windowId: me?.windowId, incognito: !!me?.incognito })).slice(0, 8);
    if (from !== opener) return;
    const head = document.createElement("p");
    head.className = "capture-pop-head";
    head.textContent = pages.length ? "Capture an open page" : "No web page is open";
    const list = document.createElement("div");
    list.className = "capture-pop-list";
    list.append(
      ...pages.map((tab) => {
        const b = row("globe", tab.title || siteName(tab.url), siteName(tab.url) || "The practice page");
        siteIcon(b.querySelector(".popup-tab-ic"), tab.favIconUrl);
        b.addEventListener("click", async () => {
          close();
          const said = await send({ type: "run-capture", mode: "region", tabId: tab.id });
          if (!said?.success) toast("That page could not be captured. Load it again and try once more.", { type: "info", icon: "info", duration: 4200 });
        });
        return b;
      }),
    );
    const more = document.createElement("div");
    more.className = "capture-pop-more";
    const film = row("record", "Record the screen", "Any window, or all of it");
    film.addEventListener("click", () => {
      close();
      send({ type: "record-screen", tabId: me?.id });
    });
    const files = row("download", "Add images", "From this computer, or paste them");
    files.addEventListener("click", () => {
      close();
      add();
    });
    more.append(film, files);
    menu.replaceChildren(head, list, more);
    placePopover(menu, opener.getBoundingClientRect(), { gap: 12, margin: 14 });
    menu.classList.add("is-open");
    menu.querySelector("button")?.focus({ preventScroll: true, focusVisible: false });
  }

  key.addEventListener("click", (e) => {
    e.stopPropagation();
    open();
  });
  menu.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") {
      e.stopPropagation();
      return close({ focus: true });
    }
    if (!step) return;
    e.preventDefault();
    const all = [...menu.querySelectorAll("button")];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  });
  document.addEventListener("pointerdown", (e) => {
    if (from && !menu.contains(e.target) && !from.contains(e.target)) close();
  });
  addEventListener("resize", () => close(), { passive: true });
  return { open };
}
