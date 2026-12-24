// Makes the pictures of the mark from its drawing (src/icons/logo.js):
//
//   node tools/icons/render.mjs
//
//   icons/app16 … app128.png     Chrome's bar, the extensions page, the store
//   icons/tab-icon-16 … 64.png   the tabs of the extension's own pages
//   design/logo/swiftselect.svg, swiftselect-1024.png, swiftselect-2048.png
//                                for anywhere else; not in the package
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { logo } from "../../src/icons/logo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const at = (p) => path.join(ROOT, p);
const puppeteer = createRequire(at("tools/store-assets/package.json"))("puppeteer-core");
const svg = logo("", { still: true }).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/ssl-\w+?-/g, "ss-");

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-first-run", "--force-color-profile=srgb"] });
const page = await browser.newPage();
async function save(file, size, art = 1) {
  // Small ones are drawn eight times as large and brought down in steps, which
  // keeps the hairlines of light from flickering out.
  const big = Math.max(size, size < 256 ? size * 8 : size);
  await page.setViewport({ width: big, height: big, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;display:grid;place-items:center;height:100vh}svg{width:${art * 100}%;height:${art * 100}%}</style>${svg}`);
  const shot = `data:image/png;base64,${await page.screenshot({ omitBackground: true, encoding: "base64" })}`;
  const png = await page.evaluate(
    async (src, big, size) => {
      let from = await createImageBitmap(await (await fetch(src)).blob());
      for (let s = big; s > size; ) {
        s = Math.max(size, s / 2);
        const c = new OffscreenCanvas(s, s);
        const ctx = c.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(from, 0, 0, s, s);
        from = c;
      }
      const c = document.createElement("canvas");
      c.width = c.height = size;
      c.getContext("2d").drawImage(from, 0, 0);
      return c.toDataURL("image/png").split(",")[1];
    },
    shot,
    big,
    size,
  );
  fs.writeFileSync(at(file), Buffer.from(png, "base64"));
}
for (const size of [16, 32, 48, 128]) await save(`icons/app${size}.png`, size);
for (const size of [16, 32, 64]) await save(`icons/tab-icon-${size}.png`, size);
fs.mkdirSync(at("design/logo"), { recursive: true });
fs.writeFileSync(at("design/logo/swiftselect.svg"), `${svg}\n`);
for (const size of [1024, 2048]) await save(`design/logo/swiftselect-${size}.png`, size, 0.92);
await browser.close();
