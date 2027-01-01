// The Media tab of the side panel: the images of a page found, sorted out,
// looked at and saved.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sleep, until } from "../kit.mjs";

/** The panel in a window of its own beside the page, so that both are seen; it follows the page. */
async function panel(b, url = "lab.example/media.html") {
  const p = await b.open(url);
  const comes = new Promise((done) => b.browser.once("targetcreated", async (t) => done(await t.page())));
  await b.ctl.evaluate(() => chrome.windows.create({ url: "sidepanel.html", type: "popup", width: 400, height: 860 }));
  const w = await comes;
  await w.evaluateOnNewDocument(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async (o) => (o?.active ? (await q({})).filter((t) => t.url?.includes("lab.example")) : q(o)); });
  await w.setViewport({ width: 380, height: 820 });
  await until("the panel's own page", () => w.evaluate(() => location.protocol === "chrome-extension:" && document.readyState === "complete").catch(() => false));
  await w.evaluate(() => localStorage.removeItem("sideMedia"));
  await w.reload();
  await w.click('[data-view="media"]');
  return { p, w };
}
const names = (w) => w.evaluate(() => [...document.querySelectorAll("#md-image .im")].map((e) => e.dataset.url.split("/").pop()).sort());
const press = (w, sel) => w.evaluate((sel) => document.querySelector(sel).click(), sel);
/** The names that are asked for; this Chrome calls its files something else. */
const watch = (w) => w.evaluate(() => { window.saved = []; const s = chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage = (m, ...more) => (m?.type === "smart-save" && window.saved.push(m.name), s(m, ...more)); });
const files = (b) => fs.readdirSync(b.downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/\.crdownload$/.test(f.name)).map((f) => path.join(f.parentPath, f.name));
const kindOf = (file) => { const h = fs.readFileSync(file).subarray(0, 4).toString("hex"); return h.startsWith("ffd8") ? "jpg" : h === "89504e47" ? "png" : h === "504b0304" ? "zip" : h; };

