/**
 * A key on the picture under the pointer, that saves it. It rests in a free
 * corner of it, small and faint, as the badge on a video does. Only when the
 * pointer comes to the key itself is it all there, and says how large the
 * picture is that it saves. What is saved is not what the page shows, but the largest one
 * there is of it: that is found by the worker (imageHere.js) as the pointer comes to the key.
 *
 *   mountImageKey() → { update(settings), stop() }
 */
import { formatBytes, sendMessage } from "../shared.js";
import { raise } from "../top.js";
import { freeCorner } from "./corner.js";
import { whileSaved } from "./saveKey.js";

const [WIDE, HIGH] = [150, 110]; // smaller ones are signs and faces
const KEY = 34;
const MEANT = 120; // a pointer that only passes over a picture brings nothing
const LEAVES = 260;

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
    const [right, down] = freeCorner(at.el, box, { width: KEY, height: KEY }, key.host);
    key.place(right ? box.right - 10 : box.left + 10, box.top + down, right);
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
    at = found;
    key?.anew();
    asks = () => ({ url: at.url, alt: at.el.alt || "", wide: at.el.naturalWidth || 0 });
    key ||= whileSaved({
      label: "Save this image, in its full size",
      sorry: "Its site did not give it",
      quiet: true,
      facts: () => sendMessage({ type: "smart-image-size", ...asks() }).then((it) => (it?.success ? [it.width && `${it.width} × ${it.height}`, it.type.toUpperCase(), it.bytes && formatBytes(it.bytes)].filter(Boolean).join(" · ") : "")),
      onPress: () => sendMessage({ type: "smart-image-here", ...asks() }).then((said) => !!said?.success),
    });
    put();
    raise(key.host);
    key.come();
  }
  const over = (e) => {
    if (e.pointerType === "touch" || e.buttons) return;
    if (e.composedPath().includes(key?.host)) return void (clearTimeout(leaving), clearTimeout(coming));
    hand = [e.clientX, e.clientY];
    clearTimeout(coming);
    coming = setTimeout(look, MEANT);
  };
  const out = (e) => e.relatedTarget || (leaving = setTimeout(hide, LEAVES)); // out of the window

  function stop() {
    if (!on) return;
    on = false;
    removeEventListener("pointerover", over, true);
    removeEventListener("pointerout", out, true);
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
      addEventListener("pointerout", out, { capture: true, passive: true });
      addEventListener("scroll", hide, { capture: true, passive: true });
    },
  };
}
