/** The tree of read.js as plain text, Markdown or tidy HTML. Needs no page. */

const MARKED = { b: "**", i: "*", s: "~~" };
const TAG = { b: "strong", i: "em", u: "u", s: "s", code: "code", sub: "sub", sup: "sup", mark: "mark" };

const plain = (c) => (c || []).map((n) => (typeof n === "string" ? n : n.t === "br" ? "\n" : plain(n.c))).join("");
export const wordsOf = plain;

/** Is there more to it than words and lines? */
export function hasForm(blocks) {
  const inline = (c) => c.some((n) => typeof n !== "string" && n.t !== "br");
  return blocks.some((b) => b.t !== "p" || inline(b.c));
}

// ─── Plain ───────────────────────────────────────────────────────────

export function toText(blocks) {
  const list = (b, depth) =>
    b.items
      .map((item, i) => {
        const sign = b.t === "ol" ? `${b.from + i}. ` : "• ";
        const pad = "  ".repeat(depth);
        const inner = item.map((x) => (x.items ? list(x, depth + 1) : `${pad}${sign.replace(/./g, " ")}${one(x, depth).replace(/\n/g, `\n${pad}   `)}`)).join("\n");
        return `${pad}${sign}${inner.slice(item[0]?.items ? 0 : pad.length + sign.length)}`;
      })
      .join("\n");
  const one = (b, depth = 0) => {
    if (b.t === "pre") return b.text;
    if (b.t === "hr") return "———";
    if (b.t === "img") return b.alt ? `[${b.alt}]` : "";
    if (b.t === "quote") return toText(b.b).replace(/^/gm, "  ");
    if (b.items) return list(b, depth);
    if (b.t === "table") return b.rows.map((r) => r.map((c) => plain(c).replace(/\s+/g, " ")).join("\t")).join("\n");
    return plain(b.c);
  };
  return blocks.map((b) => one(b)).filter(Boolean).join("\n\n");
}

/**
 * For a small card: lines of words, with what is bold, slanted or code in
 * them. HTML to be set as it is; between the lines stands a plain "\n".
 */
export function toPreview(blocks, depth = 0) {
  const line = (c) => c.map((n) => (typeof n === "string" ? safe(n) : n.t === "br" ? "\n" : n.t === "a" || n.t === "sub" || n.t === "sup" ? line(n.c) : `<${TAG[n.t]}>${line(n.c)}</${TAG[n.t]}>`)).join("");
  return blocks
    .map((b) => {
      if (b.t === "h") return `<strong>${line(b.c)}</strong>`;
      if (b.t === "pre") return `<code>${safe(b.text)}</code>`;
      if (b.t === "hr" || b.t === "img") return "";
      if (b.t === "quote") return `<em>${toPreview(b.b, depth)}</em>`;
      if (b.items) return b.items.map((item, i) => `${"  ".repeat(depth)}${b.t === "ol" ? `${b.from + i}.` : "•"} ${toPreview(item, depth + 1)}`).join("\n");
      if (b.t === "table") return b.rows.map((r) => r.map(line).filter(Boolean).join(" · ")).join("\n");
      return line(b.c);
    })
    .filter(Boolean)
    .join("\n");
}

// ─── Markdown ────────────────────────────────────────────────────────

