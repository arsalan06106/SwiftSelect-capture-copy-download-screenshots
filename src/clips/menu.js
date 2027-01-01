/**
 * The clipboard's overflow menu: every setting that is about it, and what is
 * wanted rarely. Only what concerns all of SwiftSelect is on the Settings page.
 * A popover, so Chrome puts it above everything, closes it on a press
 * elsewhere and on Escape, and gives the focus back.
 */
import { bead } from "../icons/index.js";
import { make } from "./parts.js";
import { glide, jellyIn } from "../jelly.js";
import { CLIP_DAYS_CHOICES, CLIP_MOST_CHOICES } from "../settings.js";

const SIGN = { settings: "settings", clear: "trash", close: "close" };
const item = (id, words, more = "") => `<button type="button" role="${more ? "menuitemcheckbox" : "menuitem"}" data-do="${id}">${more ? "" : bead(SIGN[id], "clip-glyph")}<span>${words}</span>${more}</button>`;

const FLIPS = { clipShelf: "On every page", clipAll: "Remember copies", clipOutside: "From other apps, too", clipFly: "Copies fly in" };
const HINTS = { clipOutside: "What you copy in other programs comes in when you are back in Chrome" };
const DAYS = { 1: ["1 d", "One day"], 7: ["7 d", "A week"], 30: ["30 d", "A month"], 90: ["90 d", "Three months"], 0: ["All", "Until you clear them"] };
const choice = (key, name, all) => `<div class="clip-choice"><b id="clip-l-${key}">${name}</b><div class="ss-read-ways" role="radiogroup" aria-labelledby="clip-l-${key}" data-key="${key}">${all.map(([value, words, says]) => `<button type="button" role="menuitemradio" data-value="${value}" data-tip="${says}" aria-label="${says}">${words}</button>`).join("")}</div></div>`;

/** `change(patch)` saves settings; `flip(what)` those that ask something first. */
export function createMenu(opener, { settings, change, flip, clear, open, close }) {
  const menu = make(
    "div",
    "clip-menu",
    Object.entries(FLIPS)
      .map(([key, words]) => item(key, words, '<i class="ss-switch"></i>'))
      .join("") +
      "<hr>" +
      choice("clipMost", "Keep the newest", CLIP_MOST_CHOICES.map((n) => [n, n, `The newest ${n}`])) +
      choice("clipDays", "Keep them for", CLIP_DAYS_CHOICES.map((n) => [n, ...DAYS[n]])) +
      "<hr>" +
      item("settings", "All settings") +
      item("clear", "Clear") +
      "<hr>" +
      item("close", "Close the clipboard"),
  );
  if (!close) for (const el of [menu.lastElementChild, menu.lastElementChild.previousElementSibling]) el.remove(); // it is not on a page
  menu.popover = "auto";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Clipboard options");
  opener.popoverTargetElement = menu;
  opener.setAttribute("aria-haspopup", "menu");
  opener.setAttribute("aria-expanded", "false");
  for (const [key, says] of Object.entries(HINTS)) menu.querySelector(`[data-do="${key}"]`).dataset.tip = says;
  const items = [...menu.querySelectorAll("button")];
  const wipe = menu.querySelector('[data-do="clear"]');
  let loose = 0; // entries that would go
  let sure = 0;

  function draw() {
    const now = settings() || {};
    for (const b of menu.querySelectorAll("[role=menuitemcheckbox]")) b.setAttribute("aria-checked", String(!!now[b.dataset.do]));
    menu.querySelector('[data-do="clipOutside"]').disabled = !now.clipAll;
    for (const group of menu.querySelectorAll("[data-key]")) {
      for (const b of group.querySelectorAll("[data-value]")) b.setAttribute("aria-checked", String(b.dataset.value === String(now[group.dataset.key])));
      if (menu.matches(":popover-open")) glide(group, group.querySelector('[aria-checked="true"]'));
    }
    wipe.disabled = !loose;
    wipe.classList.toggle("is-sure", !!sure);
    wipe.querySelector("span").textContent = sure ? `Clear ${loose === 1 ? "one entry" : `${loose} entries`}?` : "Clear";
  }
  const unsure = () => {
    clearTimeout(sure);
    sure = 0;
    draw();
  };

  // Not hidden and shown again by two hands: the opener is the popover's own.
  menu.addEventListener("beforetoggle", (e) => e.newState === "open" && unsure());
  menu.addEventListener("toggle", (e) => {
    const on = e.newState === "open";
    opener.setAttribute("aria-expanded", String(on));
    if (!on) return;
    draw(); // the drops find their place once it is there
    const at = opener.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = menu;
    const left = Math.max(8, Math.min(at.left + at.width / 2 - w / 2, document.documentElement.clientWidth - w - 8));
    const below = at.bottom + 8 + h < innerHeight - 8;
    Object.assign(menu.style, { left: `${left}px`, top: `${below ? at.bottom + 8 : Math.max(8, at.top - 8 - h)}px`, transformOrigin: `${at.left + at.width / 2 - left}px ${below ? 0 : h}px`, visibility: "visible" });
    jellyIn(menu, { from: "0.6 0.4", duration: 560 });
    if (opener.matches(":focus-visible")) items[0].focus();
  });
  menu.addEventListener("keydown", (e) => {
    const shown = items.filter((b) => !b.disabled);
    const at = shown.indexOf(menu.getRootNode().activeElement);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at < 0 ? -1 : at - 1, ArrowLeft: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    shown.at(to === shown.length ? 0 : to).focus();
  });
  menu.addEventListener("click", (e) => {
    const pressed = e.target.closest("button");
    const what = pressed?.dataset.do;
    const group = pressed?.closest("[data-key]");
    if (group) change({ [group.dataset.key]: Number(pressed.dataset.value) });
    else if (FLIPS[what]) flip(what);
    else if (what === "settings") {
      menu.hidePopover();
      open();
    } else if (what === "close") {
      menu.hidePopover();
      close();
    } else if (what === "clear") {
      // Asked once more on the same key; it cannot be undone.
      if (!sure) {
        sure = setTimeout(unsure, 4000);
        return draw();
      }
      menu.hidePopover();
      clear();
    }
  });

  return {
    el: menu,
    isOpen: () => menu.matches(":popover-open"),
    close: () => menu.isConnected && menu.matches(":popover-open") && menu.hidePopover(),
    /** The settings, or how many entries a Clear would take, have changed. */
    tell(count = loose) {
      loose = count;
      draw();
    },
  };
}
