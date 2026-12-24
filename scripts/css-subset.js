/**
 * Keep only the rules of a stylesheet that some sources can use.
 *
 * Works on minified CSS (no comments, no loose whitespace). A selector stays
 * unless it needs a class the sources never name. When in doubt it stays.
 * Order is kept, and so is the weight of every selector, so the cascade is
 * unchanged. Design tokens and keyframes nothing reads go as well.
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

/** How much a simple list entry weighs: ids, then classes, then tags. Null when unsure. */
function weight(selector) {
  if (/[:()\\]/.test(selector)) return null;
  const bare = selector.replace(/\[[^\]]*\]/g, "[");
  const count = (re) => (bare.match(re) || []).length;
  return count(/#/g) * 1e6 + count(/[.[]/g) * 1e3 + count(/(^|[\s>+~])[a-z]/gi);
}

/**
 * `:is(.a, .b)` where nothing is ever a `.b` becomes `:is(.a)`. The heaviest
 * entry of an :is() gives the whole its weight, so it stays if none is left
 * as heavy. Returns null when nothing in the list can match at all.
 */
function trimLists(selector, usable) {
  let out = "";
  for (let i = 0; i < selector.length; ) {
    const list = /^:(is|where)\(/.exec(selector.slice(i));
    if (!list) {
      out += selector[i++];
      continue;
    }
    let end = i + list[0].length;
    for (let depth = 1; depth; end++) depth += selector[end] === "(" ? 1 : selector[end] === ")" ? -1 : 0;
    const all = split(selector.slice(i + list[0].length, end - 1), ",");
    const kept = all.filter(usable);
    if (!kept.length) return null;
    const heavy = (entries) => Math.max(...entries.map(weight));
    const sure = list[1] === "where" || (all.every((s) => weight(s) !== null) && heavy(all) === heavy(kept));
    out += `${list[0]}${(sure ? kept : all).join(",")})`;
    i = end;
  }
  return out;
}

/** Without the design tokens that neither the rules nor the sources read. */
function dropTokens(css, sources) {
  const inSources = [...sources.matchAll(/--[\w-]+/g)].map((m) => m[0]);
  const stems = [...sources.matchAll(/(--[\w-]*-)\$\{/g)].map((m) => m[1]);
  const without = (text, asked) =>
    parse(text)
      .map(({ head, body, text: plain }) => {
        if (plain) return plain;
        if (/^@(media|supports|layer|container)/.test(head)) {
          const inner = without(body, asked);
          return inner && `${head}{${inner}}`;
        }
        if (head.startsWith("@")) return `${head}{${body}}`;
        const kept = split(body, ";").filter((d) => d && (!d.startsWith("--") || asked(d.slice(0, d.indexOf(":")))));
        return kept.length ? `${head}{${kept.join(";")}}` : "";
      })
      .join("");
  for (let before = ""; before !== css; ) {
    before = css; // a token may have been read by another one only
    const read = new Set([...inSources, ...[...css.matchAll(/(?:var|style)\(\s*(--[\w-]+)/g)].map((m) => m[1])]);
    css = without(css, (name) => read.has(name) || stems.some((s) => name.startsWith(s)));
  }
  return css;
}

/**
 * `readers`: other text whose tokens must stay, like a stylesheet used beside this one.
 * `always`: names that stay though the sources put them together from less than
 * the four letters looked for below, like `i-${part}`.
 */
export function pickRules(css, sources, { never = /(?!)/, always = /(?!)/, readers = "" } = {}) {
  const words = new Set(sources.match(/[A-Za-z_][\w-]*/g) || []);
  // Class names put together at run time: `qs-tile-${kind}`.
  const stems = [...new Set([...sources.matchAll(/([A-Za-z][\w-]{3,}-)\$\{/g)].map((m) => m[1]))];
  const known = (name) => !never.test(name) && (always.test(name) || words.has(name) || stems.some((s) => name.startsWith(s)));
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
        const selectors = split(head, ",").filter(usable).map((s) => trimLists(s, usable)).filter(Boolean);
        return selectors.length ? `${selectors.join(",")}{${body}}` : "";
      })
      .join("");

  let out = dropTokens(keep(css), sources + readers);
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
