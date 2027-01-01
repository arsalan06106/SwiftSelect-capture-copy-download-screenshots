/**
 * A key on the picture under the pointer, that saves it. It rests in a free
 * corner of it, small and faint, as the badge on a video does. Only when the
 * pointer comes to the key itself is it all there, with one beside it that
 * copies on the same pane, and its tooltip says how large the picture is. What
 * is taken is not what the page shows, but the largest one there is of it: that
 * is found by the worker (imageHere.js) as the pointer comes near the key.
 * Every picture has a key of its own: one that still fetches or says how it
 * went stays where it is, and goes along with its picture.
 *
 *   mountImageKey() → { update(settings), stop() }
 */
import { sendMessage } from "../shared.js";
import { raise } from "../top.js";
import { freeCorner } from "./corner.js";
import { whileSaved } from "./saveKey.js";

const [WIDE, HIGH] = [150, 110]; // smaller ones are signs and faces
const KEY = 36;
const MEANT = 80; // a pointer that only passes over a picture brings nothing
const NEAR = 150; // this near to its key, what it will say is asked for
const SPARE = 3;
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
  let at = null; // the picture under the pointer: { el, url, poster, its, x, y }
  const live = new Set(); // those whose key is to be seen
  const spare = []; // keys without a picture
  let coming = 0;
  let leaving = 0;
  let hand = null;

  function makeKey() {
    const its = { of: null };
    const ask = (type) => sendMessage({ type, url: its.of.url, alt: its.of.el.alt || "", wide: its.of.el.naturalWidth || 0 });
    its.key = whileSaved({
      label: "Save image",
      sorry: "Its site did not give it",
      facts: () => ask("smart-image-size").then((it) => (it?.success ? { width: it.width, height: it.height, format: it.type, bytes: it.bytes } : null)),
      onCopy: () => ask("smart-image-copy").then((said) => !!said?.success),
      onPress: () => ask("smart-image-here").then((said) => !!said?.success),
    });
    return its;
  }
  function put(one) {
    const r = one.el.getBoundingClientRect();
    if (!one.el.isConnected || r.bottom < 0 || r.top > innerHeight) return letGo(one);
    // Of a picture that is half away, on the half that shows.
    const box = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
    Object.assign(box, { width: box.right - box.left, height: box.bottom - box.top });
    const { key } = one.its;
    const [right, down] = freeCorner(one.el, box, { width: KEY, height: KEY }, key.host, { right: one.poster });
    const [x, y] = [right ? box.right - KEY - 10 : box.left + 10, box.top + down];
    Object.assign(one, { x: x - r.left, y: y - r.top, right });
    key.place(x, y, right);
  }
  /** Its key goes, as soon as it has said how it went. */
  function letGo(one) {
    if (!one) return;
    if (one === at) at = null;
    const mine = (one.goes = {});
    const stays = () => one.goes !== mine || !live.has(one);
    const go = async () => {
      if (stays()) return;
      if (one.its.key.isBusy()) return void setTimeout(go, LEAVES);
      await one.its.key.leave();
      if (stays()) return;
      live.delete(one);
      one.its.key.host.remove();
      if (spare.length < SPARE) spare.push(one.its);
    };
    go();
  }
  function hide() {
    clearTimeout(coming);
    clearTimeout(leaving);
    letGo(at);
  }
  let follows = 0;
  /** The page moves: a key at rest goes, one at work goes along with its picture. */
  function moved() {
    if (at && !at.its.key.isBusy()) hide();
    if (!live.size) return;
    follows ||= requestAnimationFrame(() => {
      follows = 0;
      for (const one of live) {
        if (!one.its.key.isBusy()) continue;
        const r = one.el.getBoundingClientRect();
        if (one.el.isConnected) one.its.key.place(r.left + one.x, r.top + one.y, one.right);
      }
    });
  }
  function look() {
    if (!on || !hand) return;
    const found = imageAt(...hand);
    clearTimeout(leaving);
    if (!found?.url) return void (leaving = setTimeout(hide, LEAVES));
    if (at?.el === found.el && at.url === found.url) return;
    letGo(at);
    // One that is at work on this very picture is still there.
    at = [...live].find((one) => one.el === found.el && one.url === found.url) || null;
    if (at) return void ((at.goes = null), at.its.key.come());
    at = { ...found, poster: isPoster(found.el), its: spare.pop() || makeKey() };
    const one = at;
    one.its.of = one;
    one.its.key.anew();
    live.add(one);
    raise(one.its.key.host);
    one.its.key.come(() => put(one));
  }
  const ours = (e) => at && e.composedPath().includes(at.its.key.host);
  const over = (e) => {
    if (e.pointerType === "touch" || e.buttons) return;
    if (ours(e)) return void (clearTimeout(leaving), clearTimeout(coming));
    hand = [e.clientX, e.clientY];
    clearTimeout(coming);
    coming = setTimeout(look, MEANT);
  };
  /** On its way to the key: then there is nothing to wait for once it is there. */
  const near = (e) => {
    if (!at || at.asked || e.pointerType === "touch" || navigator.connection?.saveData) return;
    const r = at.el.getBoundingClientRect();
    if (Math.hypot(r.left + at.x + KEY / 2 - e.clientX, r.top + at.y + KEY / 2 - e.clientY) > NEAR) return;
    at.asked = true;
    at.its.key.know();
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
    removeEventListener("pointermove", near, true);
    removeEventListener("pointerout", out, true);
    for (const type of ["play", "loadeddata"]) removeEventListener(type, began, true);
    removeEventListener("scroll", moved, true);
    clearTimeout(coming);
    clearTimeout(leaving);
    for (const one of live) one.its.key.host.remove();
    live.clear();
    spare.length = 0;
    at = null;
  }
  return {
    stop,
    update({ imageKey }) {
      if (!imageKey) return stop();
      if (on) return;
      on = true;
      addEventListener("pointerover", over, { capture: true, passive: true });
      addEventListener("pointermove", near, { capture: true, passive: true });
      for (const type of ["play", "loadeddata"]) addEventListener(type, began, true);
      addEventListener("pointerout", out, { capture: true, passive: true });
      addEventListener("scroll", moved, { capture: true, passive: true });
    },
  };
}
