/**
 * Words as the name of a file, on every system. A disk counts a name in bytes:
 * ninety letters of Hindi are more than Linux takes, so both are kept to.
 *
 *   fileWords(text, most) → the words, or "" when nothing is left of them
 */
const TAKEN = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i; // names Windows keeps for itself
const bytesOf = (s) => new TextEncoder().encode(s).length;

/** Cut between two words, if there is a gap near the end. */
export function shorten(text, most = 90, bytes = Infinity) {
  const signs = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
  let out = "";
  let size = 0;
  let cut = false;
  for (const s of signs) {
    size += bytes === Infinity ? 0 : bytesOf(s);
    if (out.length + s.length > most || size > bytes) {
      cut = true;
      break;
    }
    out += s;
  }
  if (!cut) return out;
  const gap = out.search(/\s\S*$/);
  const inWord = !/^\s/.test(text.slice(out.length));
  return (inWord && gap > out.length * 0.6 ? out.slice(0, gap) : out).replace(/[\s,;:–—&(-]+$/, "");
}

export function fileWords(text, most = 90) {
  const plain = String(text || "")
    .normalize("NFC")
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "") // these turn the order of what is read
    .replace(/[<>:"|?*\\/\x00-\x1f\x7f~]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  const name = shorten(plain, most, 180).replace(/[. ]+$/, "");
  return TAKEN.test(name) ? `${name} file` : name;
}
