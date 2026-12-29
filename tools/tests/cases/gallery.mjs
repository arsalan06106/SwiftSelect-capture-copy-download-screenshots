// The Gallery's own work: collections, backup, comparing, long lists.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drag, sleep, until } from "../kit.mjs";

/** Captures of two sizes of page, each its own colour. */
const fill = (b, count, more = {}) =>
  b.ctl.evaluate(
    async (count, more) => {
      const st = await import("/src/storage.js");
      const { packText } = await import("/src/words.js");
      const canvas = new OffscreenCanvas(320, 200);
      const ctx = canvas.getContext("2d");
      const ids = [];
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = `hsl(${i * 37} 60% 50%)`;
        ctx.fillRect(0, 0, 320, 200);
        ctx.fillStyle = "#fff";
        ctx.fillRect(20 + i, 20, 30, 30);
        const words = [{ text: `number${i}`, x: 4, y: 4, width: 60, height: 12, block: 0 }];
        const r = await st.addCapture({
          blob: await canvas.convertToBlob({ type: i % 2 ? "image/png" : "image/jpeg" }),
          title: `Capture ${i}`, url: `https://${i % 3 ? "www.harbour" : "valley"}.example/${i}`, type: "region",
          createdAt: Date.now() - i * (more.apart || 60000), text: packText({ width: 320, height: 200, words }),
        });
        ids.push(r.id);
      }
      return ids;
    },
    count,
    more,
  );
