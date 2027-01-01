/**
 * Videos that come in pieces: what their lists say. Two kinds are in use, HLS
 * (.m3u8) and DASH (.mpd). DASH is put into the words of HLS here, so that
 * everything after this knows only one of them.
 *
 *   readStream(text, url) → { ways, seconds, live, locked }
 *     ways     the qualities, best first: { height, width, rate, fps, url, sound }
 *              `url` and `sound` are lists; those made here are in `files`; `whole`
 *              are the files it is made of, where it is that simple
 *     parts    all lists an HLS list leads to
 *     texts    its subtitles: [{ url, name, lang }]
 *     files    { address: text } of the lists made here
 *     others   { address: [the same file elsewhere] }, where the list names several places
 *     locked   it is protected (DRM), and nothing in it is open: not to be saved
 */
const at = (url, base) => URL.parse(url, base)?.href || "";
const number = (n) => (Number.isFinite(+n) ? +n : 0);

/** NAME="a, b",N=2 → { NAME: "a, b", N: "2" } */
export function attributesOf(line) {
  const all = {};
  for (const [, name, quoted, plain] of line.matchAll(/([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/g)) all[name] = quoted ?? plain;
  return all;
}

/** A key anyone who may watch gets (AES-128) is part of the format; any other belongs to a protection. */
const isLock = (key) => {
  const { METHOD = "NONE", KEYFORMAT = "identity" } = attributesOf(key);
  return METHOD !== "NONE" && (METHOD !== "AES-128" || KEYFORMAT !== "identity");
};

export function readHls(text, url) {
  if (!/^\uFEFF?\s*#EXTM3U/.test(text)) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const locked = lines.some((l) => /^#EXT-X-(?:SESSION-)?KEY:/.test(l) && isLock(l));
  const files = {};
  if (!lines.some((l) => l.startsWith("#EXT-X-STREAM-INF:"))) {
    const seconds = lines.reduce((sum, l) => sum + (l.startsWith("#EXTINF:") ? number(parseFloat(l.slice(8))) : 0), 0);
    const live = !lines.includes("#EXT-X-ENDLIST") && !lines.some((l) => /^#EXT-X-PLAYLIST-TYPE:\s*VOD/.test(l));
    return { ways: [{ height: 0, width: 0, rate: 0, fps: 0, url, sound: "" }], seconds, live, locked, files, single: true };
  }
  const sounds = lines.filter((l) => l.startsWith("#EXT-X-MEDIA:")).map(attributesOf).filter((m) => m.TYPE === "AUDIO");
  const ways = [];
  lines.forEach((line, i) => {
    if (!line.startsWith("#EXT-X-STREAM-INF:")) return;
    const its = attributesOf(line);
    const to = lines.slice(i + 1).find((l) => !l.startsWith("#"));
    if (!to) return;
    const [width = 0, height = 0] = (its.RESOLUTION || "").split("x").map(number);
    const group = sounds.filter((m) => m["GROUP-ID"] === its.AUDIO && m.URI);
    const sound = group.find((m) => m.DEFAULT === "YES") || group[0];
    ways.push({ height, width, rate: number(its["AVERAGE-BANDWIDTH"] || its.BANDWIDTH), fps: number(its["FRAME-RATE"]), codecs: its.CODECS || "", url: at(to, url), sound: sound ? at(sound.URI, url) : "" });
  });
  const texts = lines.filter((l) => l.startsWith("#EXT-X-MEDIA:")).map(attributesOf).filter((m) => m.TYPE === "SUBTITLES" && m.URI).map((m) => ({ url: at(m.URI, url), name: m.NAME || m.LANGUAGE || "", lang: m.LANGUAGE || "" }));
  // All it leads to, also what is not offered: none of these is a video of its own.
  const parts = [...ways.flatMap((w) => [w.url, w.sound]), ...lines.filter((l) => /^#EXT-X-(?:MEDIA|I-FRAME-STREAM-INF):/.test(l)).map((l) => at(attributesOf(l).URI || "", url))].filter(Boolean);
  return { ways: tidy(ways), seconds: 0, live: false, locked, files, parts, texts };
}

/** One of each size: the kind every player opens (H.264) before others, then the richest; best first. What is only sound goes when there are pictures. */
function tidy(ways) {
  const seen = new Map();
  const seeing = ways.filter((w) => w.height);
  for (const w of seeing.length ? seeing : ways) {
    const was = seen.get(w.height);
    const [old, now] = [was, w].map((v) => /avc[13]/.test(v?.codecs || ""));
    if (!was || (now === old ? w.rate > was.rate : now)) seen.set(w.height, w);
  }
  return [...seen.values()].sort((a, b) => b.height - a.height || b.rate - a.rate);
}

// ─── DASH ────────────────────────────────────────────────────────────

const plain = (s) => s.replace(/&(?:amp|lt|gt|quot|apos|#(\d+)|#x([\da-f]+));/gi, (all, dec, hex) => (dec || hex ? String.fromCodePoint(parseInt(dec || hex, dec ? 10 : 16)) : { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[all.toLowerCase()]));

/** Just enough XML for such a list: { name, its, all, text }. The service worker has no parser of its own. */
export function readXml(text) {
  const root = { name: "", its: {}, all: [], text: "" };
  const way = [root];
  for (const [, comment, data, shut, name, its, done, words] of text.matchAll(/(<!--[\s\S]*?-->|<[?!][^\[>]*>)|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    const top = way.at(-1);
    if (comment) continue;
    if (data !== undefined || words !== undefined) top.text += data ?? plain(words);
    else if (shut) way.length > 1 && way.pop();
    else {
      const one = { name: name.split(":").pop(), its: {}, all: [], text: "" };
      for (const [, key, a, b] of its.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) one.its[key] = plain(a ?? b);
      top.all.push(one);
      if (!done) way.push(one);
    }
  }
  return root;
}
const those = (el, name) => el?.all.filter((c) => c.name === name) || [];
const the = (el, name) => those(el, name)[0];

/** "PT1H2M3.5S" → seconds */
export function secondsOf(text) {
  const [, days, hours, minutes, seconds] = /^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?)?$/.exec(text || "") || [];
  return number(days || 0) * 86400 + number(hours || 0) * 3600 + number(minutes || 0) * 60 + number(seconds || 0);
}

const fill = (pattern, its) =>
  pattern.replace(/\$(?:(RepresentationID|Bandwidth|Number|Time)(?:%0(\d+)d)?)?\$/g, (_, what, wide) => (what ? String(its[what]).padStart(+wide || 0, "0") : "$"));

/** The pieces of one version in one period: { init, parts: [{ url, range, seconds }] }, or null. */
function piecesOf(period, set, rep, base, seconds) {
  const from = [base, ...[period, set, rep].map((el) => the(el, "BaseURL")?.text.trim())].reduce((b, own) => (own ? at(own, b) : b));
  const its = { RepresentationID: rep.its.id, Bandwidth: rep.its.bandwidth };
  /** A rule may stand in parts at each step: the inner one counts. */
  const rule = (name) => {
    const all = [period, set, rep].map((el) => the(el, name)).filter(Boolean);
    return all.length ? { its: Object.assign({}, ...all.map((r) => r.its)), all: all.toReversed().flatMap((r) => r.all) } : null;
  };
  const range = (text) => {
    const [a, b] = (text || "").split("-").map(Number);
    return text ? `${b - a + 1}@${a}` : "";
  };
  const template = rule("SegmentTemplate");
  const list = !template && rule("SegmentList");
  const steps = (r) => {
    const scale = number(r.its.timescale) || 1;
    const line = the(r, "SegmentTimeline");
    const out = [];
    if (!line) {
      const each = number(r.its.duration) / scale;
      const many = each ? Math.min(100000, Math.ceil(seconds / each - 0.001)) : 0;
      for (let i = 0; i < many; i++) out.push({ time: i * number(r.its.duration), seconds: Math.min(each, seconds - i * each) });
      return out;
    }
    let time = 0;
    const all = those(line, "S");
    const start = number(r.its.presentationTimeOffset);
    all.forEach(({ its: s }, i) => {
      if (s.t !== undefined) time = number(s.t);
      const d = number(s.d);
      if (!d) return;
      let again = number(s.r);
      if (again < 0) again = Math.ceil(((all[i + 1]?.its.t !== undefined ? number(all[i + 1].its.t) : start + seconds * scale) - time) / d) - 1;
      for (let n = 0; n <= again && out.length < 100000; n++, time += d) out.push({ time, seconds: d / scale });
    });
    return out;
  };
  if (template?.its.media) {
    const first = template.its.startNumber === undefined ? 1 : number(template.its.startNumber);
    return {
      init: template.its.initialization ? { url: at(fill(template.its.initialization, its), from), range: "" } : null,
      parts: steps(template).map((s, i) => ({ url: at(fill(template.its.media, { ...its, Number: first + i, Time: s.time }), from), range: "", seconds: s.seconds })),
    };
  }
  if (list) {
    const all = those(list, "SegmentURL");
    const init = the(list, "Initialization");
    const times = steps(list);
    return {
      init: init ? { url: at(init.its.sourceURL || "", from), range: range(init.its.range) } : null,
      parts: all.map((s, i) => ({ url: at(s.its.media || "", from), range: range(s.its.mediaRange), seconds: times[i]?.seconds || seconds / all.length })),
    };
  }
  return from === base ? null : { init: null, parts: [{ url: from, range: "", seconds }] }; // all of it is one file
}

export const MADE = "https://made.invalid/";

export function readDash(text, url) {
  const mpd = the(readXml(text), "MPD");
  if (!mpd) return null;
  const base = at(the(mpd, "BaseURL")?.text.trim() || "", url) || url;
  const whole = secondsOf(mpd.its.mediaPresentationDuration);
  const periods = those(mpd, "Period").map((el, i, all) => {
    const start = secondsOf(el.its.start);
    const next = all[i + 1]?.its.start;
    return { el, seconds: secondsOf(el.its.duration) || (next ? secondsOf(next) - start : Math.max(0, whole - start)) };
  });
  const files = {};
  const others = {};
  const texts = periods.length !== 1 ? [] : those(periods[0].el, "AdaptationSet").flatMap((set) => those(set, "Representation").slice(0, 1).flatMap((rep) => {
    const to = the(rep, "BaseURL")?.text.trim();
    return to && /vtt/i.test(`${rep.its.mimeType || set.its.mimeType || ""} ${to}`) ? [{ url: at(to, base), name: the(set, "Label")?.text.trim() || set.its.lang || "", lang: set.its.lang || "" }] : [];
  }));
  const kindOf = (set, rep) => (rep.its.mimeType || set.its.mimeType || set.its.contentType || (rep.its.height || set.its.height ? "video" : /^(?:mp4a|opus|ac-3|ec-3|flac)/.test(rep.its.codecs || set.its.codecs) ? "audio" : "")).split("/")[0];
  const shut = { video: false, audio: false }; // one version can be protected and another be open to all: the open ones are left
  const versions = periods.map(({ el, seconds }) => {
    const out = { video: [], audio: [] };
    for (const set of those(el, "AdaptationSet")) {
      const trick = those(set, "EssentialProperty").some((p) => /trickmode/.test(p.its.schemeIdUri || ""));
      for (const rep of those(set, "Representation")) {
        const kind = kindOf(set, rep);
        if (trick || !out[kind]) continue;
        if (the(set, "ContentProtection") || the(rep, "ContentProtection")) {
          shut[kind] = true;
          continue;
        }
        const pieces = piecesOf(el, set, rep, base, seconds);
        if (!pieces?.parts.length) continue;
        const places = pieces.init || pieces.parts.length > 1 ? [] : those(rep, "BaseURL").map((b) => at(b.text.trim(), base));
        if (places.length > 1) others[pieces.parts[0].url] = places.filter((p) => p !== pieces.parts[0].url);
        const [n, by = 1] = (rep.its.frameRate || set.its.frameRate || "0").split("/").map(Number);
        out[kind].push({ height: number(rep.its.height || set.its.height), width: number(rep.its.width || set.its.width), rate: number(rep.its.bandwidth), fps: n / by || 0, codecs: rep.its.codecs || set.its.codecs || "", main: those(set, "Role").some((r) => r.its.value === "main"), pieces });
      }
    }
    return out;
  });
  const full = versions.filter((v) => v.video.length || v.audio.length);
  const locked = ["video", "audio"].some((kind) => shut[kind] && !versions.some((v) => v[kind].length));
  if (!full.length) return locked ? { ways: [], seconds: whole, live: false, locked, files } : null;

  const write = (name, picks) => {
    const lines = ["#EXTM3U", "#EXT-X-VERSION:7", `#EXT-X-TARGETDURATION:${Math.ceil(Math.max(...picks.flatMap((p) => p.pieces.parts.map((s) => s.seconds)), 1))}`, "#EXT-X-PLAYLIST-TYPE:VOD"];
    picks.forEach(({ pieces: { init, parts } }, i) => {
      if (i) lines.push("#EXT-X-DISCONTINUITY");
      if (init) lines.push(`#EXT-X-MAP:URI="${init.url}"${init.range && `,BYTERANGE="${init.range}"`}`);
      for (const p of parts) lines.push(`#EXTINF:${p.seconds.toFixed(5)},`, ...(p.range ? [`#EXT-X-BYTERANGE:${p.range}`] : []), p.url);
    });
    files[MADE + name] = [...lines, "#EXT-X-ENDLIST", ""].join("\n");
    return MADE + name;
  };
  const fileOf = (p) => (p && full.length === 1 && !p.pieces.init && p.pieces.parts.length === 1 ? p.pieces.parts[0].url : "");
  const richest = (all) => all.toSorted((a, b) => b.main - a.main || /^mp4a/.test(b.codecs) - /^mp4a/.test(a.codecs) || b.rate - a.rate)[0];
  const sounds = full.map((v) => richest(v.audio));
  const sound = sounds.every(Boolean) ? write("sound.m3u8", sounds) : "";
  const seconds = whole || periods.reduce((sum, p) => sum + p.seconds, 0);
  const choices = tidy(full[0].video);
  const ways = choices.map((c, i) => {
    // An advertisement in between may not come in the same sizes.
    const picks = full.map((v) => v.video.toSorted((a, b) => Math.abs(a.height - c.height) - Math.abs(b.height - c.height) || b.rate - a.rate)[0]).filter(Boolean);
    picks[0] = c;
    return { height: c.height, width: c.width, rate: c.rate + (sounds[0]?.rate || 0), fps: c.fps, codecs: c.codecs, url: write(`video-${i}.m3u8`, picks), sound, ...(fileOf(c) && (!sounds[0] || fileOf(sounds[0])) && { whole: { see: fileOf(c), hear: fileOf(sounds[0]) } }) };
  });
  if (!ways.length && sound) ways.push({ height: 0, width: 0, rate: sounds[0].rate, fps: 0, codecs: sounds[0].codecs, url: sound, sound: "" });
  return { ways, seconds, live: mpd.its.type === "dynamic", locked, files, others, texts, dash: true };
}

export const readStream = (text, url) => (/^\uFEFF?\s*#EXTM3U/.test(text) ? readHls(text, url) : /<MPD[\s>]/.test(text) ? readDash(text, url) : null);

/** The list that leads to one quality with its sound, and to nothing else. */
export function listFor(way, onlySound = false) {
  if (onlySound && way.sound) return `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=128000\n${way.sound}\n`;
  const its = [`BANDWIDTH=${way.rate || 1000000}`, way.width && `RESOLUTION=${way.width}x${way.height}`, way.codecs && `CODECS="${way.codecs}"`, way.sound && 'AUDIO="sound"'].filter(Boolean).join(",");
  return `#EXTM3U\n${way.sound ? `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="sound",NAME="Sound",DEFAULT=YES,AUTOSELECT=YES,URI="${way.sound}"\n` : ""}#EXT-X-STREAM-INF:${its}\n${way.url}\n`;
}

/** The addresses of a list's pieces, in order; none where several are cut from one file. */
export function piecesIn(text, url) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => l.startsWith("#EXT-X-BYTERANGE"))) return [];
  return lines.filter((l) => !l.startsWith("#")).map((l) => at(l, url));
}
