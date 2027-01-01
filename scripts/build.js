/**
 * Builds everything the extension loads as a bundle, in one go:
 *
 *   studio.css            the part of styles.css the Studio uses, with its
 *                         imports inlined, on web pages and in the Gallery
 *   src/styles.core.min.css  the part the toolbar, the selection and the
 *                         status message use (inlined in contentScript.js)
 *   contentScript.js      what is injected into a page
 *   clipPage.js           the clipboard at the edge of a page, by itself
 *   smartPage.js          hiding details, video speed, voice messages on a page
 *   momentPage.js         taking a part of a video, in a page when it is asked for
 *   unified-editor.js     the Studio, fetched when it is opened
 *   videoEngine.js        fetches videos and puts them together (offscreen.js)
 *   soundEngine.js        the sound of a video as MP3, M4A or WAV (the Converter)
 *   mediaParts.js         what these two share
 *   annotatePage.js       redirect for old annotate.html links
 *
 *   npm run build
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { pickRules } from "./css-subset.js";
import { STORE_SWAPS } from "./package-manifest.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const target = "chrome116";
/** For Chrome's store (--store) some files have an empty stand-in: package-manifest.js says which. */
const forStore = {
  name: "for-store",
  setup: (b) => process.argv.includes("--store") && b.onLoad({ filter: /src[\\/].*\.js$/ }, ({ path: file }) => {
    const other = STORE_SWAPS[path.relative(root, file).replaceAll("\\", "/")];
    return other && { contents: fs.readFileSync(path.join(root, other), "utf8"), loader: "js", resolveDir: path.dirname(file) };
  }),
};
const common = { absWorkingDir: root, bundle: true, minify: true, target, legalComments: "none", logLevel: "warning" };
const script = (o) => build({ ...common, ...o, plugins: [...(o.plugins || []), forStore] });

/** The text of every module a bundle takes in: what may name a class. */
async function sourcesOf(entry) {
  const { metafile } = await build({ ...common, entryPoints: [entry], format: "esm", external: ["*.css"], write: false, metafile: true });
  return Object.keys(metafile.inputs).map((f) => fs.readFileSync(at(f), "utf8")).join("\n");
}

/** The parts of the icons (`i-${part}` in src/icons/set.js): without them no icon moves. */
const always = /^i-/;
const css = await build({ ...common, entryPoints: ["styles.css"], external: ["fonts/*"], write: false });
const allCss = css.outputFiles[0].text;
const [ofPage, ofStudio] = await Promise.all(["src/contentScript.js", "src/editor/unified.js"].map(sourcesOf));
// The Gallery wears both, and takes some sizes from this one.
const studioCss = pickRules(allCss, ofStudio, { always, readers: fs.readFileSync(at("pages.css"), "utf8") });
const coreCss = pickRules(allCss, ofPage, { always, never: /^qs-(annotate-|crop-|u-)/ });
fs.writeFileSync(at("studio.css"), studioCss);
fs.writeFileSync(at("src/styles.core.min.css"), coreCss);

/** The clipboard and the smart features bring their own small sheets, with only the tokens they read. */
const ownSheet = {
  name: "own-sheet",
  setup: (b) =>
    b.onLoad({ filter: /(?:shelf|smart|moment)\.css$/ }, async ({ path: file }) => {
      const sheet = await build({ ...common, entryPoints: [file], write: false });
      const text = sheet.outputFiles[0].text;
      const [entry, first] = file.endsWith("shelf.css") ? ["src/clips/page.js", ".clip{"] : file.endsWith("moment.css") ? ["src/moment/page.js", ".moment{"] : ["src/smart/page.js", ".speed{"];
      return { contents: pickRules(text, `${await sourcesOf(entry)}\n${text.slice(text.indexOf(first))}`, { always }), loader: "text" };
    }),
};

// The AAC encoder brings its worker along as text, a megabyte of it, and would run it from there, which Chrome does
// not allow an extension. It lies beside the others as a file instead (vendor/aac-encoder/).
const AAC = "node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder";
fs.copyFileSync(at(`${AAC}.worker.js`), at("aacEncoder.js"));
const ownWorker = {
  name: "own-worker",
  setup: (b) =>
    b.onLoad({ filter: /mediabunny-aac-encoder\.mjs$/ }, ({ path: file }) => {
      const text = fs.readFileSync(file, "utf8");
      const [from, to] = [text.indexOf("inline_worker_default(`") + 22, text.lastIndexOf("`, cache,")];
      if (from < 22 || to < from) throw new Error("The AAC encoder is made in another way now: see ownWorker in scripts/build.js");
      // What it says for Node would become an empty file of its own.
      return { contents: `${text.slice(0, from)}""${text.slice(to + 1)}`.replace('await import("worker_threads")', "{}"), loader: "js" };
    }),
};

await Promise.all([
  script({ entryPoints: ["src/contentScript.js"], format: "iife", loader: { ".css": "text" }, outfile: "contentScript.js" }),
  script({ entryPoints: ["src/clips/page.js"], format: "iife", loader: { ".css": "text" }, plugins: [ownSheet], outfile: "clipPage.js" }),
  script({ entryPoints: ["src/smart/page.js"], format: "iife", loader: { ".css": "text" }, plugins: [ownSheet], outfile: "smartPage.js" }),
  script({ entryPoints: ["src/moment/page.js"], format: "iife", loader: { ".css": "text" }, plugins: [ownSheet], outfile: "momentPage.js" }),
  script({ entryPoints: ["src/editor/unified.js"], format: "esm", outfile: "unified-editor.js" }),
  // With Mediabunny (MPL-2.0, named in vendor/mediabunny/), which takes apart and puts together.
  script({ entryPoints: { videoEngine: "src/video/engine.js", soundEngine: "src/converter/soundWorker.js" }, format: "esm", splitting: true, plugins: [ownWorker], outdir: ".", chunkNames: "mediaParts" }),
  script({ entryPoints: ["src/annotatePage.js"], format: "iife", outfile: "annotatePage.js" }),
]);

const kb = (f) => `${(fs.statSync(at(f)).size / 1024).toFixed(0)} KB`;
for (const f of ["contentScript.js", "clipPage.js", "smartPage.js", "momentPage.js", "videoEngine.js", "soundEngine.js", "mediaParts.js", "src/styles.core.min.css", "unified-editor.js", "studio.css"]) console.log(`  ${f.padEnd(26)} ${kb(f)}`);
