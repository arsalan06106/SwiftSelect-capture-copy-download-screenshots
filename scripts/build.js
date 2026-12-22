/**
 * Builds everything the extension loads as a bundle, in one go:
 *
 *   studio.css            styles.css with its imports inlined, minified: the
 *                         Studio's stylesheet, on web pages and in the Gallery
 *   src/styles.core.min.css  the part of it the toolbar, the selection and
 *                         the status message use (inlined in contentScript.js)
 *   contentScript.js      what is injected into a page
 *   unified-editor.js     the Studio, fetched when it is opened
 *   annotatePage.js       redirect for old annotate.html links
 *
 *   npm run build
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { pickRules } from "./css-subset.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const target = "chrome116";
const common = { absWorkingDir: root, bundle: true, minify: true, target, legalComments: "none", logLevel: "warning" };

/** Sources of the in-page surfaces, i.e. all of contentScript.js. */
function coreSources() {
  const inDir = (dir) => fs.readdirSync(at(dir)).filter((f) => f.endsWith(".js") && !f.endsWith(".test.js")).map((f) => `${dir}/${f}`);
  return [...inDir("src"), ...inDir("src/capture")].map((f) => fs.readFileSync(at(f), "utf8")).join("\n");
}

const css = await build({ ...common, entryPoints: ["styles.css"], external: ["fonts/*"], write: false });
const studioCss = css.outputFiles[0].text;
const coreCss = pickRules(studioCss, coreSources(), { never: /^qs-(annotate-|crop-|u-)/ });
fs.writeFileSync(at("studio.css"), studioCss);
fs.writeFileSync(at("src/styles.core.min.css"), coreCss);

await Promise.all([
  build({ ...common, entryPoints: ["src/contentScript.js"], format: "iife", loader: { ".css": "text" }, outfile: "contentScript.js" }),
  build({ ...common, entryPoints: ["src/editor/unified.js"], format: "esm", outfile: "unified-editor.js" }),
  build({ ...common, entryPoints: ["src/annotatePage.js"], format: "iife", outfile: "annotatePage.js" }),
]);

const kb = (f) => `${(fs.statSync(at(f)).size / 1024).toFixed(0)} KB`;
for (const f of ["contentScript.js", "src/styles.core.min.css", "unified-editor.js", "studio.css"]) console.log(`  ${f.padEnd(26)} ${kb(f)}`);
