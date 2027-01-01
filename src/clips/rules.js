/**
 * What the clipboard keeps, and where its glass sits: the parts of it that
 * need neither a page nor a database, so they are tested by themselves.
 */
import { privateIn } from "../private.js";

/** How much is kept, unless the settings say otherwise (clipMost, clipDays; no days: for good). Beyond it the oldest go, except those kept on purpose. */
export const MOST = 60;
export const MOST_BYTES = 400 * 1024 * 1024;
export const DAYS = 7;
export const LONGEST_TEXT = 200000;

/** The Gallery never keeps these by itself: keys and passwords, cards, accounts. */
const SECRET = new Set(["key", "card", "account"]);
export const isSecret = (text) => privateIn(String(text)).some((f) => SECRET.has(f.kind));

/** Not even the clipboard does: the number of a card or an account. Keys and passwords it keeps, and shows covered. */
export const isAccount = (text) => privateIn(String(text)).some((f) => f.kind === "card" || f.kind === "account");

/** Its beginning, to know it by, and dots for the rest; how long it is stays open. */
const DOTS = "•".repeat(10);
const half = (s) => s.slice(0, Math.min(12, Math.floor(s.length / 3))) + DOTS;

/** A text as it may be seen: keys and passwords in it half covered. What is copied is always the whole. */
export function covered(text) {
  const all = String(text);
  const word = all.trim();
  if (looksLikePassword(word)) return half(word);
  let out = "";
  let at = 0;
  for (const f of privateIn(all).filter((f) => f.kind === "key").sort((a, b) => a.from - b.from)) {
    out += all.slice(at, f.from) + half(f.text);
    at = f.to;
  }
  return out + all.slice(at);
}

/** Fields whose contents are nobody's business. */
export function isSecretField(field) {
  if (!field?.matches?.("input, textarea")) return false;
  return field.type === "password" || /password|one-time-code|\bcc-/.test(field.autocomplete || field.getAttribute("autocomplete") || "");
}

/**
 * The clips to let go of, newest first in, ids out. Each is { id, at, kept,
 * bytes }. Those kept on purpose never go by themselves.
 */
export function outdated(clips, now = Date.now(), { most = MOST, days = DAYS } = {}) {
  let count = 0;
  let bytes = 0;
  const gone = [];
  for (const clip of clips) {
    if (clip.kept) continue;
    count++;
    bytes += clip.bytes || 0;
    if (count > most || (bytes > MOST_BYTES && count > 1) || (days > 0 && now - clip.at > days * 864e5)) gone.push(clip.id);
  }
  return gone;
}

/**
 * One word of letters, digits and signs thrown together: what a password
 * looks like. It is kept like any other, and shown covered (`covered`).
 */
export function looksLikePassword(text) {
  const t = String(text).trim();
  if (t.length < 8 || t.length > 128 || /\s/.test(t) || /^https?:|^[^@]+@[^@]+\.[a-z]{2,}$/i.test(t)) return false;
  // Names of files, packages and versions have dots and slashes too, but not
  // letters and digits taking turns.
  const name = /^[\w-]+(?:[./][\w-]+)+$/.test(t) && (t.match(/[a-z]\d/gi) || []).length < 3;
  return !name && [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) => kind.test(t)).length >= 3;
}

