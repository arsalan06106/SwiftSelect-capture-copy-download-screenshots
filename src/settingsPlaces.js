/**
 * The Settings page beside its rows: the list of its sections, which follows
 * what is being read, a search through all of them, the smart features'
 * own controls, and the ways on at its end.
 */
import { bead } from "./pageKit.js";
import { LINKS } from "./links.js";
import { getSettings, wantsCopy, wantsDownload } from "./settings.js";
import { bindForm, hideForm, speedForm } from "./smart/forms.js";
import { openFeedback } from "./gallery/feedback.js";

const $ = (id) => document.getElementById(id);
const SHORT = { "Hide private details": "Hide details", "Video speed and save": "Videos", "Save voice messages": "Voice messages", "Gallery and storage": "Storage", "More of SwiftSelect": "More" };
/** In the side panel these have a page with more to it than the rows here: a dial, what is on the page now. */
const PAGES = { "set-hide": "hide:hideLive", "set-speed": "hide:videoSpeed", "set-voice": "hide:voiceSave" };
const onOff = (on) => (on ? "On" : "Off");

const either = (...all) => all.filter(Boolean).join(", ");
const upper = (s) => s && s[0].toUpperCase() + s.slice(1);
/** What each section is set to, in two or three words: under its name in the side panel. */
const STATE = {
  "set-general": (s) => `${upper(s.userTheme)}, ${s.uiColour}`,
  "set-capture": (s) => (s.captureDelay ? `After ${s.captureDelay} seconds` : `At once, ${s.captureSpeed}`),
  "set-after": (s) => upper(either(wantsCopy(s.outputDestination) && "copy", wantsDownload(s.outputDestination) && "file", s.saveToGallery && "gallery")) || "Only shown",
  "set-record": (s) => upper(either(s.recordSound && "sound", s.recordVoice && "voice", s.recordCamera && "camera")) || "Picture only",
  "set-clips": (s) => (s.clipAll ? "Keeps copies" : s.clipShelf ? "On every page" : "Off"),
  "set-hide": (s) => onOff(s.hideLive),
  "set-speed": (s) => onOff(s.videoSpeed),
  "set-voice": (s) => onOff(s.voiceSave),
  "set-media": (s) => (s.imageKey ? "Save button on" : `In ${s.imageFolder || "Downloads"}`),
  "set-storage": (s) => (s.retentionDays ? `Kept ${s.retentionDays} days` : "Kept for good"),
  shortcuts: (s) => (s.toolbarShortcuts ? "Toolbar, too" : "On any page"),
  "set-more": () => "Tour, guide, ideas",
};

const FOLDERS = [["gif-folder", "gifFolder"], ["image-folder", "imageFolder"]];

