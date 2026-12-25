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
const BUILT = new Set(["contentScript.js", "clipPage.js", "unified-editor.js", "annotatePage.js"]);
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
const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html"));
for (const f of [...pages, ...files.filter((f) => /^(src|[^/]+$)/.test(f))]) {
  const text = f.endsWith(".html") ? fs.readFileSync(path.join(root, f), "utf8") : code.get(f);
  own(f, text, /<input[^>]*type="range"(?![^>]*ss-range)(?<!ss-range[^>]*)/g, "a slider without class ss-range");
  own(f, text, /<input[^>]*type="checkbox"/g, "a plain check box; use .ss-switch or .ss-tick (design/parts.css)");
}
console.log(bad ? `${bad} problems in ${files.length} files` : `${files.length} files: no syntax errors, no forgotten imports, nothing outside the shared parts`);
process.exit(bad ? 1 : 0);
