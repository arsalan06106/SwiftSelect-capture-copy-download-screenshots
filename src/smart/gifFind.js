/**
 * Finds the moving pictures of a page: GIFs, moving WebP and PNG as far as
 * their address or name says so, and the short silent loops sites play in
 * place of a GIF. Run on the page by its text (chrome.scripting), so it uses
 * nothing from outside of itself.
 */
export function findGifs({ scroll = false } = {}) {
  const found = new Map();
  const full = (url) => {
    try {
      const u = new URL(url, document.baseURI);
      return /^https?:$/.test(u.protocol) ? u.href : "";
    } catch {
      return "";
    }
  };
  const add = (raw, el, kind) => {
    const url = full(raw);
    if (!url || found.has(url)) return;
    const r = el?.getBoundingClientRect?.();
    if (el?.localName === "img" && ((el.complete && el.naturalWidth && el.naturalWidth <= 2) || (el.getAttribute("width") <= 2 && el.hasAttribute("width")))) return; // counts who comes by
    found.set(url, { url, kind, width: el?.naturalWidth || el?.videoWidth || Math.round(r?.width || 0), height: el?.naturalHeight || el?.videoHeight || Math.round(r?.height || 0), alt: (el?.alt || el?.title || el?.getAttribute?.("aria-label") || "").slice(0, 120), poster: el?.poster || "" });
  };
  const isGif = (url) => /\.gif(?:$|[?#&/])|[?&](?:format|fm|ext|type)=gif\b/i.test(url || "");
  const isMoving = (url) => /\.apng(?:$|[?#])|(?:giphy|tenor|gfycat|redgifs)[^?]*\.webp/i.test(url || "");
  // What its site calls a GIF and plays as a film, moving or not.
  const isLoop = (url) => /^https?:\/\/(?:video\.twimg\.com\/tweet_video\/|(?:[\w-]+\.)?giphy\.com\/|(?:[\w-]+\.)?tenor\.com\/|(?:external-)?preview\.redd\.it\/[^?]+\.gif\?)/i.test(url || "");
  const some = (url, el) => (isGif(url) ? add(url, el, "gif") : isMoving(url) && add(url, el, "picture"));
  const srcset = (text) => (text || "").split(/,\s+|\s+\d+(?:\.\d+)?[wx]\s*,?/).map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
  const go = (root) => {
    for (const el of root.querySelectorAll("img, source, video, a[href], [data-src], [data-original], [data-gif], [data-lazy-src], [style*=\"url(\"]")) {
      const seen = el.tagName === "SOURCE" ? el.parentElement?.querySelector("img, video") || el : el;
      if (el.tagName === "IMG") some(el.currentSrc || el.src, el);
      for (const name of ["src", "data-src", "data-original", "data-gif", "data-lazy-src"]) some(el.getAttribute(name), seen);
      if (el.tagName === "A") isGif(el.href) && add(el.href, el.querySelector("img") || el, "gif");
      for (const url of [...srcset(el.getAttribute("srcset")), ...srcset(el.getAttribute("data-srcset"))]) some(url, seen);
      for (const m of (el.getAttribute("style") || "").matchAll(/url\(\s*["']?([^"')]+)/g)) some(m[1], el);
      if (el.tagName === "VIDEO") {
        const src = [el.currentSrc, el.src, ...[...el.querySelectorAll("source")].map((s) => s.src)].find((s) => /^https?:/.test(s || ""));
        if (src && (isLoop(src) || (el.loop && (el.muted || el.autoplay) && !el.controls && !(el.duration > 60)))) add(src, el, "loop");
      }
    }
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) go(el.shadowRoot);
  };
  go(document);
  if (scroll) window.scrollBy({ top: innerHeight * 0.9, behavior: "smooth" });
  const end = document.scrollingElement;
  return { gifs: [...found.values()], page: location.href, title: document.title, more: end ? end.scrollTop + innerHeight < end.scrollHeight - 40 : false };
}