export function mountPlaces() {
  const view = $("settings-view");
  const page = view.closest(".side-view") || view; // what scrolls: in the side panel, all of it
  const shell = view.querySelector(".settings-shell");
  // In the side panel the list is the first page, and each section one of its own.
  const single = page !== view;
  const groups = [...shell.querySelectorAll(":scope > .group")];

  const smart = bindForm(shell, (s) => {
    for (const [id, key] of FOLDERS) if (document.activeElement !== $(id)) $(id).value = s[key];
    $("set-hide-form").classList.toggle("is-asleep", !s.hideLive);
    $("set-speed-form").classList.toggle("is-asleep", !s.videoSpeed);
  });
  hideForm($("set-hide-form"));
  speedForm($("set-speed-form"));
  for (const [id, key] of FOLDERS) {
    $(id).addEventListener("change", async (e) => {
      smart.save({ [key]: e.target.value });
      e.target.value = (await getSettings())[key];
    });
  }
  $("set-side").addEventListener("click", async () => chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT }).catch(() => {}));
  shell.addEventListener("click", (e) => {
    const more = e.target.closest("[data-more]")?.dataset.more;
    if (!more) return;
    if (more === "tour") chrome.tabs.create({ url: "welcome.html" });
    else if (more === "feedback") openFeedback({ dark: document.documentElement.dataset.theme === "dark" });
    else chrome.tabs.create({ url: LINKS[more] });
  });

  // ─── The list ───
  const places = $("set-places");
  for (const g of groups) {
    const title = g.querySelector(".group-title");
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.to = g.id;
    const sign = title.querySelector(".ssi-bead"); // the Gallery has drawn it already
    b.innerHTML = `${sign ? sign.outerHTML : bead(title.querySelector("[data-icon]").dataset.icon)}<span></span>`;
    b.lastElementChild.textContent = SHORT[title.textContent.trim()] || title.textContent.trim();
    const head = g.previousElementSibling?.classList.contains("set-head") && g.previousElementSibling.querySelector("h2").textContent;
    if (head) places.append(Object.assign(document.createElement("h3"), { textContent: head }));
    places.append(b);
  }
  let pressed = 0;
  let open = "";
  if (single) {
    for (const [id, page] of Object.entries(PAGES)) places.querySelector(`[data-to="${id}"]`).dataset.go = page;
    for (const b of places.querySelectorAll("button")) {
      b.dataset.soft = "";
      b.append(document.createElement("small"));
    }
    const tell = async () => {
      const s = await getSettings();
      for (const b of places.querySelectorAll("button")) b.lastElementChild.textContent = STATE[b.dataset.to]?.(s) || "";
    };
    tell();
    chrome.storage.onChanged.addListener((_, area) => area === "local" && tell());
  }
  const light = (id) => {
    for (const b of places.querySelectorAll("button")) b.toggleAttribute("aria-current", b.dataset.to === id);
    const b = places.querySelector("[aria-current]");
    if (!single && b && places.scrollWidth > places.clientWidth) places.scrollTo({ left: b.offsetLeft - places.clientWidth / 2 + b.offsetWidth / 2, behavior: "smooth" });
  };
  /** The list, the open section alone, or all of them while something is looked for. */
  const only = (all = false) => {
    view.classList.toggle("is-home", !all && !open);
    view.classList.toggle("is-single", !all && !!open);
    for (const g of groups) g.classList.toggle("is-elsewhere", !all && g.id !== open);
    $("set-top").hidden = all || !open;
    if (open) $("set-here").textContent = places.querySelector(`[data-to="${open}"] > span`)?.textContent || "";
  };
  let was = 0; // how far down the list was
  const enter = (id) => {
    const from = open;
    if (id && !open) was = page.scrollTop;
    open = id;
    page.style.setProperty("--way", id ? "22px" : "-22px");
    only();
    page.scrollTo({ top: id ? 0 : was });
    // The keyboard goes along: to the way back, and back to where it was.
    (id ? $("set-back") : places.querySelector(`[data-to="${from}"]`))?.focus({ preventScroll: true, focusVisible: false });
  };
  places.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    pressed = Date.now();
    if (!single) light(b.dataset.to);
    if (single) return b.dataset.go || enter(b.dataset.to);
    $(b.dataset.to).scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  const follow = () => {
    if (Date.now() - pressed < 900) return;
    const line = page.getBoundingClientRect().top + 160;
    const end = page.scrollTop + page.clientHeight > page.scrollHeight - 8;
    const seen = groups.filter((g) => !g.hidden);
    light((end ? seen.at(-1) : seen.findLast((g) => g.getBoundingClientRect().top < line) || seen[0])?.id);
  };
  if (single) {
    only();
    $("set-back").addEventListener("click", () => enter(""));
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !open || e.defaultPrevented || !page.checkVisibility() || e.target.matches("input") || document.querySelector("dialog[open]")) return;
      enter("");
    });
  } else {
    page.addEventListener("scroll", follow, { passive: true });
    follow();
  }

  // ─── The search: rows that do not have the words are out of the way ───
  $("set-search").addEventListener("input", (e) => {
    const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    const has = (el) => words.every((w) => el.textContent.toLowerCase().includes(w));
    let any = false;
    for (const g of groups) {
      const whole = !words.length || has(g.querySelector(".group-title"));
      let some = whole;
      for (const row of g.querySelectorAll(":scope > :not(.group-title), .is-asleep > *, #set-hide-form > *, #set-speed-form > *")) {
        const on = whole || has(row);
        row.classList.toggle("is-unasked", !on);
        some ||= on;
      }
      g.hidden = !some;
      any ||= some;
    }
    for (const h of shell.querySelectorAll(".set-head")) h.hidden = !!words.length;
    $("set-none").hidden = any;
    if (!single) return follow();
    only(!!words.length);
  });
}
