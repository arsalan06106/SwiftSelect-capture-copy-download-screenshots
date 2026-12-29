#!/usr/bin/env node
/**
 * Build and verify the two versions of SwiftSelect.
 *
 * Usage:
 *   npm run package          -> the open version, for GitHub and for oneself: dist/unpacked/ + dist/swiftselect-v*-open.zip
 *   npm run package:store    -> what Chrome's store gets, without src/video/youtube.js: dist/store/ + dist/swiftselect-v*-chrome-web-store.zip
 *   npm run release          -> both, the open one last, so the bundles in the repository are its own
 *   npm run package:verify   -> audits workspace & verifies all extension runtime references (dry run)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { ALWAYS_SWAPS, CHROME_STORE_FILES, createZipBuffer, isOwnOnly, OWN_FILES, STORE_SWAPS, verifyPackageFiles } from "./package-manifest.js";
import { YOUTUBE_SAVING } from "./youtube.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const verifyOnly = process.argv.includes("--verify-only");

function fmtBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const forStore = verifyOnly || process.argv.includes("--store");
const without = forStore || !YOUTUBE_SAVING; // the only thing in which the two differ
const swaps = without ? { ...ALWAYS_SWAPS, ...STORE_SWAPS } : ALWAYS_SWAPS;
const report = verifyPackageFiles({ rootDir, files: without ? CHROME_STORE_FILES : OWN_FILES, swaps });
if (without && !verifyOnly) for (const { path: f } of report.included) if (/\.js$/.test(f) && isOwnOnly(fs.readFileSync(path.join(rootDir, swaps[f] || f), "utf8"))) report.errors.push(`${f} has something that is only for one's own copy: build with --store`);
report.ok = !report.errors.length;

if (!report.ok) {
  console.error("\nChrome Web Store package verification FAILED:\n");
  for (const err of report.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const zipFilename = `swiftselect-v${report.version}-${forStore ? "chrome-web-store" : "open"}.zip`;

if (verifyOnly) {
  console.log(`\nSwiftSelect v${report.version} — Chrome Web Store Package Verification PASSED`);
  console.log(`Included runtime files (${report.stats.includedCount}, ${fmtBytes(report.stats.totalUnpackedBytes)} unpacked):`);
  for (const item of report.included) {
    console.log(`  [+] ${item.path.padEnd(46)} ${fmtBytes(item.bytes)}`);
  }
  console.log(`\nExcluded workspace files (${report.stats.excludedCount}):`);
  for (const item of report.excluded) {
    console.log(`  [-] ${item.path.padEnd(46)} ${item.reason}`);
  }
  process.exit(0);
}

// OUT=<folder> packs somewhere else, to try something beside the usual build.
const distDir = path.resolve(rootDir, process.env.OUT || "dist");
const unpackedDir = path.join(distDir, forStore && !process.env.OUT ? "store" : "unpacked");
const zipPath = path.join(distDir, zipFilename);
const manifestReportPath = path.join(distDir, "PACKAGE_CONTENTS.txt");

// Clean previous dist artifacts
fs.rmSync(unpackedDir, { recursive: true, force: true });
fs.mkdirSync(unpackedDir, { recursive: true });

// Copy ONLY verified allowlisted runtime files to dist/unpacked/ and pack into ZIP
const zipEntries = [];
for (const item of report.included) {
  const srcAbs = path.join(rootDir, swaps[item.path] || item.path);
  const dstAbs = path.join(unpackedDir, item.path);
  fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
  let data = fs.readFileSync(srcAbs);
  // The stylesheets are thoroughly commented; Chrome need not read that.
  if (item.path.endsWith(".css")) data = Buffer.from(transformSync(data.toString(), { loader: "css", minify: true, target: "chrome116" }).code);
  fs.writeFileSync(dstAbs, data);
  item.bytes = data.length;
  zipEntries.push({ name: item.path, data, mtime: fs.statSync(srcAbs).mtime });
}

report.stats.totalUnpackedBytes = zipEntries.reduce((sum, e) => sum + e.data.length, 0);
if (!forStore) {
  fs.writeFileSync(zipPath, createZipBuffer(zipEntries));
  console.log(`\nSwiftSelect v${report.version}, open version: dist/unpacked/ (${report.stats.includedCount} files, ${fmtBytes(report.stats.totalUnpackedBytes)})`);
  console.log(`  Saving from YouTube: ${YOUTUBE_SAVING ? "on" : "off"} (scripts/youtube.js)`);
  console.log(`  ZIP for GitHub, never for Chrome's store: dist/${zipFilename}`);
  process.exit(0);
}
const zipBuffer = createZipBuffer(zipEntries);
fs.writeFileSync(zipPath, zipBuffer);

// Write a clean human-readable audit file alongside the ZIP (NOT inside the ZIP)
const lines = [
  `SwiftSelect v${report.version} — Chrome Web Store Release Package`,
  `ZIP archive: dist/${zipFilename} (${fmtBytes(zipBuffer.length)})`,
  `Unpacked dir: dist/store/ (${fmtBytes(report.stats.totalUnpackedBytes)})`,
  `Verification: PASSED (${report.stats.includedCount} files included, 0 broken refs, 0 dev files)`,
  "",
  "=== INCLUDED IN CHROME WEB STORE ZIP ===",
  ...report.included.map((f) => `  [INCLUDE] ${f.path.padEnd(46)} ${fmtBytes(f.bytes)}`),
  "",
  "=== EXCLUDED FROM CHROME WEB STORE ZIP ===",
  ...report.excluded.map((f) => `  [EXCLUDE] ${f.path.padEnd(46)} ${f.reason}`),
  "",
];
fs.writeFileSync(manifestReportPath, lines.join("\n"), "utf-8");

console.log(`\nSwiftSelect v${report.version} Chrome Web Store package ready!`);
console.log(`  ZIP (upload to Chrome Web Store): dist/${zipFilename} (${fmtBytes(zipBuffer.length)})`);
console.log(`  Unpacked (chrome://extensions):   dist/store/ (${report.stats.includedCount} files, ${fmtBytes(report.stats.totalUnpackedBytes)})`);
console.log(`  Audit report:                     dist/PACKAGE_CONTENTS.txt`);
