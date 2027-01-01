// The first look: the practice page, what the Gallery says by itself, feedback.
import assert from "node:assert/strict";
import { drag, sleep, until } from "../kit.mjs";

const keep = (b, more) => b.ctl.evaluate((more) => chrome.storage.local.set(more), more);
const kept = (b, key) => b.ctl.evaluate(async (key) => (await chrome.storage.local.get(key))[key], key);
const done = (p) => p.$$eval(".wl-step.is-done", (all) => all.map((s) => s.dataset.step).join());
const press = (p, sel) => p.evaluate((sel) => document.querySelector(sel).click(), sel);
const DAY = 24 * 60 * 60 * 1000;

/** As many small captures, each a day older than the one before. */
const fill = (b, count) =>
  b.ctl.evaluate(async (count, DAY) => {
    const { addCapture } = await import("/src/storage.js");
    const canvas = new OffscreenCanvas(40, 30);
    canvas.getContext("2d").fillRect(0, 0, 20, 20);
    const blob = await canvas.convertToBlob();
    for (let i = 0; i < count; i++) await addCapture({ blob, title: `Capture ${i}`, type: "region", createdAt: Date.now() - i * DAY });
  }, count, DAY);
/** Remember where a page would go, instead of going there. */
const stay = (p) => p.evaluate(() => (chrome.tabs.create = async ({ url }) => void (window.went = url)));

