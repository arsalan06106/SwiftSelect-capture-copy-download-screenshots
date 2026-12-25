/**
 * The words of a capture: what they say, where they are in the picture, and
 * what can be done with them. Arithmetic only; src/capture/pageText.js does
 * the reading. Used by the page, the worker, the Gallery and the Studio.
 *
 * A word:  { text, x, y, width, height, block, href?, br?, space?, table?, aside? }
 *   block  the paragraph, cell or button it belongs to (a number). Words
 *          come in reading order, so a line is a run of neighbours.
 *   br     how many new lines the page asked for here (2: a blank line
 *          between); other lines only end where there was no more room
 *   space  the spaces before it, where the page shows them as written: the
 *          indent of a line of code
 *   table  the table it is in (a number)
 *   aside  it is in a menu, a header, a footer, a side column or a button
 *
 * Kept text (what a capture carries) is { width, height, words, partial? }:
 * positions are pixels of a picture of that size.
 */

const middle = (w) => w.y + w.height / 2;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR = /[A-Za-z\u00C0-\u024F\u0370-\u058F\u0900-\uFAFF]/;

export const isRtl = (text) => RTL.test(text);

/** Do two boxes stand on the same line of text? */
export function sameRow(a, b) {
  return Math.abs(middle(a) - middle(b)) < Math.min(a.height, b.height) * 0.6;
}

/** Parts of one word, or a word and its comma, styled apart: no space between. */
export function isGlued(a, b) {
  return Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width)) < Math.min(a.height, b.height) * 0.07;
}

/** The words of a line with the spaces they had. */
const joinLine = (words) => words.reduce((out, w, i) => out + (i ? w.space || (isGlued(words[i - 1], w) ? "" : " ") : "") + w.text, "");

/**
 * Words into lines, in reading order.
 *   { words, x, y, width, height, block, rtl }
 * rtl says which way the line as a whole runs: the way its first strong
 * letter does, as browsers decide it.
 */
export function toLines(words) {
  const lines = [];
  let line = null;
  for (const w of words) {
    if (line && w.block === line.block && sameRow(line, w)) {
      line.words.push(w);
      const right = Math.max(line.x + line.width, w.x + w.width);
      const bottom = Math.max(line.y + line.height, w.y + w.height);
      line.x = Math.min(line.x, w.x);
      line.y = Math.min(line.y, w.y);
      line.width = right - line.x;
      line.height = bottom - line.y;
    } else {
      line = { words: [w], x: w.x, y: w.y, width: w.width, height: w.height, block: w.block };
      lines.push(line);
    }
  }
  for (const l of lines) {
    const strong = l.words.find((w) => RTL.test(w.text) || LTR.test(w.text));
    l.rtl = !!strong && RTL.test(strong.text) && !(LTR.test(strong.text) && strong.text.search(LTR) < strong.text.search(RTL));
  }
  return lines;
}

// Written without spaces: a line of it goes on right where it broke off.
const DENSE = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/**
 * The words as text. A paragraph is one line, however it was broken on the
 * page; with `lines` it is broken where the page broke it.
 */
export function toPlainText(words, { lines = false } = {}) {
  let out = "";
  let before = null;
  for (const line of toLines(words)) {
    const text = joinLine(line.words);
    const { br, space = "", table } = line.words[0];
    let indent = space;
    if (before) {
      const gapAcross = Math.max(line.x - (before.x + before.width), before.x - (line.x + line.width));
      const gapDown = line.y - (before.y + before.height);
      const size = Math.min(before.height, line.height);
      if (!lines && line.block === before.block && !br) {
        indent = "";
        out += DENSE.test(out.at(-1)) && DENSE.test(text[0]) ? "" : " ";
      }
      // Cells of a row, or a label beside its value: the same line.
      else if (sameRow(before, line) && gapAcross > -2) out += gapAcross > size * 0.9 ? "\t" : " ";
      else if (line.block === before.block) out += "\n".repeat(br || 1);
      // Rows of a table, however far apart: a sheet would get empty rows.
      else if (table && table === before.words[0].table && gapDown > -size) out += "\n";
      // A clear gap, or a new column: a blank line.
      else out += gapDown > size * 0.75 || gapDown < -size * 2 ? "\n\n" : "\n";
    }
    out += indent + text;
    before = line;
  }
  return out;
}

/** A word cut at the sides of an area: only the letters that are in it. */
function trim(w, from, to) {
  if (w.x >= from - 1 && w.x + w.width <= to + 1) return w;
  const letters = [...w.text];
  const each = w.width / letters.length;
  const rtl = isRtl(w.text);
  const at = (i) => w.x + (rtl ? letters.length - i - 0.5 : i + 0.5) * each;
  const kept = letters.map((c, i) => [c, at(i)]).filter(([, x]) => x >= from && x <= to);
  if (!kept.length) return null;
  const xs = kept.map(([, x]) => x);
  const x = Math.min(...xs) - each / 2;
  return { ...w, text: kept.map(([c]) => c).join(""), x, width: Math.max(...xs) + each / 2 - x };
}

/**
 * Only what lies in `rect`, measured from its corner and scaled by `k`.
 * `partial` on a list of words says that reading had to stop early; it is
 * passed on, so that nobody is told a page holds nothing private when part
 * of it was never read.
 */
