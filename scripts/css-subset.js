/**
 * Keep only the rules of a stylesheet that some sources can use.
 *
 * Works on minified CSS (no comments, no loose whitespace). A selector stays
 * unless it needs a class the sources never name. When in doubt it stays:
 * classes inside :not(), :is() and :where() are not needed for a match, so
 * they are not looked at. Order is kept, so the cascade is unchanged.
 */

/** Split at `separator`, outside brackets and strings. */
function split(text, separator) {
  const out = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === separator && !depth) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out;
}

/** Top-level items of a block: { head, body } for rules, { text } for the rest. */
function parse(css) {
  const items = [];
  let quote = "";
  let depth = 0;
  let from = 0;
  let open = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "{") {
      if (depth++ === 0) open = i;
    } else if (c === "}") {
      if (--depth === 0) {
        items.push({ head: css.slice(from, open).trim(), body: css.slice(open + 1, i) });
        from = i + 1;
      }
    } else if (c === ";" && depth === 0) {
      items.push({ text: css.slice(from, i + 1).trim() });
      from = i + 1;
    }
  }
  return items;
}

function withoutGroups(selector) {
  let out = "";
  let depth = 0;
  for (const c of selector) {
    if (c === "(") depth++;
    if (!depth) out += c;
    if (c === ")") depth--;
  }
  return out;
}

export function pickRules(css, sources, { never = /(?!)/ } = {}) {
  const words = new Set(sources.match(/[A-Za-z_][\w-]*/g) || []);
  // Class names put together at run time: `qs-tile-${kind}`.
  const stems = [...new Set([...sources.matchAll(/([A-Za-z][\w-]{3,}-)\$\{/g)].map((m) => m[1]))];
  const known = (name) => !never.test(name) && (words.has(name) || stems.some((s) => name.startsWith(s)));
  const usable = (selector) => [...withoutGroups(selector).matchAll(/\.([\w-]+)/g)].every(([, name]) => known(name));

  const keep = (text) =>
    parse(text)
      .map(({ head, body, text: plain }) => {
        if (plain) return plain;
        if (/^@(media|supports|layer|container)/.test(head)) {
          const inner = keep(body);
          return inner && `${head}{${inner}}`;
        }
        if (head.startsWith("@")) return `${head}{${body}}`;
        const selectors = split(head, ",").filter(usable);
        return selectors.length ? `${selectors.join(",")}{${body}}` : "";
      })
      .join("");

  let out = keep(css);
  // Keyframes nothing names any more.
  const names = [...out.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
  for (const name of names) {
    const uses = out.split(new RegExp(`(?<![\\w-])${name}(?![\\w-])`)).length - 1;
    if (uses > 1 || words.has(name)) continue;
    const start = out.indexOf(`@keyframes ${name}{`);
    let depth = 0;
    let i = out.indexOf("{", start);
    do {
      if (out[i] === "{") depth++;
      if (out[i] === "}") depth--;
      i++;
    } while (depth);
    out = out.slice(0, start) + out.slice(i);
  }
  return out;
}
