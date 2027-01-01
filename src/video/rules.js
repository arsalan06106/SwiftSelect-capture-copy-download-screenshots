/**
 * From all that a page says of its videos to a list of them: each once, with
 * the qualities it comes in. No DOM, no Chrome.
 *
 *   sortVideos(frames)  → [{ id, title, poster, seconds, width, height, shown, live, locked, sources }]
 *     sources  [{ kind: "file" | "hls" | "dash", url, text, height, width, rate, bytes }]
 *   waysOf(video, known) → the choices for the person, best first (`known`: what was found out about a source)
 *   keepVideos(kept, videos, at)  into what was found before on this page (id → video): a feed
 *                       takes its videos away again as one goes on, the list does not
 *   ownerOf(video)      the player a list belongs to that passed by, known by how long both are
 *   joinTwins(videos)   those with their `ways`: one film that was found twice is one, `also` has its other ids
 *   nameOfPage(title, page)  a page's title without what is not of the video
 *   barredVideo(tab)    the one in front there: shown, with nothing to save it by
 *   isBarred(url)       a site whose videos the Chrome store does not let extensions save
 *   isDead(url)         an address sites name where nothing is
 *   isLoop(url)         a GIF that its site plays as a film: it belongs to the GIFs (the same list as in gifFind.js)
 *   isMeta(url)         a page of Facebook, Instagram or Threads
 *   playedIn(player, pieces)  → the film a player plays, from the pieces that passed by, as a version of it
 *   fedTo(player, seen)  → the same for one whose whole files were handed to it in parts (`fed`)
 *   isOfLength(text, seconds) may this list be of a film that long?
 *   roundSize(bytes)    "10 MB"
 *   goodWay(ways)       the one to take when nobody chooses
 *   pressedOf(videos, player, settle, known)  the video of the player that was pressed
 *   jobOf(video, way, { sound, tab })  what the engine is given for it
 *   videoPath(video, way, { sound })  its name in Downloads
 */
import { fileWords } from "../fileName.js";
import { cleanName, nameFromFile } from "./names.js";

const partsOf = (url) => URL.parse(url);

export function kindOf(url, type = "") {
  if (/mpegurl/i.test(type)) return "hls";
  if (/dash\+xml/i.test(type)) return "dash";
  const path = partsOf(url)?.pathname || "";
  const [, end = ""] = /\.(m3u8|mpd|mp4|m4v|webm|mov)(?=$|\/)/i.exec(path) || (/^video\/(?!mp2t)/i.test(type) ? ["", "mp4"] : /m3u8/i.test(url) ? ["", "m3u8"] : /\.mpd/i.test(url) ? ["", "mpd"] : []);
  return { m3u8: "hls", mpd: "dash" }[end.toLowerCase()] || (end ? "file" : "");
}

export function barredVideo({ url = "", title = "" } = {}) {
  const at = URL.parse(url);
  const id = isBarred(url) && (at.searchParams.get("v") || at.pathname.match(/^\/shorts\/([\w-]+)/)?.[1]);
  if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
  return { id: `barred:${id}`, title: title.replace(/^\(\d+\) /, "").replace(/ - YouTube$/, ""), poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, sure: true, barred: true, ways: [], sources: [], seconds: 0, live: false, locked: false, waits: false };
}
export const isBarred = (url) => /(?:^|\.)(?:youtube(?:-nocookie)?\.com|youtu\.be|googlevideo\.com)$/.test(partsOf(url)?.hostname || "");

export const isDead = (url) => /\/dash_mpd_debug\.mpd/.test(url || "");
export const isLoop = (url) => /^https?:\/\/(?:video\.twimg\.com\/tweet_video\/|(?:[\w-]+\.)?giphy\.com\/|(?:[\w-]+\.)?tenor\.com\/|(?:external-)?preview\.redd\.it\/[^?]+\.gif\?)/i.test(url || "");
export const isMeta = (url) => /(?:^|\.)(?:facebook|messenger|instagram|threads)\.(?:com|net)$/.test(partsOf(url)?.hostname || "");
export function roundSize(bytes) {
  if (!(bytes > 0)) return "";
  if (bytes < 999500) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return bytes < 999.5e6 ? `${Math.round(bytes / 1e6)} MB` : `${Number((bytes / 1e9).toFixed(1))} GB`;
}

