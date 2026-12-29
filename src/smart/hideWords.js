/**
 * What of a text is not for others: pure rules, no page (hideWords.test.js).
 * On top of the patterns of src/private.js: the person's own words, names and
 * codes that were learned, @names, long numbers, and what stands behind
 * "Shop Code:".
 */
import { privateIn } from "../private.js";
import { HIDE } from "./settings.js";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LABEL = String.raw`(?:shop|seller|store|merchant|customer|client|member|order|invoice|account|tax|vat|user|employee|tracking)`;
const NUMBER_OF = String.raw`(?:code|id|no\.?|number|#)`;
const CODES = [
  /(?<![\w.,$€£¥-])\d{15,}(?![\w-])/g,
  new RegExp(String.raw`(?<=\b${LABEL}[ _-]?${NUMBER_OF}\s*[:#=-]?\s{0,2})(?=[\w-]*\d)[A-Z0-9][\w-]{4,}`, "gi"),
];
const HANDLE = /(?<=^|[\s(,;:|"'])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?/gu;
/** Only a label, what it names stands in the next box. */
export const isLabel = (text) => new RegExp(String.raw`^\s*${LABEL}[ _-]?${NUMBER_OF}\s*[:#]?\s*$`, "i").test(text);

/** Everything that must be there for a rule to find anything, so most texts are passed over at once. */
const MAY = /[@\d]|::|[^\s]{20}/;

/** { find(text) → [{ from, to, what }] in order, none overlapping }, for these settings. */
export function finderFor({ hideKinds, hideWords, hideLearned = [], hideLearn = true }) {
  const kinds = new Set(hideKinds.flatMap((id) => HIDE[id]?.kinds || []));
  const own = [...hideWords, ...(hideLearn ? hideLearned.filter((l) => l.what !== "logo").map((l) => l.word) : [])]
    .map((w) => w.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  // "Jo" is not hidden inside "job"; with letters of no spaces between words there are no such borders.
  const words = own.length && new RegExp(own.map((w) => `${/^[\p{Script=Latin}\p{N}]/u.test(w) ? "(?<![\\p{Script=Latin}\\p{N}])" : ""}${escape(w).replace(/\s+/g, "\\s+")}${/[\p{Script=Latin}\p{N}]$/u.test(w) ? "(?![\\p{Script=Latin}\\p{N}])" : ""}`).join("|"), "giu");

  function find(text) {
    const found = [];
    const add = (from, to, what) => {
      if (to > from && !found.some((f) => from < f.to && to > f.from)) found.push({ from, to, what });
    };
    if (words) for (const m of text.matchAll(words)) add(m.index, m.index + m[0].length, "word");
    if (kinds.size && MAY.test(text)) {
      for (const f of privateIn(text)) if (kinds.has(f.kind)) add(f.from, f.to, f.kind);
      if (kinds.has("code")) for (const rule of CODES) for (const m of text.matchAll(rule)) add(m.index, m.index + m[0].length, "code");
      if (kinds.has("handle")) for (const m of text.matchAll(HANDLE)) add(m.index, m.index + m[0].length, "handle");
    }
    return found.sort((a, b) => a.from - b.from);
  }
  return { find, some: (text) => find(text).length > 0, hasWords: !!words, isWord: (text) => !!words && [...text.matchAll(words)].length > 0 };
}

const TOO_COMMON = /^(?:there|you|user|admin|guest|friend|everyone|all|back|home|menu|account|my account|settings|profile|sign in|log in|login|help|team|world|again)$/i;
/** Names a page greets somebody with, and codes it calls theirs. */
export function learnFrom(text) {
  const found = [];
  const name = (raw) => {
    const word = raw.replace(/[\s.,!👋]+$/u, "").trim();
    if (word.length < 3 || word.length > 50 || word.split(/\s+/).length > 5 || TOO_COMMON.test(word)) return;
    found.push({ what: "name", word });
    // "Acme Tools Official Shop" is also called "Acme Tools".
    const short = word.replace(/(?:\s+(?:approved|official|shop|store|us|uk|llc|ltd|inc|gmbh))+\.?$/i, "").trim();
    if (short !== word && short.length >= 4 && !TOO_COMMON.test(short)) found.push({ what: "name", word: short });
  };
  for (const m of text.matchAll(/\b(?:good (?:morning|afternoon|evening)|welcome(?: back)?|signed in as|logged in as)[,:]?[ \t]+([\p{Lu}\p{N}][^\n,!?.|<>]{2,58})/giu)) name(m[1]);
  for (const m of text.matchAll(/\b(?:shop|seller|store|merchant) (?:code|id)[ \t]*[:#][ \t]*([A-Z0-9][A-Z0-9-]{5,30})\b/gi)) if (/\d/.test(m[1])) found.push({ what: "code", word: m[1] });
  return found;
}

/** The same picture in another size has the same name: "logo.png~48x48?v=2" is "logo.png". */
export function pictureName(url) {
  if (!url || /^(?:data|blob):/.test(url)) return "";
  const last = url.split(/[?#]/)[0].split("~")[0].split("/").pop();
  return last.length > 5 ? last : "";
}
