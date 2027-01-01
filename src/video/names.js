/**
 * What a video is called. A page says it in many places, and most of them say
 * something else: "Video player", "Play", the name of the site. Every place is
 * asked, each has its weight, and the best that says something is taken. No DOM.
 *
 *   bestName(said, { site, page, shared })  → { title, by, score } from [{ text, how }]
 *       how      where it was said, a key of WEIGHT; "by" is whose it is
 *       shared   texts that more than one video of the page would get
 *   cleanName(text, { site, page })  the words of it that are about the video, or ""
 *   saysNothing(text, names)         is it a label, a counter, a code?
 *   nameFromFile(url)                the same from the name of a file, or ""
 */
import { shorten } from "../fileName.js";

/** How sure a place is to speak of this video, and to do it well. */
const WEIGHT = {
  site: 100, // read from the site's own data, for this player
  data: 92, // stands in the page's data with the video itself
  listed: 90, // told to search engines, with this file or this length
  session: 84, // what the player tells Chrome, for its media keys
  player: 82, // written on the player
  marked: 78, // an attribute made for it
  caption: 74, // the words of its post
  label: 62, // the player's title for who cannot see it
  card: 58, // a heading, or the link it is in
  frame: 54, // the page of an embedded player
  around: 50, // the page around that
  words: 44, // the first sentence near it
  page: 34, // the title of a page with one film on it
  by: 0,
};
const LONGEST = 120;

const LABEL = /^(?:(?:html5?|embedded|youtube|vimeo|web|my|main|this|media|audio)[\s-]*)*(?:video|media|movie|film|clip|player|videos?\s*player|media\s*player|video\s*js|content|embed|iframe|untitled|no title|title|null|undefined|object object|n\/?a|test|index|master|playlist|manifest|stream|chunklist|source|blob|default|loading|home|watch|reels?|shorts?|stories|story|feed|explore|for you|following|live|new|trailer|preview|advertisement|sponsored|ad|image|photo|picture|thumbnail|poster|background|hero|banner|slide\s*\d*|menu|settings|share|make your day|playback|results?|output|examples?|demo|transcript|overview|related(?: videos)?|up next|comments?|description|more|details)(?:\s*(?:player|video|\d+))?$/i;
const BUTTON = /^(?:(?:click|tap|press)\s+(?:here\s+)?to\s+)?(?:play|pause|replay|mute|unmute|volume|fullscreen|full screen|enter fullscreen|exit fullscreen|skip|close|next|previous|subtitles?|captions?|quality|speed|picture[ -]in[ -]picture|turn (?:on|off) .*|watch (?:now|again|video|more|later|the video|full video)|(?:play|watch|open|view|see) (?:the |this )?(?:video|clip|film|reel|post|more|all)|show (?:more|less)|see (?:more|less|translation)|read more|learn more|follow|following|like|reply|sign (?:in|up)|log ?in|subscribe|save|download|share|accept.*|reject.*|cookie.*|original (?:audio|sound)(?:\s*[-·].*)?|suggested for you)[.!]?$/i;
const PROSE = /^(?:video player is loading|this is a modal window|beginning of dialog window|the media could not be loaded|your browser does not support|sorry, this video|this video (?:is|file)|no compatible source|an error occurred|current time|loaded:|stream type|video player from|we use cookies|this website uses)/i;
/** "1.2M views · 3K reactions", "0:12 / 3:40", "2 days ago", a date by itself. */
const COUNT = /^(?:[\d.,:\s/|·•+-]|(?<![a-z])(?:k|m|mn|b|bn|lakh|crore|views?|plays?|likes?|reactions?|comments?|shares?|followers?|subscribers?|ago|s|sec|secs|seconds?|min|mins|minutes?|h|hrs?|hours?|d|days?|w|weeks?|months?|y|years?|am|pm|at|of|and|hd|sd|fhd|uhd|4k|1080p|720p|480p|360p|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|yesterday|today|premiered|streamed|uploaded|published|on)(?![a-z]))+$/i;
const plain = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** "9f8e7d6c5b4a", "VID20240312181512", "AQOx9…": made by a machine. */
function isCode(text) {
  if (/\s/.test(text.trim())) return text.split(/\s+/).every((w) => /^[\da-f]{4,}$/i.test(w) && /\d/.test(w)) || /^(?:vid|img|mov|dsc|pxl|wa|screen ?recording|video)[\s_-]*[\d\s_.-]{6,}(?:wa\d+)?$/i.test(text);
  if (/^(?:vid|img|mov|dsc|pxl|wa|gx|gopr)?[\d_.-]{4,}(?:wa\d+)?$/i.test(text)) return true;
  if (/^[\da-f-]{12,}$/i.test(text) && /\d/.test(text)) return true;
  if (/[-_]/.test(text) && text.split(/[-_]+/).filter((w) => /^\p{L}{3,}$/u.test(w)).length >= 2) return false; // "how-to-fold-a-crane-2"
  const turns = (text.match(/\d\p{L}|\p{L}\d|\p{Ll}\p{Lu}/gu) || []).length;
  return text.length >= 11 && /^[\w=+~.-]+$/.test(text) && turns >= 3;
}