/** Signs that would mean something in Markdown mean themselves. */
const escaped = (s) => s.replace(/([\\`*_[\]<>])/g, "\\$1").replace(/^(\s*)([#>+-]|\d+[.)])(?=\s)/gm, (_, gap, sign) => `${gap}${sign.length > 1 ? sign.replace(/([.)])$/, "\\$1") : `\\${sign}`}`);

function inlineMark(c, on = new Set()) {
  return c
    .map((n) => {
      if (typeof n === "string") return on.has("code") ? n : escaped(n);
      if (n.t === "br") return on.has("cell") ? " " : "  \n";
      if (n.t === "code") {
        const s = plain(n.c);
        const fence = s.includes("`") ? "``" : "`";
        return on.has("code") ? s : `${fence}${fence.length > 1 ? " " : ""}${s}${fence.length > 1 ? " " : ""}${fence}`;
      }
      const inner = inlineMark(n.c, new Set([...on, n.t]));
      if (n.t === "a") return on.has("a") || !inner.trim() ? inner : `[${inner}](${n.href.replace(/[()\s]/g, (s) => `%${s.charCodeAt(0).toString(16)}`)})`;
      const sign = MARKED[n.t];
      if (!sign || on.has(n.t)) return n.t === "sub" || n.t === "sup" ? `<${n.t}>${inner}</${n.t}>` : inner;
      // Its signs have to touch the words.
      const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
      return words ? `${before}${sign}${words}${sign}${after}` : inner;
    })
    .join("");
}

export function toMarkdown(blocks) {
  const indent = (s, pad) => s.replace(/\n(?!\n|$)/g, `\n${pad}`);
  const one = (b) => {
    if (b.t === "h") return `${"#".repeat(b.n)} ${inlineMark(b.c).replace(/\s*\n\s*/g, " ")}`;
    if (b.t === "pre") {
      const fence = "`".repeat(Math.max(3, ...[...b.text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
      return `${fence}${b.lang || ""}\n${b.text}\n${fence}`;
    }
    if (b.t === "hr") return "---";
    if (b.t === "img") return `![${b.alt.replace(/[[\]]/g, "")}](${b.src.replace(/[()\s]/g, (s) => `%${s.charCodeAt(0).toString(16)}`)})`;
    if (b.t === "quote") return toMarkdown(b.b).replace(/^/gm, "> ").replace(/> $/gm, ">");
    if (b.items) {
      return b.items
        .map((item, i) => {
          const sign = b.t === "ol" ? `${b.from + i}. ` : "- ";
          const tight = item.length <= 1 || item.slice(1).every((x) => x.items);
          return `${sign}${indent(item.map(one).join(tight ? "\n" : "\n\n"), " ".repeat(sign.length))}`;
        })
        .join("\n");
    }
    if (b.t === "table") {
      const row = (r) => `| ${r.map((c) => inlineMark(c, new Set(["cell"])).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim()).join(" | ")} |`;
      const [head, ...rest] = b.head ? b.rows : [b.rows[0].map(() => []), ...b.rows];
      return [row(head), `| ${head.map(() => "---").join(" | ")} |`, ...rest.map(row)].join("\n");
    }
    return inlineMark(b.c);
  };
  return blocks.map(one).filter((s) => s.trim()).join("\n\n");
}

// ─── HTML ────────────────────────────────────────────────────────────

const safe = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inlineHtml = (c) => c.map((n) => (typeof n === "string" ? safe(n) : n.t === "br" ? "<br>" : n.t === "a" ? `<a href="${safe(n.href)}">${inlineHtml(n.c)}</a>` : `<${TAG[n.t]}>${inlineHtml(n.c)}</${TAG[n.t]}>`)).join("");

export function toHtml(blocks) {
  const one = (b) => {
    if (b.t === "h") return `<h${b.n}>${inlineHtml(b.c)}</h${b.n}>`;
    if (b.t === "pre") return `<pre><code${b.lang ? ` class="language-${safe(b.lang)}"` : ""}>${safe(b.text)}</code></pre>`;
    if (b.t === "hr") return "<hr>";
    if (b.t === "img") return `<figure><img src="${safe(b.src)}" alt="${safe(b.alt)}"${b.width && b.height ? ` width="${b.width}" height="${b.height}"` : ""}></figure>`;
    if (b.t === "quote") return `<blockquote>${toHtml(b.b)}</blockquote>`;
    if (b.items) return `<${b.t}${b.t === "ol" && b.from !== 1 ? ` start="${b.from}"` : ""}>${b.items.map((item) => `<li>${item.length === 1 && item[0].t === "p" ? inlineHtml(item[0].c) : item.map((x, i) => (i === 0 && x.t === "p" ? inlineHtml(x.c) : one(x))).join("")}</li>`).join("")}</${b.t}>`;
    if (b.t === "table") {
      const cells = (r, tag) => `<tr>${r.map((c) => `<${tag}>${inlineHtml(c)}</${tag}>`).join("")}</tr>`;
      const body = b.head ? b.rows.slice(1) : b.rows;
      return `<table>${b.head ? `<thead>${cells(b.rows[0], "th")}</thead>` : ""}<tbody>${body.map((r) => cells(r, "td")).join("")}</tbody></table>`;
    }
    return `<p>${inlineHtml(b.c)}</p>`;
  };
  return blocks.map(one).join("\n");
}
