/**
 * The words of a capture inside its PDF: invisible text laid exactly over
 * the picture, so it can be selected, searched and read aloud, and areas
 * that open the links that were on the page.
 *
 * The letters need a font to exist at all. It is a tiny one made here,
 * whose one shape is empty; a table beside it says which letter each code
 * stands for (ToUnicode).
 */
import { toLines, isRtl } from "./words.js";

const ASCENT = 0.8; // of the height of a word's box
const WIDTH = 0.5; // every letter of the font is half its size wide
/** The space has the first code and is narrow: it must fit between words. */
export const SPACE = { code: 1, width: 125 };

/** The smallest TrueType font a reader accepts: one glyph, no outline. */
export function emptyFont() {
  const u16 = (...n) => n.flatMap((v) => [(v >> 8) & 255, v & 255]);
  const u32 = (...n) => n.flatMap((v) => [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
  const tables = {
    glyf: u32(0),
    head: [...u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5), ...u16(0, 1000), ...u32(0, 0, 0, 0), ...u16(0, -200, 500, 800, 0, 8, 2, 0, 0)],
    hhea: [...u32(0x00010000), ...u16(800, -200, 0, 500, 0, 0, 500, 1, 0, 0, 0, 0, 0, 0, 0, 1)],
    hmtx: u16(500, 0),
    loca: u16(0, 0),
    maxp: [...u32(0x00010000), ...u16(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
  };
  const names = Object.keys(tables);
  const sum = (bytes) => {
    let s = 0;
    for (let i = 0; i < bytes.length; i += 4) s = (s + (((bytes[i] << 24) | ((bytes[i + 1] || 0) << 16) | ((bytes[i + 2] || 0) << 8) | (bytes[i + 3] || 0)) >>> 0)) >>> 0;
    return s;
  };
  const directory = [...u32(0x00010000), ...u16(names.length, 64, 2, names.length * 16 - 64)];
  const body = [];
  for (const name of names) {
    const bytes = tables[name];
    directory.push(...[...name].map((c) => c.charCodeAt(0)), ...u32(sum(bytes), 12 + names.length * 16 + body.length, bytes.length));
    body.push(...bytes);
    while (body.length % 4) body.push(0);
  }
  return new Uint8Array([...directory, ...body]);
}

const hex4 = (n) => n.toString(16).toUpperCase().padStart(4, "0");
const num = (n) => (Math.round(n * 100) / 100).toString();

/** Codes for letters, handed out as they come up. */
export function createLetters() {
  const codes = new Map([[" ", SPACE.code]]);
  return {
    encode(text) {
      let out = "";
      for (const c of text) {
        if (!codes.has(c)) codes.set(c, codes.size + 1);
        out += hex4(codes.get(c));
      }
      return out;
    },
    get count() {
      return codes.size - 1;
    },
    /** The table that turns the codes back into text. */
    toUnicode() {
      const rows = [...codes].map(([c, code]) => {
        let units = "";
        for (let i = 0; i < c.length; i++) units += hex4(c.charCodeAt(i));
        return `<${hex4(code)}> <${units}>`;
      });
      const blocks = [];
      for (let i = 0; i < rows.length; i += 100) {
        const part = rows.slice(i, i + 100);
        blocks.push(`${part.length} beginbfchar\n${part.join("\n")}\nendbfchar`);
      }
      return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
    },
  };
}

/**
 * The drawing commands for one page's words.
 *   words    already moved so that the page starts at 0, 0
 *   k        points per pixel
 *   height   of the page, in points (PDF counts from the bottom)
 * Each word goes in with a space behind it: on its own the space was taken
 * for a word, and Chrome's reader then lost one-letter words beside it.
 * Letters go in as they stand on the page, left to right, so words of
 * languages that run the other way are turned round; PDF readers turn them
 * back when they are copied.
 */
export function drawWords(words, { k, height, letters }) {
  const out = ["BT", "3 Tr"];
  const put = (text, x, y, w, h) => {
    const size = h * k;
    if (size <= 0 || w <= 0) return;
    const natural = [...text].length * WIDTH * size;
    out.push(`/F1 ${num(size)} Tf ${num((100 * w * k) / natural)} Tz 1 0 0 1 ${num(x * k)} ${num(height - (y + h * ASCENT) * k)} Tm <${letters.encode(text)}${letters.encode(" ")}> Tj`);
  };
  for (const line of toLines(words)) {
    const row = line.words.some((w) => isRtl(w.text)) ? [...line.words].sort((a, b) => a.x - b.x) : line.words;
    for (const w of row) put(isRtl(w.text) ? [...w.text].reverse().join("") : w.text, w.x, w.y, w.width, w.height);
  }
  out.push("ET");
  return out.join("\n");
}

/** The links on a page: { href, x, y, width, height }, one per line of each. */
export function linkAreas(words) {
  const areas = [];
  for (const line of toLines(words)) {
    let area = null;
    for (const w of line.words) {
      if (!w.href) {
        area = null;
        continue;
      }
      if (area?.href !== w.href) areas.push((area = { href: w.href, x: w.x, y: w.y, right: w.x + w.width, bottom: w.y + w.height }));
      area.x = Math.min(area.x, w.x);
      area.y = Math.min(area.y, w.y);
      area.right = Math.max(area.right, w.x + w.width);
      area.bottom = Math.max(area.bottom, w.y + w.height);
    }
  }
  return areas.map(({ href, x, y, right, bottom }) => ({ href, x, y, width: right - x, height: bottom - y }));
}