/** What a text is, for how it is shown: an address, a colour, code or words. */
export function kindOfText(text) {
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return "link";
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^(?:rgb|hsl|oklch|oklab)a?\([\d.,%/\s-]+(?:deg)?[\d.,%/\s-]*\)$/i.test(t)) return "colour";
  const lines = t.split("\n");
  const codeLike = lines.filter((l) => /[{};]\s*$|^\s*(?:<\/?\w|import |const |let |var |function |def |class |return |if ?\(|\$ |#include|\/\/)/.test(l)).length;
  if (codeLike >= Math.max(1, lines.length * 0.3)) return "code";
  return "words";
}

/** An extension's address is its id, thirty-two letters nobody can read. */
const EXTENSION = /^[a-p]{32}$/;
/** Where a clip came from, in words that fit on it. `own` is SwiftSelect's id. */
export function placeName(host, own = "") {
  const name = String(host || "").trim();
  if (EXTENSION.test(name)) return name === own ? "SwiftSelect" : "An extension";
  if (name.length <= 28) return name;
  // The end of an address says whose it is: its beginning makes way.
  const parts = name.split(".");
  while (parts.length > 2 && parts.join(".").length > 27) parts.shift();
  const end = parts.join(".");
  return end.length <= 27 ? `…${end}` : `…${end.slice(-26)}`;
}

/** Pictures and texts are kept, nothing else. What is dragged says so by its types. */
const TEXT_FILE = /^text\/|^application\/(?:json|xml|javascript|x-yaml|yaml|x-sh|sql|toml|rtf)|\+(?:xml|json)$/i;
const TEXT_NAME = /\.(?:txt|md|markdown|csv|tsv|json|xml|ya?ml|log|ini|toml|html?|css|jsx?|tsx?|mjs|py|rb|go|rs|java|kt|c|h|cpp|cs|php|sh|sql|srt|vtt)$/i;
export const LARGEST_TEXT_FILE = 2 * 1024 * 1024;
export function kindOfFile({ type = "", name = "" } = {}) {
  if (/^image\//i.test(type)) return "picture";
  return TEXT_FILE.test(type) || (!type && TEXT_NAME.test(name)) || TEXT_NAME.test(name) ? "text" : "";
}
/** `items`: [{ kind, type }] of a drag, `types` its list. While it is on its way only these are known. */
export function canTake({ types = [], items = [] } = {}) {
  const has = (t) => [...types].includes(t);
  if (has("text/plain") || has("text/html") || has("text/uri-list")) return true;
  if (!has("Files")) return false;
  const files = [...items].filter((i) => i.kind === "file");
  // A file without a type may be a text: its name is known only once it is let go.
  return !files.length || files.some((f) => !f.type || kindOfFile(f));
}

/**
 * How much something that is dragged seems to want to come here, 0 to 1.
 * `far` is how far it is from the glass (0: on it), `speed` its way in px/ms,
 * `to` the way there. Coming nearer counts for most, passing by for little,
 * going away for nothing; held still near it is a question, not an answer.
 */
export function pull({ far, speed = { x: 0, y: 0 }, to = { x: 0, y: 0 }, reach = 240 }) {
  if (far <= 0) return 1;
  if (far >= reach) return 0;
  const near = (1 - far / reach) ** 1.25;
  const fast = Math.hypot(speed.x, speed.y);
  const way = Math.hypot(to.x, to.y);
  if (fast < 0.04 || !way) return near * 0.75;
  const toward = (speed.x * to.x + speed.y * to.y) / (fast * way);
  if (toward <= 0) return near * 0.35 * (1 + toward);
  return Math.min(1, near * (0.55 + 0.75 * toward));
}

/**
 * A free spot along the side: `want` is where its middle should be, `taken`
 * the stretches others lie on ([from, to]), `tall` how much it needs. The
 * nearest free one, or `or` (where it wanted to be) when there is none.
 */
export function freeSpot(want, taken, tall, { from = 0, to = Infinity, air = 8, or = want } = {}) {
  const half = tall / 2 + air;
  const free = (y) => y - half >= from && y + half <= to && !taken.some(([a, b]) => y + half > a && y - half < b);
  if (free(want)) return want;
  const spots = taken.flatMap(([a, b]) => [a - half, b + half]).filter(free);
  return spots.sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0] ?? or;
}

// ─── The glass ───────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const EAR = { width: 19, height: 50 };
export const NAP = { width: 11, height: 50 };
export const DROP = 54;
export const CARD = { width: 368, height: 500 };
const BYE = { width: 318, height: 66 };
export const GAP = 12;

/**
 * Its box in a window of `room`. `place` is { side, x, y }: a side it is
 * tucked into ("left", "right" or ""), and the centre of the drop as shares
 * of the window, so it lies in the same spot in a window of another size.
 *   ear    its papers, looking out of the side; `asleep`, a handle of glass
 *   drop   the round one, beside the edge or where it was put down
 *   open   the card, grown from there: as tall as what is in it (`tall`), and
 *          with its head where that was (`top`) once it is open
 *   bye    a word on where it went, before it goes
 */
export function boxOf(state, { side = "right", x = 1, y = 0.5 } = {}, room, { tall = CARD.height, top = null, asleep = false } = {}) {
  const cy = clamp(y * room.height, DROP / 2 + GAP, room.height - DROP / 2 - GAP);
  const cx = side === "left" ? GAP + DROP / 2 : side === "right" ? room.width - GAP - DROP / 2 : clamp(x * room.width, DROP / 2 + GAP, room.width - DROP / 2 - GAP);
  if (state === "ear" && side) {
    const size = asleep ? NAP : EAR;
    return { x: side === "left" ? 0 : room.width - size.width, y: cy - size.height / 2, ...size };
  }
  if (state === "ear" || state === "drop") return { x: cx - DROP / 2, y: cy - DROP / 2, width: DROP, height: DROP };
  const most = state === "bye" ? BYE : { width: CARD.width, height: Math.min(CARD.height, tall) };
  const width = Math.min(most.width, room.width - 2 * GAP);
  const height = Math.min(most.height, room.height - 2 * GAP);
  return {
    x: clamp(side === "left" ? GAP : side === "right" ? room.width - GAP - width : cx - width / 2, GAP, room.width - GAP - width),
    y: clamp(top ?? cy - height / 2, GAP, room.height - GAP - height),
    width,
    height,
  };
}

/** The side it goes to: its own, or the nearer one if it lies free. */
export const nearSide = ({ side, x = 1 }) => side || (x < 0.5 ? "left" : "right");

/**
 * The side for a clipboard nobody has put anywhere: the left one, unless the
 * pointer is clearly more often there than at the right. `been`: how often it
 * was seen in the left and the right third. Once it is at a side it takes a
 * clear change to move it, so it does not go to and fro.
 */
export function quietSide({ left = 0, right = 0, side = "left" } = {}) {
  if (left + right < 400) return side;
  if (side === "left") return left > right * 1.6 ? "right" : "left";
  return right > left * 1.2 ? "left" : "right";
}

/** Lying free and not used for this long, it goes to the nearest side. */
export const IDLE = 60 * 1000;
/** Nothing came and nobody touched it for this long: at its side it sinks to its handle. */
export const DOZE = 5 * 1000;
/** Awake at its side, it leans towards a pointer this near, in px. */
export const LURE = 150;
/** Asleep, it looks out again only when the pointer all but touches it. */
export const STIR = 48;

/** How a picture is shown: a strip takes the whole width, every other one is a tile, two beside each other. */
export function shapeOfPicture({ width, height, scale = 0 }) {
  return width / (scale || 1) >= 200 && width / height >= 1.9 ? "wide" : "tile";
}

/**
 * Let go at `at` (the drop's centre) while moving at `speed` px/ms: where it
 * comes to rest. A flick carries it on; near a side, it tucks in there.
 */
export function restPlace(at, speed, room) {
  const x = at.x + speed.x * 160;
  const y = at.y + speed.y * 110;
  const side = x < DROP * 1.1 ? "left" : x > room.width - DROP * 1.1 ? "right" : "";
  return { side, x: clamp(x / room.width, 0, 1), y: clamp(y / room.height, 0, 1) };
}
