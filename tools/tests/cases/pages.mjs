// The extension's own pages: Gallery, settings and converter.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { until, sleep } from "../kit.mjs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const pages = {
  "the Gallery lists, finds, favours and deletes": async (b) => {
    await b.seed([
      { b: PNG, title: "Blue harbour", url: "https://a.example/one", type: "region", ago: 5 },
      { b: PNG, title: "Green valley", url: "https://b.example/two", type: "fullpage", ago: 2 },
    ]);
    const p = await b.page("gallery.html");
    const titles = () => p.$$eval(".card .card-title", (els) => els.map((e) => e.textContent));
    await until("two cards", async () => (await titles()).length === 2);
    assert.deepEqual(await titles(), ["Green valley", "Blue harbour"]);
    await p.type("#search", "harbour");
    await until("one card", async () => (await titles()).join() === "Blue harbour");
    await p.click("#search-clear");
    await until("both again", async () => (await titles()).length === 2);
    await p.hover(".card");
    await p.click(".card .card-fav");
    await until("a favourite", async () => (await b.captures()).some((r) => r.favorite && r.title === "Green valley"));
    await p.evaluate(() => document.querySelector(".card [data-action=trash]").click());
    await until("one left", async () => (await titles()).join() === "Blue harbour");
    assert.equal((await b.captures()).filter((r) => r.deletedAt).length, 1);
  },

  "a capture opens in the preview": async (b) => {
    await b.seed([{ b: PNG, title: "Blue harbour", url: "https://a.example/one", type: "region", ago: 5 }]);
    const p = await b.page("gallery.html");
    await until("the card", () => p.$(".card-thumb"));
    await p.click(".card-thumb");
    await until("the preview", () => p.$eval("#lb-title", (e) => e.textContent === "Blue harbour"));
  },

  "a changed setting is stored at once": async (b) => {
    const p = await b.page("gallery.html#settings");
    await until("the switch", () => p.$("#save-gallery"));
    await sleep(300);
    await p.click("#save-gallery");
    await until("the stored value", async () => (await b.ctl.evaluate(() => chrome.storage.local.get("saveToGallery"))).saveToGallery === false);
  },

  "the converter turns a PNG into WebP": async (b) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-"));
    const file = path.join(dir, "dot.png");
    fs.writeFileSync(file, Buffer.from(PNG, "base64"));
    const p = await b.page("gallery.html#convert");
    await p.waitForSelector("#cv-file");
    await sleep(300);
    await p.evaluate(() => [...document.querySelectorAll("#convert-view button")].find((x) => x.textContent.trim() === "WebP").click());
    await (await p.$("#cv-file")).uploadFile(file);
    await until("the image in the list", () => p.$("#cv-list li"));
    await until("the converted image", () => p.$eval("#cv-list", (e) => /webp/i.test(e.textContent)));
    // The bar slides into its place first: a press on its way there misses.
    let was = "";
    await until("the bar to lie still", async () => {
      const now = await p.$eval("#cv-download-all", (e) => JSON.stringify(e.getBoundingClientRect()));
      await sleep(120);
      return now === was || ((was = now), false);
    });
    // Before and after, over each other
    await p.click('[data-act="preview"]');
    await until("the viewer", () => p.$eval("#cv-compare", (e) => e.classList.contains("is-open") && !e.hidden));
    assert.equal(await p.$eval("#cv-split-facts-l", (e) => e.textContent.slice(0, 3)), "PNG");
    assert.match(await p.$eval("#cv-split-facts-r", (e) => e.textContent), /^WEBP/);
    await p.keyboard.press("ArrowRight");
    assert.equal(await p.$eval("#cv-split-knob", (e) => e.getAttribute("aria-valuenow")), "52");
    await p.click("[data-mode=converted]");
    assert.equal(await p.$eval("#cv-split-orig", (e) => e.getClientRects().length), 0, "only the converted one");
    await p.keyboard.press("Escape");
    await until("it closed", () => p.$eval("#cv-compare", (e) => e.hidden));
    await p.click("#cv-download-all");
    const { name, bytes } = await b.saved(/\.webp$/);
    fs.rmSync(dir, { recursive: true });
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP", name);
  },
};
