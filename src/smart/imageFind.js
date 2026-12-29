/**
 * Finds every picture of a page, wherever a page can have one: images and
 * their larger versions, what waits to be loaded, backgrounds and masks,
 * drawings (SVG), posters of videos, links to picture files, the page's icon
 * and the picture it is shared with, and those that are gone from it again (a
 * feed lets go of what is scrolled away). Run on the page by its text
 * (chrome.scripting), so it uses nothing from outside of itself.
 *
 * It is asked again and again. What it has met it remembers on the page, and
 * tells each who asks (`who`) only what is new or known better since.
 *
 *   { who }                 → { page, title, all: [picture], more }
 *   { who, scroll: true }   the same, and scrolls on until what comes with it is
 *                           there; `more`: there is more below
 *   { who, next: true }     the same, with the pictures of the site's next page,
 *                           read without going there; `more`: it has one after it
 *   { who, told }           the same, with other versions of its pictures that its data
 *                           names (imageDeep.js): [{ url, width, height, of }]
 *   { back: true }          puts the page back where it was before that
 *   { read: url }           → what only this page can read, as a data URL
 *
 * A picture is { url, kind, width, height, thumb, alt, bytes } where kind is
 * "img" "back" "svg" "poster" "link" "icon" "share" "met" or "told" (only named
 * in the page's data); a width of 0 is not known yet; `thumb` is a smaller one
 * that is loaded already. `shown` is how long its longer side is on the page (0:
 * not there), `place` "body" for what the page is about, "frame" for what is
 * around it (head, foot, menus, buttons), and `times` how often it is there.
 * `ground`: it is laid over and over, or hardly to be seen (a wallpaper), or cut
 * into signs (a sheet of them).
 * `of`: it is another version of that one. `print`: what one looks like that has
 * no address of its own, to tell it in another size.
 */
