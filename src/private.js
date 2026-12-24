/**
 * Private details in the words of a capture: what is an email address, a
 * phone number, a card, a key. Patterns and arithmetic only, no page and no
 * pictures, so every rule is tested in private.test.js.
 *
 * It leans towards finding too much. Each find is shown before anything is
 * hidden: one too many costs a click, one too few costs a secret.
 */
import { isGlued, sameRow } from "./words.js";

/** Kinds of private detail, and what they are called. */
export const KINDS = {
  email: "Email",
  phone: "Phone",
  card: "Card number",
  account: "Account number",
  ip: "IP address",
  key: "Key or password",
};

/** Every space as one space, every dash as "-", every digit as 0-9; same length. */
const plain = (s) =>
  s
    .replace(/[\u00a0\u2000-\u200a\u202f\u3000\t\n]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 15));

const digitsOf = (s) => s.replace(/\D/g, "");

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

function ibanHolds(s) {
  const t = s.replace(/ /g, "");
  if (t.length < 15 || t.length > 34) return false;
  let rest = 0;
  for (const c of t.slice(4) + t.slice(0, 4)) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

/** Letters and digits thrown together, as no word or name is. */
function looksRandom(s) {
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s)) return true;
  if (s.length < 20 || !/\d/.test(s) || !/[a-z]/i.test(s)) return false;
  const longest = Math.max(...s.split(/[-_.]/).map((part) => part.length));
  if (longest < 16) return false;
  if (/^[0-9a-f]{24,}$/i.test(s)) return true;
  const sort = (c) => (/\d/.test(c) ? 0 : /[a-z]/.test(c) ? 1 : 2);
  const letters = s.replace(/[^A-Za-z0-9]/g, "");
  let turns = 0;
  for (let i = 1; i < letters.length; i++) if (sort(letters[i]) !== sort(letters[i - 1])) turns++;
  return turns / letters.length > (/[a-z]/.test(s) && /[A-Z]/.test(s) ? 0.3 : 0.22);
}

