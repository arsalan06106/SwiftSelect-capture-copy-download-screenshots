/**
 * What there is to know about the pictures of a page without looking at them:
 * their kind, size and shape, which are worth having, and what they are called
 * as files. No page and no Chrome in here, so all of it can be tested.
 */
import { fileWords } from "../fileName.js";
import { cleanName, saysNothing } from "../video/names.js";
const EXTS = { jpeg: "jpg", jfif: "jpg", tif: "tiff" };
export const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "image/avif": "avif", "image/bmp": "bmp", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico", "image/tiff": "tiff" };

const partsOf = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

/** "jpg", "png" … or "" when its address does not tell. `mime` knows better. */
export function typeOf({ url = "", mime = "", kind = "" }) {
  if (MIME_EXT[mime]) return MIME_EXT[mime];
  const data = /^data:(image\/[\w.+-]+)/i.exec(url)?.[1].toLowerCase();
  if (data) return MIME_EXT[data] || "";
  if (kind === "svg") return "svg";
  const u = partsOf(url);
  if (!u) return "";
  const own = /\.(jpe?g|jfif|png|webp|avif|gif|svg|bmp|ico|tiff?)(?=$|[!:@/])/i.exec(u.pathname)?.[1] || /[?&](?:format|fm|ext|output|f)=(jpe?g|png|webp|avif|gif|svg)\b/i.exec(u.search)?.[1];
  const ext = own?.toLowerCase() || "";
  return EXTS[ext] || ext;
}

/** By its longer side: what is an icon or a thumb, what fills a column, what fills a screen. */
export const SIZES = Object.freeze({ small: [0, 299], medium: [300, 999], large: [1000, Infinity] });
export function sizeOf({ width, height }) {
  const long = Math.max(width || 0, height || 0);
  if (!long) return "";
  return Object.keys(SIZES).find((id) => long >= SIZES[id][0] && long <= SIZES[id][1]);
}
export function shapeOf({ width, height }) {
  if (!width || !height) return "";
  const k = width / height;
  return k > 1.12 ? "wide" : k < 0.89 ? "tall" : "square";
}

const SCALES = /^(?:w|h|width|height|q|quality|dpr|fit|crop|resize|size|sz|s|auto|fm|format|ixlib|ixid|rect|sharp|blur|strip|name|imwidth|imheight|impolicy|tr|v|ver|version|cb|t|ts|_)$/i;
/** The same for one picture in several sizes, as sites name them. */
export function sameKey(url) {
  if (!/^https?:/.test(url)) return url;
  const u = partsOf(url);
  if (!u) return url;
  for (const name of [...u.searchParams.keys()]) if (SCALES.test(name)) u.searchParams.delete(name);
  u.searchParams.sort();
  const path = u.pathname
    .replace(/(\.(?:jpe?g|png|webp)):\w+$/i, "$1") // Abc.jpg:large
    .replace(/[-_@](?:\d{2,5}x\d{2,5}|\d(?:\.\d)?x|\d{2,5}w|scaled|thumb|thumbnail|small|medium|large|full|orig(?:inal)?)(?=\.\w{3,4}$)/gi, "")
    .replace(/\/(?:[a-z]{1,2}_[\w.:-]+,?)+(?=\/)/g, "") // …/w_600,h_400,c_fill/…
    .replace(/\/thumb(\/.+)\/[^/]*\d{2,4}px-[^/]+$/, "$1") // …/thumb/a/ab/fox.jpg/330px-fox.jpg
    .replace(/\/\d{2,4}x(?:\d{2,4})?(?=\/)/g, "") // …/236x/…
    .replace(/(?:\.(?:jpe?g|png|webp|avif))+$/i, ""); // also "fox.jpg.webp"
  // A name nobody gives twice says it alone: large sites serve each size from
  // another server, in another folder, or signed anew.
  const name = path.split("/").pop();
  if (/^[\w-]{16,}$/.test(name) && name.replace(/\D/g, "").length >= 8) {
    const site = u.hostname.split(".").slice(-2).join(".");
    const which = ["page", "p", "index", "frame"].map((k) => u.searchParams.get(k)).filter(Boolean).join();
    return `${/^(?:fbcdn\.net|cdninstagram\.com)$/.test(site) ? "fb" : site}/${name}${which && `?${which}`}`;
  }
  return `${u.host}${path}${u.search}`;
}

/**
 * X keeps what was uploaded as "orig", but only in the kind it was uploaded in:
 * a feed that shows WebP is told 404 for a WebP original. So the kinds are asked
 * for in turn, and after them the largest it makes itself. Older pages and
 * other sites name the size in the path ("Abc.jpg:large").
 */