export function saysNothing(text, names = []) {
  const t = String(text || "").trim();
  if ((t.match(/[\p{L}\p{N}]/gu) || []).length < 2) return true;
  if (LABEL.test(t) || BUTTON.test(t) || PROSE.test(t) || (/\d/.test(t) && COUNT.test(t)) || isCode(t)) return true;
  return names.some((n) => n && plain(n) === plain(t));
}

/** What sites write around the words of a post, in the titles of their pages. → [words, whose] */
function unwrap(text, hosts) {
  const on = (...names) => names.some((n) => hosts.includes(n));
  let m;
  if (on("instagram", "threads") && (m = /^(.{1,60}?) (?:on|•) (?:Instagram|Threads)(?: photos and videos|.*?):\s*["“]([\s\S]+?)["”]?$/i.exec(text))) return [m[2], m[1]];
  if (on("x", "twitter") && (m = /^(.{1,60}?) (?:on|auf|en|sur|su|в) (?:X|Twitter):\s*["“]([\s\S]+?)["”]?(?:\s*\/\s*(?:X|Twitter))?$/i.exec(text))) return [m[2], m[1]];
  if (on("vimeo") && (m = /^(.+?) from (.{1,60}) on Vimeo$/i.exec(text) || /^(.+?) on Vimeo$/i.exec(text))) return [m[1], m[2] || ""];
  if (on("reddit") && (m = /^(.+?)\s*:\s*r\/\w+$/i.exec(text) || /^r\/\w+\s*[-–•]\s*(.+)$/i.exec(text))) return [m[1], ""];
  if (on("facebook") && /\s\|\s/.test(text)) {
    // "1.2M views · 3K reactions | The words | Whose it is"
    const parts = text.split(/\s+\|\s+/).filter((p) => !COUNT.test(p.replace(/[·•]/g, " ")) && !/^facebook$/i.test(p));
    if (parts.length) return [parts[0], parts.length > 1 ? parts.at(-1) : ""];
  }
  if (on("archive") && (m = /^(.+?) : .*\bFree Download\b.*$/i.exec(text))) return [m[1], ""];
  if (on("dailymotion") && (m = /^(.+?) - v[ií]d[eé]o Dailymotion$/i.exec(text))) return [m[1], ""];
  if (on("tiktok") && (m = /^(.+?)\s*\|\s*TikTok$/i.exec(text))) return [m[1], ""];
  return [text, ""];
}

const hostsOf = (page) => (URL.parse(page || "")?.hostname || "").replace(/^(?:www|m|web)\./, "").split(".");
/** The site's own name at an end of it: "A walk | Site", "Site - A walk". */
function withoutSite(text, names) {
  let out = text;
  for (let again = true; again; ) {
    again = false;
    const end = /^(.*\S)\s*(?:\s[-–—|·•:/»]\s|\s?[|·•»_]\s?|[-_])\s*([^|·•»]{2,50}?)$/u.exec(out);
    // "| MDN" on "MDN Web Docs"
    if (end && names.some((n) => plain(n) === plain(end[2]) || (plain(end[2]).length > 2 && n.toLowerCase().startsWith(`${end[2].toLowerCase()} `))) && plain(end[1]).length > 1) [out, again] = [end[1], true];
    const begin = /^([^|·•»:]{2,40}?)\s*(?:\s[-–—|·•/»]\s|\s?[|·•»:]\s)\s*(\S.*)$/u.exec(out);
    if (!again && begin && names.some((n) => plain(n) === plain(begin[1])) && plain(begin[2]).length > 1) [out, again] = [begin[2], true];
  }
  return out;
}