export const media = {
  "The pictures of a page without its dress, each once and in its largest size": async (b) => {
    const { p, w } = await panel(b);
    await until("the pictures", async () => (await names(w)).length === 4);
    assert.deepEqual(await names(w), ["ceramics.jpg", "fjord.jpg?w=1600", "pavilion.jpg?hero=1", "pavilion.jpg?lazy=1"]);
    await press(w, '[data-seg="show"] [data-value="graphic"]');
    await until("the drawing and the icons", async () => (await names(w)).some((n) => n.startsWith("app128")));
    assert.ok(!(await names(w)).some((n) => /pixel/.test(n)), "not what counts who comes by");
    await press(w, '[data-seg="show"] [data-value="best"]');
    await p.bringToFront();
    await press(w, '#md-image [data-do="more"]');
    await until("those further down and on the next page", async () => { const n = await names(w); return n.includes("ceramics.jpg?later=1") && n.includes("pavilion.jpg?page=2"); }, 15000);
    await until("the page where it was", async () => (await p.evaluate(() => scrollY)) === 0);
  },

  "The wall keeps still while more is found and larger versions come: no card is taken out, built again or changes sides": async (b) => {
    const { w } = await panel(b);
    await until("the first ones", async () => (await names(w)).length > 0);
    await w.evaluate(() => {
      const list = document.querySelector("#md-image .gif-list");
      window.seen = { gone: 0, twice: 0, moved: 0 };
      const all = new WeakSet(list.querySelectorAll(".im"));
      const side = new Map([...list.querySelectorAll(".im")].map((c) => [c, c.parentElement]));
      new MutationObserver((changes) => {
        for (const c of changes) {
          for (const el of c.removedNodes) if (el.nodeType === 1 && (el.matches(".im") || el.querySelector(".im"))) window.seen.gone++;
          for (const el of c.addedNodes) if (el.matches?.(".im")) {
            if (all.has(el)) window.seen.twice++;
            if (side.has(el) && side.get(el) !== el.parentElement) window.seen.moved++;
            all.add(el), side.set(el, el.parentElement);
          }
        }
      }).observe(list, { childList: true, subtree: true });
    });
    await until("all of them", async () => (await names(w)).length === 4);
    await new Promise((done) => setTimeout(done, 3500));
    assert.deepEqual(await w.evaluate(() => window.seen), { gone: 0, twice: 0, moved: 0 });
  },

  "Images are saved into their folder, as another kind if that is wanted, and as a ZIP": async (b) => {
    await b.set({ imageType: "png", imageNames: "own", imageWord: "Trip", imageFolder: "Shots/North", imageBySite: false });
    const { w } = await panel(b);
    await watch(w);
    await until("the pictures", async () => (await names(w)).length === 4);
    await press(w, '#md-image [data-do="every"]');
    assert.equal(await w.evaluate(() => document.querySelector('#md-image [data-do="save"]').textContent), "Save 4");
    await press(w, '#md-image [data-do="save"]');
    await until("four files", () => files(b).length === 4, 15000);
    assert.deepEqual([...new Set(files(b).map(kindOf))], ["png"]);
    assert.deepEqual((await w.evaluate(() => window.saved)).sort(), ["001", "002", "003", "004"].map((n) => `Shots/North/Trip ${n}.png`));
    await until("the keys again", () => w.evaluate(() => !document.querySelector('#md-image [data-do="zip"]').disabled));
    await press(w, '#md-image [data-do="zip"]');
    await until("the ZIP", () => files(b).some((f) => kindOf(f) === "zip"), 15000);
    assert.match((await w.evaluate(() => window.saved)).at(-1), /^Shots\/North\/Images from lab\.example [\d-]+\.zip$/);
  },

  "One closely: its facts, colours and code; into the Gallery and onto the clipboard": async (b) => {
    const { w } = await panel(b);
    await until("the pictures", async () => (await names(w)).length === 4);
    await press(w, '#md-image .im[data-url*="fjord"] [data-do="look"]');
    await until("its facts", () => w.evaluate(() => /^\d{4}×\d+ · JPG · \d+/.test(document.querySelector(".im-facts").textContent)));
    await until("its colours", () => w.evaluate(() => document.querySelectorAll(".im-colour").length > 2));
    await press(w, '.im-look [data-do="keep"]');
    await until("it in the Gallery", () => b.ctl.evaluate(async () => (await (await import("/src/storage.js")).listCaptures()).some((r) => r.type === "imported" && r.width > 1000 && /media\.html/.test(r.url))));
    // The clipboard, read back by the page that wrote it.
    await w.bringToFront();
    await w.evaluate(() => { window.put = []; const write = navigator.clipboard.write.bind(navigator.clipboard); navigator.clipboard.write = async (items) => { window.put.push(...items[0].types); return write(items); }; });
    await press(w, '.im-look [data-do="copy"]');
    await until("it on the clipboard", () => w.evaluate(() => window.put.includes("image/png")));
    const before = (await b.browser.pages()).length;
    await press(w, '.im-look [data-do="annotate"]');
    await until("the Studio with it", async () => { const all = await b.browser.pages(); return all.length > before && all.some((x) => /annotate|gallery/.test(x.url())); }, 10000);
    await w.bringToFront();
    await w.evaluate(() => document.querySelector(".im-look").focus());
    await w.keyboard.press("ArrowRight");
    await until("the next one", () => w.evaluate(() => !/^fjord/.test(document.querySelector(".im-look h3").textContent)));
    await w.keyboard.press("Escape");
    assert.equal(await w.evaluate(() => document.querySelector(".im-look").hidden), true);
  },

  "A picture that its host gives only to its own pages is there, and is saved": async (b) => {
    const { p, w } = await panel(b);
    await p.evaluate(() => document.querySelector("main").insertAdjacentHTML("afterbegin", '<img src="/img/fjord.jpg?guarded=1" alt="Kept close" width="500">'));
    await until("it, read", () => w.evaluate(() => { const i = document.querySelector('#md-image .im[data-url*="guarded"] img'); return i?.complete && i.naturalWidth > 0; }), 10000);
    await press(w, '#md-image .im[data-url*="guarded"] [data-do="one"]');
    await until("the file", () => files(b).some((f) => kindOf(f) === "jpg"));
  },

  "Behind a small or cut picture the whole one is found: in the page's data, beside it, and in memory": async (b) => {
    const { w } = await panel(b, "lab.example/deep.html");
    const has = () => w.evaluate(() => [...document.querySelectorAll("#md-image .im")].map((e) => `${e.dataset.url.startsWith("blob:") ? "memory" : e.dataset.url.split("/").slice(-2).join("/").split("?")[0]} ${e.querySelector(".gif-size").dataset.says}`));
    await until("the whole ones", async () => (await has()).some((x) => x.includes("kept-as-sent")) && (await has()).some((x) => x.includes("whole/5500")) && (await has()).length === 14 && !(await has()).some((x) => x.includes("p7.jpg")), 15000).catch(async (err) => { throw new Error(`${err.message}: ${(await has()).join(" | ")}`); });
    assert.equal((await has()).filter((x) => x === "whole/kept-as-sent.jpg 840×627 · JPG").length, 11, "each of a long list, not only the first");
    assert.deepEqual([...new Set(await has())].sort(), ["memory 1200×800", "memory 1500×1000", "whole/550012345_1945406129963075_7972917374333365418_n.jpg 800×598 · JPG", "whole/kept-as-sent.jpg 840×627 · JPG"]);
    await press(w, '#md-image .im[data-url*="5500"] [data-do="one"]');
    await until("the whole one saved", () => files(b).some((f) => fs.statSync(f).size === fs.statSync(new URL("../site/deep/whole/550012345_1945406129963075_7972917374333365418_n.jpg", import.meta.url)).size));
  },

  "Asked for by name, the panel opens on the images or on the GIFs": async (b) => {
    const { w } = await panel(b);
    for (const [view, name] of [["media:gif", "GIFs"], ["media:image", "Images"], ["media:gif", "GIFs"]]) {
      await b.ctl.evaluate((view) => chrome.storage.session.set({ sideView: view }), view);
      await until(name, () => w.evaluate((name) => document.querySelector('#view-media > section:not([hidden]) .sg-kinds > [aria-checked="true"] > b').textContent === name, name));
      await sleep(150);
    }
  },
};
