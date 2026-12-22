/**
 * Syntax check of every script in the project (npm run lint). Finds the
 * files itself, so a new one is never forgotten.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILT = new Set(["contentScript.js", "unified-editor.js", "annotatePage.js"]);
const scripts = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return dir === "." ? [] : scripts(rel);
    return e.name.endsWith(".js") && !BUILT.has(rel) ? [rel] : [];
  });

const files = [".", "src", "scripts"].flatMap(scripts);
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
console.log(bad ? `${bad} of ${files.length} files have errors` : `${files.length} files: no syntax errors`);
process.exit(bad ? 1 : 0);
