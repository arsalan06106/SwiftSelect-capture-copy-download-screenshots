/**
 * The videos of a page. Both functions are run in it by their text
 * (chrome.scripting), so they use nothing from outside of themselves.
 *
 *   findVideos()  in our own world → { doc, page, title, players, named }
 *     players  what plays there: { src, width, height, seconds, poster, sure, title, shown, wanted }; `sure`: its poster is said to be its own
 *     named    addresses of videos the page names in its code or has loaded
 *   deepVideos()  in the page's world → per player what tells it from the others
 *     (src, seconds, wide), the site's own number of its film (`film`), and the
 *     versions its data has: [{ url | text, height, width, kind }]
 *   readFilmPage(urls)  the page a film has for itself, read without going there:
 *     the lists and files named in it, for a player that does not say what it plays
 *
 * A chat (a WhatsApp status) holds its videos in the page's memory, where they
 * have no address on the web: `inPage`. Those are read through the page:
 *   openInPage(url)        → { url, bytes, type } of a copy that stays while it is read
 *   readInPage(url, from, to) → that part of it, as base64;  shutInPage(url) lets the copy go
 */
export async function findVideos() {
  const KIND = /\.(m3u8|mpd|mp4|m4v|webm|mov)(?=$|[?#&/])/i;
  const page = location.href.split("#")[0];
  const meta = (...names) => names.map((n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content).find(Boolean) || "";
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const named = new Map();
  const name = (url, how = "") => {
    const to = URL.parse(url, document.baseURI)?.href;
    if (to && /^https?:/.test(to) && KIND.test(to) && named.size < 200 && !named.has(to)) named.set(to, how);
  };
  const all = [];
  const walk = (root) => {
    all.push(...root.querySelectorAll("video"));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  /** What a player shows now, small. Of another site's video nothing may be read. */
  const still = (el) => {
    if (el.readyState < 2 || !el.videoWidth) return "";
    try {
      const c = document.createElement("canvas");
      c.width = 480;
      c.height = Math.round((480 * el.videoHeight) / el.videoWidth);
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(el, 0, 0, c.width, c.height);
      const some = g.getImageData(0, 0, c.width, c.height).data;
      let light = 0;
      for (let i = 0; i < some.length; i += 4004) light = Math.max(light, some[i] + some[i + 1] + some[i + 2]);
      return light > 60 ? c.toDataURL("image/jpeg", 0.7) : ""; // protected ones are black
    } catch {
      return "";
    }
  };
  /** The picture a site lays under or over its player until it plays. */
  const pictureNear = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 80) return "";
    const covers = (one) => {
      const b = one.getBoundingClientRect();
      return b.width >= r.width * 0.6 && b.height >= r.height * 0.6 && b.width <= r.width * 1.5 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    };
    for (let up = el.parentElement, i = 0; up && i < 7; up = up.parentElement, i++) {
      if (up.getElementsByTagName("video").length > 1) break;
      for (const img of up.querySelectorAll("img")) if (img.naturalWidth >= 160 && /^https?:/.test(img.currentSrc) && covers(img)) return img.currentSrc;
      const [, back] = /url\(["']?(https?:[^"')]+)/.exec(getComputedStyle(up).backgroundImage) || [];
      if (back && covers(up)) return back;
    }
    return "";
  };
  /** One post of a feed: what is outside of it belongs to others, though their videos may not be there yet. */
  const POST = 'article, [role="article"], [aria-posinset], [data-pagelet^="FeedUnit"], [data-testid="tweet"]';
  const wordy = (s) => clean(String(s || "").replace(/(?:…|\.\.\.)?\s*See (?:more|less)\s*$/i, ""));
  /** Of several that could be it, the one that stands nearest to the player; one far off is another one's. */
  function nearest(el, some) {
    const r = el.getBoundingClientRect();
    let best = null;
    let least = 600;
    for (const one of some) {
      const post = one.closest(POST);
      if (post && !post.contains(el)) continue; // a comment, or the next post
      const b = one.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const far = r.width ? Math.hypot(Math.max(0, b.left - r.right, r.left - b.right), Math.max(0, b.top - r.bottom, r.top - b.bottom)) : 0;
      if (far < least) [best, least] = [one, far];
    }
    return best;
  }
  /** What is written with it: its caption, or at least whose it is. */
  const CAPTION = '[data-e2e="video-desc"], [data-e2e="browse-video-desc"], [data-ad-preview="message"], [data-ad-comet-preview="message"], [data-ad-rendering-role="story_message"], [data-testid="tweetText"], figcaption, h1';
  const wordsOf = (el) => {
    let by = "";
    for (let up = el.parentElement, i = 0; up && i < 30 && up !== document.body; up = up.parentElement, i++) {
      if (up.getElementsByTagName("video").length > 1) break; // from here on it may be another one's
      const said = wordy(nearest(el, [...up.querySelectorAll(CAPTION)].filter((one) => wordy(one.textContent).length > 2))?.textContent);
      if (said) return { said, by };
      by ||= wordy(nearest(el, up.querySelectorAll("h2 a, h3 a, h4 a, h2 strong, h3 strong, h4 strong, header a[role=link], [data-testid=User-Name] a"))?.textContent);
      // Sites that name none of their parts: the first sentence that is neither a key nor a link.
      const words = nearest(el, [...up.querySelectorAll('div[dir="auto"], span[dir="auto"]')].filter((some) => {
        const text = wordy(some.textContent);
        return text.length >= 14 && text !== by && /\p{L}{2}/u.test(text) && !some.closest('a, button, h2, h3, h4, [role="button"], [role="slider"], [role="toolbar"], [aria-hidden="true"]') && !some.querySelector("button, [role=button], input");
      }));
      if (words) return { said: wordy(words.textContent), by };
      if (up.matches(POST)) break;
      if (i > 3 && up.getBoundingClientRect().height > innerHeight * 3) break;
    }
    return { said: "", by };
  };
  /** Where its film has a page to itself: the links nearest to it, or the page it is on. */
  const FILM_PAGE = /\/(?:reels?|videos|p|posts?|tv)\/[^?#]*[\w-]{6,}|\/watch\/?\?.*\bv=\d+/;
  const linksOf = (el) => {
    const out = FILM_PAGE.test(location.pathname + location.search) ? [page] : [];
    for (let up = el.parentElement, i = 0; up && i < 25 && out.length < 2; up = up.parentElement, i++) {
      if (up.getElementsByTagName("video").length > 1) break; // from here on it may be another one's
      for (const a of up.querySelectorAll("a[href]")) if (a.origin === location.origin && FILM_PAGE.test(a.pathname + a.search) && !out.includes(a.href)) out.push(a.href);
      if (up.matches(POST)) break;
    }
    return out.slice(0, 2);
  };
  const players = all.slice(0, 40).map((el) => {
    const box = el.getBoundingClientRect();
    const src = el.currentSrc || el.src || el.querySelector("source")?.src || "";
    for (const s of el.querySelectorAll("source")) name(s.src, "player");
    const near = el.closest("article, figure, [role=article], [data-testid=tweet], li, section");
    const { said, by } = wordsOf(el);
    const title = clean(el.title || el.getAttribute("aria-label")) || said || (near?.getElementsByTagName("video").length === 1 && clean(nearest(el, near.querySelectorAll("figcaption, h1, h2, h3"))?.textContent)) || (by && `Video by ${by}`);
    const own = (el.getAttribute("poster") && el.poster) || still(el); // the one that lies over it can be the last film's
    return { src, width: el.videoWidth, height: el.videoHeight, seconds: Number.isFinite(el.duration) ? el.duration : 0, live: el.duration === Infinity, poster: own || pictureNear(el), sure: !!own, title, shown: Math.round(box.width), inView: box.bottom > 0 && box.top < innerHeight, protected: !!el.mediaKeys, quiet: el.muted && el.loop, wanted: !!el.ssWanted, links: linksOf(el) };
  });
  // In memory only, or handed out by the site's own service worker: nobody but the page gets it.
  await Promise.all(players.map(async (p) => {
    if (p.src.startsWith("blob:")) {
      const r = await fetch(p.src, { headers: { range: "bytes=0-0" } }).catch(() => null); // a stream (MediaSource) refuses
      if (!r?.ok) return;
      p.inPage = true;
      p.bytes = Number(/\/(\d+)$/.exec(r.headers.get("content-range") || "")?.[1] || r.headers.get("content-length")) || 0;
      r.body?.cancel().catch(() => {});
    } else if (navigator.serviceWorker?.controller && URL.parse(p.src)?.origin === location.origin && !KIND.test(p.src)) p.inPage = true;
  }));
  for (const e of performance.getEntriesByType("resource")) if (KIND.test(e.name)) name(e.name, /^(?:fetch|xmlhttprequest)$/.test(e.initiatorType) ? "fetched" : "loaded");
  for (const el of document.querySelectorAll('meta[property^="og:video"], meta[name="twitter:player:stream"]')) name(el.content, "share");
  for (const el of document.querySelectorAll("a[href*='.mp4' i], a[href*='.webm' i], a[href*='.m3u8' i], a[href*='.mov' i]")) name(el.href, "link");
  for (const el of document.querySelectorAll("[src*='.m3u8' i], [src*='.mpd' i], [data-src*='.m3u8' i], [data-src*='.mp4' i], [data-video-src], [data-hls], [data-hls-url], [data-dash-url]")) for (const a of el.attributes) name(a.value, "code");
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) for (const [, url] of el.textContent.matchAll(/"contentUrl"\s*:\s*"([^"]+)"/g)) name(url.replaceAll("\\/", "/"), "share");
  // A player that is set up in a script names its list there.
  if (players.length) for (const el of document.querySelectorAll("script:not([src])")) if (el.textContent.length < 2e6) for (const [url] of el.textContent.matchAll(/https?:(?:\\?\/){2}[^\s"'<>]+?\.(?:m3u8|mpd)[^\s"'<>]*/g)) name(url.replaceAll("\\/", "/").replace(/\\u0026/g, "&"), "code");
  // A site that changes its page without loading one leaves behind what it said of the first.
  const told = URL.parse(meta("og:url") || page, page)?.pathname === location.pathname;
  return { page, title: clean((told && meta("og:title", "twitter:title")) || document.title), poster: told ? meta("og:image") : "", players, named: [...named].map(([url, how]) => ({ url, how })) };
}

export async function deepVideos() {
  const KIND = /\.(m3u8|mpd|mp4|m4v|webm|mov)(?=$|[?#&/])/i;
  const until = performance.now() + 1500;
  const all = [];
  const walk = (root) => {
    all.push(...root.querySelectorAll("video"));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  const plain = (o) => o && typeof o === "object" && !o.nodeType && !o.$$typeof && o !== window && !(o instanceof Promise) && !ArrayBuffer.isView(o);
  const number = (...some) => some.map(Number).find((n) => n > 0 && n < 20000) || 0;
  const VIDEO = /play|video|stream|hls|dash|mp4|progressive|browser_native|manifest|hd|sd|src|url|variant/i;
  /** What a site calls the picture of a video in its own data. */
  const THUMB = /(?:thumb(?:nail)?|poster|first_?frame|cover_?(?:image|frame|photo)|image_versions2)[\w.]*$/i;
  /** Facebook names an address where nothing is; the list itself stands beside it, or further up. */
  const isDead = (url) => /\/dash_mpd_debug\.mpd/.test(url);
  const POST = 'article, [role="article"], [aria-posinset], [data-pagelet^="FeedUnit"], [data-testid="tweet"]';
  /**
   * The versions named in one player's data; they stand near it, so the nearest are taken.
   * What stands under the number of a film is that film's (`film`): a site also
   * hands its player the next ones.
   */
  function versionsIn(from, deep, src, its) {
    const out = new Map();
    const thumbs = [];
    const numbers = new Set();
    let left = 6000;
    const seen = new WeakSet();
    let row = [[from, "", ""]];
    for (let level = 0; level <= deep && row.length; level++) {
      const next = [];
      for (const [o, path, under] of row) {
        if (!plain(o) || seen.has(o) || --left < 0) continue;
        seen.add(o);
        try {
          const all = Object.entries(o).slice(0, 400);
          const film = String(all.find(([k, v]) => /^video_?(?:fb)?id$/i.test(k) && /^\d{8,}$/.test(v))?.[1] || under);
          if (film) numbers.add(film);
          for (const [k, v] of all) {
            if (v instanceof Blob) {
              if (/^video\//.test(v.type)) out.set("blob", { url: src, kind: "file", inPage: true, bytes: v.size, height: 0 });
            } else if (typeof v === "string") {
              if (thumbs.length < 60 && v.length < 4000 && /^https:\/\//.test(v) && THUMB.test(path + k) && !KIND.test(v)) thumbs.push([v, film]);
              if (v.length > 60 && v.length < 6e6 && /<MPD[\s>]/.test(v)) out.set(`mpd:${film}:${v.length}`, { text: v, kind: "dash", height: 0, film });
              else if (v.length < 4000 && /^https?:\/\//.test(v) && !isDead(v) && (KIND.test(v) || /^video\/|mpegurl|dash\+xml/i.test(o.content_type || o.mimeType || o.type || "")) && VIDEO.test(path + k)) {
                const said = `${k} ${o.quality || o.label || o.metadata?.quality || ""}`;
                out.set(v, { url: v, width: number(o.width), height: number(o.height, /(\d{3,4})p/i.exec(said)?.[1]), rate: number(0) || Number(o.bitrate || o.bit_rate) || 0, high: /hd|high/i.test(said), type: String(o.content_type || o.mimeType || ""), film });
              }
            } else if (v && typeof v === "object" && k !== "children" && k !== "_owner") next.push([v, `${path}${k}.`, film]);
          }
        } catch {} // it does not like to be looked at
      }
      row = next;
    }
    // Which of them plays here: the one named nearest to it or, of several, the one that is as long.
    if (!its.film && numbers.size === 1) [its.film] = numbers;
    if (!its.film && numbers.size > 1) {
      const long = new Set([...out.values()].filter((v) => v.film && v.text && its.seconds && isLong(v.text, its.seconds)).map((v) => v.film));
      if (long.size === 1) [its.film] = long;
    }
    const mine = [...out.values()].filter((v) => !v.film || !its.film || v.film === its.film);
    // Only what stands with the video itself: further off it may be the next one's.
    if (mine.length) its.poster ||= thumbs.find(([, film]) => film && film === its.film)?.[0] || (numbers.size < 2 && thumbs[0]?.[0]) || "";
    return mine.slice(0, 24);
  }
  const isLong = (text, seconds) => {
    const [, h = 0, m = 0, s = 0] = /mediaPresentationDuration="PT(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?"/.exec(text) || [];
    return Math.abs(h * 3600 + m * 60 + +s - seconds) < 2.5;
  };
  function versionsOf(el, its) {
    let up = el;
    // One or two files stand nearer to the player than the list with all its sizes: that is looked for as well.
    let files = [];
    const full = (got) => got.some((v) => v.text || v.inPage || /\.(?:m3u8|mpd)/i.test(v.url));
    // The player's own part, or that of the box it is in.
    for (let i = 0; up && i < 12; i++, up = up.parentElement) {
      const key = Object.keys(up).find((k) => /^__react(?:Fiber|InternalInstance)\$/.test(k));
      const vue = up.__vueParentComponent || up.__vue__;
      if (vue) {
        const got = versionsIn({ a: vue.props || vue.$props, b: vue.setupState || vue.$data }, 5, el.src, its);
        if (full(got)) return [...got, ...files];
        if (!files.length) files = got;
      }
      if (!key) continue;
      let part = up[key];
      let past = 0; // so many parts beyond its own post: from there on they are the feed's
      for (let n = 0; part && n < 60 && past < 8 && performance.now() < until; n++, part = part.return) {
        if (past || (part.stateNode?.nodeType === 1 && part.stateNode.matches(POST))) past++;
        // Where the parts of other players come together, what is named may be theirs.
        if (n > 12 && part.stateNode?.nodeType === 1 && part.stateNode.getElementsByTagName("video").length > 1) break;
        const props = part.memoizedProps;
        const got = plain(props) ? versionsIn({ ...props, children: null }, 5, el.src, its) : [];
        if (full(got)) return [...got, ...files];
        if (!files.length) files = got;
        if (n > 14) continue;
        const kept = {};
        for (let hook = part.memoizedState, h = 0; hook && h < 14; h++, hook = hook.next) if (plain(hook.memoizedState)) kept[h] = hook.memoizedState;
        const held = versionsIn(kept, 3, el.src, its);
        if (full(held)) return [...held, ...files];
        if (!files.length) files = held;
      }
      break;
    }
    return files;
  }
  return all.slice(0, 40).map((el) => {
    const its = { src: el.currentSrc || el.src || "", seconds: Number.isFinite(el.duration) ? el.duration : 0, wide: Math.round(el.getBoundingClientRect().width), film: "", poster: "" };
    return Object.assign(its, { versions: versionsOf(el, its) });
  });
}

export async function readFilmPage(urls) {
  const out = new Map();
  for (const url of urls) {
    const r = await fetch(url, { credentials: "same-origin", headers: { accept: "text/html" }, signal: AbortSignal.timeout(9000) }).catch(() => null);
    if (!r?.ok) continue;
    const page = await r.text();
    const words = (quoted) => {
      try {
        return JSON.parse(`"${quoted}"`);
      } catch {
        return "";
      }
    };
    for (const [, said] of page.matchAll(/"(?:video_dash_manifest|dash_manifest_xml_string|manifest_xml)"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
      const text = words(said);
      if (/<MPD[\s>]/.test(text)) out.set(text, { text, kind: "dash", height: 0 });
    }
    // Whole files say nothing of whose they are: only where there is one.
    const files = new Set([...page.matchAll(/"(?:browser_native_hd_url|playable_url_quality_hd)"\s*:\s*"(https(?:\\.|[^"\\])*)"/g)].map(([, said]) => words(said)).filter(Boolean));
    if (!out.size && files.size === 1) out.set("file", { url: [...files][0], kind: "file", height: 0 });
    if (out.size) break;
  }
  return [...out.values()].slice(0, 12);
}

/** Run in our own world first, which the page's rules do not bind, then in the page's, which its service worker serves. */
export async function openInPage(url) {
  const keep = (blob) => ({ url: URL.createObjectURL(blob), bytes: blob.size, type: blob.type });
  try {
    const parts = [];
    let have = 0;
    for (let all = 1; have < all; ) {
      const r = await fetch(url, url.startsWith("blob:") ? {} : { headers: { range: `bytes=${have}-` } });
      if (!r.ok || /^text\//.test(r.headers.get("content-type") || "")) throw new Error("not given");
      const part = await r.blob();
      if (!part.size) break;
      parts.push(part);
      have += part.size;
      all = r.status === 206 ? Number(/\/(\d+)$/.exec(r.headers.get("content-range") || "")?.[1]) || have : have;
    }
    if (have) return keep(new Blob(parts, { type: parts[0].type }));
  } catch {}
  // Its address was taken back, but the player's own data still has it.
  const el = [...document.querySelectorAll("video")].find((v) => v.src === url || v.currentSrc === url);
  for (let up = el, i = 0; up && i < 8; i++, up = up.parentElement) {
    const key = Object.keys(up).find((k) => /^__react(?:Fiber|InternalInstance)\$/.test(k));
    let part = key && up[key];
    for (let n = 0; part && n < 30; n++, part = part.return) {
      const seen = new WeakSet();
      let row = [part.memoizedProps];
      for (let level = 0; level < 6; level++) {
        const next = [];
        for (const o of row.slice(0, 2000)) {
          if (!o || typeof o !== "object" || o.nodeType || o === window || seen.has(o)) continue;
          seen.add(o);
          if (o instanceof Blob) {
            if (/^video\//.test(o.type)) return keep(o);
            continue;
          }
          try {
            for (const [k, v] of Object.entries(o).slice(0, 400)) if (v && typeof v === "object" && k !== "children" && k !== "_owner") next.push(v);
          } catch {} // it does not like to be looked at
        }
        row = next;
      }
    }
  }
  return null;
}
export async function readInPage(url, from, to) {
  const bytes = new Uint8Array(await (await fetch(url)).blob().then((b) => b.slice(from, to).arrayBuffer()));
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(raw);
}
export const shutInPage = (url) => URL.revokeObjectURL(url);
