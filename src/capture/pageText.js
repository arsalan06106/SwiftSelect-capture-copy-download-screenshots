/**
 * Reading the words on a page, with the place of each one.
 *
 * The page knows what a picture of it says, so nothing has to be recognised:
 * the text is taken from the document, and only what a person could see of
 * it. Text that is hidden, cut off by its box or covered by something else
 * is left out, and password fields are never read.
 *
 * Reading can be spread over several short turns (createReader), so it never
 * holds up the page or a picture. What it cannot reach: frames from other
 * sites, and words that are part of an image.
 */
import { toLines } from "../words.js";

/** The most time one window's words may take, in ms. */
export const WINDOW_BUDGET = 150;
/** The same for a whole unrolled page. */
export const PAGE_BUDGET = 400;

const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|TITLE|OBJECT|EMBED|AUDIO|VIDEO|CANVAS|DATALIST)$/i;
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/;
const NO_TEXT = /^(password|hidden|checkbox|radio|range|color|file|image)$/;
const SECRET = /password|one-time-code/;
const SOLID = /^(IMG|VIDEO|CANVAS|IFRAME|EMBED|OBJECT)$/;
// What stands around the text of a page, by what it calls itself.
const ASIDE = /^(NAV|ASIDE|BUTTON|SELECT|INPUT|LABEL|DIALOG)$/;
const ASIDE_ROLE = /^(navigation|banner|contentinfo|complementary|search|menu|menubar|toolbar|tablist|button|tab|switch|dialog|alertdialog)$/;

const isOwn = (el) => el.classList?.contains("qs-shadow-host") || el.id === "swiftselect-annotate-root";

function shadowOf(el) {
  if (el.shadowRoot) return el.shadowRoot;
  // Closed ones too: they are on the screen like everything else.
  if (!el.localName.includes("-")) return null;
  try {
    return chrome.dom.openOrClosedShadowRoot(el);
  } catch {
    return null;
  }
}

/** What a node shows inside itself, in the order it shows it. */
function shownChildren(node) {
  if (node.nodeType === 1) {
    const shadow = shadowOf(node);
    if (shadow) return shadow.childNodes;
    if (node.localName === "slot") {
      const given = node.assignedNodes();
      if (given.length) return given;
    }
  }
  return node.childNodes;
}

/** The element something is drawn inside, through slots and shadow roots. */
const parentOf = (node) => node.assignedSlot || node.parentElement || node.getRootNode?.().host || null;

function isWithin(node, ancestor) {
  for (let n = node; n; n = parentOf(n)) if (n === ancestor) return true;
  return false;
}

const meet = (a, b) => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
};

const alphaOf = (colour) => {
  if (!colour || colour === "transparent") return 0;
  const m = colour.match(/^rgba\(.*,\s*([\d.]+)\)$|\/\s*([\d.]+)\)$/);
  return m ? Number(m[1] ?? m[2]) : 1;
};

const change = {
  uppercase: (s) => s.toUpperCase(),
  lowercase: (s) => s.toLowerCase(),
  capitalize: (s) => s.replace(/^\P{L}*\p{L}/u, (c) => c.toUpperCase()),
};

/**
 * A reader of everything inside `rect` (window coordinates).
 *   covered  leave out what lies under something else. Only the part of the
 *            page in the window can be asked, so whole pages skip it.
 * run(ms) reads for about that long and says whether it is done.
 */