export function isOfLength(text, seconds) {
  const [, h = 0, m = 0, s = 0] = /mediaPresentationDuration="PT(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?"/.exec(text) || [];
  const long = h * 3600 + m * 60 + +s;
  return !long || !seconds || Math.abs(long - seconds) < 2.5;
}
const safe = (url) => url.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** By its number; without one by its length, if only one film is that long. */
export function playedIn(player, pieces) {
  let its = player.film ? pieces.filter((p) => p.film === player.film) : [];
  if (!its.length && player.seconds) {
    const long = pieces.filter((p) => p.seconds && Math.abs(p.seconds - player.seconds) <= 1.2);
    if (new Set(long.map((p) => p.film)).size === 1) its = long;
  }
  const best = (all) => all.toSorted((a, b) => b.rate - a.rate)[0];
  const [see, hear] = [best(its.filter((p) => !p.sound)), best(its.filter((p) => p.sound))];
  if (!see) return null;
  const set = (kind, p, more = "") => `<AdaptationSet contentType="${kind}"><Representation id="${kind}" bandwidth="${p.rate}"${more}><BaseURL>${safe(p.url)}</BaseURL></Representation></AdaptationSet>`;
  return { kind: "dash", height: 0, film: see.film, text: `<MPD type="static" mediaPresentationDuration="PT${player.seconds || see.seconds}S"><Period>${set("video", see, player.height ? ` width="${player.width}" height="${player.height}"` : "")}${hear ? set("audio", hear) : ""}</Period></MPD>` };
}

