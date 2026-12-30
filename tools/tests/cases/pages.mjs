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

  "the converter takes the sound out of a video: MP3, M4A and WAV": async (b) => {
    const p = await b.page("gallery.html#convert");
    await p.waitForSelector("#cv-file");
    await sleep(300);
    const is = (id) => p.$eval(id, (e) => !e.hidden);
    assert.ok((await is("#cv-sound-group")) && (await is("#cv-image-group")), "all settings while there is nothing yet");
    await (await p.$("#cv-file")).uploadFile(path.join(import.meta.dirname, "../site/video/fox_360p.mp4"));
    const row = () => p.$eval("#cv-list li", (e) => ({ state: e.dataset.state, says: e.innerText.replace(/\s+/g, " "), stale: e.dataset.stale }));
    await until("the MP3", async () => (await row().catch(() => ({}))).state === "done", 20000);
    assert.match((await row()).says, /\.mp3.*0:\d\d.*640 × 360/i);
    assert.ok(!(await is("#cv-image-group")) && !(await is("#cv-save-gallery")), "only what there is something for");
    if (process.env.SHOTS) await sleep(700), await p.screenshot({ path: `${process.env.SHOTS}/sound.png` });
    const get = async (as) => {
      await sleep(500);
      await p.click('#cv-list [data-act="download"]');
      return (await b.saved(as)).bytes;
    };
    // Chrome reads each of them, and it is as long as the video and not silent.
    const heard = (bytes) => p.evaluate(async (b64) => {
      const sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
      return { long: sound.duration, loud: Math.max(...sound.getChannelData(0).filter((_, i) => i % 50 === 0)) };
    }, bytes.toString("base64"));
    for (const kind of ["mp3", "m4a", "wav"]) {
      if (kind !== "mp3") {
        await p.click(`[data-key="soundFormat"] [data-value="${kind}"]`);
        await until("it to be of other settings", async () => (await row()).stale === "true");
        await p.click('#cv-list [data-act="reconvert"]');
        await until(`the ${kind}`, async () => { const r = await row(); return r.state === "done" && r.stale === "false"; }, 20000);
      }
      const { long, loud } = await heard(await get(/./)); // driven like this, Chrome chooses the name itself
      assert.ok((await row()).says.includes(`.${kind} `), "its own name");
      assert.ok(Math.abs(long - 8) < 0.5, `${kind}: ${long} s`);
      assert.ok(loud > 0.01, `${kind} is not silent: ${loud}`);
    }
    // It is heard in its row.
    await p.click(".cv-thumb");
    await until("it plays", () => p.$eval(".cv-thumb", (e) => e.classList.contains("is-playing")));
    await p.click(".cv-thumb");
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