export function createReader({ rect, covered = true }) {
  const words = [];
  const styles = new Map();
  const blocks = new Map();
  const clips = new Map();
  const frames = new Map([[document, { x: 0, y: 0 }]]); // where each document starts
  const asides = new Map();
  let nextBlock = 0;
  let gap = ""; // new lines, and spaces shown as written, since the last word
  let gapIn = 0; // and the block they are in
  const tables = new Map();
  let pen = null; // measures the text of form fields

  const styleOf = (el) => {
    let s = styles.get(el);
    if (!s) styles.set(el, (s = el.ownerDocument.defaultView.getComputedStyle(el)));
    return s;
  };

  /** A number for the paragraph, cell or button this element is part of. */
  const blockOf = (el) => {
    if (blocks.has(el)) return blocks.get(el);
    const { display } = styleOf(el);
    const parent = display === "inline" || display === "contents" || display.startsWith("ruby") ? parentOf(el) : null;
    const id = parent ? blockOf(parent) : ++nextBlock;
    blocks.set(el, id);
    return id;
  };

  const leave = (el, space) => {
    const block = blockOf(el);
    if (block !== gapIn) gap = "";
    gapIn = block;
    gap += space;
  };
  /** Are new lines and spaces shown here as they were written? */
  const isAsWritten = (el) => {
    const { whiteSpace, whiteSpaceCollapse } = styleOf(el);
    return /^(pre|break-spaces)/.test(whiteSpace) || /^preserve/.test(whiteSpaceCollapse || "");
  };

  /** A number for the table this is in; 0 when that only lays out the page. */
  const tableOf = (el) => {
    const row = el.closest("tr, [role=row]");
    if (!row || row.children.length < 2) return 0;
    const table = row.closest("table, [role=table], [role=grid], [role=treegrid]");
    if (!table || /^(presentation|none)$/.test(table.getAttribute("role") || "")) return 0;
    if (!tables.has(table)) tables.set(table, tables.size + 1);
    return tables.get(table);
  };

  /** Is this element part of a menu, a header, a side column? */
  const isAside = (el) => {
    if (asides.has(el)) return asides.get(el);
    const role = el.getAttribute("role") || "";
    const parent = parentOf(el);
    let is = ASIDE.test(el.tagName) || ASIDE_ROLE.test(role);
    // The header of an article is part of the article.
    if (/^(HEADER|FOOTER)$/.test(el.tagName)) is = !el.closest("article, main, section, [role=main]");
    if (!is && el.tagName !== "MAIN" && role !== "main") is = !!parent && isAside(parent);
    asides.set(el, is);
    return is;
  };

  /**
   * The part of the window this element can be seen through: every box
   * around it that cuts off its content. An absolute or fixed element is
   * only cut by the boxes it is really placed in.
   */
  const clipOf = (el) => {
    if (clips.has(el)) return clips.get(el);
    const s = styleOf(el);
    const placedIn = (p) => {
      const ps = styleOf(p);
      const holds = ps.transform !== "none" || ps.filter !== "none" || ps.perspective !== "none" || /paint|layout|strict|content/.test(ps.contain);
      return holds || (s.position === "absolute" && ps.position !== "static");
    };
    let parent = parentOf(el);
    if (s.position === "absolute" || s.position === "fixed") while (parent && !placedIn(parent)) parent = parentOf(parent);
    let clip = parent ? clipOf(parent) : rect;
    const root = el === el.ownerDocument.documentElement || el === el.ownerDocument.body;
    if (!root && (s.overflowX !== "visible" || s.overflowY !== "visible") && s.display !== "inline") {
      const r = el.getBoundingClientRect();
      const at = frames.get(el.ownerDocument);
      clip = meet(clip, {
        x: s.overflowX === "visible" ? -1e7 : at.x + r.x + parseFloat(s.borderLeftWidth),
        y: s.overflowY === "visible" ? -1e7 : at.y + r.y + parseFloat(s.borderTopWidth),
        width: s.overflowX === "visible" ? 2e7 : r.width - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth),
        height: s.overflowY === "visible" ? 2e7 : r.height - parseFloat(s.borderTopWidth) - parseFloat(s.borderBottomWidth),
      });
    }
    // The old way of hiding text from all but screen readers.
    if (/^(rect\(0px,? 0px,? 0px,? 0px\)|rect\(1px,? 1px,? 1px,? 1px\))$/.test(s.clip) || /^inset\((50|100)%/.test(s.clipPath)) clip = { x: 0, y: 0, width: 0, height: 0 };
    clips.set(el, clip);
    return clip;
  };

  const inside = (clip, x, y) => x >= clip.x && y >= clip.y && x <= clip.x + clip.width && y <= clip.y + clip.height;

  /** Is something solid painted over this point of `el`? */
  const isCovered = (el, x, y) => {
    if (!covered || el.ownerDocument !== document) return false;
    const top = document.elementFromPoint(x, y);
    if (!top || top === el || isWithin(top, el) || isWithin(el, top)) return false;
    for (const over of document.elementsFromPoint(x, y)) {
      if (isOwn(over)) continue;
      if (over === el || isWithin(over, el) || isWithin(el, over)) return false;
      const s = styleOf(over);
      if (Number(s.opacity) < 0.6) continue;
      if (SOLID.test(over.tagName) || alphaOf(s.backgroundColor) > 0.6 || s.backgroundImage !== "none") return true;
    }
    return false;
  };

  const add = (el, text, box, extra) => {
    if (!text || box.width < 1 || box.height < 1) return;
    const block = blockOf(el);
    const lines = gap && gapIn === block ? gap.split("\n") : [""];
    const br = Math.min(lines.length - 1, 3);
    const space = lines.at(-1);
    const table = tableOf(el);
    words.push({ text, x: box.x, y: box.y, width: box.width, height: box.height, block, ...extra, ...(br && { br }), ...((br ? space : space.length > 1 || space === "\t" || (space && words.at(-1)?.block !== block)) && { space }), ...(table && { table }), ...(isAside(el) && { aside: true }) });
    gap = "";
  };

  /** One word, or the part of it that can be seen. */
  const readWord = (node, el, range, from, text, clip, at, extra) => {
    range.setStart(node, from);
    range.setEnd(node, from + text.length);
    const box = range.getBoundingClientRect();
    if (!box.width) return;
    const x = box.x + at.x;
    const y = box.y + at.y;
    const whole = x >= clip.x - 1 && y >= clip.y - box.height / 2 && x + box.width <= clip.x + clip.width + 1 && y + box.height <= clip.y + clip.height + box.height / 2;
    if (whole && box.height < 2.2 * parseFloat(styleOf(el).fontSize)) {
      if (!isCovered(el, x + box.width / 2, y + box.height / 2)) add(el, text, { x, y, width: box.width, height: box.height }, extra);
      return;
    }
    if (x > clip.x + clip.width || y > clip.y + clip.height || x + box.width < clip.x || y + box.height < clip.y) return;
    // Cut off, or broken over lines (languages without spaces): letter by
    // letter, one piece per line.
    let piece = null;
    const close = () => {
      if (piece && !isCovered(el, piece.x + piece.width / 2, piece.y + piece.height / 2)) add(el, piece.text, piece, extra);
      piece = null;
    };
    let i = 0;
    for (const letter of text) {
      range.setStart(node, from + i);
      range.setEnd(node, from + (i += letter.length));
      const r = range.getBoundingClientRect();
      const lx = r.x + at.x;
      const ly = r.y + at.y;
      if (r.width && !inside(clip, lx + r.width / 2, ly + r.height / 2)) {
        close();
        continue;
      }
      if (piece && Math.abs(piece.y - ly) > r.height / 2) close();
      if (!piece) piece = { text: letter, x: lx, y: ly, width: r.width, height: r.height };
      else {
        const right = Math.max(piece.x + piece.width, lx + r.width);
        piece.x = Math.min(piece.x, lx);
        piece.width = right - piece.x;
        piece.text += letter;
      }
    }
    close();
  };

  const readText = (node, at) => {
    const el = node.assignedSlot || parentOf(node);
    if (!el) return;
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    const all = range.getBoundingClientRect();
    if (!all.width || all.bottom + at.y < rect.y || all.y + at.y > rect.y + rect.height || all.right + at.x < rect.x || all.x + at.x > rect.x + rect.width) return;
    const style = styleOf(el);
    if (style.visibility !== "visible" || (style.webkitTextSecurity && style.webkitTextSecurity !== "none")) return;
    const clip = clipOf(el);
    if (clip.width <= 0 || clip.height <= 0) return;
    const show = change[style.textTransform];
    const href = el.closest("a[href]")?.href;
    const extra = href && /^(https?|mailto|tel):/i.test(href) ? { href } : null;
    const asWritten = isAsWritten(el);
    let read = 0;
    for (const m of node.data.matchAll(/\S+/g)) {
      const before = words.length;
      if (asWritten) leave(el, node.data.slice(read, m.index));
      read = m.index + m[0].length;
      readWord(node, el, range, m.index, m[0], clip, at, extra);
      if (show) for (let i = before; i < words.length; i++) words[i].text = show(words[i].text);
      if (words.length === before) gap = gap.replace(/[^\n]/g, ""); // it is not seen: nor are the spaces beside it
    }
    if (asWritten) leave(el, node.data.slice(read));
  };

  /**
   * What a form field shows. The browser does not tell where its letters
   * are, so they are measured with the field's own font.
   */
  const readField = (el, at) => {
    const select = el.tagName === "SELECT";
    if (!select && el.tagName === "INPUT" && NO_TEXT.test(el.type)) return;
    if (SECRET.test(el.autocomplete || "")) return;
    const style = styleOf(el);
    if (style.visibility !== "visible" || (style.webkitTextSecurity && style.webkitTextSecurity !== "none")) return;
    const value = select ? el.selectedOptions[0]?.text : el.value || el.placeholder;
    if (!value?.trim()) return;
    const r = el.getBoundingClientRect();
    const n = (p) => parseFloat(style[p]) || 0;
    const left = r.x + at.x + n("borderLeftWidth") + n("paddingLeft");
    const room = r.width - n("borderLeftWidth") - n("borderRightWidth") - n("paddingLeft") - n("paddingRight");
    const clip = meet(clipOf(el), { x: left - 2, y: r.y + at.y, width: room + 4, height: r.height });
    if (clip.width <= 0 || clip.height <= 0) return;
    pen ||= new OffscreenCanvas(1, 1).getContext("2d");
    pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    pen.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    const size = n("fontSize");
    const tall = el.tagName === "TEXTAREA";
    const step = n("lineHeight") || size * 1.2;
    // A text area breaks its lines where they no longer fit.
    const rows = [];
    const ends = new Set(); // the rows after which the writer pressed Enter
    for (const paragraph of tall ? value.split("\n") : [value.replace(/\n/g, " ")]) {
      let row = "";
      for (const part of paragraph.split(/(?<=\s)/)) {
        if (tall && row && pen.measureText((row + part).trimEnd()).width > room) {
          rows.push(row);
          row = part;
        } else row += part;
      }
      rows.push(row);
      ends.add(rows.length);
    }
    const first = tall ? r.y + at.y + n("borderTopWidth") + n("paddingTop") : r.y + at.y + (r.height - step) / 2;
    const show = change[style.textTransform];
    rows.forEach((row, i) => {
      if (ends.has(i)) leave(el, "\n");
      let read = 0;
      const width = pen.measureText(row.trimEnd()).width;
      const rtl = style.direction === "rtl";
      const align = { center: 0.5, right: 1, end: rtl ? 0 : 1, start: rtl ? 1 : 0 }[style.textAlign] ?? 0;
      const start = left + Math.max(0, room - width) * align - el.scrollLeft;
      const y = first + i * step - (tall ? el.scrollTop : 0);
      for (const m of row.matchAll(/\S+/g)) {
        if (tall) leave(el, row.slice(read, m.index));
        read = m.index + m[0].length;
        const box = { x: start + pen.measureText(row.slice(0, m.index)).width, y, width: pen.measureText(m[0]).width, height: step };
        if (rtl) box.x = start + width - (box.x - start) - box.width;
        let text = m[0];
        // Longer than the field: only the letters in it.
        while (text && box.x + box.width > clip.x + clip.width + 1) {
          text = text.slice(0, -1);
          box.width = pen.measureText(text).width;
        }
        while (text && box.x < clip.x - 1) {
          const gone = pen.measureText(text[0]).width;
          text = text.slice(1);
          box.x += gone;
          box.width -= gone;
        }
        const cy = box.y + step / 2;
        if (!text || cy < clip.y || cy > clip.y + clip.height || isCovered(el, box.x + box.width / 2, cy)) continue;
        add(el, show ? show(text) : text, box);
      }
    });
  };

  // One entry per node still to be read; a list, not recursion, so reading
  // can stop anywhere and go on later.
  const todo = [{ node: document.body, at: { x: 0, y: 0 } }];
  const step = () => {
    const { node, at } = todo.pop();
    if (node.nodeType === 3) {
      if (node.data.trim()) return readText(node, at);
      // Nothing but a new line, between two coloured words of code.
      const el = node.assignedSlot || parentOf(node);
      if (el && isAsWritten(el)) leave(el, node.data);
      return;
    }
    if (node.nodeType !== 1 || SKIP.test(node.tagName) || isOwn(node)) return;
    // Not visibility: a visible child may sit in a hidden parent.
    if (node.localName !== "slot" && node !== document.body && !node.checkVisibility({ checkOpacity: true, opacityProperty: true })) {
      if (styleOf(node).display !== "contents") return;
    }
    if (node.tagName === "BR") leave(node, "\n");
    if (FIELD.test(node.tagName)) return readField(node, at);
    if (node.tagName === "IFRAME") {
      let inner = null;
      try {
        inner = node.contentDocument?.body;
      } catch {}
      if (!inner) return;
      const s = styleOf(node);
      const r = node.getBoundingClientRect();
      const from = { x: at.x + r.x + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), y: at.y + r.y + parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop) };
      clips.set(inner.ownerDocument.documentElement, meet(clipOf(node), { x: from.x, y: from.y, width: node.clientWidth, height: node.clientHeight }));
      frames.set(inner.ownerDocument, from);
      todo.push({ node: inner, at: from });
      return;
    }
    const children = shownChildren(node);
    for (let i = children.length - 1; i >= 0; i--) todo.push({ node: children[i], at });
  };

  let spent = 0;
  return {
    words,
    get spent() {
      return spent;
    },
    run(ms = Infinity) {
      const from = performance.now();
      for (let n = 1; todo.length; n++) {
        try {
          step();
        } catch (err) {
          // A node that went away while it was read: go on without it.
          console.debug("SwiftSelect: text skipped", err);
        }
        if (n % 32 === 0 && performance.now() - from > ms) break;
      }
      spent += performance.now() - from;
      words.partial = todo.length > 0;
      return !todo.length;
    },
  };
}

/** The words in a part of the window now, read in one go. */
export function readWindow(rect = { x: 0, y: 0, width: innerWidth, height: innerHeight }, budget = WINDOW_BUDGET) {
  const reader = createReader({ rect });
  reader.run(budget);
  return reader.words;
}

/** The first few words, for a message: enough to know them by, not to read. */
export function firstLine(words, max = 28) {
  const text = toLines(words)[0]?.words.map((w) => w.text).join(" ") || "";
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