export function cleanName(raw, { site = "", page = "", names: more = [] } = {}) {
  const hosts = hostsOf(page);
  const own = hosts.at(-2)?.length > 1 ? hosts.at(-2) : "";
  const names = [site, own, hosts.length > 1 && hosts.join("."), ...more].filter(Boolean);
  let text = String(raw || "").replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffc]/g, "").replace(/[\u{1d400}-\u{1d7ff}]+/gu, (fancy) => fancy.normalize("NFKC")).replace(/[\u00a0\s]+/g, " ").trim(); // (bold letters that are signs of mathematics: no search finds them)
  text = text.replace(/^\(\d+\+?\)\s*/, "").replace(/^[▶►⏵]\s*/, "");
  const [words, by] = unwrap(text, hosts);
  text = withoutSite(words, names);
  text = text
    .replace(/(?:https?:\/\/|www\.|pic\.twitter\.com\/|t\.co\/)\S+/gi, " ")
    .replace(/(?:…|\.\.\.)?\s*(?:see|show|read) (?:more|less)\s*$/i, "")
    .replace(/\.(?:mp4|m4v|webm|mov|mkv|avi|m3u8|mpd)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  // Words first, tags after them: the tags say less than the words.
  const bare = text.replace(/(?:\s*[#＃][\p{L}\p{N}_]+)+\s*$/u, "").trim();
  text = (bare.match(/[\p{L}\p{N}]/gu) || []).length >= 8 && !saysNothing(bare, names) ? bare : text.replace(/[#＃](?=[\p{L}\p{N}_])/gu, "");
  text = text.replace(/^[\s|·•,:;–—-]+|[\s|·•,:;–—-]+$/g, "");
  if (/^["“«'‘].*["”»'’]$/u.test(text) && !/["“”«»]/.test(text.slice(1, -1))) text = text.slice(1, -1).trim();
  if (saysNothing(text, names)) return { title: "", by };
  if (text.length > LONGEST) {
    // A whole sentence, where the first one is long enough to say something.
    const first = /^.{24,120}?[.!?।؟。！？](?=\s|$)/u.exec(text)?.[0];
    text = first ? first.replace(/[.।。]$/u, "") : shorten(text, LONGEST);
  }
  return { title: text, by };
}

export function bestName(said, { site = "", page = "", names = [], shared = new Set() } = {}) {
  let best = { title: "", score: 0 };
  const who = (text) => String(text || "").replace(/\s+/g, " ").trim().slice(0, 60);
  let by = said.filter((n) => n.how === "by").map((n) => who(n.text)).find((n) => !saysNothing(n, [site, hostsOf(page).at(-2)])) || "";
  for (const { text, how } of said) {
    // Whose it is, is no name of a film.
    if (how === "by" || (by && plain(text) === plain(by))) continue;
    const got = cleanName(text, { site, page, names });
    by ||= got.by;
    if (!got.title) continue;
    const words = got.title.split(/\s+/).length;
    let score = WEIGHT[how] ?? 30;
    if (shared.has(text)) score -= 46; // it cannot be the name of each of them
    if (/\b(?:\d{3,4}p\d*|\d{3,4}x\d{3,4}|h\.?26[45]|x26[45])\b|\.\w{3,4}$/i.test(got.title)) score -= 22; // the name of its file, more than its own
    if (words === 1 && got.title.length < 12) score -= 12;
    if (/^\W*@?[\w.]+\W*$/.test(got.title) && how !== "site") score -= 10; // looks like somebody's name
    if (score > best.score) best = { title: got.title, score };
  }
  if (by && plain(best.title) === plain(by)) best = { title: "", score: 0 };
  return { ...best, by };
}

export function nameFromFile(url) {
  if (!/^https?:/.test(url || "")) return "";
  const parts = (URL.parse(url)?.pathname || "").split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part; // a lone % in a name is no code for anything
    }
  });
  const own = partName(parts.pop() || "");
  if (own) return own;
  // ".../how-to-fold-a-crane/master.m3u8": a folder counts where it is made of words.
  return parts.reverse().slice(0, 3).map((part) => {
    const words = part.split(/[-_ ]+/);
    return words.length >= 3 && words.every((w) => /^(?:\p{L}+|\d{1,4})$/u.test(w)) && words.filter((w) => /^\p{L}{3,}$/u.test(w)).length >= 3 ? partName(part) : "";
  }).find(Boolean) || "";
}
function partName(last) {
  const name = last
    .replace(/\.\w{2,5}$/, "")
    .replace(/[_+]+/g, " ")
    .replace(/(?:[\s._-]+(?:\d{3,4}p(?:\d\d)?|\d{3,4}x\d{3,4}|[hs]d|fhd|uhd|4k|low|high|medium|mobile|web|final|h26[45]|x26[45]|avc|hevc|aac|\d{3,5}k(?:bps)?))+$/i, "")
    .trim();
  if (saysNothing(name) || /\b(?:hvc1|hev1|avc1|hevc|h\.?26[45]|bytevc\d|mp4a|aac|mime|tos)\b/i.test(name)) return ""; // words of machines
  // "how-to-fold-a-crane" → "how to fold a crane"; "save-50%" stays as it is.
  return /\s/.test(name) || (name.match(/-/g) || []).length < 2 ? name : name.replace(/-+/g, " ").trim();
}