export const welcome = {
  "every step of the tour happens for real, and ticks itself": async (b) => {
    assert.ok((await kept(b, "since")) > 0, "the day it was installed is known");
    assert.equal(await kept(b, "tourSeen"), true, "and the page was opened");
    const p = await b.page("welcome.html");
    await p.setViewport({ width: 1300, height: 800 });
    await press(p, "[data-run=region]");
    await b.toolbar(p);
    await drag(p, [700, 120], [1000, 300]);
    const img = await b.look((await b.saved()).bytes);
    assert.deepEqual([img.width, img.height], [300, 180]);
    await until("the first tick", async () => (await done(p)) === "capture");
    await until("the next step", () => p.$eval('[data-step="text"]', (s) => s.classList.contains("is-open")));
    await sleep(700);
    await press(p, "[data-run=text]");
    await sleep(400);
    const story = await p.$eval(".wl-story", (s) => { const r = s.getBoundingClientRect(); return [r.x, r.y, r.right]; });
    await drag(p, [story[0] + 4, story[1] + 4], [story[2] - 4, story[1] + 210]);
    await b.status(p, /Copied \d+ words/);
    await until("the second", async () => (await done(p)) === "capture,text");
    await until("the third step", () => p.$eval('[data-step="full"]', (s) => s.classList.contains("is-open")));
    // The whole page, several areas and the Studio, each as it is done here.
    await until("no message", () => b.own(p, "qs-status", (root) => !root || root.host.style.display === "none").then((gone) => gone !== false), 12000);
    await press(p, "[data-run=full]");
    await until("the whole page", async () => (await done(p)) === "capture,text,full", 25000);
    await sleep(900);
    await press(p, "[data-run=several]");
    await sleep(500);
    await drag(p, [700, 120], [900, 220]);
    await sleep(300);
    await drag(p, [700, 260], [900, 330]);
    await sleep(300);
    await p.keyboard.press("Enter");
    await until("several", async () => (await done(p)) === "capture,text,full,several");
    await sleep(900);
    await press(p, "[data-run=annotate]");
    await until("the Studio", () => p.$("#swiftselect-annotate-root .qs-annotate-toolbar"));
    await sleep(900);
    await p.keyboard.press("Escape");
    await until("it marked up", async () => (await done(p)) === "capture,text,full,several,annotate");
    await press(p, "[data-run=clipboard]");
    await until("both on the clipboard", () => b.own(p, "qs-clips", (root) => root.querySelectorAll(".clip-row").length >= 2));
    await until("the clipboard", async () => (await done(p)) === "capture,text,full,several,annotate,clipboard");
    // Something from it, dropped on the postcard
    await p.evaluate(async () => {
      const data = new DataTransfer();
      data.items.add(new File([await (await fetch("icons/film.webp")).blob()], "a.webp", { type: "image/webp" }));
      document.querySelector("#wl-post").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    assert.ok(await until("it on the postcard", () => p.$eval("#wl-post-got", (g) => !!g.querySelector("img"))));
    const most = "capture,text,full,several,annotate,clipboard,drag";
    await until("the drop", async () => (await done(p)) === most);
    // Opened again in the same tab, it goes on where it was.
    await p.reload();
    await until("what was done", async () => (await done(p)) === most);
    await stay(p);
    await press(p, '.wl-step [data-open="gallery"]');
    assert.notEqual(await p.$eval("#wl-title", (t) => t.textContent), "That is all of it", "the video is left");
    // The film itself is tried in record.mjs.
    await until("the last tick but one", async () => (await done(p)) === `${most},gallery`);
    await p.evaluate(() => sessionStorage.setItem("tour", JSON.stringify([...JSON.parse(sessionStorage.getItem("tour")), "record"])));
    await p.reload();
    await until("the end of it", () => p.$eval("#wl-title", (t) => t.textContent === "That is all of it"));
    assert.equal(await p.$eval("#wl-settings", (s) => s.hidden), false);
  },

  "only a new install is greeted": async (b) => {
    const greeted = (p) => p.$eval("#wl-new", (n) => n.checkVisibility());
    assert.equal(await greeted(await b.page("welcome.html#installed")), true);
    assert.equal(await greeted(await b.page("welcome.html")), false, "Take the tour, in the Gallery");
  },

  "the film plays in the page, and asks nothing of YouTube before that": async (b) => {
    const p = await b.page("welcome.html");
    const asked = [];
    await p.setRequestInterception(true);
    p.on("request", (r) => {
      if (!/^https?:/.test(r.url())) return void r.continue();
      asked.push(r.url());
      r.respond({ status: 200, contentType: "text/html", body: "the player" });
    });
    await sleep(600);
    assert.deepEqual(asked, [], "nothing is loaded by itself");
    assert.ok(await p.$eval("#wl-film img", (i) => i.complete && i.naturalWidth > 900), "its picture is in the extension");
    await press(p, '.wl-film-parts [data-at="136"]');
    const src = new URL(await until("the player", () => p.$eval("#wl-film-screen", (s) => s.querySelector("iframe")?.src)));
    assert.equal(src.host + src.pathname, "www.youtube-nocookie.com/embed/rQh0-9mAVfc");
    assert.equal(src.searchParams.get("start"), "136");
    // Without this YouTube says "Error 153".
    const [rule] = await p.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
    assert.equal(rule.action.requestHeaders[0].value, `https://${b.id}/`);
    assert.deepEqual([rule.condition.initiatorDomains, rule.condition.requestDomains], [[b.id], ["www.youtube-nocookie.com"]]);
  },

  "a tour left open does not collect what is captured elsewhere": async (b) => {
    const clips = () => b.ctl.evaluate(async () => (await (await import("/src/clips/store.js")).listClips()).length);
    const before = await clips();
    const tour = await b.page("welcome.html");
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [100, 100], [300, 220]);
    await b.saved();
    await until("it in the Gallery", async () => (await b.captures()).length === 1);
    await sleep(500);
    assert.equal(await clips(), before);
    assert.equal(await done(tour), "");
  },

  "the Gallery asks for a review once, after real use": async (b) => {
    await keep(b, { tourSeen: true, since: Date.now(), said: {} });
    await fill(b, 4);
    let p = await b.page("gallery.html");
    await sleep(3200);
    assert.equal(await p.$(".note-card"), null, "four captures are not enough");
    await p.close();
    await fill(b, 12);
    p = await b.page("gallery.html");
    await stay(p);
    await p.waitForSelector(".note-card", { timeout: 8000 });
    await sleep(700);
    await p.click(".note-stars");
    await until("it to be gone", async () => !(await p.$(".note-card")));
    assert.match(await p.evaluate(() => went), /^https:\/\/chromewebstore\.google\.com\/.*\/reviews$/);
    await p.reload();
    await sleep(3200);
    assert.equal(await p.$(".note-card"), null, "never again");
  },

  "who had it before the tour hears of it once": async (b) => {
    await keep(b, { tourSeen: false, said: {} });
    await fill(b, 2);
    const p = await b.page("gallery.html");
    await stay(p);
    await p.waitForSelector(".note-card [data-note=tour]", { timeout: 8000 });
    await p.click(".note-close");
    await until("it to be gone", async () => !(await p.$(".note-card")));
    await p.reload();
    await sleep(3200);
    assert.equal(await p.$(".note-card"), null);
    await keep(b, { tourSeen: true });
  },

  "feedback is written here and sent by the person": async (b) => {
    const p = await b.page("gallery.html");
    await p.setViewport({ width: 1300, height: 800 });
    await stay(p);
    await sleep(500);
    await p.click("#open-feedback");
    await p.waitForSelector(".ss-feedback[open]");
    await p.keyboard.type("Pins & frames\nThey vanish on #2");
    await p.keyboard.press("Escape");
    await until("it to be closed", async () => !(await p.$(".ss-feedback")));
    await p.click("#cv-info-btn");
    await until("the card", () => p.$eval("#cv-info-pop", (c) => c.classList.contains("is-open")));
    assert.ok(await p.$eval(".ab-face", (i) => i.complete && i.naturalWidth === 176), "the photo is in the extension");
    await press(p, "[data-help=feedback]");
    await p.waitForSelector(".ss-feedback[open]");
    assert.equal(await p.$eval(".ss-feedback textarea", (t) => t.value), "Pins & frames\nThey vanish on #2", "what was written is still there");
    await sleep(500);
    await p.click(".ss-feedback [data-kind=idea]");
    await p.click(".ss-feedback [data-do=go]");
    const went = new URL(await until("where it goes", () => p.evaluate(() => window.went)));
    assert.equal(went.origin + went.pathname, "https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/issues/new");
    assert.equal(went.searchParams.get("title"), "Pins & frames");
    assert.match(went.searchParams.get("body"), /^Pins & frames\nThey vanish on #2\n\n---\nSwiftSelect \d+\.\d+\.\d+ · Chrom\w+ \d+/);
    assert.equal(went.searchParams.get("labels"), "enhancement");
    await until("it to be closed", async () => !(await p.$(".ss-feedback")));
    await p.click("#open-feedback");
    await p.waitForSelector(".ss-feedback[open]");
    assert.equal(await p.$eval(".ss-feedback textarea", (t) => t.value), "", "it was sent");
    // Nothing has to be written here: GitHub has a form of its own.
    assert.equal(await p.$eval(".ss-feedback [data-do=go]", (k) => k.textContent), "Open GitHub");
    await p.evaluate(() => (window.went = ""));
    await p.click(".ss-feedback [data-do=go]");
    const bare = new URL(await until("GitHub", () => p.evaluate(() => window.went)));
    assert.equal(bare.searchParams.get("title"), null);
    assert.match(bare.searchParams.get("body"), /SwiftSelect \d+\./);
    await until("it to be closed", async () => !(await p.$(".ss-feedback")));
    await p.click("#open-feedback");
    await p.waitForSelector(".ss-feedback[open]");
    // Without the facts, when the person does not want them there.
    await p.keyboard.type("Hello");
    await p.click(".ss-feedback .ss-switch");
    await p.click(".ss-feedback [data-do=go]");
    await until("the second one", () => p.evaluate(() => new URL(window.went).searchParams.get("title") === "Hello"));
    assert.equal(await p.evaluate(() => new URL(window.went).searchParams.get("body")), "Hello");
    // A review is written at the store, and asks for nothing here.
    await until("it to be closed", async () => !(await p.$(".ss-feedback")));
    await p.click("#open-feedback");
    await p.waitForSelector(".ss-feedback[open]");
    await p.click(".ss-feedback [data-do=review]");
    await until("the store", () => p.evaluate(() => /chromewebstore\.google\.com.*\/reviews$/.test(window.went)));
  },
};
