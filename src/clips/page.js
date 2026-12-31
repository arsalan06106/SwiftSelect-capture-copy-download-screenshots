/**
 * The clipboard on a page: a script of its own, so that a page which only
 * has the clipboard at its edge does not carry the rest of SwiftSelect.
 *
 * In the top frame it shows the shelf (shelf.js). In every frame it hears
 * what is copied (listen.js), if the person asked for that; it never looks
 * otherwise. Closed, the shelf is on no page until it is asked for by name.
 *
 * SwiftSelect's Gallery runs it as well. There the page itself opens what is
 * chosen on it (window.__swiftClipsInto) and calls it by window.__swiftClips.
 */
import { createShelf } from "./shelf.js";
import { listen } from "./listen.js";
import { followPointer } from "../capture/pointer.js";
import { getSettings } from "../settings.js";
import { stillHere as alive, whenGone } from "../shared.js";

function begin() {
  let settings = null;
  let shelf = null;
  let here = false; // brought to this page by name
  let closed = false;

  const top = window === window.top;
  // The shelf measures itself as it arrives. Before the page has drawn, that
  // makes Chrome fetch the page's own pictures in our name, and report it as
  // SwiftSelect's error. So it comes after the page's first picture of itself.
  let drawn = false;

  function follow() {
    // The extension may have been loaded anew while this page was opening.
    if (!alive()) return shelf?.remove();
    if (!top || !(drawn || here)) return;
    const wanted = !closed && (settings?.clipShelf || here);
    if (wanted && !shelf) shelf = createShelf({ into: window.__swiftClipsInto, settings: () => settings, onGone: () => ((here = false), (shelf = null)) });
    if (!wanted) shelf?.remove();
    shelf?.settle();
  }

  const read = async () => {
    if (!alive()) return;
    [settings, { clipClosed: closed = false }] = await Promise.all([getSettings(), chrome.storage.local.get("clipClosed")]);
    follow();
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !alive()) return;
    if (changes.clipShelf?.newValue === false) here = false; // put away
    if (changes.clipShelf || changes.clipAll || changes.clipFly || changes.clipOutside || changes.clipMost || changes.clipDays || changes.clipClosed || changes.userTheme || changes.uiColour) read();
    if (changes.clipsAt) shelf?.refresh({ news: true });
  });
  if (top) {
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (message?.type !== "ss-clips") return false;
      show(message).then(() => reply({ success: true }));
      return true;
    });
  }
  async function show({ open }) {
    here = true;
    await read();
    shelf?.come({ open });
  }

  if (top) followPointer(); // for pictures with the pointer in them
  whenGone(() => shelf?.remove()); // the new version brings its own
  const wanted = () => settings?.clipAll && alive() && !chrome.extension?.inIncognitoContext;
  listen(wanted, () => wanted() && settings.clipOutside, (why) => shelf?.refuse(why));
  read();
  const paint = () => requestAnimationFrame(() => requestAnimationFrame(() => ((drawn = true), settings && follow())));
  if (document.readyState === "complete") paint();
  else addEventListener("load", paint, { once: true });
  return { show };
}

if (!window.__swiftClips && alive()) {
  // One left behind by an earlier version of the extension
  if (window === window.top) for (const old of document.querySelectorAll('[data-qs-role="qs-clips"]')) old.remove();
  window.__swiftClips = begin();
}
