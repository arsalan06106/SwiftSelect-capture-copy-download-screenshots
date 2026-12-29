/**
 * A text with its form: headings, lists, tables, links, bold words. Read from
 * a page or from the clipboard into a small tree, that write.js turns into
 * plain text, Markdown or tidy HTML. Whatever is not text is left behind:
 * scripts, styles, fonts and colours never come along.
 *
 * Blocks:  { t: "h", n, c } { t: "p", c } { t: "quote", b } { t: "pre", text, lang }
 *          { t: "ul" | "ol", items: [blocks], from } { t: "table", rows: [[c]], head } { t: "hr" }
 *          { t: "img", src, alt, width, height }
 * Inline (`c`): words, or { t: "b" | "i" | "u" | "s" | "code" | "sub" | "sup" | "mark", c },
 *          { t: "a", href, c }, { t: "br" }
 */
const BLOCK = new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE BODY CENTER DD DETAILS DIALOG DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HGROUP HR HTML LI MAIN NAV OL P PRE SECTION SUMMARY TABLE TBODY TD TFOOT TH THEAD TR UL".split(" "));
const NOTHING = new Set("SCRIPT STYLE NOSCRIPT TEMPLATE LINK META TITLE HEAD IFRAME OBJECT EMBED CANVAS VIDEO AUDIO SVG MAP BUTTON INPUT SELECT TEXTAREA PROGRESS METER DATALIST".split(" "));
const MARK = { B: "b", STRONG: "b", I: "i", EM: "i", CITE: "i", DFN: "i", VAR: "i", U: "u", INS: "u", S: "s", DEL: "s", STRIKE: "s", CODE: "code", KBD: "code", SAMP: "code", TT: "code", SUB: "sub", SUP: "sup", MARK: "mark" };
const blockInside = [...BLOCK].join(",").toLowerCase();
const DEEPEST = 60; // some pages lay a word into a hundred boxes

/** A site's own elements are what their style makes of them. */
const ownBlock = (el) => el.tagName.includes("-") && el.isConnected && /^(?:block|flex|grid|table|flow-root|list-item)/.test(getComputedStyle(el).display);
const isBlock = (el) => BLOCK.has(el.tagName) || (!MARK[el.tagName] && (!!el.querySelector?.(blockInside) || ownBlock(el)));

/** A formula as it was written, not as the many small pieces it is drawn from. */
function formulaOf(el) {
  if (el.dataset?.math) return el.dataset.math.trim();
  if (!/(?:^|\s)(?:katex|katex-display|MathJax|math-inline|math-block)(?:\s|$)/.test(typeof el.className === "string" ? el.className : "") && el.tagName !== "MJX-CONTAINER" && el.tagName !== "math") return "";
  return el.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim() || "";
}

/** What an element's own styles say, as editors write them into what they copy. */
function marksOf(el) {
  const own = MARK[el.tagName];
  const style = el.style;
  const marks = new Set(own ? [own] : []);
  if (!style?.length) return [...marks];
  const weight = style.fontWeight;
  if (weight) marks[/^(?:bold|bolder|[6-9]00)$/.test(weight) ? "add" : "delete"]("b");
  if (style.fontStyle) marks[/italic|oblique/.test(style.fontStyle) ? "add" : "delete"]("i");
  const line = style.textDecorationLine || style.textDecoration || "";
  if (/line-through/.test(line)) marks.add("s");
  if (/underline/.test(line) && el.tagName !== "A") marks.add("u");
  if (/^(?:super|sub)$/.test(style.verticalAlign)) marks.add(style.verticalAlign === "sub" ? "sub" : "sup");
  return [...marks];
}

const wrap = (marks, c) => marks.reduceRight((inner, mark) => [typeof mark === "string" ? { t: mark, c: inner } : { ...mark, c: inner }], c);
const wordsIn = (c) => c.map((n) => (typeof n === "string" ? n : n.t === "br" ? "\n" : wordsIn(n.c || []))).join("");

