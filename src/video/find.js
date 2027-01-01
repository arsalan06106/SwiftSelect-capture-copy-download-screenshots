/**
 * The videos of a page. Both functions are run in it by their text
 * (chrome.scripting), so they use nothing from outside of themselves.
 *
 *   findVideos()  in our own world → { doc, page, title, site, players, named, embeds }
 *     players  what plays there: { src, width, height, seconds, poster, sure, names, shown, wanted }; `sure`: its poster is said to be its own;
 *              `names`: all that is said of it, [{ text, how }] for bestName() in names.js; `texts`: its subtitles
 *     embeds   the players of other sites in this page, and what it says of them: [{ src, names }]
 *     named    addresses of videos the page names in its code or has loaded
 *   deepVideos()  in the page's world → per player what tells it from the others
 *     (src, seconds, wide), the site's own number of its film (`film`), what its
 *     data calls it (`names`), and the versions its data has: [{ url | text, height, width, kind }]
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
  /** A player of the web's newer kind hides in the root of its own element: what is said of it stands outside of that. */
  const over = (el) => el.parentElement || el.getRootNode().host || null;
  const chains = new Map(all.map((el) => {
    const chain = new Set();
    for (let up = over(el); up; up = over(up)) chain.add(up);
    return [el, chain];
  }));
  /** So many players are in this part of the page. */
  const many = (part) => {
    let n = 0;
    for (const chain of chains.values()) if (chain.has(part) && ++n > 1) break;
    return n;
  };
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
    for (let up = over(el), i = 0; up && i < 7; up = over(up), i++) {
      if (many(up) > 1) break;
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
      if (post && !(chains.get(el)?.has(post) ?? post.contains(el))) continue; // a comment, or the next post
      const b = one.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const far = r.width ? Math.hypot(Math.max(0, b.left - r.right, r.left - b.right), Math.max(0, b.top - r.bottom, r.top - b.bottom)) : 0;
      if (far < least) [best, least] = [one, far];
    }
    return best;
  }
  /** What is written with it: its caption, or at least whose it is. */
  const CAPTION = '[slot="title"], [slot="text-body"], [data-testid="post-title"], [itemprop="name"], [data-e2e="video-desc"], [data-e2e="browse-video-desc"], [data-ad-preview="message"], [data-ad-comet-preview="message"], [data-ad-rendering-role="story_message"], [data-testid="tweetText"], figcaption, h1';
  const wordsOf = (el) => {
    let by = "";
    for (let up = over(el), i = 0; up && i < 30 && up !== document.body; up = over(up), i++) {
      if (many(up) > 1) break; // from here on it may be another one's
      const said = wordy(nearest(el, [...up.querySelectorAll(CAPTION)].filter((one) => wordy(one.textContent).length > 2))?.textContent);
      if (said) return { said, by, how: "caption" };
      by ||= wordy(nearest(el, up.querySelectorAll("h2 a, h3 a, h4 a, h2 strong, h3 strong, h4 strong, header a[role=link], [data-testid=User-Name] a, [data-e2e*=author-uniqueid], [data-e2e=browse-username], a[rel~=author], [itemprop=author]"))?.textContent);
      // Sites that name none of their parts: the first sentence that is neither a key nor a link.
      const words = nearest(el, [...up.querySelectorAll('div[dir="auto"], span[dir="auto"]')].filter((some) => {
        const text = wordy(some.textContent);
        return text.length >= 14 && text !== by && /\p{L}{2}/u.test(text) && !some.closest('a, button, h2, h3, h4, [role="button"], [role="slider"], [role="toolbar"], [aria-hidden="true"]') && !some.querySelector("button, [role=button], input");
      }));
      if (words) return { said: wordy(words.textContent), by, how: "words" };
      if (up.matches(POST)) break;
      if (i > 3 && up.getBoundingClientRect().height > innerHeight * 3) break;
    }
    return { said: "", by };
  };
  /** One layer for all players, with the words of the one that is seen: they lie on top of it. */
  const laidOver = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 200 || r.height < 100) return "";
    const on = (box, x, y) => x > box.left && x < box.right && y > box.top && y < box.bottom;
    for (const one of document.querySelectorAll(CAPTION)) {
      const b = one.getBoundingClientRect();
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      if (!b.width || !b.height || !on(r, x, y) || wordy(one.textContent).length < 3 || one.closest(POST)?.querySelector("video")) continue;
      if (all.some((other) => other !== el && on(other.getBoundingClientRect(), x, y))) continue;
      return wordy(one.textContent);
    }
    return "";
  };
  // What is written on the players many sites use, and the attributes made for a name.
  const ON_PLAYER = ".vjs-title-bar-title, .vjs-dock-title, .jw-title-primary, .plyr__title, .fp-title, .mejs__title, .shaka-title, .playkit-title, .video-title, .player-title, [class*='player-title' i], [class*='video-title' i], [class*='videoTitle'], [class*='playerTitle']";
  const MARKS = ["data-video-title", "metadata-video-title", "video-title", "post-title", "data-title", "data-video-name", "data-media-title", "data-name"];
  /** Everything that may be its name, each with where it was said. Which one is taken is for names.js. */
  function namesOf(el) {
    const out = [];
    const say = (text, how) => {
      const t = whole(text);
      if (t.length > 1) out.push({ text: t, how });
    };
    say(el.title, "label");
    say(el.getAttribute("aria-label"), "label");
    const box = el.getBoundingClientRect();
    for (let up = el, i = 0; up && i < 14; up = over(up), i++) {
      if (up !== el && many(up) > 1) break;
      for (const name of MARKS) if (up.hasAttribute(name)) say(up.getAttribute(name), "marked");
      if (up !== el && up.localName.includes("-") && up.title) say(up.title, "marked"); // <media-player title="…">
      if (up !== el && i < 8) for (const one of up.querySelectorAll(ON_PLAYER)) if (!one.closest("nav, aside, footer")) say(one.textContent, "player");
      if (up.matches("[itemtype*='VideoObject']")) say(up.querySelector("[itemprop='name']")?.content || up.querySelector("[itemprop='name']")?.textContent, "listed");
      const named = up.getAttribute("aria-labelledby");
      if (named && i < 8) say(named.split(/\s+/).map((id) => up.getRootNode().getElementById?.(id)?.textContent || "").join(" "), "label");
      if (up.localName === "a" && up !== el) say(up.title || up.getAttribute("aria-label"), "card");
      if (up.matches(POST)) break;
    }
    const { said, by, how } = wordsOf(el);
    say(said, how);
    if (how !== "caption") say(laidOver(el), "caption");
    for (let up = over(el), i = 0; up && i < 10 && up !== document.body; up = over(up), i++) {
      if (many(up) > 1 || (box.height && up.getBoundingClientRect().height > Math.max(innerHeight * 2, box.height * 3))) break;
      const head = nearest(el, up.querySelectorAll("figcaption, h1, h2, h3, h4, [role=heading]"));
      if (head) {
        say(head.textContent, "card");
        break;
      }
      if (up.matches(POST)) break;
    }
    say(by, "by");
    for (let up = el, i = 0; up && i < 14; up = over(up), i++) if (up.matches("shreddit-post[author]")) say(up.getAttribute("author"), "by");
    return out;
  }
  const whole = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 600);
  /** Its subtitles, as files of their own. */
  const textsOf = (el) => [...el.querySelectorAll("track[src]")].filter((t) => /^(?:subtitles|captions|)$/.test(t.getAttribute("kind") || "")).slice(0, 30).map((t) => ({ url: t.src, name: t.label || t.srclang || "", lang: t.srclang || "" })).filter((t) => /^(?:https?|blob|data):/.test(t.url));
  /** Where its film has a page to itself: the links nearest to it, or the page it is on. */
  const FILM_PAGE = /\/(?:reels?|videos|p|posts?|tv)\/[^?#]*[\w-]{6,}|\/watch\/?\?.*\bv=\d+/;
  const linksOf = (el) => {
    const out = FILM_PAGE.test(location.pathname + location.search) ? [page] : [];
    for (let up = over(el), i = 0; up && i < 25 && out.length < 2; up = over(up), i++) {
      if (many(up) > 1) break; // from here on it may be another one's
      for (const a of up.querySelectorAll("a[href]")) if (a.origin === location.origin && FILM_PAGE.test(a.pathname + a.search) && !out.includes(a.href)) out.push(a.href);
      if (up.matches(POST)) break;
    }
    return out.slice(0, 2);
  };
  const players = all.slice(0, 40).map((el) => {
    const box = el.getBoundingClientRect();
    const src = el.currentSrc || el.src || el.querySelector("source")?.src || "";
    for (const s of el.querySelectorAll("source")) name(s.src, "player");
    const own = (el.getAttribute("poster") && el.poster) || still(el); // the one that lies over it can be the last film's
    return { src, width: el.videoWidth, height: el.videoHeight, seconds: Number.isFinite(el.duration) ? el.duration : 0, live: el.duration === Infinity, poster: own || pictureNear(el), sure: !!own, names: namesOf(el), texts: textsOf(el), plays: !el.paused && !el.ended, quiet: el.muted, shown: Math.round(box.width), inView: box.bottom > 0 && box.top < innerHeight, protected: !!el.mediaKeys, wanted: !!el.ssWanted, links: linksOf(el) };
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
  // What the player tells Chrome for its media keys is of the one that is heard; so is what is told to search engines, where there is one.
  const big = players.filter((p) => p.shown >= 100);
  const heard = big.filter((p) => p.plays && !p.quiet);
  const main = heard.length === 1 ? heard[0] : big.length === 1 ? big[0] : null;
  const session = navigator.mediaSession?.metadata;
  if (main && session?.title) {
    main.names.push({ text: whole(session.title), how: "session" });
    if (session.artist) main.names.push({ text: whole(session.artist), how: "by" });
  }
  const listed = [];
  const gather = (o, deep = 0) => {
    if (!o || typeof o !== "object" || deep > 6 || listed.length > 60) return;
    if (/VideoObject|^(?:Clip|Movie|Episode|TVEpisode)$/.test([].concat(o["@type"] || []).join(" ")) && o.name) listed.push(o);
    for (const v of Array.isArray(o) ? o : Object.values(o)) gather(v, deep + 1);
  };
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      if (el.textContent.length < 2e6) gather(JSON.parse(el.textContent));
    } catch {} // many sites write it with faults
  }
  const long = (text) => {
    const [, h = 0, m = 0, s = 0] = /^P(?:\d+D)?T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?/.exec(text || "") || [];
    return h * 3600 + m * 60 + +s;
  };
  const text = (v) => (typeof v === "string" ? v : v?.name || v?.[0]?.name || "");
  const bareUrl = (url) => String(url || "").split(/[?#]/)[0];
  for (const p of big) {
    // Signed anew its address is another one: then without that, if it is the only one of that name.
    const exact = listed.filter((o) => o.contentUrl && URL.parse(o.contentUrl, document.baseURI)?.href === p.src);
    const its = exact.length || big.filter((o) => bareUrl(o.src) === bareUrl(p.src)).length > 1 ? exact : listed.filter((o) => o.contentUrl && bareUrl(o.contentUrl) === bareUrl(p.src));
    const same = its.length ? its : listed.filter((o) => !o.contentUrl).filter((o) => p.seconds && long(o.duration) && Math.abs(long(o.duration) - p.seconds) < 1.5);
    const one = same.length === 1 ? same[0] : p === main && listed.length === 1 && !(long(listed[0].duration) && p.seconds) ? listed[0] : null;
    if (!one) continue;
    p.names.push({ text: whole(one.name), how: "listed" });
    const who = text(one.author) || text(one.creator);
    if (who) p.names.push({ text: whole(who), how: "by" });
  }
  // The players of other sites in this page: what stands around them is only known here.
  const embeds = [...document.querySelectorAll("iframe")].filter((el) => el.getBoundingClientRect().width >= 200).slice(0, 30).map((el) => {
    const names = [{ text: whole(el.title), how: "label" }];
    for (let up = el.parentElement, i = 0; up && i < 8 && up !== document.body; up = up.parentElement, i++) {
      if (up.querySelectorAll("iframe, video").length > 1) break;
      const head = nearest(el, up.querySelectorAll("figcaption, h1, h2, h3, h4, [role=heading]"));
      if (!head) continue;
      names.push({ text: whole(head.textContent), how: "around" });
      break;
    }
    return { src: el.src, names };
  });
  // A site that changes its page without loading one leaves behind what it said of the first.
  const told = URL.parse(meta("og:url") || page, page)?.pathname === location.pathname;
  return { page, title: whole((told && meta("og:title", "twitter:title")) || document.title), site: clean(meta("og:site_name", "application-name", "apple-mobile-web-app-title")), embeds, poster: told ? meta("og:image") : "", players, named: [...named].map(([url, how]) => ({ url, how })) };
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
    const words = [];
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
            if (words.length < 40) {
              // "title": "…", or "message": { "text": "…" }
              const said = typeof v === "string" ? v : plain(v) && typeof v.text === "string" ? v.text : "";
              if (said.length > 1 && said.length < 3000 && !/^(?:https?:|[{<[])/.test(said)) {
                if (/^(?:video_?|media_?)?(?:title|headline|caption|savable_description|title_with_entities)$/i.test(k)) words.push({ text: said, how: "data", film, level });
                else if (/^(?:message|description|desc|full_text)$/i.test(k)) words.push({ text: said, how: "caption", film, level });
              }
            }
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
    if (mine.length && !its.names.length) {
      const told = words.filter((w) => (its.film && w.film ? w.film === its.film : numbers.size < 2)).sort((a, b) => a.level - b.level);
      its.names = told.slice(0, 6).map(({ text, how }) => ({ text: text.slice(0, 600), how }));
    }
    if (mine.length) its.poster ||= thumbs.find(([, film]) => film && film === its.film)?.[0] || (numbers.size < 2 && thumbs[0]?.[0]) || "";
    return mine.slice(0, 24);
  }
  const isLong = (text, seconds) => {
    const [, h = 0, m = 0, s = 0] = /mediaPresentationDuration="PT(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?"/.exec(text) || [];
    return Math.abs(h * 3600 + m * 60 + +s - seconds) < 2.5;
  };
  /**
   * Facebook takes the way from an element to its part off the page. It still leads
   * the other way, from the root of the page down to every player.
   */
  let parts = null;
  function partFromRoot(el) {
    if (!parts) {
      parts = new Map();
      for (const box of [document, document.documentElement, document.body, ...document.querySelectorAll("body > *, body > * > *, body > * > * > *")]) {
        const key = Object.getOwnPropertyNames(box).find((k) => k.startsWith("__reactContainer$"));
        const top = key && (box[key]?.stateNode?.current || box[key]);
        for (let part = top, n = 0; part && n < 400000; n++) {
          if (part.stateNode?.localName === "video") parts.set(part.stateNode, part);
          if (part.child) {
            part = part.child;
            continue;
          }
          while (part && part !== top && !part.sibling) part = part.return;
          part = !part || part === top ? null : part.sibling;
        }
      }
    }
    return parts.get(el);
  }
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
      const root = !key && i === 0 && partFromRoot(el);
      if (!key && !root) continue;
      let part = root || up[key];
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
  /** Players many sites use know what they play, by name. */
  function toldBy(el) {
    const out = [];
    const say = (text, how = "data") => typeof text === "string" && text.trim().length > 1 && out.push({ text: text.slice(0, 600), how });
    try {
      const box = el.closest?.(".jwplayer");
      const item = box && window.jwplayer?.(box.id)?.getPlaylistItem?.();
      say(item?.title);
    } catch {}
    try {
      const player = el.closest?.(".video-js")?.player || (el.id && window.videojs?.getPlayers?.()?.[el.id.replace(/_html5_api$/, "")]);
      say(player?.mediainfo?.name);
      say(player?.getMedia?.()?.title);
    } catch {}
    return out;
  }
  return all.slice(0, 40).map((el) => {
    const its = { src: el.currentSrc || el.src || "", seconds: Number.isFinite(el.duration) ? el.duration : 0, wide: Math.round(el.getBoundingClientRect().width), film: "", poster: "", names: [] };
    const versions = versionsOf(el, its);
    return Object.assign(its, { versions, names: [...toldBy(el), ...its.names] });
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
