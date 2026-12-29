/**
 * A text with its form as a PDF: headings, lists, tables, code and links on A4
 * pages. The words are real text, so the file is small, sharp, and can be
 * searched and copied from.
 *
 * Every PDF reader has Helvetica and Courier, and they cover the languages of
 * western Europe. For any other script the pages are painted with the fonts of
 * this computer, and the words are laid over them unseen (src/pdf.js).
 *
 *   richPdf(blocks, { title, source })   resolves to a Blob
 */
import { imageToPdf } from "../pdf.js";
import { isRtl } from "../words.js";

const W = 595.28;
const H = 841.89;
const SIDE = 58;
const TOP = 60;
const BOTTOM = 62;
const INK = "#1b1d2a";
const SOFT = "#6a7080";
const LINK = "#2456d6";
const HEAD = { 1: [22, 14], 2: [17, 18], 3: [14, 14], 4: [12.5, 12], 5: [11.5, 10], 6: [11, 10] }; // size, air above
const BODY = 11;
const LEAD = 1.5;

// ─── Letters ─────────────────────────────────────────────────────────

const REGULAR = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
const BOLD = "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584".split(" ").map(Number);
// Windows-1252 has these between 0x80 and 0x9f.
const EXTRA = new Map([..."€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"].map((c, i) => [c, [0x80, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x8b, 0x8c, 0x8e, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c, 0x9e, 0x9f][i]]));
const WIDE = { "…": 1000, "—": 1000, "–": 556, "•": 350, "™": 1000, "€": 556, "‰": 1000, "Œ": 1000, "œ": 944, "‘": 222, "’": 222, "“": 333, "”": 333, "„": 333, "‚": 222, "Æ": 1000, "æ": 889, "ß": 611, "©": 737, "®": 737, "°": 400, "·": 278, "×": 584, "÷": 584, "±": 584, "«": 556, "»": 556, "¼": 834, "½": 834, "¾": 834, "§": 556, "£": 556, "¥": 556, "¢": 556 };
const plainer = (s) => s.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ").replace(/[\u200b-\u200f\u2028-\u202e\u2060\ufeff\u00ad]/g, "").replace(/[\u2010\u2011\u2212]/g, "-").replace(/\u2192/g, "->").replace(/\u2190/g, "<-");
const codeOf = (c) => {
  const n = c.codePointAt(0);
  return (n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : EXTRA.get(c) ?? -1;
};
const widthOf = (c, bold) => {
  if (WIDE[c]) return WIDE[c];
  const table = bold ? BOLD : REGULAR;
  const n = c.codePointAt(0);
  if (n >= 32 && n < 127) return table[n - 32];
  const base = c.normalize("NFD")[0].codePointAt(0);
  return base >= 32 && base < 127 ? table[base - 32] : 556;
};
export function helvetica(text, { mono, bold, size }) {
  if (mono) return [...text].length * 0.6 * size;
  let sum = 0;
  for (const c of text) sum += widthOf(c, bold);
  return (sum / 1000) * size;
}

// ─── Laying out ──────────────────────────────────────────────────────

/** Blocks → lines: { h, ops, keep }. `keep`: it stays with the line after it. */
export function layOut(blocks, measure) {
  const lines = [];
  const gap = (h) => lines.length && lines.push({ h, ops: [], air: true });

  /** Words of one style, in the order they stand. */
  const runsOf = (c, style) =>
    c.flatMap((n) => {
      if (typeof n === "string") return [{ text: n, style }];
      if (n.t === "br") return [{ br: true }];
      const next = { ...style };
      if (n.t === "b") next.bold = true;
      else if (n.t === "i") next.italic = true;
      else if (n.t === "code") Object.assign(next, { mono: true, size: style.size * 0.92, back: "#f0f2f7" });
      else if (n.t === "a") Object.assign(next, { href: n.href, color: LINK });
      else if (n.t === "s") next.strike = true;
      else if (n.t === "u") next.under = true;
      else if (n.t === "mark") next.back = "#fff1a8";
      else if (n.t === "sub" || n.t === "sup") Object.assign(next, { size: style.size * 0.72, lift: n.t === "sup" ? style.size * 0.36 : -style.size * 0.14 });
      return runsOf(n.c || [], next);
    });

  /** Runs → lines of at most `width`. Returns the lines' ops from x = 0. */
  function wrap(runs, width) {
    const out = [[]];
    let x = 0;
    const put = (text, style, w) => {
      const last = out.at(-1).at(-1);
      if (last && last.style === style && Math.abs(last.x + last.w - x) < 0.01) Object.assign(last, { text: last.text + text, w: last.w + w });
      else out.at(-1).push({ text, style, x, w });
      x += w;
    };
    const turn = () => {
      out.push([]);
      x = 0;
    };
    for (const run of runs) {
      if (run.br) {
        turn();
        continue;
      }
      for (const part of run.text.match(/\s+|\S+/g) || []) {
        const space = /^\s/.test(part);
        const text = space ? " " : part;
        let w = measure(text, run.style);
        if (space) {
          if (x > 0) put(text, run.style, w);
          continue;
        }
        if (x + w > width && x > 0) turn();
        if (w <= width) {
          put(text, run.style, w);
          continue;
        }
        // Longer than a whole line: an address, or a script without spaces.
        let piece = "";
        for (const c of text) {
          w = measure(piece + c, run.style);
          if (x + w > width && (piece || x > 0)) {
            if (piece) put(piece, run.style, measure(piece, run.style));
            turn();
            piece = "";
          }
          piece += c;
        }
        if (piece) put(piece, run.style, measure(piece, run.style));
      }
    }
    // The words of a line that runs from right to left stand the other way round.
    return out.map((ops) => {
      while (ops.length && !ops.at(-1).text.trim()) ops.pop();
      const right = isRtl(ops.map((o) => o.text).join(""));
      if (!right) return ops;
      const long = ops.reduce((n, o) => Math.max(n, o.x + o.w), 0);
      return ops.map((o) => ({ ...o, x: width - (o.x + o.w) - (width - long) * 0, right: true }));
    });
  }

  function words(c, { x = SIDE, width = W - 2 * SIDE, size = BODY, lead = LEAD, style = {}, keep = false, mark = null, behind = null } = {}) {
    const base = { size, color: INK, ...style };
    const made = wrap(runsOf(c, base), width);
    const h = size * lead;
    made.forEach((ops, i) => {
      const line = { h, keep, ops: ops.map((o) => ({ ...o, x: x + o.x, y: h * 0.72 - (o.style.lift || 0) })) };
      if (mark && i === 0) line.ops.unshift({ ...mark, y: h * 0.72 });
      if (behind) line.behind = behind;
      lines.push(line);
    });
    return made.length;
  }

  function table(b, x, width) {
    const n = b.rows[0]?.length || 0;
    if (!n) return;
    const size = n > 5 ? 8.5 : 9.5;
    // As wide as what is in it asks for, within what there is.
    const wants = Array.from({ length: n }, (_, i) => Math.max(26, ...b.rows.slice(0, 60).map((r) => Math.min(260, measure(plainWords(r[i] || []), { size, bold: b.head })))) + 14);
    const all = wants.reduce((s, w) => s + w, 0);
    const floor = Math.min(...wants, width / n);
    let cols = all <= width ? wants : wants.map((w) => floor + ((w - floor) / (all - floor * n || 1)) * (width - floor * n));
    const wide = cols.reduce((s, w) => s + w, 0);
    b.rows.forEach((r, ri) => {
      const head = b.head && ri === 0;
      let at = x;
      const cells = r.map((c, i) => {
        const ops = wrap(runsOf(c, { size, color: INK, bold: head }), cols[i] - 14);
        const left = at + 7;
        at += cols[i];
        return ops.map((line) => line.map((o) => ({ ...o, x: left + o.x })));
      });
      const deep = Math.max(1, ...cells.map((c) => c.length));
      const h = size * 1.42;
      for (let k = 0; k < deep; k++) {
        const line = { h: h + (k === 0 ? 5 : 0) + (k === deep - 1 ? 5 : 0), ops: [], keep: k < deep - 1 || head, rules: [] };
        const top = k === 0 ? 5 : 0;
        for (const cell of cells) for (const o of cell[k] || []) line.ops.push({ ...o, y: top + h * 0.74 });
        if (head) line.behind = { x, w: wide, color: "#eef1f8" };
        if (k === deep - 1) line.rules.push({ x, w: wide, y: line.h - 0.3, color: "#d5dae6" });
        lines.push(line);
      }
    });
  }

  function lay(list, { x = SIDE, width = W - 2 * SIDE, tight = false, style = {}, first = null } = {}) {
    let mark = first;
    list.forEach((b, i) => {
      const own = mark;
      mark = null;
      if (b.t === "h") {
        const [size, air] = HEAD[b.n];
        gap(i || !tight ? air : 0);
        words(b.c, { x, width, size, lead: 1.28, style: { ...style, bold: true }, keep: true, mark: own });
        gap(b.n < 3 ? 7 : 4);
        lines.at(-1).keep = true;
      } else if (b.t === "p") {
        words(b.c, { x, width, style, mark: own });
        gap(tight ? 3 : 8);
      } else if (b.t === "quote") {
        const from = lines.length;
        lay(b.b, { x: x + 16, width: width - 16, style: { ...style, color: "#454b5c" } });
        while (lines.length > from && lines.at(-1).air) lines.pop();
        for (const line of lines.slice(from)) (line.bars ||= []).push({ x: x + 2, color: "#b9c2ee" });
        gap(10);
      } else if (b.t === "ul" || b.t === "ol") {
        const wide = b.t === "ol" ? 10 + measure(`${b.from + b.items.length}.`, { size: BODY }) : 15;
        b.items.forEach((item, n) => {
          const text = b.t === "ol" ? `${b.from + n}.` : "•";
          const st = { size: BODY, color: SOFT };
          lay(item.length ? item : [{ t: "p", c: [""] }], { x: x + wide, width: width - wide, tight: true, style, first: { text, style: st, x: b.t === "ol" ? x + wide - 5 - measure(text, st) : x + 3, w: measure(text, st) } });
        });
        gap(5);
      } else if (b.t === "pre") {
        const st = { size: 9, mono: true, color: "#22263a" };
        const box = { x, w: width, color: "#f3f5fa" };
        lines.push({ h: 7, ops: [], behind: box, keep: true });
        for (const row of b.text.replace(/\t/g, "  ").split("\n")) {
          const most = Math.max(8, Math.floor((width - 20) / measure("0", st)));
          const pieces = row.match(new RegExp(`.{1,${most}}`, "gu")) || [""];
          for (const p of pieces) lines.push({ h: 13, behind: box, ops: p ? [{ text: p, style: st, x: x + 10, y: 9.6, w: measure(p, st) }] : [] });
        }
        lines.push({ h: 7, ops: [], behind: box });
        gap(10);
      } else if (b.t === "table") {
        table(b, x, width);
        gap(11);
      } else if (b.t === "hr") {
        gap(4);
        lines.push({ h: 8, ops: [], rules: [{ x, w: width, y: 4, color: "#d5dae6" }] });
        gap(8);
      } else if (b.t === "img" && b.alt) {
        words([{ t: "i", c: [b.alt] }], { x, width, size: 9.5, style: { color: SOFT } });
        gap(8);
      }
    });
  }
  lay(blocks);
  while (lines.at(-1)?.air) lines.pop();
  return lines;
}
const plainWords = (c) => c.map((n) => (typeof n === "string" ? n : n.t === "br" ? " " : plainWords(n.c || []))).join("");

/** Lines → pages of { ops, rects }, measured from the top left. */
export function paginate(lines) {
  const pages = [{ ops: [], rects: [] }];
  let y = TOP;
  const end = H - BOTTOM;
  for (let i = 0; i < lines.length; ) {
    // What belongs together goes together, as long as it is no whole page.
    let k = i;
    let need = lines[i].h;
    while (lines[k].keep && k + 1 < lines.length && need < 240) need += lines[++k].h;
    if (y + need > end && y > TOP) {
      pages.push({ ops: [], rects: [] });
      y = TOP;
    }
    for (; i <= k; i++) {
      const line = lines[i];
      if (line.air && y === TOP) continue;
      const page = pages.at(-1);
      const rect = (r, h, at = 0) => page.rects.push({ x: r.x, y: y + at, w: r.w, h, color: r.color });
      if (line.behind) rect(line.behind, line.h + 0.4);
      for (const bar of line.bars || []) rect({ ...bar, w: 2.4 }, line.h + 0.4);
      for (const rule of line.rules || []) rect(rule, 0.7, rule.y);
      for (const o of line.ops) page.ops.push({ ...o, y: y + o.y });
      y += line.h;
    }
  }
  return pages;
}

// ─── As real text ────────────────────────────────────────────────────

const num = (n) => (Math.round(n * 100) / 100).toString();
const rgb = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
const enc = new TextEncoder();
const bytesOf = (s) => {
  const out = [];
  for (const c of s) {
    const n = codeOf(c);
    if (n === 40 || n === 41 || n === 92) out.push(92, n);
    else if (n > 0) out.push(n);
  }
  return out;
};
const hexText = (s) => `<FEFF${[...String(s)].flatMap((c) => c.split("")).map((u) => u.charCodeAt(0).toString(16).padStart(4, "0")).join("")}>`;
const faceOf = ({ mono, bold, italic }) => (mono ? (bold ? "F6" : "F5") : bold ? (italic ? "F4" : "F2") : italic ? "F3" : "F1");
const FACES = { F1: "Helvetica", F2: "Helvetica-Bold", F3: "Helvetica-Oblique", F4: "Helvetica-BoldOblique", F5: "Courier", F6: "Courier-Bold" };

async function squeeze(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}

async function textPdf(pages, { title }) {
  const chunks = [];
  const at = [];
  let length = 0;
  let last = 0;
  const push = (part) => {
    const bytes = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id, body) => {
    at[id] = length;
    push(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const [catalog, tree, info] = [++last, ++last, ++last];
  const fonts = Object.keys(FACES).map((f) => [f, ++last]);
  const ids = pages.map(() => ++last);
  push("%PDF-1.5\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(catalog, `<< /Type /Catalog /Pages ${tree} 0 R /ViewerPreferences << /DisplayDocTitle true >> >>`);
  object(tree, `<< /Type /Pages /Kids [${ids.map((id) => `${id} 0 R`).join(" ")}] /Count ${ids.length} >>`);
  object(info, `<< /Producer ${hexText("SwiftSelect")} /Title ${hexText(title || "Text")} >>`);
  for (const [f, id] of fonts) object(id, `<< /Type /Font /Subtype /Type1 /BaseFont /${FACES[f]} /Encoding /WinAnsiEncoding >>`);
  const res = `<< /Font << ${fonts.map(([f, id]) => `/${f} ${id} 0 R`).join(" ")} >> >>`;
  for (const [i, page] of pages.entries()) {
    const out = [];
    const say = (s) => out.push(...enc.encode(s));
    for (const r of page.rects) say(`${rgb(r.color)} rg ${num(r.x)} ${num(H - r.y - r.h)} ${num(r.w)} ${num(r.h)} re f\n`);
    for (const o of page.ops) {
      const { style: st } = o;
      if (st.back) say(`${rgb(st.back)} rg ${num(o.x - 1)} ${num(H - o.y - st.size * 0.24)} ${num(o.w + 2)} ${num(st.size * 1.16)} re f\n`);
      say(`BT /${faceOf(st)} ${num(st.size)} Tf ${rgb(st.color)} rg ${num(o.x)} ${num(H - o.y)} Td (`);
      out.push(...bytesOf(o.text));
      say(") Tj ET\n");
      if (st.href || st.under) say(`${rgb(st.color)} rg ${num(o.x)} ${num(H - o.y - st.size * 0.13)} ${num(o.w)} 0.5 re f\n`);
      if (st.strike) say(`${rgb(st.color)} rg ${num(o.x)} ${num(H - o.y + st.size * 0.27)} ${num(o.w)} 0.6 re f\n`);
    }
    const links = page.ops.filter((o) => o.style.href).map((o) => {
      const id = ++last;
      const to = o.style.href.replace(/[^\x20-\x7e]/g, encodeURIComponent).replace(/[\\()]/g, "\\$&");
      object(id, `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${num(o.x)} ${num(H - o.y - o.style.size * 0.3)} ${num(o.x + o.w)} ${num(H - o.y + o.style.size * 0.9)}] /A << /S /URI /URI (${to}) >> >>`);
      return `${id} 0 R`;
    });
    const content = ++last;
    const packed = await squeeze(new Uint8Array(out));
    at[content] = length;
    push(`${content} 0 obj\n<< /Length ${packed.length} /Filter /FlateDecode >>\nstream\n`);
    push(packed);
    push("\nendstream\nendobj\n");
    object(ids[i], `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${W} ${H}] /Resources ${res} ${links.length ? `/Annots [${links.join(" ")}] ` : ""}/Contents ${content} 0 R >>`);
  }
  const from = length;
  push(`xref\n0 ${last + 1}\n0000000000 65535 f \n${Array.from({ length: last }, (_, i) => `${String(at[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${last + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${from}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

// ─── As painted pages ────────────────────────────────────────────────

const PX = 2.2; // pixels per point
const css = ({ mono, bold, italic, size }) => `${italic ? "italic " : ""}${bold ? "700" : "400"} ${size * PX}px ${mono ? "ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace" : "system-ui, 'Segoe UI', 'Noto Sans', sans-serif"}`;
const sheet = (w, h) => (typeof OffscreenCanvas === "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : new OffscreenCanvas(w, h));

function painter() {
  const ctx = sheet(8, 8).getContext("2d");
  return (text, style) => {
    ctx.font = css(style);
    return ctx.measureText(text).width / PX;
  };
}
async function paintedPdf(pages, { title }) {
  const made = [];
  for (const [n, page] of pages.entries()) {
    const canvas = sheet(Math.round(W * PX), Math.round(H * PX));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const r of page.rects) {
      ctx.fillStyle = r.color;
      ctx.fillRect(r.x * PX, r.y * PX, r.w * PX, r.h * PX);
    }
    const words = [];
    page.ops.forEach((o, i) => {
      const st = o.style;
      ctx.font = css(st);
      ctx.direction = o.right ? "rtl" : "ltr";
      ctx.textAlign = "left";
      if (st.back) {
        ctx.fillStyle = st.back;
        ctx.fillRect((o.x - 1) * PX, (o.y - st.size * 0.92) * PX, (o.w + 2) * PX, st.size * 1.16 * PX);
      }
      ctx.fillStyle = st.color;
      ctx.fillText(o.text, o.x * PX, o.y * PX);
      if (st.href || st.under) ctx.fillRect(o.x * PX, (o.y + st.size * 0.13) * PX, o.w * PX, PX * 0.5);
      if (st.strike) ctx.fillRect(o.x * PX, (o.y - st.size * 0.27) * PX, o.w * PX, PX * 0.6);
      let x = o.x;
      for (const part of o.text.match(/\s+|\S+/g) || []) {
        ctx.direction = "ltr";
        const w = ctx.measureText(part).width / PX;
        if (part.trim()) words.push({ text: part, x: x * PX, y: (o.y - st.size * 0.8) * PX, width: w * PX, height: st.size * PX, block: i, ...(st.href && { href: st.href }) });
        x += w;
      }
    });
    made.push({ image: await createImageBitmap(canvas), text: { width: canvas.width, height: canvas.height, words }, n });
  }
  return imageToPdf(made, { title, quality: 0.92 });
}

const everyLetter = (blocks) => JSON.stringify(blocks, (k, v) => (k === "href" || k === "src" ? undefined : v));
const cleaned = (blocks) => JSON.parse(JSON.stringify(blocks), (k, v) => (typeof v === "string" && k !== "href" && k !== "src" && k !== "t" ? (k === "text" ? v.split("\n").map(plainer).join("\n") : plainer(v)) : v));

/** `source`: a line under the text that says where it is from. */
export async function richPdf(blocks, { title = "", source = "" } = {}) {
  const all = cleaned(source ? [...blocks, { t: "hr" }, { t: "p", c: [{ t: "sub", c: ["Source: "] }, { t: "sub", c: [{ t: "a", href: source, c: [source] }] }] }] : blocks);
  const simple = ![...everyLetter(all)].some((c) => codeOf(c) < 0);
  const pages = paginate(layOut(all, simple ? helvetica : painter()));
  return simple ? textPdf(pages, { title }) : paintedPdf(pages, { title });
}