/** One space where the source has many, none at the ends of a line. */
function tidy(run) {
  let gap = true; // at the start of a line a space says nothing
  const walk = (list) => {
    const out = [];
    for (const n of list) {
      if (typeof n === "string") {
        let s = n.replace(/[\t\n\f\r ]+/g, " ");
        if (gap) s = s.replace(/^ /, "");
        if (!s) continue;
        gap = s.endsWith(" ");
        out.push(typeof out.at(-1) === "string" ? out.pop() + s : s);
      } else if (n.t === "br") {
        gap = true;
        out.push(n);
      } else {
        const c = walk(n.c);
        if (c.length) out.push({ ...n, c });
      }
    }
    return out;
  };
  const end = (list) => {
    while (list.length) {
      const last = list.at(-1);
      if (typeof last === "string") {
        const s = last.trimEnd();
        if (s) {
          list[list.length - 1] = s;
          return list;
        }
      } else if (last.t !== "br") {
        end(last.c);
        if (last.c.length) return list;
      }
      list.pop();
    }
    return list;
  };
  const out = end(walk(run));
  while (out[0]?.t === "br") out.shift();
  return out;
}

function addressOf(raw, base) {
  if (!raw) return "";
  try {
    const url = new URL(raw, base);
    return /^(?:https?|mailto|tel|ftp):$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

/**
 * `node`: an element, a fragment or a document's body. `base` is the address
 * its links start from; `skip(el)` leaves an element out; `images` keeps them.
 */
export function readRich(node, { base = "", skip = () => false, images = false } = {}) {
  const inlineOf = (el, depth) => {
    const out = [];
    for (const n of childrenOf(el)) {
      if (n.nodeType === 3) out.push(n.data);
      else if (n.nodeType === 1) out.push(...inlineEl(n, depth + 1));
    }
    return out;
  };
  const inlineEl = (el, depth) => {
    const tag = el.tagName.toUpperCase();
    if (NOTHING.has(tag) || depth > DEEPEST || skip(el)) return [];
    const formula = formulaOf(el);
    if (formula) return [{ t: "code", c: [formula] }];
    if (tag === "BR") return [{ t: "br" }];
    if (tag === "WBR") return [];
    if (tag === "IMG") return /^(?:[\p{Emoji}\u200d\ufe0f]{1,8})$/u.test(el.alt || "") ? [el.alt] : []; // sites draw them as pictures
    const c = inlineOf(el, depth);
    if (!wordsIn(c)) return [];
    const marks = marksOf(el);
    const href = tag === "A" && addressOf(el.getAttribute("href"), base);
    if (href) marks.unshift({ t: "a", href });
    return wrap(marks, c);
  };

  const blocksOf = (el, depth = 0, marks = []) => {
    const out = [];
    let run = [];
    const flush = () => {
      const c = tidy(wrap(marks, run));
      if (c.length) out.push({ t: "p", c });
      run = [];
    };
    for (const n of childrenOf(el)) {
      if (n.nodeType === 3) run.push(n.data);
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toUpperCase();
      if (NOTHING.has(tag) || skip(n)) continue;
      const formula = formulaOf(n);
      if (formula) {
        run.push({ t: "code", c: [formula] });
        continue;
      }
      if (tag === "IMG" && images && pictureOf(n)) {
        flush();
        out.push(pictureOf(n));
        continue;
      }
      if (!isBlock(n) && !(images && n.querySelector?.("img") && [...n.querySelectorAll("img")].some(pictureOf))) {
        run.push(...inlineEl(n, depth + 1));
        continue;
      }
      flush();
      if (depth < DEEPEST) out.push(...blockEl(n, tag, depth + 1, marks));
    }
    flush();
    return out;
  };

  const pictureOf = (img) => {
    const src = addressOf(img.currentSrc || img.getAttribute("src") || img.dataset?.src, base);
    const width = img.naturalWidth || Number(img.getAttribute("width")) || 0;
    const height = img.naturalHeight || Number(img.getAttribute("height")) || 0;
    if (!src || skip(img) || (width && width < 80) || (height && height < 60)) return null;
    return { t: "img", src, alt: (img.alt || "").trim(), width, height };
  };

  const blockEl = (el, tag, depth, marks) => {
    const head = /^H([1-6])$/.exec(tag)?.[1] || (el.getAttribute("role") === "heading" && Math.min(6, Number(el.getAttribute("aria-level")) || 2));
    if (head) {
      const c = tidy(wrap(marks, inlineOf(el, depth)));
      return c.length ? [{ t: "h", n: Number(head), c }] : [];
    }
    if (tag === "HR") return [{ t: "hr" }];
    if (tag === "PRE") {
      const lang = /(?:lang(?:uage)?|highlight-source|brush:?)[-\s]?([\w+#-]+)/i.exec(`${el.className} ${el.querySelector("code")?.className || ""} ${el.parentElement?.className || ""}`)?.[1] || "";
      const text = (el.innerText ?? el.textContent).replace(/\u00a0/g, " ").replace(/^\n+|\s+$/g, "");
      return text ? [{ t: "pre", text, lang: /^(?:none|plaintext|text)$/i.test(lang) ? "" : lang.toLowerCase() }] : [];
    }
    if (tag === "BLOCKQUOTE") {
      const b = blocksOf(el, depth);
      return b.length ? [{ t: "quote", b }] : [];
    }
    if (tag === "UL" || tag === "OL") {
      const items = [];
      for (const li of childrenOf(el)) {
        if (li.nodeType !== 1 || skip(li)) continue;
        const b = blocksOf(li, depth);
        // A list laid straight into a list belongs to the entry before it.
        if (/^[UO]L$/.test(li.tagName) && items.length) items.at(-1).push(...blockEl(li, li.tagName, depth + 1, []));
        else if (b.length) items.push(b);
      }
      return items.length ? [{ t: tag.toLowerCase(), items, from: Number(el.getAttribute("start")) || 1 }] : [];
    }
    if (tag === "TABLE") return tableOf(el, depth);
    if (tag === "DT") {
      const c = tidy(inlineOf(el, depth));
      return c.length ? [{ t: "p", c: [{ t: "b", c }] }] : [];
    }
    if (tag === "FIGCAPTION") {
      const c = tidy(inlineOf(el, depth));
      return c.length ? [{ t: "p", c: [{ t: "i", c }] }] : [];
    }
    const own = BLOCK.has(tag) ? [] : marksOf(el);
    const href = tag === "A" && addressOf(el.getAttribute("href"), base);
    return blocksOf(el, depth, [...marks, ...(href ? [{ t: "a", href }] : []), ...own]);
  };

  const tableOf = (el, depth) => {
    const trs = [...el.querySelectorAll("tr")].filter((tr) => tr.closest("table") === el && !skip(tr));
    const cellsOf = (tr) => [...tr.children].filter((c) => /^T[DH]$/.test(c.tagName) && !skip(c));
    const most = Math.max(0, ...trs.map((tr) => cellsOf(tr).length));
    // Laid out with a table, as pages once were: only what is in it counts.
    if (most < 2 || trs.length < 2 || el.querySelector("table") || el.getAttribute("role") === "presentation") {
      return trs.flatMap((tr) => cellsOf(tr).flatMap((cell) => blocksOf(cell, depth)));
    }
    const rows = trs.map((tr) =>
      cellsOf(tr).flatMap((cell) => {
        const c = tidy(blocksOf(cell, depth).flatMap((b, i) => [...(i ? [{ t: "br" }] : []), ...inlineOfBlock(b)]));
        return [c, ...Array(Math.min(20, Math.max(0, (cell.colSpan || 1) - 1))).fill([])];
      }),
    );
    const wide = Math.max(...rows.map((r) => r.length));
    for (const r of rows) while (r.length < wide) r.push([]);
    return [{ t: "table", rows, head: !!trs[0].querySelector("th") || !!trs[0].closest("thead") }];
  };

  return blocksOf(node);
}

/** A block as words of one line, for a cell of a table. */
function inlineOfBlock(b) {
  if (b.c) return b.c;
  if (b.t === "pre") return [{ t: "code", c: [b.text.replace(/\s+/g, " ")] }];
  const inner = b.b || b.items?.flat() || [];
  return inner.flatMap((x, i) => [...(i ? [{ t: "br" }] : []), ...inlineOfBlock(x)]);
}

/** Shadow trees and slots as they are seen on the page. */
function childrenOf(el) {
  if (el.tagName === "SLOT") {
    const given = el.assignedNodes?.();
    if (given?.length) return given;
  }
  return (el.shadowRoot || el).childNodes;
}

/** HTML from the clipboard. It is only read: nothing in it runs or loads. */
export function readHtml(html, options = {}) {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  const base = options.base || doc.querySelector("base")?.href || "";
  return readRich(doc.body, { ...options, base });
}