export function cutWords(words, rect, k = 1) {
  const out = [];
  if (words.partial) out.partial = true;
  for (const word of words) {
    const cy = word.y + word.height / 2;
    if (cy < rect.y || cy > rect.y + rect.height || word.x + word.width < rect.x || word.x > rect.x + rect.width) continue;
    const w = trim(word, rect.x, rect.x + rect.width);
    if (!w) continue;
    out.push({ ...w, x: (w.x - rect.x) * k, y: (w.y - rect.y) * k, width: w.width * k, height: w.height * k });
  }
  return out;
}

/** Links and nothing else, a few words each, one after another: a menu. */
function menuBlocks(words) {
  const blocks = [];
  for (const w of words) {
    if (blocks.at(-1)?.id !== w.block) blocks.push({ id: w.block, n: 0, linked: true });
    const block = blocks.at(-1);
    block.n += 1;
    block.linked &&= !!w.href;
  }
  const menus = new Set();
  let run = [];
  for (const block of [...blocks, null]) {
    if (block?.linked && block.n < 5) run.push(block.id);
    else {
      if (run.length > 3) for (const id of run) menus.add(id);
      run = [];
    }
  }
  return menus;
}

/**
 * What a page is about: its words without the menus, headers, footers, side
 * columns and buttons around them. All of them when hardly anything would be
 * left, or hardly anything would go.
 */
export function mainWords(words) {
  let main = words.filter((w) => !w.aside);
  const menus = menuBlocks(main);
  main = main.filter((w) => !menus.has(w.block));
  if (main.length < 8 || main.length < words.length * 0.08 || main.length > words.length * 0.97) return words;
  if (words.partial) main.partial = true;
  return main;
}

/**
 * The address of the very place these words stand on their page: Chrome goes
 * to the first line of them that is long enough to be found, and marks it.
 * Without such a line it is the address of the page.
 */
export function placeOf(url, words) {
  if (!/^https?:/i.test(url)) return url;
  for (const line of toLines(mainWords(words))) {
    const text = toPlainText(line.words.slice(0, 8)).trim();
    if (text.length < 12 || (line.words.length < 3 && !DENSE.test(text)) || text.length > 200) continue;
    // A dash would be read as a part of the address's own grammar.
    const said = encodeURIComponent(text).replace(/-/g, "%2D");
    return `${url}${url.includes("#") ? "" : "#"}:~:text=${said}`;
  }
  return url;
}

/** What to say about copied text: "12 words". */
export function countWords(words) {
  const n = words.length;
  return `${n.toLocaleString()} word${n === 1 ? "" : "s"}`;
}

// ─── Keeping ─────────────────────────────────────────────────────────
// One string per capture, because a long page has tens of thousands of
// words and a database copies a string far faster than as many objects.

export function packText({ width, height, words, partial = words.partial }) {
  const links = [];
  const blocks = new Map();
  const br = []; // the word's number, once for each new line
  const spaces = [];
  const tables = new Map();
  const aside = new Set();
  const rows = words.map((w, n) => {
    if (!blocks.has(w.block)) blocks.set(w.block, blocks.size);
    const row = [w.text, Math.round(w.x), Math.round(w.y), Math.round(w.width), Math.round(w.height), blocks.get(w.block)];
    for (let i = 0; i < (w.br || 0); i++) br.push(n);
    if (w.space) spaces.push([n, w.space]);
    if (w.table) tables.set(blocks.get(w.block), w.table);
    if (w.aside) aside.add(blocks.get(w.block));
    if (w.href) {
      let i = links.indexOf(w.href);
      if (i < 0) i = links.push(w.href) - 1;
      row.push(i);
    }
    return row;
  });
  return JSON.stringify({ v: 1, width: Math.round(width), height: Math.round(height), ...(partial && { partial: true }), links, br, ...(spaces.length && { spaces }), ...(tables.size && { tables: [...tables] }), aside: [...aside], words: rows });
}

/** Back from packText(), or null when it is not one of ours. */
export function unpackText(data) {
  try {
    const t = JSON.parse(data);
    if (t?.v !== 1 || !(t.width > 0) || !(t.height > 0)) return null;
    const br = new Map();
    for (const n of t.br || []) br.set(n, (br.get(n) || 0) + 1);
    const spaces = new Map(t.spaces);
    const tables = new Map(t.tables);
    const aside = new Set(t.aside);
    return {
      width: t.width,
      height: t.height,
      ...(t.partial && { partial: true }),
      words: t.words.map(([text, x, y, width, height, block, link], n) => ({
        text,
        x,
        y,
        width,
        height,
        block,
        ...(link === undefined ? {} : { href: t.links[link] }),
        ...(br.has(n) && { br: br.get(n) }),
        ...(spaces.has(n) && { space: spaces.get(n) }),
        ...(tables.has(block) && { table: tables.get(block) }),
        ...(aside.has(block) && { aside: true }),
      })),
    };
  } catch {
    return null;
  }
}

// ─── Finding ─────────────────────────────────────────────────────────

/** Lower case, without accents: "Café" is found by "cafe". */
export function foldText(text) {
  return String(text || "").normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f]/g, "").toLowerCase();
}

/** The terms of a search, as they are compared. */
export const searchTerms = (query) => foldText(query).split(/\s+/).filter(Boolean);

/** The words that a search is about, to be marked in the picture. */
export function findWords(words, query) {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  return words.filter((w) => {
    const text = foldText(w.text);
    return terms.some((t) => text.includes(t));
  });
}
