/**
 * Settings tab of the toolbar's panel. Left what SwiftSelect does on the pages
 * themselves, a switch for each. The two that have more to set have a key under
 * their name that says so, and how they stand; it opens a sheet of their own
 * over the list (panelPage.js), with a way back. Right how
 * SwiftSelect looks. How a capture is made is in the Capture tab.
 */
import { pickToolbarLook } from "./capture/utils.js";
import { bead, icon } from "./icons/index.js";
import { FLOW, glide, reducedMotion } from "./jelly.js";
import { bindSettings, choices, row } from "./panelKit.js";
import { mountFeature } from "./panelPage.js";
import { leaveFor } from "./peek.js";
import { HIDE } from "./smart/settings.js";

/** Its setting, sign, name, what it does; `more`: there is a sheet with the rest. */
const ON_PAGES = [
  ["hideLive", "hide", "Hide private details", "Emails, numbers and names are blurred on the page, before you capture, record or share it.", true],
  ["videoSpeed", "speed", "Video speed and save", "On the video itself: set its speed before you record it, take a frame of it, or save it.", true],
  ["imageKey", "download", "Save button on images", "Point at an image: a button in its corner saves it in full size."],
  ["voiceSave", "mic", "Save voice messages", "Point at one in Messenger, Instagram or Telegram: a key to save it comes beside it."],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied and pinned, at the edge of every page."],
];
const onPage = ([key, sign, name, says, more]) => `<div class="qs-set-line"><span class="qs-set-name">${bead(sign)}<b>${name}</b></span>
  <button type="button" class="ss-switch" role="switch" data-toggle="${key}" data-name="${name}" data-says="${says}" aria-label="${name}"></button></div>${more ? `<button type="button" class="qs-set-more" data-open="${key}" aria-label="Options of ${name}"><span></span><b>Options</b>${icon("chevron")}</button>` : ""}`;
/** How the two stand, in the words of their sheets. */
const STANDS = {
  hideLive: (s) => {
    const [n, all] = [s.hideKinds.length, Object.keys(HIDE).length];
    return `${n === all ? `All ${n}` : `${n} of ${all}`} kinds, ${s.hideLook === "solid" ? "covered" : "blurred"}`;
  },
  videoSpeed: () => "Speeds, badge and keys",
};

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-set-all">
      <section class="qs-pn-sheet" aria-labelledby="qs-set-pages"><h3 id="qs-set-pages">On web pages</h3>${ON_PAGES.map(onPage).join("")}</section>
      <section class="qs-pn-sheet" aria-labelledby="qs-set-look"><h3 id="qs-set-look">Look and keys</h3>
        ${row("Theme", "", choices("userTheme", "Theme", [["light", "Light"], ["dark", "Dark"], ["system", "Auto"]]))}
        ${row("Color", "", choices("uiColour", "Color", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]]))}
        <div class="qs-set-line"><span class="qs-set-name"><b>Letters on the toolbar</b></span><button type="button" class="ss-switch" role="switch" data-toggle="toolbarShortcuts" data-name="Letters on the toolbar" data-says="While it is open, one letter is enough: W for text, A to annotate." aria-label="Letters on the toolbar"></button></div>
        <button type="button" class="qs-set-line" data-do="all"><span class="qs-set-name"><b>All settings</b></span>${icon("external")}</button>
      </section>
    </div>
    <div class="qs-set-one" hidden></div>`;
  const [all, one] = root.children;
  const on = (s) => s.clipShelf && !s.clipClosed;
  bindSettings(all, {
    read: { clipShelf: on },
    write: { clipShelf: (s) => (on(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) },
    render(now) {
      for (const [key, says] of Object.entries(STANDS)) all.querySelector(`[data-open="${key}"] > span`).textContent = says(now);
    },
    saved(patch) {
      if (!("uiColour" in patch)) return;
      // Show the change on this toolbar straight away.
      const guide = root.closest(".qs-guide");
      setTimeout(() => guide && (guide.dataset.look = pickToolbarLook()), 120);
    },
  });

  let feature = null;
  /** The list, or one of its features: the panel takes its height, and what comes slides in from its side. */
  function turn(key) {
    const before = root.offsetHeight;
    all.hidden = !!key;
    one.hidden = !key;
    if (key) (feature ||= mountFeature(one, { back: () => turn("") })).open(key);
    else {
      for (const group of all.querySelectorAll("[data-key]")) glide(group, group.querySelector('[aria-checked="true"]'), { still: true });
      all.querySelector(`[data-open="${feature.now()}"]`).focus({ preventScroll: true });
    }
    if (reducedMotion()) return;
    root.animate([{ height: `${before}px` }, { height: `${root.offsetHeight}px` }], { duration: 340, easing: FLOW });
    (key ? one : all).animate([{ translate: `${key ? 22 : -22}px 0` }, { translate: "0 0" }], { duration: 340, easing: FLOW });
  }
  all.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.open) turn(b.dataset.open);
    if (b?.dataset.do === "all") leaveFor("open-settings");
  });
}