const onX = [
  ...["jpg", "png"].flatMap((kind) => [(u) => asOnX(u, kind, "orig")]),
  (u) => asOnX(u, "", "orig"),
  (u) => asOnX(u, "jpg", "4096x4096"),
  (u) => asOnX(u, "", "large"),
];
const X_SIZED = /^\/(?:media|card_img|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb|semantic_core_img|dm_group_img|community_banner_img|list_banner_img|ad_img)\//;
function asOnX(u, kind, name) {
  if (/^\/profile_banners\//.test(u.pathname)) return void (u.pathname = u.pathname.replace(/\/(?:\d+x\d+|web(?:_retina)?|mobile(?:_retina)?|ipad(?:_retina)?)$/, "") + "/1500x500");
  if (!X_SIZED.test(u.pathname)) return void (u.pathname = u.pathname.replace(/_(?:normal|bigger|mini|reasonably_small|\d+x\d+)(?=\.\w+$)/, ""));
  const [, path, ext = ""] = /^(.*?)(?:\.(jpe?g|png|webp))?(?::\w+)?$/i.exec(u.pathname);
  const was = (u.searchParams.get("format") || ext).toLowerCase();
  u.pathname = path;
  u.search = "";
  // What it is shown as goes first; a WebP was a JPG far more often than not.
  const first = /^(?:jpe?g|png)$/.test(was) ? was : "";
  u.searchParams.set("format", !kind ? was || "jpg" : !first ? kind : kind === "jpg" ? first : first === "png" ? "jpg" : "png");
  u.searchParams.set("name", name);
}

/** How hosts of pictures say "smaller" in an address, and what it is without that. */
const HOSTS = [
  [/(?:^|\.)(?:fbcdn\.net|cdninstagram\.com)$/, (u) => u.searchParams.delete("ctp")],
  [/^pbs\.twimg\.com$/, ...onX],
  [/^i\.pinimg\.com$/, (u) => (u.pathname = u.pathname.replace(/^\/\d+x(?:\d+)?(?:_RS)?\//, "/originals/"))],
  [/(?:^|\.)(?:googleusercontent|ggpht)\.com$/, (u) => (u.pathname = u.pathname.replace(/=[swh]\d+[\w-]*$/, "=s0"))],
  [/(?:^|\.)blogspot\.com$/, (u) => (u.pathname = u.pathname.replace(/\/(?:s\d+|w\d+-h\d+)[\w-]*\//, "/s0/"))],
  [/^(?:i\d*\.ytimg\.com|img\.youtube\.com)$/, (u) => (u.pathname = u.pathname.replace(/\/(?:hq|mq|sd)?default(?=\.\w+$)|\/hq720(?=\.\w+$)/, "/maxresdefault"), (u.search = ""))],
  [/(?:media-amazon|ssl-images-amazon)\.com$/, (u) => (u.pathname = u.pathname.replace(/\._[\w,.%-]+_(?=\.\w+$)/, ""))],
  [/^(?:upload|thumb)\.wikimedia\.org$/, (u) => ((u.host = "upload.wikimedia.org"), (u.search = ""), (u.pathname = u.pathname.replace(/\/thumb(\/.+)\/[^/]+$/, "$1")))],
  [/^preview\.redd\.it$/, (u) => ((u.host = "i.redd.it"), (u.search = ""))],
  [/^miro\.medium\.com$/, (u) => (u.pathname = u.pathname.replace(/^\/v2\/(?:[\w-]+:[^/]+\/)+/, "/v2/"))],
  [/^media\.discordapp\.net$/, (u) => ((u.host = "cdn.discordapp.com"), ["width", "height", "format", "quality"].forEach((k) => u.searchParams.delete(k)))],
  [/^live\.staticflickr\.com$/, (u) => (u.pathname = u.pathname.replace(/(?:_[a-z])?(?=\.jpg$)/, "_b"))],
];
/** Is it a host whose way to the largest one is known? Then there is no need to look anywhere else first. */
export const knowsHost = (url) => HOSTS.some(([is]) => is.test(partsOf(url)?.hostname || ""));
const SMALLER = /^(?:w|h|width|height|imwidth|imheight|resize|size|fit|crop|dpr|q|quality|tr|impolicy|maxwidth|maxheight|max-w|max-h)$/i;
/**
 * Where a larger one may be, the likeliest first. Only a guess: it is used once
 * it has been loaded and is larger.
 */
export function largerOf(url) {
  const u = partsOf(url);
  if (!u || !/^https?:$/.test(u.protocol)) return [];
  const out = [];
  const say = (change, from = u) => {
    const next = new URL(from);
    change(next);
    if (next.href !== u.href && !out.includes(next.href)) out.push(next.href);
  };
  const host = HOSTS.find(([is]) => is.test(u.hostname));
  if (host) {
    for (const change of host.slice(1)) say(change);
    return out;
  }
  // Made smaller by the site's own server, that names the real one.
  const inner = /\/_next\/image|\/_vercel\/image|\/_ipx\/|\/image(?:s)?\/?$/.test(u.pathname) ? u.searchParams.get("url") || "" : "";
  const real = partsOf(inner) ? partsOf(inner) : inner.startsWith("/") ? new URL(inner, u) : null;
  if (real && /^https?:$/.test(real.protocol)) out.push(real.href);
  say((x) => (x.pathname = x.pathname.replace(/\/cdn-cgi\/image\/[^/]+(?=\/)/, ""))); // Cloudflare
  say((x) => (x.pathname = x.pathname.replace(/(\/(?:image|private)\/(?:upload|fetch))\/(?:[a-z]{1,2}_[^/]+\/)+/, "$1/"))); // Cloudinary
  say((x) => (x.pathname = x.pathname.replace(/\/thumb(\/\w\/\w\w\/[^/]+)\/\d+px-[^/]+$/, "$1"))); // other wikis
  say((x) => (x.pathname = x.pathname.replace(/[-_]\d{2,4}x\d{0,4}(?:_crop_\w+)?(?:@\dx)?(?=\.\w{3,4}$)/, ""))); // WordPress, Shopify
  // Signed, nothing in it can be left out.
  if (![...u.searchParams.keys()].some((k) => /^(?:s|sig|sign|signature|hash|hmac|token|expires|policy|key-pair-id|x-amz-.*|oh)$/i.test(k)))
    say((x) => [...x.searchParams.keys()].forEach((k) => SMALLER.test(k) && x.searchParams.delete(k)));
  return out.slice(0, 3);
}

const SIGN = /(?:^|[^a-z])(?:logos?|icons?|favicon|sprites?|avatars?|badges?|emojis?|flags?|button|arrow|chevron|rating|stars?)(?:[^a-z]|$)/i;
const SHEET = /(?:^|[^a-z])(?:emojis?|sprites?|spritesheets?|smileys?|icons?|glyphs?)(?:[^a-z]|$)/i; // anywhere in its address
const NOT_A_PICTURE = /(?:^|[^a-z])(?:pixel|beacon|spacer|blank|loading|loader|spinner|placeholder|1x1)(?:[^a-z]|$)/i;
const longOf = (it) => Math.max(it.width || 0, it.height || 0);
/** A sign, not a photo: drawings, icons, logos. */
export function isGraphic(it) {
  const type = typeOf(it);
  if (it.kind === "icon" || it.kind === "svg" || type === "svg" || type === "ico") return true;
  const long = longOf(it);
  if (long && long <= 128) return true;
  return SIGN.test(`${fileOf(it.url)} ${it.alt || ""}`) && (!long || long < 500);
}

/**
 * Is it one of the pictures the page is about, or part of its dress? No single
 * thing tells: a small one can be the matter, a large one an ornament. So what
 * speaks for it and against it is weighed, and more than nothing is worth having.
 */
export function worthOf(it) {
  if (it.ground || isGraphic(it) || NOT_A_PICTURE.test(fileOf(it.url))) return -9;
  // Loaded, and never seen on the page: it may have scrolled by, or be a store of signs.
  const unseen = it.kind === "met" && !it.shown;
  if (unseen && SHEET.test(partsOf(it.url)?.pathname || "")) return -9;
  const [long, short] = [longOf(it), Math.min(it.width || 0, it.height || 0)];
  if (short && long / short > 5) return -9; // a rule or a ribbon
  if (it.kind === "share") return 3; // the one the page itself is shown by
  let worth = 1;
  if (long) worth += long >= 900 ? 3 : long >= 400 ? 2 : long >= 200 ? 0 : -1;
  if (it.shown) worth += it.shown >= 240 ? 2 : it.shown >= 110 ? 1 : it.shown <= 56 ? -5 : 0;
  if (it.place === "frame") worth -= 2;
  if (it.times > 5) worth -= 3;
  else if (it.times > 2) worth -= 1;
  if (unseen) worth -= 1;
  if (it.kind === "back") worth -= 1; // more often a ground than a picture
  if (it.kind === "link") worth += 2; // somebody made it to be opened
  if ((it.alt || "").length > 12) worth += 1;
  return worth;
}

/** Two in memory that look the same, one clearly the smaller: a picture and its small version. */
function isSmallOf(a, b) {
  if (!a.print || !b.print || !a.width || !b.width) return false;
  const k = longOf(a) / longOf(b);
  if (k > 0.8 && k < 1.25) return false; // of one size: two pictures
  if (Math.abs((a.width / a.height) / (b.width / b.height) - 1) > 0.03) return false;
  let [sum, most, low, high] = [0, 0, 255, 0];
  for (let i = 0; i < a.print.length; i++) {
    const off = Math.abs(a.print[i] - b.print[i]);
    sum += off;
    most = Math.max(most, off);
    low = Math.min(low, a.print[i]);
    high = Math.max(high, a.print[i]);
  }
  return high - low > 40 && sum / a.print.length < 4 && most < 36; // something is to be seen on it, and it is the same
}

/** Each with what it shares with its other versions. `of` tells whose version it is. */
export function keysOf(items) {
  const keys = new Map(items.map((it) => [it, sameKey(it.of || it.url)]));
  const memory = items.filter((it) => it.print);
  memory.forEach((a, i) => {
    const twin = memory.slice(0, i).find((b) => isSmallOf(a, b));
    if (twin) for (const [it, key] of keys) if (key === keys.get(a)) keys.set(it, keys.get(twin));
  });
  return keys;
}

/**
 * Pages load sheets of signs (emojis, stickers, maps) ahead, by the dozen: all of
 * one size, from one place, and none of them is seen as a picture.
 */
function setsOf(items) {
  const sets = new Map();
  for (const it of items) {
    if (it.shown > 56 || (it.kind !== "met" && it.kind !== "back") || !it.width || longOf(it) > 1100) continue;
    const u = partsOf(it.url);
    const key = `${u?.host} ${it.width}x${it.height}`;
    sets.set(key, [...(sets.get(key) || []), it]);
  }
  return new Set([...sets.values()].filter((set) => set.length >= 8).flat());
}

/** The ones worth having: photos and pictures, each once and in its largest size. */
export function bestOf(items) {
  const sets = setsOf(items);
  const keys = keysOf(items);
  const thumbs = new Set(items.filter((i) => i.kind === "link" && i.thumb).map((i) => sameKey(i.thumb)));
  const all = new Map(); // key → { first: the one on the page, best: the largest of them }
  for (const it of items) {
    const key = keys.get(it);
    if (it.kind !== "link" && thumbs.has(key)) continue; // the link beside it leads to all of it
    const one = all.get(key) || { first: null, best: null };
    all.set(key, one);
    // What the page only names in its data may be a version of a picture it shows, or of something else altogether.
    if (it.kind !== "told" && (!one.first || (it.shown || 0) > (one.first.shown || 0))) one.first = it;
    const [was, now] = [one.best ? longOf(one.best) : -1, longOf(it)];
    if (now > was || (now === was && it.width * it.height > one.best.width * one.best.height)) one.best = it;
  }
  const chosen = new Map();
  for (const { first, best } of all.values()) {
    if (!first || sets.has(first)) continue;
    // It is worth what its place on the page says, and what it really is.
    if (worthOf(first) <= 0 && (best === first || worthOf({ ...first, width: best.width, height: best.height }) <= 0)) continue;
    if (best !== first) {
      best.alt ||= first.alt;
      if (!best.thumb && first.width >= 360 && Math.abs(first.width / first.height / (best.width / best.height) - 1) < 0.02) best.thumb = first.thumb || first.url;
    }
    chosen.set(first, best);
  }
  return items.filter((it) => chosen.has(it)).map((it) => chosen.get(it));
}

export const NO_FILTER = Object.freeze({ size: "any", shape: "any", types: [], least: 0, order: "page" });
/** Is it what is asked for? What is not known yet waits until it is. */
export function passes(it, { size = "any", shape = "any", types = [], least = 0 } = {}, words = "") {
  if (size !== "any" && sizeOf(it) !== size) return false;
  if (shape !== "any" && shapeOf(it) !== shape) return false;
  if (types.length && !types.includes(typeOf(it) || "other")) return false;
  if (least && Math.max(it.width || 0, it.height || 0) < least) return false;
  const q = words.trim().toLowerCase();
  return !q || q.split(/\s+/).every((w) => `${it.url.startsWith("data:") ? "" : it.url} ${it.alt || ""}`.toLowerCase().includes(w));
}
export const isFiltered = (f) => f.size !== "any" || f.shape !== "any" || f.types.length > 0 || f.least > 0;

const clean = (s) => fileWords(s, 80);
function fileOf(url) {
  const u = /^https?:/.test(url) ? partsOf(url) : null;
  if (!u) return "";
  const last = u.pathname.split("/").filter(Boolean).pop() || "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
const NOTHING = /^(?:image|img|photo|picture|media|original|default|download|index|file|\d+w?|)$/i;
/** What it is called: by its file, or where that is a code, by its description, or else by the page it is on (`on`). */
export function titleOf(it, on = "") {
  const own = clean(fileOf(it.url).replace(/\.[a-z0-9]{2,5}$/i, ""));
  const code = (own.length > 18 && /\d/.test(own) && !/[-_ ]\D{3,}[-_ ]/.test(own)) || saysNothing(own); // "9f8e7d6c5b4a…", "IMG_2041"
  if (own && !NOTHING.test(own) && !code) return own;
  const told = clean(cleanName(it.alt).title);
  return told || clean(on) || own || "Image";
}

/**
 * Where a picture goes in Downloads.
 *   names   "site" its own name, "number" as they stand on the page, "own"
 *           the person's word and a number
 */
export function imagePath(it, { page = "", folder = "Images", bySite = true, names = "site", word = "", at = 1, ext = "", title: on = "" } = {}) {
  const site = clean(partsOf(page)?.hostname.replace(/^www\./, ""));
  const no = String(at).padStart(3, "0");
  const title = titleOf(it, on);
  const name = names === "own" ? `${clean(word) || "Image"} ${no}` : names === "number" ? `${no} ${title}` : title;
  return `${[...folder.split("/").map(clean), bySite ? site : ""].filter(Boolean).join("/")}/${name}.${ext || typeOf(it) || "jpg"}`.replace(/^\//, "");
}

/** The picture in the words of a page or a sheet. */
export function codeOf(it, how) {
  const url = it.url;
  const size = it.width && it.height ? ` width="${it.width}" height="${it.height}"` : "";
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  if (how === "html") return `<img src="${esc(url)}" alt="${esc(it.alt)}"${size}>`;
  if (how === "css") return `background-image: url("${url.replace(/"/g, "%22")}");`;
  if (how === "markdown") return `![${String(it.alt || "").replace(/[[\]]/g, "")}](${url.replace(/[()\s]/g, encodeURIComponent)})`;
  return url;
}

/**
 * The colours that stand for a picture, from its RGBA bytes (a small copy will
 * do): the most common first, none too near to another.
 */
export function coloursOf(data, most = 6) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const b = bins.get(key) || { n: 0, own: new Map() };
    b.n++;
    const own = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    b.own.set(own, (b.own.get(own) || 0) + 1);
    bins.set(key, b);
  }
  // Of near ones the most frequent: a colour that is in the picture, not a mean of several.
  const all = [...bins.values()].map(({ n, own }) => {
    const [c] = [...own].reduce((a, b) => (b[1] > a[1] ? b : a));
    return { n, at: [c >> 16, (c >> 8) & 255, c & 255] };
  });
  // A lively colour counts for more than its share: it is what one remembers.
  const weight = ({ n, at }) => n * (1 + (Math.max(...at) - Math.min(...at)) / 90);
  all.sort((a, b) => weight(b) - weight(a));
  const out = [];
  for (const c of all) {
    if (out.every((o) => Math.hypot(...o.map((v, i) => v - c.at[i])) > 46)) out.push(c.at);
    if (out.length === most) break;
  }
  return out.map((c) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
}

/** What kind of picture these first bytes begin, or "": a site may call it something else. */
export function kindOfBytes(b) {
  const is = (...those) => those.every((n, i) => n === null || b[i] === n);
  const words = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (is(0xff, 0xd8, 0xff)) return "jpg";
  if (is(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (words(0, 4) === "GIF8") return "gif";
  if (words(0, 4) === "RIFF" && words(8, 12) === "WEBP") return "webp";
  if (words(4, 8) === "ftyp" && /avi[fs]/.test(words(8, 32))) return "avif";
  if (words(0, 2) === "BM") return "bmp";
  if (is(0, 0, 1, 0)) return "ico";
  if (/^\s*(?:<\?xml|<!--|<svg|<!doctype svg)/i.test(words(0, 64).replace(/^\u00ef\u00bb\u00bf/, ""))) return "svg";
  return "";
}
