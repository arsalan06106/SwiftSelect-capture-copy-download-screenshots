/**
 * A key on the picture under the pointer, that saves it. It rests in a free
 * corner of it, small and faint, as the badge on a video does. Only when the
 * pointer comes to the key itself is it all there, with one beside it that
 * copies on the same pane, and its tooltip says how large the picture is. What
 * is taken is not what the page shows, but the largest one there is of it: that
 * is found by the worker (imageHere.js) as the pointer comes to the key.
 *
 *   mountImageKey() → { update(settings), stop() }
 */
import { sendMessage } from "../shared.js";
import { raise } from "../top.js";
import { freeCorner } from "./corner.js";
import { whileSaved } from "./saveKey.js";

const [WIDE, HIGH] = [150, 110]; // smaller ones are signs and faces
const KEY = 36;
const MEANT = 120; // a pointer that only passes over a picture brings nothing
const LEAVES = 260;

/**
 * The picture that stands for a film until it plays. The badge of the film
 * comes at the left, so the key of its picture lies at the right.
 */
const FILM = /\/(?:watch|shorts|video|videos|reel|reels|clip|clips|embed|tv)(?:[/?#-]|$)|[?&]v=/i;
function isPoster(el) {
  const link = el.closest("a[href]");
  if (link && FILM.test(link.href)) return true;
  const r = el.getBoundingClientRect();
  for (let up = el.parentElement, i = 0; up && i < 6; up = up.parentElement, i++) {
    const box = up.getBoundingClientRect();
    if (box.width > r.width * 1.5 || box.height > r.height * 1.7) return false;
    if (up.querySelector("video") || /(?:^|\s)\d{1,2}:\d\d(?:\s|$)/.test(up.textContent.slice(0, 400)) || up.querySelector('[aria-label^="play" i], [class*="play-b" i], [class*="playb" i]')) return true;
  }
  return false;
}
const addressIn = (style) => /url\(["']?([^"')]+)/.exec(style.backgroundImage)?.[1] || "";
/** The picture at this point, also under what a site lays over it: { el, url }, or null. */
export function imageAt(x, y) {
  for (const el of document.elementsFromPoint(x, y).slice(0, 14)) {
    if (el.dataset?.qsRole) return null;
    if (el.localName === "video" || el.localName === "iframe" || el.localName === "canvas") return null;
    const r = el.getBoundingClientRect();
    if (r.width < WIDE || r.height < HIGH) continue;
    if (el.localName === "img") return el.currentSrc && el.naturalWidth >= WIDE ? { el, url: el.currentSrc } : null;
    if (el === document.body || el === document.documentElement) return null;
    // A ground is a picture where nothing is written on it, and it is not the page's own.
    const url = r.width < innerWidth * 0.95 && !el.innerText?.trim() ? addressIn(getComputedStyle(el)) : "";
    if (url && !/^data:image\/svg|\.svg(?:$|\?)/.test(url)) return { el, url: URL.parse(url, document.baseURI)?.href || "" };
  }
  return null;
}

export function mountImageKey() {
  let on = false;
  let key = null;
  let at = null;
  let coming = 0;
  let leaving = 0;
  let hand = null;
  let asks = null; // what is said of the picture it lies on

  function put() {
    if (!at || !key) return;
    const r = at.el.getBoundingClientRect();
    if (!at.el.isConnected || r.bottom < 0 || r.top > innerHeight) return hide();
    // Of a picture that is half away, on the half that shows.
    const box = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
    Object.assign(box, { width: box.right - box.left, height: box.bottom - box.top });
    const [right, down] = freeCorner(at.el, box, { width: KEY, height: KEY }, key.host, { right: at.poster });
    key.place(right ? box.right - KEY - 10 : box.left + 10, box.top + down, right);
  }
  function hide() {
    clearTimeout(coming);
    clearTimeout(leaving);
    if (key?.go() === false) return void (leaving = setTimeout(hide, LEAVES)); // it still says how it went
    at = null;
  }
  function look() {
    if (!on || !hand) return;
    const found = imageAt(...hand);
    clearTimeout(leaving);
    if (!found?.url) return void (leaving = setTimeout(hide, LEAVES));
    if (at?.el === found.el && at.url === found.url) return;
    if (key?.isBusy()) return void (coming = setTimeout(look, LEAVES));
    at = { ...found, poster: isPoster(found.el) };
    key?.anew();
    // Of this one for good: it may be asked for when the pointer has left it.
    asks = () => ({ url: found.url, alt: found.el.alt || "", wide: found.el.naturalWidth || 0 });
    key ||= whileSaved({
      label: "Save image",
      sorry: "Its site did not give it",
      facts: () => sendMessage({ type: "smart-image-size", ...asks() }).then((it) => (it?.success ? { width: it.width, height: it.height, format: it.type, bytes: it.bytes } : null)),
      onCopy: () => sendMessage({ type: "smart-image-copy", ...asks() }).then((said) => !!said?.success),
      onPress: () => sendMessage({ type: "smart-image-here", ...asks() }).then((said) => !!said?.success),
    });
    raise(key.host);
    key.come(put);
  }
  const over = (e) => {
    if (e.pointerType === "touch" || e.buttons) return;
    if (e.composedPath().includes(key?.host)) return void (clearTimeout(leaving), clearTimeout(coming));
    hand = [e.clientX, e.clientY];
    clearTimeout(coming);
    coming = setTimeout(look, MEANT);
  };
  /** A film has begun where the picture was: it has keys of its own. */
  const began = (e) => {
    const v = e.composedPath()[0];
    if (!at || v.localName !== "video") return;
    const [a, b] = [at.el.getBoundingClientRect(), v.getBoundingClientRect()];
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) hide();
  };
  const out = (e) => e.relatedTarget || (leaving = setTimeout(hide, LEAVES)); // out of the window

  function stop() {
    if (!on) return;
    on = false;
    removeEventListener("pointerover", over, true);
    removeEventListener("pointerout", out, true);
    for (const type of ["play", "loadeddata"]) removeEventListener(type, began, true);
    removeEventListener("scroll", hide, true);
    clearTimeout(coming);
    clearTimeout(leaving);
    key?.host.remove();
    key = at = null;
  }
  return {
    stop,
    update({ imageKey }) {
      if (!imageKey) return stop();
      if (on) return;
      on = true;
      addEventListener("pointerover", over, { capture: true, passive: true });
      for (const type of ["play", "loadeddata"]) addEventListener(type, began, true);
      addEventListener("pointerout", out, { capture: true, passive: true });
      addEventListener("scroll", hide, { capture: true, passive: true });
    },
  };
}