/** A site we do not know that feeds one file, or one of pictures and one of sound, to its only player. More than that: nobody can say which. */
export function fedTo(player, seen) {
  const its = seen.filter((s) => s.fed);
  const [see, hear] = [its.filter((s) => !/^audio\//.test(s.type)), its.filter((s) => /^audio\//.test(s.type))];
  if (see.length !== 1 || hear.length > 1) return null;
  if (!hear.length) return { url: see[0].url, kind: "file", width: player.width, height: player.height, bytes: see[0].bytes };
  const rate = (s) => (player.seconds ? Math.round((s.bytes * 8) / player.seconds) : 0);
  return playedIn({ ...player, film: "fed" }, [{ url: see[0].url, film: "fed", sound: false, rate: rate(see[0]) }, { url: hear[0].url, film: "fed", sound: true, rate: rate(hear[0]) }]);
}

/** The same file in another size, or signed anew, has the same key. */
export function videoKey(url) {
  const u = partsOf(url);
  if (!u) return url;
  const path = u.pathname.replace(/([-_./])(?:\d{3,4}x\d{3,4}|\d{3,4}p?\d{0,2}|[hs]d|low|high|medium|mobile|full)(?=[-_./]|$)/gi, "$1");
  return `${u.host}${path}`;
}
const heightIn = (url) => Number(/(?:^|[-_./x])(2160|1440|1080|720|576|540|480|360|270|240)p?(?:\d\d)?(?=[-_./]|$)/i.exec(partsOf(url)?.pathname || "")?.[1]) || 0;

export function sortVideos(frames, { title = "", poster = "", site = "" } = {}) {
  const out = [];
  const taken = new Set(); // keys of what belongs to one already
  const isList = (s) => s.kind !== "file";
  const source = (s) => ({ kind: s.kind, url: s.url || "", text: s.text || "", width: s.width || 0, height: s.height || heightIn(s.url || ""), rate: s.rate || 0, bytes: s.bytes || 0, ...(s.inPage && { inPage: true }), ...(s.hard && { hard: true }) });
  for (const f of frames) {
    if (isBarred(f.page)) continue;
    const loose = new Map();
    for (const s of [...(f.seen || []).map((s) => ({ ...s, how: "loaded" })), ...(f.named || [])]) {
      const kind = kindOf(s.url, s.type);
      if (!kind || s.piece || s.fed || /[?&]bytestart=/.test(s.url) || isBarred(s.url) || isDead(s.url) || isLoop(s.url)) continue;
      const was = loose.get(s.url);
      loose.set(s.url, { ...was, ...s, how: was?.how || s.how, kind, bytes: s.bytes || was?.bytes || 0 });
    }
    const empty = []; // players that do not say what they play
    for (const p of f.players || []) {
      if ((p.shown < 100 && !(p.seconds > 5)) || isLoop(p.src)) continue;
      const its = [];
      const add = (s) => {
        if (its.some((i) => (s.url ? i.url === s.url : i.text === s.text))) return;
        its.push(source(s));
        if (s.url) taken.add(videoKey(s.url));
        // The files a list is made of are only its picture, or only its sound.
        else for (const [, url] of s.text.matchAll(/<BaseURL>([^<]+)/g)) taken.add(videoKey(url.trim().replace(/&amp;/g, "&")));
      };
      if (p.inPage) add({ kind: "file", url: p.src, width: p.width, height: p.height, bytes: p.bytes, inPage: true });
      else if (/^https?:/.test(p.src)) add({ kind: kindOf(p.src) || "file", url: p.src, width: p.width, height: p.height, bytes: loose.get(p.src)?.bytes });
      for (const v of p.versions || []) if (v.text || !(isBarred(v.url) || isDead(v.url))) add({ ...v, ...(v.inPage && { width: p.width, height: p.height }), kind: v.kind || kindOf(v.url, v.type) || "file" });
      const one = { id: p.film ? `film:${p.film}` : its[0]?.url || its[0]?.text.slice(0, 300) || "", title: p.title || "", by: p.by || "", rank: p.rank || 0, said: !!p.title, ...(p.texts?.length && { texts: p.texts }), poster: p.poster || "", sure: !!p.sure, seconds: p.seconds || 0, width: p.width, height: p.height, shown: p.shown, inView: p.inView, live: !!p.live, locked: !!p.protected, wanted: !!p.wanted, sources: its, page: f.page, frame: f.frame };
      if (its.length) {
        const twin = out.find((o) => o.id === one.id);
        if (!twin) out.push(one);
        else {
          one.wanted ||= twin.wanted;
          if (one.shown > twin.shown) Object.assign(twin, one);
          else twin.wanted = one.wanted;
        }
      } else if (/^(?:blob:|$)/.test(p.src)) empty.push(one);
    }
    // Lists that passed by: of the one player that does not say, or of nobody we know.
    const lists = [...loose.values()].filter((s) => isList(s) && !taken.has(videoKey(s.url)));
    if (lists.length && empty.length === 1) out.push({ ...empty[0], id: lists[0].url, sources: lists.map(source), mixed: true });
    else for (const s of lists) out.push({ id: s.url, title: "", poster: "", seconds: 0, width: 0, height: 0, shown: 0, live: false, locked: false, sources: [source(s)], page: f.page, stray: empty.length, near: empty.map(({ sources, ...e }) => e) });
    for (const s of lists) taken.add(videoKey(s.url));
    if (!lists.length) for (const e of empty) if (e.locked) out.push({ ...e, id: `locked:${f.frame}:${e.title}:${e.shown}` });
    // What a page with a stream fetches itself is a part of that stream.
    const streams = out.some((v) => v.frame === f.frame && v.sources.some(isList));
    const files = new Map();
    for (const s of loose.values()) {
      if (s.how === "fetched" && streams) continue;
      if (s.kind !== "file" || taken.has(videoKey(s.url)) || (/^(?:loaded|fetched)$/.test(s.how) && s.bytes && s.bytes < 60000)) continue;
      files.set(videoKey(s.url), [...(files.get(videoKey(s.url)) || []), s]);
    }
    for (const [key, all] of files) {
      taken.add(key);
      out.push({ id: all[0].url, title: "", poster: "", seconds: 0, width: 0, height: 0, shown: 0, live: false, locked: false, sources: all.map(source), page: f.page });
    }
  }
  const only = out.length === 1;
  // The page's own title is that of one video: the largest in view.
  const main = out.filter((v) => v.inView).sort((a, b) => b.shown - a.shown)[0];
  for (const v of out) {
    const page = isFeed(v.page) ? "" : nameOfPage(title, v.page, site);
    if (!v.title) v.title = ((only || v === main) && page) || (FEEDS.test(partsOf(v.page || "")?.hostname || "") ? "" : [v.id, ...v.sources.map((s) => s.url)].map(nameFromFile).find(Boolean)) || (/^Video on /.test(page) ? page : `Video on ${(partsOf(v.page || "")?.hostname || "this page").replace(/^www\./, "")}`);
    if (!v.poster && only) v.poster = poster;
  }
  return out.sort((a, b) => !!b.inView - !!a.inView || b.shown - a.shown);
}

const FEEDS = /(?:^|\.)(?:tiktok|douyin|facebook|instagram|threads|x|twitter|reddit|snapchat|pinterest|linkedin|tumblr|bilibili)\.(?:com|net|tv)$/;
/** What a feed is called is the name of none of its videos. */
export const isFeed = (page) => FEEDS.test(partsOf(page || "")?.hostname || "") && /^\/(?:explore|foryou|following|friends|live|home|reels?|watch|search|feed|videos?|i\/.*|hashtag\/.*|tag\/.*|discover.*)?\/?$/i.test(partsOf(page).pathname) && !partsOf(page).searchParams.has("v");

/** "(1) Facebook" says nothing of a video but where it is. */
export function nameOfPage(title, page, site = "") {
  const its = cleanName(title, { page, site }).title;
  if (its) return its;
  const name = String(title || "").replace(/^\(\d+\+?\)\s*/, "");
  return name && (partsOf(page || "")?.hostname || "").split(".").includes(name.toLowerCase().replace(/\s/g, "")) ? `Video on ${name}` : "";
}

const MOST = 80;
/**
 * A feed gives its players one film after another, and the picture over one may
 * be the last one's. What the site says is this film's own picture goes before
 * one that only lay there; what did not load (`bad`) is not tried again.
 */
function posterOf(was, v) {
  const next = v.poster === was.bad ? "" : v.poster;
  if (was.sure && was.poster) return { poster: was.poster, sure: true };
  return v.sure && next ? { poster: next, sure: true } : { poster: was.poster || next, sure: false };
}
/** Two sizes of one film have one shape. Not known: they may be. */
const sameShape = (a, b) => !(a.width && a.height && b.width && b.height) || Math.abs(Math.log((a.width / a.height) / (b.width / b.height))) < 0.09;
const sameLength = (a, b) => !(a > 0 && b > 0) || Math.abs(a - b) < 2.5;
/** Is it the same one, though its site signed it anew or another way to it was found? */
function twinIn(kept, v, met) {
  if (kept.has(v.id)) return kept.get(v.id);
  const keys = new Set(v.sources.filter((s) => s.url && !s.inPage).map((s) => videoKey(s.url)));
  const texts = new Set(v.sources.map((s) => s.text).filter(Boolean));
  for (const k of kept.values()) {
    if (met.has(k.id)) continue; // two that are there at once are two
    if (!sameShape(k, v) || !sameLength(k.seconds, v.seconds)) continue; // only named by the other one
    const [a, b] = [k.id, v.id].map((id) => (id.startsWith("film:") ? id : ""));
    if (a && b) continue; // two numbers, two films
    if (k.sources.some((s) => (s.url ? keys.has(videoKey(s.url)) : texts.has(s.text)))) return k;
  }
  return null;
}

const plain = (title) => String(title || "").toLowerCase().replace(/\s+/g, " ").trim();
const saysNothing = (title) => !title || /^video(?: on .*| from .*)?$/.test(title);
/**
 * A page can have one film twice: in its player and in a list beside it, or in
 * two posts, under two numbers. A file of the same size in the same quality tells
 * that, with the same words or length. Words and length alone do not: the clips of
 * one post have both in common.
 */
function isTwin(a, b) {
  if (a.live || b.live || a.locked || b.locked || !sameShape(a, b)) return false;
  const [la, lb] = [a.seconds, b.seconds];
  const timed = la > 0 && lb > 0;
  if (timed && Math.abs(la - lb) > 1.2) return false;
  const like = (most) => a.ways.some((w) => w.bytes > 0 && b.ways.some((o) => o.bytes > 0 && callOf(o) === callOf(w) && Math.abs(o.bytes - w.bytes) <= most * w.bytes));
  const title = plain(a.title);
  if (!saysNothing(title) && title === plain(b.title)) return like(0.02);
  return timed && (saysNothing(title) || saysNothing(plain(b.title))) && like(0.004);
}
export function joinTwins(videos) {
  const out = [];
  for (const v of videos) {
    const at = out.findIndex((o) => isTwin(o, v));
    if (at < 0) {
      out.push(v);
      continue;
    }
    // The one with more to choose from; then the one with a number of its own.
    const [best, other] = [out[at], v].sort((a, b) => b.ways.length - a.ways.length || b.id.startsWith("film:") - a.id.startsWith("film:"));
    const has = new Set(best.ways.map(callOf));
    out[at] = {
      ...best,
      ways: [...best.ways, ...other.ways.filter((w) => w.height && !has.has(callOf(w)))].sort((a, b) => b.height - a.height),
      also: [...(best.also || []), other.id, ...(other.also || [])],
      title: saysNothing(plain(best.title)) ? other.title || best.title : best.title,
      seconds: best.seconds || other.seconds,
      waits: best.waits && other.waits,
      ...(!best.sure && other.poster && (other.sure || !best.poster) && { poster: other.poster, sure: other.sure }),
    };
  }
  return out;
}

export function ownerOf({ near = [], seconds = 0, live = false }) {
  const its = near.filter((p) => (live ? p.live : seconds > 0 && Math.abs(p.seconds - seconds) < 1.2));
  return its.length === 1 ? its[0] : null;
}
/** A name that is surer than the one it had. What was once well said is not lost when the page folds it away. */
const better = (v, was) => (v.said && was.said ? (v.rank || 0) >= (was.rank || 0) : v.said || !was.said);
export function keepVideos(kept, videos, at = Date.now()) {
  for (const k of kept.values()) k.inView = k.here = false;
  const met = new Set(videos.map((v) => v.id));
  videos.forEach((v, i) => {
    const was = twinIn(kept, v, met);
    met.add(was?.id || v.id);
    if (!was) {
      kept.set(v.id, { ...v, here: true, since: v.inView ? at - i / 100 : 0, first: at - i / 100 });
      return;
    }
    const sources = [...v.sources];
    const has = new Set(v.sources.map((s) => (s.url ? videoKey(s.url) + s.height : s.text)));
    for (const s of was.sources) if (!has.has(s.url ? videoKey(s.url) + s.height : s.text)) sources.push(s);
    // Its number is the surer name; what is keyed by the old one stays with it.
    const next = { ...was, ...v, id: was.id, here: true, sources: sources.slice(0, 14), ...(better(v, was) ? { title: v.title || was.title, rank: v.rank || 0 } : { title: was.title, rank: was.rank || 0 }), by: v.by || was.by || "", said: was.said || v.said, ...posterOf(was, v), seconds: v.seconds || was.seconds, ...(v.width >= was.width ? { width: v.width, height: v.height } : { width: was.width, height: was.height }), since: v.inView ? (was.seen ? was.since : at - i / 100) : was.since, first: was.first };
    kept.set(was.id, next);
  });
  for (const k of kept.values()) k.seen = k.inView;
  // What one looked at last comes first; what only passed by, after it.
  const all = [...kept.values()].sort((a, b) => b.since - a.since || a.first - b.first || b.shown - a.shown);
  for (const k of all.slice(MOST)) kept.delete(k.id);
  return all.slice(0, MOST);
}

/**
 * What can be chosen. `known` has for each source, by its address or text:
 * a stream's { ways, seconds, live, locked }, or a file's { width, height, seconds, bytes }.
 */
export function waysOf(video, known = () => null) {
  const all = [];
  for (const s of video.sources) {
    const k = known(s);
    if (s.kind === "file") {
      if (k?.gone) continue;
      all.push({ ...s, width: k?.width || s.width, height: k?.height || s.height, bytes: k?.bytes || s.bytes, long: k?.seconds });
    } else if (k?.ways && !k.locked) for (const w of k.ways) all.push({ ...s, long: k.seconds, height: w.height || (k.ways.length === 1 ? video.height : 0), pick: w.height, width: w.width, rate: w.rate, bytes: w.rate && (k.seconds || video.seconds) ? Math.round((w.rate * (k.seconds || video.seconds)) / 8) : 0, about: true, ...(w.whole && { whole: w.whole }) });
  }
  // A site names other films beside this one. Another shape or length: not this one.
  const its = all.filter((w) => sameShape(video, w) && (video.live || sameLength(video.seconds, w.long)));
  const best = new Map();
  // Of one size, a file that is whole already goes before one that has to be put together.
  for (const { long, ...w } of its.length ? its : all) {
    const name = callOf(w);
    const was = best.get(name);
    if (!was || (w.kind === "file" && was.kind !== "file") || (w.kind === was.kind && (w.hard ? was.hard && w.rate > was.rate : was.hard || w.rate > was.rate))) best.set(name, w);
  }
  return [...best.values()].sort((a, b) => b.height - a.height);
}

/** As people call it: the shorter side. */
export const callOf = (w) => (w.height ? `${Math.min(w.height, w.width || w.height)}p` : "Original");
/** Not more than fit in a row: the best, then the known steps under it. */
export function fewWays(ways, most = 4) {
  if (ways.length <= most) return ways;
  const wanted = [1080, 720, 480, 360];
  const out = [ways[0]];
  for (const h of wanted) {
    const near = ways.find((w) => Math.min(w.height, w.width || w.height) <= h);
    if (near && !out.includes(near) && out.length < most) out.push(near);
  }
  return out;
}

/** For who does not choose: HD is enough, and of a tall one its width counts. One that not every player opens (`hard`, HEVC) is there for who wants it. */
export function goodWay(ways) {
  const fits = (w) => Math.min(w.height, w.width || w.height) <= 1080;
  return ways.find((w) => fits(w) && !w.hard) || ways.find(fits) || ways.at(-1);
}

/**
 * The video of one player that was pressed (`wanted`). Where it plays from
 * memory and others are there too, its length says which of the lists is its own.
 * `settle(videos)` as in study.js. → video with its ways, or null
 */
export function pressedOf(videos, player, settle, known = () => null) {
  const long = (seconds) => player.seconds > 0 && Math.abs(seconds - player.seconds) < 1.6;
  const its = videos.filter((v) => v.wanted).map((v) => {
    const same = v.mixed ? v.sources.filter((s) => long(known(s)?.seconds)) : [];
    return same.length ? { ...v, sources: same } : v;
  });
  const [one] = settle(its);
  if (one && (one.ways.length || one.locked)) return one;
  if (player.protected) return { ...player, ways: [], locked: true };
  const strays = settle(videos.filter((v) => !v.shown && v.sources.some((s) => s.kind !== "file"))).filter((v) => v.ways.length);
  const found = strays.find((v) => long(v.seconds)) || (player.live && strays.find((v) => v.live)) || (strays.length === 1 && !player.seconds ? strays[0] : null);
  return found ? { ...found, title: player.title || found.title } : null;
}

/** What the engine is given: this video, in this way. `tab` is where it is, `now` when. */
export function jobOf(video, way, { sound = false, tab = null, page = "", now = new Date() } = {}) {
  // In a chat they have no names of their own, and there are many: the time tells them apart.
  const two = (n) => String(n).padStart(2, "0");
  const title = way.inPage ? `${(video.title || "Video").replace(/^\(\d+\+?\)\s*/, "")} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}` : video.title;
  return { id: crypto.randomUUID(), kind: way.kind, url: way.url, text: way.text, height: way.pick ?? way.height, sound, name: videoPath({ ...video, title }, way, { sound }), title, page: video.page || page, icon: tab?.favIconUrl || "", about: { of: video.id || "", poster: video.sure ? video.poster || "" : "", seconds: Math.round(video.seconds || 0), width: way.width || 0, height: way.height || 0, bytes: way.bytes || 0, ...(tab?.incognito && { secret: true }) }, ...(way.inPage && { inPage: { tabId: tab?.id, frame: video.frame || 0 } }) };
}

/** 75.4 → "1m15s": a file's name takes no colon. */
const atTime = (seconds) => { const s = Math.floor(seconds); return s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, "0")}m` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`; };
/** A job for all of a video as one for a part of it, `as` "video", "gif" or "sound". It is not the video: nothing counts as saved by it. */
export function momentJob(job, { from, to, as = "video" }) {
  const name = job.name.replace(/(?: \d{3,4}p\d*| \dK)?\.\w+$/, "");
  return { ...job, sound: as === "sound", moment: { from, to, as }, name: `${name} ${atTime(from)}.${{ gif: "gif", sound: "m4a" }[as] || "mp4"}`, about: { ...job.about, of: "", bytes: 0, seconds: Math.max(1, Math.round(to - from)) } };
}

export function videoPath(video, way, { sound = false } = {}) {
  const site = partsOf(video.page || "")?.hostname.replace(/^www\./, "") || "";
  const name = fileWords(video.title) || `Video from ${fileWords(site) || "a page"}`;
  const end = /\.(webm|mov)(?=$|\/)/i.exec(way.kind === "file" ? partsOf(way.url)?.pathname || "" : "")?.[1].toLowerCase() || "mp4";
  return `Videos/${name}${sound || !way.height ? "" : ` ${callOf(way)}`}.${sound ? "m4a" : end}`;
}
