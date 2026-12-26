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

/** Never remembered from a page: keys and passwords, cards, accounts. */
const SECRET = new Set(["key", "card", "account"]);
export const isSecret = (text) => privateIn(String(text)).some((f) => SECRET.has(f.kind));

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
 * looks like. Asked only of text put on the clipboard by a button or another
 * program, never of what someone chose with the pointer.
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

// ─── The glass ───────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const EAR = { width: 19, height: 50 };
export const NAP = { width: 12, height: 58 };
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
export const IDLE = 3 * 60 * 1000;
/** Nothing came and nobody touched it for this long: at its side it sinks to its handle. */
export const DOZE = 30 * 60 * 1000;

/**
 * How a picture is shown on its entry: "wide" across the whole of it; "tall"
 * or "small" beside its name, where it would take too much room or is less
 * than the entry is wide.
 */
export function shapeOfPicture({ width, height, scale = 0 }) {
  if (width / (scale || 1) < 200) return height > width * 1.6 ? "tall" : "small";
  return width / height < 1.15 ? "tall" : "wide";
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
