/**
 * Checks every script in the project (npm run lint): that it can be read, and
 * that what it calls from another file is imported there. Finds the files
 * itself, so a new one is never forgotten. And that no sheet has a slider, a
 * check box or a spring of its own: those are shared (design/parts.css).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILT = new Set(["contentScript.js", "clipPage.js", "smartPage.js", "momentPage.js", "unified-editor.js", "annotatePage.js"]);
const scripts = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return dir === "." ? [] : scripts(rel);
    return /\.m?js$/.test(e.name) && !BUILT.has(rel) ? [rel] : [];
  });

const files = [".", "src", "scripts", "tools/tests"].flatMap(scripts);
const run = promisify(execFile);
let bad = 0;
const queue = [...files];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let f; (f = queue.pop()); ) {
      await run(process.execPath, ["--check", f], { cwd: root }).catch((err) => {
        bad++;
        console.error(err.stderr);
      });
    }
  }),
);

/* A forgotten import is no syntax error; it only shows when that line runs. */
const code = new Map(files.map((f) => [f, fs.readFileSync(path.join(root, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1")]));
const shared = new Set();
for (const [f, text] of code) {
  if (f.startsWith("src")) for (const [, name] of text.matchAll(/^export (?:async )?(?:function\*?|const|class) (\w+)/gm)) shared.add(name);
}
for (const [f, text] of code) {
  if (/^(tools|scripts)/.test(f) || !/^import /m.test(text)) continue;
  for (const name of new Set([...text.matchAll(/(?<![.\w$"'`-])(\w+)\(/g)].map((m) => m[1]))) {
    if (!shared.has(name)) continue;
    /* Known here: imported, declared, taken out of an object, or handed in. */
    const known = new RegExp(`import[^;]*\\b${name}\\b[^;]*from|(?:function\\*?|const|let|class) ${name}\\b|[{(,]\\s*(?:\\w+: )?${name}\\s*(?:=[^=][^,})]*)?(?=[,}]|\\) (?:=>|\\{))|(?:^|[\\s;{}])(?:async )?${name}\\([^)]*\\) \\{`, "m");
    if (known.test(text)) continue;
    bad++;
    console.error(`${f}: ${name}() is used, but not imported`);
  }
}

/* The hard rule of docs/THEME_SYSTEM.md, as far as it can be read: one slider,
   one tick and one spring, and everything else uses those. */
const own = (f, text, what, say) => {
  for (const m of text.matchAll(what)) {
    bad++;
    console.error(`${f}:${text.slice(0, m.index).split("\n").length}: ${say}`);
  }
};
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
const sheets = ["styles.css", "pages.css", "src/clips/shelf.css", ...fs.readdirSync(path.join(root, "design")).filter((f) => f.endsWith(".css")).map((f) => `design/${f}`)];
for (const f of sheets) {
  const text = read(f);
  if (f !== "design/parts.css") own(f, text, /::-webkit-slider-(?:thumb|runnable-track)/g, "a slider of its own; use .ss-range (design/parts.css)");
  if (f !== "design/tokens.css") own(f, text, /cubic-bezier\([^,]+,\s*(?:-|1\.\d)|cubic-bezier\([^,]+,[^,]+,[^,]+,\s*(?:-|1\.\d)|linear\(0[,\s]/g, "a spring of its own; use --ss-jelly or --ss-spring");
}
/* One set of curves for everything that moves: --ss-* in the stylesheets,
   EASE, FLOW and the springs of src/jelly.js in the scripts. */
for (const f of [...sheets, "src/smart/smart.css"]) if (f !== "design/tokens.css") own(f, read(f), /cubic-bezier\(/g, "a curve of its own; use --ss-jelly, --ss-flow or --ss-ease-* (design/tokens.css)");
for (const f of files) if (/^(src|[^/]+$)/.test(f) && !/^src\/jelly(\.test)?\.js$/.test(f)) own(f, code.get(f), /cubic-bezier\(/g, "a curve of its own; use src/jelly.js");
/* Sizes are watched in one place, or Chrome reports a loop. */
for (const f of files) if (/^(src|[^/]+$)/.test(f) && f !== "src/watchSize.js") own(f, code.get(f), /new ResizeObserver/g, "a size watcher of its own; use watchSize (src/watchSize.js)");
/* A light that runs through a key under the pointer is a flash. */
for (const f of sheets) own(f, read(f), /transition[^;{}]*background-position/g, "a light that moves on hover; Copy has none (design/glass.css)");
/* Our standard glass comes first: its frost is --ss-lg-*. These are the blurs
   written by hand from before that rule; a sheet may have fewer, never more. */
const OWN_FROST = { "styles.css": 22, "pages.css": 14, "design/glass.css": 4, "design/studio.css": 3, "design/theme.css": 2, "design/toast.css": 2 };
for (const f of sheets) {
  if (f === "design/tokens.css") continue;
  const many = [...read(f).matchAll(/(?<!-webkit-)(?:backdrop-filter|--[\w-]*(?:frost|blur)[\w-]*)\s*:[^;{}]*blur\(\s*[\d.]/g)].length;
  if (many <= (OWN_FROST[f] || 0)) continue;
  bad++;
  console.error(`${f}: ${many} blurs of its own, ${OWN_FROST[f] || 0} allowed; use the standard glass (--ss-lg-*-frost)`);
}
const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html"));
for (const f of [...pages, ...files.filter((f) => /^(src|[^/]+$)/.test(f))]) {
  const text = f.endsWith(".html") ? fs.readFileSync(path.join(root, f), "utf8") : code.get(f);
  own(f, text, /<input[^>]*type="range"(?![^>]*ss-range)(?<!ss-range[^>]*)/g, "a slider without class ss-range");
  own(f, text, /<(?!iframe)[a-z][^>]* title="/g, "Chrome's own tooltip; use data-tip (src/ownTips.js, src/pageKit.js)");
  own(f, text, /(?<!document|frame|player|doc|state|\b[a-z])\.title = /g, "Chrome's own tooltip; use dataset.tip (src/ownTips.js)");
  own(f, text, /<input[^>]*type="checkbox"/g, "a plain check box; use .ss-switch or .ss-tick (design/parts.css)");
}
/* Only what is on may glow (--lit-edge, --ss-chosen-light): and the main
   key has the soft shade Copy always had (--tint-edge). Every other shadow is
   plain grey. A sharp line of colour (no blur) is an edge, not a glow. */
const apart = (list) => {
  let [deep, parts] = [0, [""]];
  for (const c of list) {
    deep += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (c === "," && !deep) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts;
};
const HUED = /var\(--(?:ia|ib|gem|accent|tone-[ab]|clip-[ab]|lk-[ab]|hue)\b/;
for (const f of sheets) {
  const text = read(f);
  for (const m of text.matchAll(/(--[\w-]+|box-shadow|filter)\s*:\s*([^;{}]+)/g)) {
    if (/^--(?:lit-edge|ss-chosen-(?:light|edge)|tint-edge(?:-hot)?)$/.test(m[1])) continue;
    const casts = m[1] === "filter" ? [...m[2].matchAll(/drop-shadow\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)].map((d) => d[1]) : apart(m[2]);
    for (const one of casts.map((c) => c.trim())) {
      const cast = one.match(/^-?[\d.]+(?:px)? -?[\d.]+(?:px)? ([\d.]+)px(?: -?[\d.]+px)? ([^]+)$/);
      if (!cast || Number(cast[1]) < 2) continue;
      const rgb = cast[2].match(/^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/)?.slice(1).map(Number);
      if (!HUED.test(cast[2]) && !(rgb && Math.max(...rgb) > 120 && Math.max(...rgb) - Math.min(...rgb) > 70)) continue;
      bad++;
      console.error(`${f}:${text.slice(0, m.index).split("\n").length}: a glow under something: ${one.replace(/\s+/g, " ").slice(0, 90)}; use --tint-shade, or --lit-edge for what is on`);
    }
  }
}
console.log(bad ? `${bad} problems in ${files.length} files` : `${files.length} files: no syntax errors, no forgotten imports, nothing outside the shared parts`);
process.exit(bad ? 1 : 0);