function phoneHolds(s, before) {
  const n = digitsOf(s).length;
  if (n < 7 || n > 15) return false;
  if (/(?:phone|tel|mobile|cell|call|fax|whatsapp|sms)\W*(?:us|me|no|number)?\W*$/i.test(before)) return true;
  const abroad = /^\(?(?:\+|00)/.test(s);
  if (abroad) return n >= 8;
  if (/\b(?:19|20)\d\d([ ./-])\d{1,2}\1\d{1,2}\b|\b\d{1,2}([./-])\d{1,2}\2(?:19|20)?\d\d\b/.test(s)) return false; // a date
  if (s[0] === "(") return n >= 9;
  const groups = s.split(/[ .-]/);
  if (groups.length === 1) return /^0\d{9,10}$/.test(s);
  if (/^[1-9]\d{0,2}(?:[ .]\d{3})+$/.test(s)) return false; // 1 234 567 890
  return n >= 9 && n <= 11;
}

/** Longest start of `s` that holds, giving up one group (or digit) at a time. */
function longest(s, holds, cut) {
  for (let t = s; t; t = t.replace(cut, "")) if (holds(t)) return t;
  return "";
}

const RULES = [
  { kind: "email", find: /[\p{L}\p{N}](?:[\p{L}\p{N}._%+'-]*[\p{L}\p{N}_+-])?@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}-]*[\p{L}\p{N}])+/gu },
  // Keys that say what they are.
  { kind: "key", find: /\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?|(?<![A-Za-z0-9])(?:(?:sk|pk|rk|whsec)[_-](?:[a-z]+[_-])*|gh[opsur]_|github_pat_|glpat-|xox[a-z]-|npm_|ya29\.|AKIA|ASIA|AIza|SG\.|hf_)[\w.-]{12,}/g },
  // "Password: hunter2", "code is 492 817"
  { kind: "key", find: /(?<=\b(?:pass(?:word|code|phrase)?|pwd|pin|secret|token|otp|cv[cv]2?|(?:api|access|secret|private|licen[cs]e|product)[ _-]?key|(?:verification|security|one-time|login|backup|recovery)[ _-]code)\b(?: is)?[ ]?[:=]?[ ]{0,2})(?=\S*\d)[^\s,;]{3,}(?: \d{3,4}\b)?/gi },
  { kind: "key", find: /[^\s?&#=:,;"'()<>[\]{}|]{20,}/g, holds: (s) => ((!s.includes("/") || /^[A-Za-z0-9+/]+$/.test(s)) && looksRandom(s)) || s.split("/").some(looksRandom) },
  { kind: "account", find: /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![A-Za-z0-9])/g, fit: (s) => longest(s, ibanHolds, / ?[A-Z0-9]+$/) },
  { kind: "account", find: /(?<![\w-])\d{3}-\d{2}-\d{4}(?![\w-])/g },
  { kind: "card", find: /(?<![\w.-])[2-6]\d{3}(?:[ -]?\d){9,18}/g, fit: (s) => longest(s, (t) => /\d$/.test(t) && /^\d{13,19}$/.test(digitsOf(t)) && luhn(digitsOf(t)), /\D*\d$/) },
  { kind: "ip", find: /(?<![\w.-])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\w-]|\.\d)/g, holds: (s, before) => !/(?:\bv|version)\W*$/i.test(before) && !/^(?:0|127)\./.test(s) },
  { kind: "ip", find: /(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, holds: (s) => (s.includes("::") ? s.split(":").filter(Boolean).length > 1 : s.split(":").length === 8) },
  { kind: "phone", find: /(?<![\w@/=#.,:$€£¥-])(?:\(?(?:\+|00)\d{1,3}\)?[ .-]?)?(?:\(\d{1,5}\)[ .-]?)?\d{1,12}(?:[ .-]\d{2,8}){0,5}(?!\w|[.,:]\d|[%°])/g, holds: phoneHolds },
];

/** The private details in a text: [{ kind, text, from, to }], none overlapping. */
export function privateIn(text) {
  const s = plain(String(text || ""));
  const found = [];
  for (const { kind, find, holds, fit } of RULES) {
    for (const m of s.matchAll(find)) {
      const value = fit ? fit(m[0]) : m[0];
      const from = m.index;
      const to = from + value.length;
      if (!value || (holds && !holds(value, s.slice(Math.max(0, from - 24), from)))) continue;
      if (found.some((f) => from < f.to && to > f.from)) continue;
      found.push({ kind, text: text.slice(from, to), from, to });
    }
  }
  return found.sort((a, b) => a.from - b.from);
}

/** A text with these kinds of detail taken out, for titles. */
export function withoutPrivate(text, kinds) {
  let out = String(text || "");
  for (const f of privateIn(out).reverse()) if (kinds.has(f.kind)) out = `${out.slice(0, f.from)}…${out.slice(f.to)}`;
  return out;
}

/** Does an address (of a page, a link, a mailto:) hold one of these kinds? */
export function addressHolds(url, kinds) {
  let open = String(url || "");
  try {
    open = decodeURIComponent(open);
  } catch {}
  return [open, open.replace(/[:/?&=#,;]/g, " ")].some((s) => privateIn(s).some((f) => kinds.has(f.kind)));
}

/** An address that says none of these: without its query, or only the site. */
export function plainAddress(url, kinds) {
  const says = (s) => addressHolds(s, kinds);
  if (!url || !says(url)) return url || "";
  try {
    const u = new URL(url);
    const page = u.origin + u.pathname;
    return says(page) ? `${u.origin}/` : page;
  } catch {
    return "";
  }
}

/** Words of one block as one string, and which word each letter is from. */
function joined(words, first, end, acrossLines) {
  let text = "";
  const from = [];
  for (let i = first; i < end; i++) {
    const before = i > first && words[i - 1];
    if (before && !(sameRow(before, words[i]) ? isGlued(before, words[i]) : acrossLines)) {
      text += " ";
      from.push(-1);
    }
    text += words[i].text;
    for (let n = 0; n < words[i].text.length; n++) from.push(i);
  }
  return { text, from };
}

/**
 * The private details in some words: [{ kind, text, words }], where `words`
 * are places in the list. A word is taken whole, so nothing of it stays.
 */
export function findPrivate(words) {
  const finds = [];
  for (let first = 0, end; first < words.length; first = end) {
    end = first + 1;
    while (end < words.length && words[end].block === words[first].block) end++;
    const taken = new Map(); // word → its find
    const read = (acrossLines) => {
      const { text, from } = joined(words, first, end, acrossLines);
      return privateIn(text).map((f) => ({ kind: f.kind, text: f.text, words: [...new Set(from.slice(f.from, f.to))].filter((i) => i >= 0) }));
    };
    for (const find of read(false)) {
      finds.push(find);
      for (const i of find.words) taken.set(i, find);
    }
    // Long keys and addresses are broken over lines without a space. Read
    // again with the lines joined, for what only shows that way.
    if (words.slice(first + 1, end).every((w, i) => sameRow(words[first + i], w))) continue;
    for (const find of read(true)) {
      if (!["email", "key"].includes(find.kind) || find.words.length < 2) continue;
      const known = find.words.map((i) => taken.get(i)).find(Boolean);
      if (!known) {
        finds.push(find);
        for (const i of find.words) taken.set(i, find);
        continue;
      }
      // Part of it is known: the rest belongs to it unless it is a plain word.
      for (const i of find.words) {
        if (taken.has(i) || !(/\d|[._@-]$/.test(words[i].text) || (known.kind === "key" && /[a-z][A-Z]/.test(words[i].text)))) continue;
        known.words.push(i);
        known.words.sort((a, b) => a - b);
        known.text = known.words.map((n) => words[n].text).join("");
        taken.set(i, known);
      }
    }
  }
  return finds;
}

/**
 * The boxes that cover a find, one per line, a little larger than its words.
 * `width` and `height` are the picture's, in the same pixels as the words.
 */
export function coverBoxes(words, indexes, width, height) {
  const boxes = [];
  for (const i of indexes) {
    const w = words[i];
    const last = boxes.at(-1);
    if (last && sameRow(last, w)) {
      const right = Math.max(last.x + last.width, w.x + w.width);
      const bottom = Math.max(last.y + last.height, w.y + w.height);
      last.x = Math.min(last.x, w.x);
      last.y = Math.min(last.y, w.y);
      last.width = right - last.x;
      last.height = bottom - last.y;
    } else boxes.push({ x: w.x, y: w.y, width: w.width, height: w.height });
  }
  return boxes.map((b) => {
    const pad = Math.max(2, b.height * 0.12);
    const x = Math.max(0, Math.floor(b.x - pad));
    const y = Math.max(0, Math.floor(b.y - pad / 2));
    return {
      x,
      y,
      width: Math.min(width, Math.ceil(b.x + b.width + pad)) - x,
      height: Math.min(height, Math.ceil(b.y + b.height + pad / 2)) - y,
    };
  });
}

/** The colour most of these RGBA pixels have, as #rrggbb. */
export function commonColour(data) {
  const votes = new Map();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const v = votes.get(key) || [0, 0, 0, 0];
    v[0]++;
    v[1] += data[i];
    v[2] += data[i + 1];
    v[3] += data[i + 2];
    votes.set(key, v);
  }
  let best = [1, 128, 128, 128];
  let most = 0;
  for (const v of votes.values()) if (v[0] > most) [best, most] = [v, v[0]];
  return `#${best.slice(1).map((c) => Math.round(c / best[0]).toString(16).padStart(2, "0")).join("")}`;
}