export async function findImages({ who = "", scroll = false, next = false, back = false, read = "", told = null } = {}) {
  const FILE = /\.(?:jpe?g|jfif|png|webp|avif|gif|svg|bmp|ico|tiff?)(?=$|[?#&:!])/i;
  /** Leads to the file itself; ".jpg" is also in the name of pages about one ("/wiki/File:Fox.jpg"). */
  const isFile = (path) => FILE.test(path || "") && !/\/[^/]*:[^/]*$|\/blob\//.test(path);
  const LAZY = /src|original|lazy|image|img|full|large|zoom|hi-?res|photo|poster|bg|background/i;
  const [MOST, LONGEST_DRAWING, SMALL] = [4000, 300000, 420];
  const page = location.href.split("#")[0];
  let own = globalThis.__swiftImages;
  if (own?.page !== page) own = globalThis.__swiftImages = { page, turn: 0, found: new Map(), met: new WeakSet(), told: new Map(), counts: new Set(), read: new WeakSet(), been: new Set([page]), after: undefined, from: own?.from };
  // The browser's list of what was loaded is short, and full on a page that is long in use.
  if (!globalThis.__swiftLoaded) {
    globalThis.__swiftLoaded = new Map();
    new PerformanceObserver((all) => {
      for (const e of all.getEntries()) if (e.initiatorType === "img" || e.initiatorType === "css" || FILE.test(e.name.split(/[?#]/)[0])) globalThis.__swiftLoaded.set(e.name, e.encodedBodySize || e.decodedBodySize || 0);
      while (globalThis.__swiftLoaded.size > MOST) globalThis.__swiftLoaded.delete(globalThis.__swiftLoaded.keys().next().value);
    }).observe({ type: "resource", buffered: true });
  }
  const { found, met, counts } = own; // counts: pictures of one point, there to count who comes by

  // ── The page's own scrolling, or that of its largest part ──
  const scroller = () => {
    const root = document.scrollingElement;
    if (root && root.scrollHeight > innerHeight + 40 && getComputedStyle(root).overflowY !== "hidden") return root;
    let best = root;
    let size = 0;
    for (const el of document.querySelectorAll("main, section, div, ul")) {
      if (el.scrollHeight < el.clientHeight + 200 || el.clientHeight < innerHeight * 0.4 || el.clientHeight * el.clientWidth <= size) continue;
      if (/auto|scroll/.test(getComputedStyle(el).overflowY)) [best, size] = [el, el.clientHeight * el.clientWidth];
    }
    return best;
  };
  if (back) {
    if (own.from) own.from.el.deref()?.scrollTo({ top: own.from.top, behavior: "instant" });
    own.from = null;
    return { all: [] };
  }

  const asData = (blob) => new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
  /** As it is drawn on the page. Refused for pictures of other sites. */
  const drawn = (el, most = Infinity, type = "image/png") => {
    const [w, h] = [el.naturalWidth || el.width, el.naturalHeight || el.height];
    const k = Math.min(1, most / Math.max(w, h));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
    canvas.getContext("2d").drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(type, 0.85);
  };
  if (read) {
    const got = await fetch(read).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    if (got?.size && /^image\/|^$|octet-stream/.test(got.type)) return { data: await asData(got) };
    try {
      return { data: drawn(found.get(read).el.deref()) }; // the page let go of its address, not of the picture
    } catch {
      return { data: "" };
    }
  }

  const full = (raw) => {
    const text = String(raw || "").trim();
    if (!text || text.startsWith("#")) return "";
    if (/^data:/i.test(text)) return /^data:image\//i.test(text) ? text : "";
    try {
      const u = new URL(text, document.baseURI);
      return /^(?:https?|blob):$/.test(u.protocol) ? u.href : "";
    } catch {
      return "";
    }
  };
  const sizes = new Map(); // address → bytes, as far as its site says so
  const loaded = performance.getEntriesByType("resource");
  for (const [url, bytes] of globalThis.__swiftLoaded) if (bytes) sizes.set(url, bytes);
  for (const e of loaded) if (e.encodedBodySize || e.decodedBodySize) sizes.set(e.name, e.encodedBodySize || e.decodedBodySize);

  // What is around the matter of a page, and what is pressed.
  const FRAME = "header, nav, footer, aside, button, select, [role=banner], [role=navigation], [role=contentinfo], [role=search], [role=toolbar], [role=menu], [role=tablist], [role=button], [role=tab], [role=menuitem]";
  const placeOf = (el) => {
    const frame = el?.closest?.(FRAME);
    // A head or an aside of an article belongs to it.
    if (!frame) return "body";
    return /^(?:header|aside|footer)$/.test(frame.localName) && frame.closest("article, main, [role=main]") ? "body" : "frame";
  };
  const seen = new Map(); // address → its places in this look
  function add(raw, el, kind, { width = 0, height = 0, thumb = "", alt = "", of = "", ground = false } = {}) {
    const url = full(raw);
    if (!url || counts.has(url)) return;
    if (el) seen.set(url, (seen.get(url) || new Set()).add(el));
    const was = found.get(url);
    if (was) {
      const better = { ...(width > was.it.width && { width, height }), ...(alt && !was.it.alt && { alt }), ...(!was.it.bytes && sizes.has(url) && { bytes: sizes.get(url) }) };
      const box = el?.getBoundingClientRect?.();
      const wide = Math.round(Math.max(box?.width || 0, box?.height || 0));
      if (wide > was.it.shown + 8) {
        // Now it is seen, or larger than before: that says more of it.
        Object.assign(better, { shown: wide, place: placeOf(el), ...(/^(?:met|told)$/.test(was.it.kind) && { kind }) });
        was.el = new WeakRef(el);
      }
      if (ground && !was.it.ground) better.ground = true;
      if (Object.keys(better).length) [was.it, was.turn] = [{ ...was.it, ...better }, own.turn];
      return;
    }
    if (found.size >= MOST) return;
    const box = el?.getBoundingClientRect?.();
    const it = { url, kind, shown: Math.round(Math.max(box?.width || 0, box?.height || 0)), place: placeOf(el), times: 1, width: Math.round(width), height: Math.round(height), thumb: thumb && thumb !== url ? thumb : "", alt: String(alt || "").replace(/\s+/g, " ").trim().slice(0, 160), bytes: sizes.get(url) || 0, ...(of && { of }), ...(ground && { ground }) };
    found.set(url, { it, turn: own.turn, el: el && new WeakRef(el) });
  }

  const nameOf = (el) => el.alt || el.title || el.getAttribute("aria-label") || el.closest("figure")?.querySelector("figcaption")?.textContent || "";
  /** "a.jpg 480w, b.jpg 2x" → [{ url, w, x }] */
  const choices = (text) => [...String(text || "").matchAll(/([^\s,]\S*[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)].map(([, url, n, unit]) => ({ url, w: unit === "w" ? Number(n) : 0, x: unit === "x" ? Number(n) : unit ? 0 : 1 }));
  const largest = (list) => list.reduce((a, b) => (!a || b.w > a.w || (b.w === a.w && b.x > a.x) ? b : a), null);

  function image(img) {
    const now = img.currentSrc || img.src;
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    const tiny = img.complete && w > 0 && w <= 2 && h <= 2; // counts who comes by, or keeps a place
    const alt = nameOf(img);
    const all = [...choices(img.getAttribute("srcset")), ...choices(img.dataset.srcset || img.dataset.lazySrcset)];
    if (img.parentElement?.tagName === "PICTURE") for (const s of img.parentElement.querySelectorAll("source")) all.push(...choices(s.getAttribute("srcset") || s.dataset.srcset));
    if (tiny) counts.add(full(now));
    const best = largest(all);
    const shown = tiny ? "" : full(now);
    const ratio = w && h && !tiny ? h / w : 0;
    if (best && full(best.url)) {
      // `naturalWidth` counts in points of the page: how many pixels there are, the list itself says.
      const same = all.find((c) => full(c.url) === shown);
      const width = best.w || (ratio ? Math.round((w * best.x) / 1) : 0);
      const better = full(best.url) !== shown && (best.w > (same?.w || 0) || best.x > (same?.x || 0));
      if (better || full(best.url) === shown) add(best.url, img, "img", { width, height: Math.round(width * ratio), thumb: shown, alt });
      else if (shown) add(shown, img, "img", { width: w, height: h, alt });
    } else if (shown) add(shown, img, "img", { width: w, height: h, alt });
    // What it will show once it is scrolled to, or when it is pressed
    for (const { name, value } of img.attributes) {
      if (!name.startsWith("data-") || !LAZY.test(name) || /srcset|sizes/i.test(name)) continue;
      const v = value.trim();
      if (FILE.test(v) || (/src|original|full|zoom|large/i.test(name) && /^(?:https?:)?\/\/\S+$/.test(v))) add(v, img, "img", { thumb: shown, alt });
    }
  }

  /** The addresses in a style; of several for sharper screens, the sharpest. */
  function painted(value) {
    if (!value || !value.includes("url(")) return [];
    const all = [...value.matchAll(/url\((?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)"']*))\)(?:\s+(?:type\([^)]*\)\s*)?([\d.]+)(?:x|dppx))?/g)].map((m) => ({ url: (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, "$1"), w: 0, x: Number(m[4] || 1) }));
    return value.includes("image-set(") ? [largest(all)?.url] : all.map((a) => a.url);
  }
  /** Laid in rows, hardly to be seen, or moved about so that one sign of a sheet shows. */
  function isGround(el, s) {
    if (Number(s.opacity) < 0.3) return true;
    const [x, y] = s.backgroundPosition.split(/[ ,]/).map(parseFloat);
    const r = el.getBoundingClientRect();
    if (/px/.test(s.backgroundPosition) && (x < 0 || y < 0) && Math.max(r.width, r.height) <= 96) return true;
    const across = parseFloat(s.backgroundSize);
    return /px/.test(s.backgroundSize) && /^repeat(?:$|,| repeat)/.test(s.backgroundRepeat) && across > 0 && across < r.width * 0.7;
  }
  function styled(el) {
    for (const part of [null, "::before", "::after"]) {
      const s = getComputedStyle(el, part);
      if (part && s.content === "none") continue;
      for (const value of [s.backgroundImage, s.listStyleImage, s.borderImageSource, s.maskImage || s.webkitMaskImage, part && s.content]) {
        if (value && value !== "none") for (const url of painted(value)) add(url, el, "back", { alt: el.getAttribute("aria-label") || el.title || "", ground: isGround(el, s) });
      }
    }
  }

  /** A drawing in the page as a file of its own: with its size, its colour, and what it borrows. */
  function drawing(svg) {
    const r = svg.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || svg.parentElement?.closest("svg")) return;
    const copy = svg.cloneNode(true);
    for (const el of copy.querySelectorAll("script, foreignObject")) el.remove();
    for (const use of copy.querySelectorAll("use")) {
      const id = (use.getAttribute("href") || use.getAttribute("xlink:href") || "").replace(/^#/, "");
      const from = id && !copy.querySelector(`#${CSS.escape(id)}`) && (svg.getRootNode().getElementById?.(id) || document.getElementById(id));
      if (!from) continue;
      const defs = copy.querySelector(":scope > defs") || copy.insertBefore(document.createElementNS("http://www.w3.org/2000/svg", "defs"), copy.firstChild);
      defs.append(from.cloneNode(true));
    }
    if (!copy.querySelector("path, rect, circle, ellipse, polygon, polyline, line, text, image")) return;
    const s = getComputedStyle(svg);
    copy.removeAttribute("class");
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    if (copy.innerHTML.includes("xlink:")) copy.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    copy.setAttribute("width", String(Math.round(r.width)));
    copy.setAttribute("height", String(Math.round(r.height)));
    copy.setAttribute("style", `color:${s.color};fill:${s.fill};stroke:${s.stroke}`);
    const text = new XMLSerializer().serializeToString(copy);
    if (text.length < LONGEST_DRAWING) add(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`, svg, "svg", { width: r.width, height: r.height, alt: svg.querySelector("title")?.textContent || svg.getAttribute("aria-label") || svg.closest("a, button")?.getAttribute("aria-label") || "" });
  }

  function look(root) {
    for (const el of root.querySelectorAll("*")) {
      const tag = el.localName;
      if (el.dataset?.qsRole) continue; // SwiftSelect's own
      // These change while the page is used, so they are looked at each time.
      if (tag === "img") image(el);
      else if (tag === "video" && el.poster) add(el.poster, el, "poster", { alt: nameOf(el) });
      else if (tag === "input" && el.type === "image") add(el.src, el, "img", { alt: el.alt });
      else if (tag === "image" && el.namespaceURI?.endsWith("svg")) add(el.href?.baseVal || el.getAttribute("href"), el, "img");
      if (el.style?.length && el.getAttribute("style").includes("url(")) for (const url of painted(el.getAttribute("style"))) add(url, el, "back", { alt: el.getAttribute("aria-label") || el.title || "", ground: isGround(el, getComputedStyle(el)) });
      if (el.shadowRoot) look(el.shadowRoot);
      if (met.has(el)) continue;
      met.add(el);
      if (tag === "svg") drawing(el);
      else if (tag === "a" && isFile(el.pathname)) {
        const inner = el.querySelector("img");
        add(el.href, el, "link", { thumb: full(inner?.currentSrc || inner?.src), alt: inner?.alt || el.title || el.textContent.trim() });
      } else if (tag === "noscript" && /<img/i.test(el.textContent)) {
        for (const img of new DOMParser().parseFromString(el.textContent, "text/html").images) {
          const best = largest(choices(img.getAttribute("srcset")));
          if (!FILE.test(best?.url || img.getAttribute("src") || "")) continue; // a counter
          add(best?.url || img.getAttribute("src"), el, "img", { width: best?.w || Number(img.getAttribute("width")) || 0, height: best?.w ? 0 : Number(img.getAttribute("height")) || 0, alt: img.alt });
        }
      } else if (el instanceof HTMLElement && !/^(?:script|style|template|meta|link|br|source|track|option|head|title)$/.test(tag)) {
        styled(el);
        if (tag !== "img") for (const name of ["data-bg", "data-background", "data-background-image", "data-bg-src", "data-image", "data-src"]) if (FILE.test(el.getAttribute(name) || "")) add(painted(el.getAttribute(name))[0] || el.getAttribute(name), el, "back");
      }
    }
  }

  /**
   * What the page only names in its data: a gallery often holds the full size of
   * each picture there, while it shows a small one. Without the slashes and signs
   * its data puts before some letters.
   */
  function named(text, from) {
    const plain = text.replace(/\\u002f/gi, "/").replace(/\\u0026/gi, "&").replace(/\\\//g, "/").replace(/&amp;/g, "&");
    for (const [url] of plain.matchAll(/https?:\/\/[^\s"'`<>()\\{}|^]{4,600}?\.(?:jpe?g|png|webp|avif|gif)(?:\?[^\s"'`<>()\\{}|^]{0,400})?(?=["'`\s<>()\\,]|$)/gi)) add(url, null, from);
  }
  function data() {
    for (const el of document.querySelectorAll("script:not([src])")) {
      if (own.read.has(el) || el.textContent.length > 3e6) continue;
      own.read.add(el);
      if (/\.(?:jpe?g|png|webp|avif|gif)/i.test(el.textContent)) named(el.textContent, "told");
    }
  }

  /** The page after this one, as the site itself links to it: on this site, and not read before. */
  function afterThis(doc, base) {
    for (const el of doc.querySelectorAll('link[rel~="next"][href], a[rel~="next"][href], [class*="pagination" i] a[class*="next" i][href], li.next > a[href], a[aria-label^="next" i][href]')) {
      const url = URL.parse(el.getAttribute("href"), base);
      if (url?.origin === location.origin && !own.been.has(url.href.split("#")[0])) return url.href.split("#")[0];
    }
    return "";
  }
  async function readNext() {
    const url = own.after ?? afterThis(document, document.baseURI);
    own.after = "";
    if (!url) return;
    own.been.add(url);
    const r = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!r?.ok || !/html/.test(r.headers.get("content-type") || "")) return;
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const at = (raw) => URL.parse(raw || "", r.url)?.href;
    const isFrame = (el) => !!el.closest(FRAME);
    for (const img of doc.images) {
      const lists = [img.getAttribute("srcset"), img.dataset.srcset, ...[...(img.parentElement?.localName === "picture" ? img.parentElement.querySelectorAll("source") : [])].map((s) => s.getAttribute("srcset"))];
      const best = largest(lists.flatMap(choices));
      const lazy = [...img.attributes].find((a) => a.name.startsWith("data-") && LAZY.test(a.name) && FILE.test(a.value) && !/srcset|sizes/i.test(a.name));
      const url = at(best?.url || lazy?.value || img.getAttribute("src"));
      const known = url && found.has(url);
      if (!url || known) continue;
      add(url, null, "img", { width: best?.w || Number(img.getAttribute("width")) || 0, height: best?.w ? 0 : Number(img.getAttribute("height")) || 0, alt: img.alt });
      const one = found.get(url);
      if (one && isFrame(img)) one.it.place = "frame";
    }
    for (const a of doc.querySelectorAll("a[href]")) if (isFile(URL.parse(a.getAttribute("href"), r.url)?.pathname)) add(at(a.getAttribute("href")), null, "link", { thumb: at(a.querySelector("img")?.getAttribute("src")), alt: a.querySelector("img")?.alt || a.textContent.trim() });
    own.after = afterThis(doc, r.url);
  }

  /** Until nothing has changed on the page for a moment; a busy one is not waited for for long. */
  const settled = (quiet = 260, most = 1800) => new Promise((done) => {
    const end = () => {
      watch.disconnect();
      clearTimeout(last);
      clearTimeout(limit);
      done();
    };
    let last = setTimeout(end, quiet);
    const limit = setTimeout(end, most);
    const watch = new MutationObserver(() => {
      clearTimeout(last);
      last = setTimeout(end, quiet);
    });
    watch.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "style"] });
  });

  own.turn++;
  let more = false;
  if (scroll && window === top) {
    const el = scroller();
    if (el) {
      own.from ||= { el: new WeakRef(el), top: el.scrollTop };
      el.scrollBy({ top: el.clientHeight * 0.85, behavior: "instant" });
      await settled();
      more = el.scrollTop + el.clientHeight < el.scrollHeight - 40;
    }
  }
  look(document);
  data();
  if (next && window === top) {
    await readNext();
    more = !!own.after;
  }
  // The same over and over is part of the page's dress.
  for (const [url, where] of seen) {
    const one = found.get(url);
    if (one && where.size > one.it.times) [one.it, one.turn] = [{ ...one.it, times: where.size }, own.turn];
  }
  if (window === top) {
    for (const el of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]')) {
      const [w, h] = (/(\d+)x(\d+)/.exec(el.getAttribute("sizes") || "") || []).slice(1).map(Number);
      add(el.href, null, "icon", { width: w || 0, height: h || 0, alt: `${location.hostname.replace(/^www\./, "")} icon` });
    }
    for (const el of document.querySelectorAll('meta[property="og:image"], meta[property="og:image:url"], meta[name="twitter:image"]')) add(el.content, null, "share", { alt: document.title });
  }
  // Loaded, and not in the page any more. Only files: the others may be counters.
  for (const name of new Set([...globalThis.__swiftLoaded.keys(), ...loaded.map((e) => e.name)])) if (FILE.test(name.split(/[?#]/)[0])) add(name, null, "met");

  // Other versions, from the page's data. One in memory is loaded here, to see what it is.
  if (told) {
    const inMemory = [];
    for (const t of told) {
      if (!t.url.startsWith("blob:")) add(t.url, null, "told", t);
      else if (!found.has(t.url) && inMemory.length < 40) inMemory.push(t);
    }
    await Promise.all(inMemory.map(async (t) => {
      const img = new Image();
      img.src = t.url;
      await Promise.race([img.decode(), new Promise((_, no) => setTimeout(no, 1500))]).then(() => {
        add(t.url, null, "told", { width: img.naturalWidth, height: img.naturalHeight, of: t.of });
        const one = found.get(t.url);
        if (one) one.el = { deref: () => img };
      }, () => {});
    }));
  }

  /** 24 by 24 greys: enough to know a picture again in another size. */
  const printOf = (el) => {
    let from = el;
    let ctx;
    // In steps, so that every point of it counts.
    for (const size of [384, 192, 96, 48, 24]) {
      const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
      ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(from, 0, 0, size, size);
      from = canvas;
    }
    const p = ctx.getImageData(0, 0, 24, 24).data;
    return Array.from({ length: 576 }, (_, i) => Math.round(p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11));
  };
  // What only this page can read cannot be shown elsewhere: it brings a small one of it.
  for (const [url, one] of found) {
    const inMemory = url.startsWith("blob:");
    if ((!inMemory && !/^data:image\/(?:jpeg|png|webp)/.test(url)) || (inMemory ? one.it.thumb : one.it.print)) continue;
    const el = one.el?.deref();
    if (el?.localName !== "img" || !el.complete || !el.naturalWidth) continue;
    try {
      one.it = { ...one.it, ...(inMemory && { thumb: drawn(el, SMALL, "image/webp") }), print: printOf(el) };
      one.turn = own.turn;
    } catch {}
  }

  const last = own.told.get(who) ?? 0;
  own.told.set(who, own.turn);
  return { page, title: document.title, all: [...found.values()].filter((one) => one.turn > last && !(one.it.url.startsWith("blob:") && !one.it.thumb)).map((one) => one.it), more };
}