const titles = (p) => p.$$eval(".card .card-title", (els) => els.map((e) => e.textContent));
const said = (p, match) => until(`the message ${match}`, () => p.evaluate((m) => new RegExp(m).test(document.querySelector("[data-toast-root], .ss-toasts, body").textContent), match));
const centre = (p, sel, i = 0) => p.evaluate((sel, i) => { const r = document.querySelectorAll(sel)[i].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel, i);

export const gallery = {
  "A wide capture is shown whole, one kept with a cut small picture as well": async (b) => {
    await b.ctl.evaluate(async () => {
      const store = await import("/src/storage.js");
      const draw = (w, h) => {
        const c = new OffscreenCanvas(w, h);
        const g = c.getContext("2d");
        g.fillStyle = "#c33";
        g.fillRect(0, 0, w, h);
        return c.convertToBlob({ type: "image/png" });
      };
      const blob = await draw(900, 200);
      await store.addCapture({ blob, width: 900, height: 200, type: "region", title: "Wide" });
      await store.addCapture({ blob, width: 900, height: 200, type: "region", title: "Wide of old", thumb: await draw(480, 200) });
    });
    const p = await b.browser.newPage();
    await p.goto(`chrome-extension://${b.id}/gallery.html`);
    await until("both whole", async () => {
      const all = await p.$$eval(".card-thumb.is-whole > img", (list) => list.map((i) => i.complete && i.naturalWidth / i.naturalHeight));
      return all.length === 2 && all.every((r) => Math.abs(r - 4.5) < 0.1);
    }, 6000);
    await p.close();
  },

  "a picture dropped on the Studio does not leave the drop sign on the Gallery": async (b) => {
    const p = await b.page("gallery.html");
    await sleep(600);
    const veil = () => p.evaluate(() => document.body.classList.contains("is-importing"));
    const drags = (type) => p.evaluate((type) => {
      const data = new DataTransfer();
      data.items.add(new File(["x"], "a.png", { type: "image/png" }));
      document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
    }, type);
    await drags("dragenter");
    await drags("dragover");
    assert.equal(await veil(), true);
    // Something above takes the drop, and nothing more is heard of the drag.
    await until("it to be gone by itself", async () => !(await veil()), 3000);
  },

  "Settings: the list, the search and the smart features": async (b) => {
    const p = await b.page("gallery.html#settings");
    await until("the list", () => p.evaluate(() => document.querySelectorAll("#set-places button").length === 12));
    await p.type("#set-search", "pointer");
    await until("one group", () => p.evaluate(() => [...document.querySelectorAll(".settings-shell > .group")].filter((g) => g.checkVisibility()).map((g) => g.id).join() === "set-capture"));
    await p.click('[data-set="capturePointer"]');
    await until("it to be kept", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("capturePointer")).capturePointer === true));
    await p.evaluate(() => { const s = document.querySelector("#set-search"); s.value = ""; s.dispatchEvent(new Event("input")); });
    // A new key for "faster"; whoever had it has none.
    await b.set({ videoSpeed: true });
    await p.evaluate(() => document.querySelector('[data-chord="faster"]').click());
    await p.keyboard.press("s");
    await until("the new key", () => b.ctl.evaluate(async () => { const { speedKeys: k } = await chrome.storage.local.get("speedKeys"); return k?.faster === "s" && k.slower === ""; }));
  },

  "captures are dragged onto a collection, and it can go again": async (b) => {
    await fill(b, 4);
    const p = await b.page("gallery.html");
    await until("the cards", async () => (await titles(p)).length === 4);
    await p.click("#new-collection");
    await p.waitForSelector(".modal-root.is-open input");
    await p.keyboard.type("Client work");
    await p.keyboard.press("Enter");
    await until("its view", () => p.$eval("#section-title", (e) => e.textContent === "Client work"));
    assert.match(await p.$eval("#empty-title", (e) => e.textContent), /empty/);
    await p.click('[data-filter="all"]');
    await until("the cards again", async () => (await titles(p)).length === 4);
    await drag(p, await centre(p, ".card-thumb", 1), await centre(p, '[data-drop^="collection:"]'), { steps: 12 });
    await until("one in it", () => p.$eval('[data-filter^="collection:"] .nav-count', (e) => e.textContent === "1"));
    await sleep(300);
    await p.click('[data-filter^="collection:"]');
    await until("its card", async () => (await titles(p)).join() === "Capture 1");
    await p.click('[data-head="delete-collection"]');
    await p.waitForSelector(".modal-root.is-open [data-role=confirm]");
    await p.click(".modal-root.is-open [data-role=confirm]");
    await until("all of them", async () => (await titles(p)).length === 4);
    assert.equal(await p.$('[data-filter^="collection:"]'), null);
    assert.deepEqual((await b.captures()).flatMap((r) => r.collections || []), []);
  },

  "a selection is added to a collection from its bar": async (b) => {
    await fill(b, 3);
    await b.ctl.evaluate(async () => (await import("/src/storage.js")).addCollection("Ideas"));
    const p = await b.page("gallery.html");
    await until("the cards", async () => (await titles(p)).length === 3);
    await p.evaluate(() => [...document.querySelectorAll(".card-select")].slice(0, 2).forEach((x) => x.click()));
    await sleep(500);
    await p.click("[data-bulk=collect]");
    await p.waitForSelector(".collect-pop.is-open [role=menuitemcheckbox]");
    await p.keyboard.press("Enter");
    await until("two in it", () => p.$eval('[data-filter^="collection:"] .nav-count', (e) => e.textContent === "2"));
    await p.click("[data-bulk=collect]");
    await until("a tick", () => p.$eval(".collect-pop [role=menuitemcheckbox]", (e) => e.getAttribute("aria-checked") === "true"));
  },

  "sites collect themselves": async (b) => {
    await fill(b, 6);
    const p = await b.page("gallery.html");
    await until("two sites", async () => (await p.$$eval('[data-filter^="site:"] span', (els) => els.map((e) => e.textContent))).join() === "harbour.example,valley.example");
    await p.click('[data-filter="site:valley.example"]');
    await until("its captures", async () => (await titles(p)).join() === "Capture 0,Capture 3");
    assert.match(p.url(), /#site:valley\.example$/);
  },

  "a picture is called what it is, also when an older version called it a jpg": async (b) => {
    const seen = await b.ctl.evaluate(async () => {
      const { addCapture, updateCapture, listCaptures, listRecentCaptures, getCapture } = await import("/src/storage.js");
      const dot = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));
      const { id, format } = await addCapture({ blob: new Blob([dot], { type: "image/gif" }), width: 1, height: 1 });
      await updateCapture(id, { format: "jpg" });
      return [format, (await listCaptures())[0].format, (await listRecentCaptures()).records[0].format, (await getCapture(id)).format];
    });
    assert.deepEqual(seen, ["gif", "gif", "gif", "gif"]);
  },

  "a backup brings everything back, once": async (b) => {
    const ids = await fill(b, 5);
    const state = () =>
      b.ctl.evaluate(async () => {
        const st = await import("/src/storage.js");
        const names = new Map((await st.listCollections()).map((c) => [c.id, c.name]));
        return Promise.all((await st.listCaptures()).map(async (r) => ({
          title: r.title, url: r.url, type: r.type, format: r.format, width: r.width, height: r.height, createdAt: r.createdAt,
          favorite: r.favorite, trashed: !!r.deletedAt, collections: (r.collections || []).map((c) => names.get(c)),
          mime: r.blob.type, bytes: [...new Uint8Array(await crypto.subtle.digest("SHA-1", await r.blob.arrayBuffer()))].join(),
          thumb: r.thumb.size, text: await st.getTextData(r.id), found: (await st.searchTexts([r.title.replace("Capture ", "number")])).has(r.id),
        })));
      });
    await b.ctl.evaluate(async (ids) => {
      const st = await import("/src/storage.js");
      await st.setFavorite([ids[0]], true);
      await st.setCollected([ids[1], ids[2]], await st.addCollection("Ideas: 100% / new"));
      await st.trashCaptures([ids[3]]);
      await st.updateCapture(ids[4], { title: 'Capture 4 "a/b"\u0000 ünï' });
    }, ids);
    const before = await state();
    const p = await b.page("gallery.html#settings");
    await p.waitForSelector("#backup-save");
    await sleep(400);
    // Headless Chrome gives saved files names of its own: note the asked one.
    await p.evaluate(() => {
      const download = chrome.downloads.download.bind(chrome.downloads);
      chrome.downloads.download = (options) => ((window.__name = options.filename), download(options));
      document.querySelector("#backup-save").click();
    });
    const { bytes } = await b.saved(/\.zip$/);
    const name = await p.evaluate(() => window.__name);
    assert.match(name, /^SwiftSelect backup \d{4}-\d\d-\d\d \d\d-\d\d\.zip$/);
    await until("the note", () => p.$eval("#backup-note", (e) => /Last saved .*5 captures/.test(e.textContent)));

    // As after removing the extension and installing it again, with a
    // Gallery that throws old captures away.
    await b.fresh();
    assert.deepEqual(await state(), []);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-"));
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    await (await p.$("#backup-file")).uploadFile(file);
    await until("the captures", async () => (await b.captures()).length === 5);
    assert.deepEqual(await state(), before.map((r) => ({ ...r, found: r.found })));
    await until("the key again", () => p.$eval("#backup-restore", (e) => !e.disabled));
    await (await p.$("#backup-file")).uploadFile(file);
    await sleep(800);
    assert.equal((await b.captures()).length, 5, "a second time adds nothing");
    const old = await b.ctl.evaluate(async () => (await import("/src/storage.js")).applyRetention({ retentionDays: 7, trashDays: 7 }, Date.now() + 6 * 864e5));
    assert.deepEqual(old, { trashed: 0, purged: 0 }, "what came back is not thrown away at once");

    fs.writeFileSync(path.join(dir, "other.zip"), "not a backup");
    await (await p.$("#backup-file")).uploadFile(path.join(dir, "other.zip"));
    await said(p, "not a SwiftSelect backup");
    fs.rmSync(dir, { recursive: true, force: true });
  },

  "two captures are compared and the changes marked": async (b) => {
    await b.ctl.evaluate(async () => {
      const { addCapture } = await import("/src/storage.js");
      for (const [i, height] of [600, 700].entries()) {
        const canvas = new OffscreenCanvas(800, height);
        const ctx = canvas.getContext("2d");
        for (let y = 0; y < height; y += 10) {
          ctx.fillStyle = `hsl(${(y < 300 ? y : y - i * 100) * 3} 50% 60%)`;
          ctx.fillRect(0, y, 800, 10);
        }
        if (i) {
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 300, 800, 100); // a new part
          ctx.fillRect(80, 80, 40, 40); // and a changed one
        }
        await addCapture({ blob: await canvas.convertToBlob(), title: i ? "After" : "Before", type: "region", createdAt: Date.now() - (2 - i) * 60000 });
      }
    });
    const p = await b.page("gallery.html");
    await until("the cards", async () => (await titles(p)).length === 2);
    await p.evaluate(() => document.querySelectorAll(".card-select").forEach((x) => x.click()));
    await sleep(500);
    await p.click("[data-bulk=compare]");
    await until("the changes", () => p.$eval(".compare:not(.cv-compare) .compare-says", (e) => /^2 changes/.test(e.textContent)));
    const marks = await p.$$eval(".compare:not(.cv-compare) .compare-side", (sides) => sides.map((s) => [...s.querySelectorAll("i")].map((i) => [i.style.left, i.style.top, i.style.width, i.style.height].map((v) => Math.round(parseFloat(v))).join())));
    assert.deepEqual(marks, [["10,13,5,7"], ["10,11,5,6", "0,43,100,14"]]);
    const at = () => p.$eval(".compare:not(.cv-compare) .compare-knob", (e) => Number(e.getAttribute("aria-valuenow")));
    assert.equal(await at(), 50);
    await p.keyboard.press("ArrowRight");
    assert.equal(await at(), 52);
    const box = await p.$eval(".compare:not(.cv-compare) .compare-picture", (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    await drag(p, [box[0] + box[2] * 0.52, box[1] + 200], [box[0] + box[2] * 0.25, box[1] + 220]);
    assert.equal(await at(), 25);
    await p.click(".compare [data-do=copy]");
    await said(p, "Copied both as one picture");
    const reader = await b.open("northbound.example/journal.html"); // a page that may read the clipboard
    const copy = await b.look(await b.clipboard(reader), [[90, 90], [800 + 24 + 90, 90], [812, 300]]);
    assert.deepEqual([copy.width, copy.height], [1624, 700]);
    assert.deepEqual(copy.at.slice(1), [[0, 0, 0], [255, 255, 255]]);
    await reader.close();
    await p.bringToFront();
    await p.keyboard.press("Escape");
    await until("it to close", () => p.evaluate(() => !document.querySelector(".compare").classList.contains("is-open")));
    assert.equal(await p.$eval("#bulk-count", (e) => e.textContent), "2", "the selection is still there");
  },

  "a long Gallery keeps only what is near the screen, and its place": async (b) => {
    await fill(b, 90, { apart: 3 * 3600e3 });
    const p = await b.page("gallery.html");
    await until("the cards", async () => (await titles(p)).length > 5);
    assert.ok((await titles(p)).length < 60, "not all are built");
    const seen = new Set();
    const measures = [];
    for (let i = 0; i < 80; i++) {
      const at = await p.evaluate(async () => {
        const c = document.querySelector("#canvas");
        const view = c.getBoundingClientRect();
        // Whatever part of the grid is on screen has a card or a heading.
        const grid = document.querySelector("#grid").getBoundingClientRect();
        const kids = [...document.querySelectorAll("#grid > .card, #grid > .group-head")].map((e) => e.getBoundingClientRect());
        const covered = Math.min(...kids.map((r) => r.top)) <= Math.max(grid.top, view.top) + 30 && Math.max(...kids.map((r) => r.bottom)) >= Math.min(grid.bottom, view.bottom) - 1;
        const out = { covered, height: c.scrollHeight, titles: [...document.querySelectorAll(".card-title")].map((e) => e.textContent), end: c.scrollTop + c.clientHeight >= c.scrollHeight - 1 };
        c.scrollTop += 300;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return out;
      });
      assert.ok(at.covered, `a hole at step ${i}`);
      at.titles.forEach((t) => seen.add(t));
      measures.push(at.height);
      if (at.end) break;
    }
    assert.equal(seen.size, 90, "scrolling shows every one");
    assert.ok(Math.max(...measures) - Math.min(...measures) < 3, "the scrollbar does not jump");

    // A star given halfway down leaves the page where it is.
    await p.evaluate(() => (document.querySelector("#canvas").scrollTop = 1500));
    await sleep(200);
    await p.evaluate(() => [...document.querySelectorAll(".card")].at(-1).querySelector(".card-fav").click());
    await until("a favourite", async () => (await b.captures()).some((r) => r.favorite));
    await sleep(400);
    assert.equal(await p.$eval("#canvas", (e) => Math.round(e.scrollTop)), 1500);

    // A box drawn while it scrolls takes in cards that are no longer built.
    await p.evaluate(() => (document.querySelector("#canvas").scrollTop = 0));
    await sleep(200);
    const [x, y] = await p.$eval(".canvas-head", (e) => { const r = e.getBoundingClientRect(); return [r.right - 6, r.top + 14]; });
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x - 700, y + 100, { steps: 4 });
    await p.mouse.move(x - 800, 695, { steps: 4 });
    await until("the end", () => p.$eval("#canvas", (e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2), 20000);
    await sleep(200);
    await p.mouse.up();
    assert.equal(await p.$eval("#bulk-count", (e) => e.textContent), "90");
  },

  "in a small window the preview's name and facts stay clear of its keys": async (b) => {
    await fill(b, 1);
    const p = await b.page("gallery.html");
    await until("the card", async () => (await titles(p)).length === 1);
    await p.click(".card [data-action=preview]");
    await p.waitForSelector("#lightbox.is-open");
    for (const width of [1500, 1141, 1140, 1000, 800, 640, 420]) {
      await p.setViewport({ width, height: 700 });
      await sleep(700);
      const { hits, out } = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        const seen = (e) => box(e).width > 0;
        const keys = [...document.querySelectorAll("#lightbox .lightbox-bar > button")].filter(seen);
        const said = [...document.querySelectorAll("#lb-title, #lb-facts > *, #lb-facts")].filter(seen);
        const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const all = [...keys, ...said];
        return {
          hits: said.flatMap((s) => keys.filter((k) => over(box(s), box(k))).map((k) => `${s.id || s.textContent} on ${k.id}`)),
          out: all.filter((e) => box(e).left < 0 || box(e).right > innerWidth).map((e) => e.id || e.textContent),
        };
      });
      assert.deepEqual({ hits, out }, { hits: [], out: [] }, `${width} wide`);
    }
  },
};
