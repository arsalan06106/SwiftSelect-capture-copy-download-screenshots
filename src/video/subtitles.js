/**
 * The subtitles of a video as a file every player opens (.srt). Sites have them
 * as WebVTT, whole or in pieces like the video itself.
 *
 *   toSrt(text)            WebVTT (or SRT) → SRT, "" when nothing is said in it
 *   getSubtitles(at, ask)  → SRT; `at` { url, text }, `ask` (url) → its answer, or null
 *   subtitlePath(video, way, { lang, name })  its name, so that a player finds it by itself
 */
import { fileWords } from "../fileName.js";
import { videoPath } from "./rules.js";
import { piecesIn } from "./streams.js";

const MOST = 3000; // pieces of one list
const stamp = (t) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const two = (n) => String(Math.floor(n)).padStart(2, "0");
  return `${two(ms / 3600000)}:${two((ms / 60000) % 60)}:${two((ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
};
const secondsIn = (text) => text.split(":").reduce((sum, part) => sum * 60 + Number(part.replace(",", ".")), 0);
const plain = (s) => s.replace(/<(?!\/?[biu]>)[^>]*>/gi, "").replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", nbsp: " ", lrm: "", rlm: "" })[n]);

export function toSrt(text) {
  const cues = new Map(); // what is said over the edge of two pieces stands in both
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const [, from, to] = /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/.exec(lines[i]) || [];
    if (!from) continue;
    const said = [];
    while (++i < lines.length && lines[i].trim()) said.push(plain(lines[i]).trim());
    const words = said.filter(Boolean).join("\n");
    if (words) cues.set(`${from} ${to} ${words}`, { from: secondsIn(from), to: secondsIn(to), words });
  }
  return [...cues.values()].sort((a, b) => a.from - b.from).map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(c.to)}\n${c.words}\n`).join("\n");
}

export async function getSubtitles({ url, text = "" }, ask) {
  const r = text ? null : await ask(url);
  const whole = text || (r && (await r.text())) || "";
  if (!/^\uFEFF?\s*#EXTM3U/.test(whole)) return toSrt(whole);
  const urls = piecesIn(whole, r?.url || url).slice(0, MOST);
  const parts = new Array(urls.length).fill("");
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, async () => {
    while (next < urls.length) {
      const i = next++;
      parts[i] = (await (await ask(urls[i]))?.text()) ?? null;
    }
  }));
  if (parts.includes(null)) return ""; // with a gap in it, nobody would know why it is silent
  return toSrt(parts.join("\n\n"));
}

export const subtitlePath = (video, way, { lang = "", name = "" }) => videoPath(video, way).replace(/\.\w+$/, `.${fileWords(lang || name, 24).replace(/\s+/g, "-") || "subtitles"}.srt`);
