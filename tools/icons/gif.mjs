// The mark in motion, for GitHub: a GIF without a ground, so it lies on light
// and dark pages alike. It moves as it does in the extension (ss-toss in
// design/icons.css); nothing of the motion is described here.
//
//   node tools/icons/gif.mjs      → design/logo/swiftselect.gif   (needs ffmpeg)
//
// A GIF knows no half see-through edge. It is three times as large as it is
// shown, which makes its edge smooth again.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { logo } from "../../src/icons/logo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const at = (p) => path.join(ROOT, p);
const puppeteer = createRequire(at("tools/store-assets/package.json"))("puppeteer-core");
const SIZE = 420;
const STEP = 30; // a frame, in ms: GIF counts in hundredths of a second
const TOSS = 1500; // a little slower than under a pointer: here it is watched
const REST = 1300;

const css = ["design/tokens.css", "design/icons.css"].map((f) => fs.readFileSync(at(f), "utf8")).join("\n");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-gif-"));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-first-run", "--force-color-profile=srgb"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: SIZE, height: SIZE, deviceScaleFactor: 1 });
  await page.setContent(`<style>${css}</style><style>html,body{margin:0;background:none!important}div{position:absolute;inset:13% 9% 5%}</style><div class="is-playing">${logo()}</div>`);
  const length = await page.evaluate(() => {
    window.all = document.getAnimations();
    for (const a of window.all) a.pause();
    return Math.max(0, ...window.all.map((a) => a.effect.getComputedTiming().endTime));
  });
  if (!length) throw new Error("The mark does not move: see ss-toss in design/icons.css");
  const frames = Math.round((TOSS + REST) / STEP);
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.all.forEach((a) => (a.currentTime = t)), Math.min(1, (i * STEP) / TOSS) * length * 0.99999);
    await page.screenshot({ path: path.join(dir, `${String(i).padStart(3, "0")}.png`), omitBackground: true });
  }
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", `${1000 / STEP}`, "-i", path.join(dir, "%03d.png"), "-filter_complex", "split[a][b];[a]palettegen=max_colors=255:reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:alpha_threshold=128:diff_mode=rectangle", "-loop", "0", at("design/logo/swiftselect.gif")]);
  console.log(`design/logo/swiftselect.gif: ${frames} frames, ${Math.round(fs.statSync(at("design/logo/swiftselect.gif")).size / 1024)} KB`);
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
