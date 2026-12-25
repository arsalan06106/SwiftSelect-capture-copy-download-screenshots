// Things dragged out of SwiftSelect with the mouse, onto pages that are hard to please.
import assert from "node:assert/strict";
import { sleep, until } from "../kit.mjs";
import { ROOT } from "./studio.mjs";

const PAGE = "northbound.example/journal.html";

/** Like Gemini: its drop area opens only for a file, it says no to every other drag, and it takes what is dropped only by its entry. */
const hardToPlease = () => {
  window.got = [];
  const box = document.body.appendChild(Object.assign(document.createElement("div"), { id: "write", contentEditable: "true", textContent: "Dear all, " }));
  box.style.cssText = "position:fixed;left:40px;top:520px;width:300px;height:60px;background:#fff;z-index:5";
  const named = (e) => e.dataTransfer.types.includes("Files");
  for (const type of ["dragenter", "dragover"]) {
    document.addEventListener(type, (e) => {
      e.preventDefault();
      if (!named(e)) return void (e.dataTransfer.dropEffect = "none");
      if (document.querySelector("#area")) return;
      const area = document.body.appendChild(Object.assign(document.createElement("div"), { id: "area" }));
      area.style.cssText = "position:fixed;inset:0;z-index:9;background:rgb(0 0 0 / 0.4)";
      area.addEventListener("dragleave", () => area.remove());
      area.addEventListener("drop", (e) => {
        e.preventDefault();
        for (const entry of [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry())) {
          if (entry?.isFile) entry.file((f) => window.got.push(`${f.name} ${f.type} ${f.size > 0}`));
        }
        area.remove();
      });
    });
  }
};

async function carry(p, from, to) {
  await p.mouse.move(...from);
  await sleep(500); // its file is fetched meanwhile
  await p.mouse.down();
  await p.mouse.move(from[0] - 16, from[1] + 6, { steps: 4 });
  if (typeof to === "function") to = await to();
  await p.mouse.move(...to, { steps: 10 });
  await p.mouse.move(to[0] + 2, to[1], { steps: 2 });
  await sleep(200);
  await p.mouse.up();
  await sleep(250);
}

const entries = (b) => b.ctl.evaluate(async () => (await (await import("/src/clips/store.js")).listClips()).map((c) => c.kind));
const row = (b, p, kind) =>
  until(`the ${kind}`, () => b.own(p, "qs-clips", (root, kind) => { const r = root.querySelector(`.clip-row.is-${kind}`)?.getBoundingClientRect(); return r?.width && [r.x + 40, r.y + r.height / 2]; }, kind));

async function shelfWith(b) {
  await b.fresh();
  await b.ctl.evaluate(async () => {
    const s = await import("/src/clips/store.js");
    for (const c of await s.listClips()) await s.removeClip(c.id);
    const canvas = new OffscreenCanvas(400, 700);
    const g = canvas.getContext("2d");
    g.fillStyle = "#3a6";
    g.fillRect(0, 0, 400, 700);
    await s.addPicture(await canvas.convertToBlob(), { name: "Harbour" });
    await s.addText(`slow train north ${"and on ".repeat(200)}end`);
    await chrome.storage.local.set({ clipAsked: true, clipReadAsked: true, clipPlace: { side: "", x: 0.97, y: 0.15, pinned: true } });
  });
  await b.set({ clipShelf: true });
  const p = await b.open(PAGE);
  await p.evaluate(hardToPlease);
  await row(b, p, "picture");
  await sleep(900);
  return p;
}

async function capture(b, p) {
  await b.set({ uiMultiCapture: false, outputDestination: "gallery" });
  await b.run("journal", "visible");
}

export const drags = {
  "from the toolbar's panel and from its message a capture is dropped as a file": async (b) => {
    const p = await b.open(PAGE);
    await p.evaluate(hardToPlease);
    await capture(b, p);
    const tile = await until("the message's picture", () => b.own(p, "qs-status", (root) => { const r = root.querySelector(".ss-toast-tile.has-picture")?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; }));
    await sleep(700);
    await carry(p, tile, [300, 400]);
    assert.match((await p.evaluate(() => window.got.splice(0))).join(), /^Seven valleys.+\.\w+ image\/\w+ true$/);
    await sleep(600);
    await b.icon(p);
    await b.toolbar(p);
    await b.own(p, "qs-guide", (root) => root.querySelector(".qs-tile-gallery").click());
    const card = await until("the capture", () => b.own(p, "qs-guide", (root) => { const r = root.querySelector(".qs-peek-card:not(.is-loading) .qs-peek-thumb")?.getBoundingClientRect(); return r?.width && [r.x + r.width / 2, r.y + 20]; }));
    await sleep(900);
    await carry(p, await b.own(p, "qs-guide", (root) => { const r = root.querySelector(".qs-peek-card .qs-peek-thumb").getBoundingClientRect(); return [r.x + r.width / 2, r.y + 24]; }) || card, [200, 420]);
    assert.match((await p.evaluate(() => window.got)).join(), /^Seven valleys.+\.\w+ image\/\w+ true$/);
  },

  "every icon of the menu and the Studio moves under the pointer": async (b) => {
    const p = await b.open(PAGE);
    await b.icon(p);
    await b.toolbar(p);
    await sleep(700);
    const still = async (role, sel) => {
      const keys = await b.own(p, role, (root, sel) => [...root.querySelectorAll(sel)].filter((k) => !k.disabled && k.checkVisibility({ visibilityProperty: true })).map((k) => { const r = k.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), sel);
      assert.ok(keys.length > 4, `the keys of ${role}`);
      const idle = [];
      for (const [x, y] of keys) {
        await p.mouse.move(x, y, { steps: 2 });
        await sleep(70);
        const moved = await b.own(p, role, (root, sel) => { const k = root.querySelector(`:is(${sel}):hover`); return k && [k.querySelector(".ssi").dataset.i, k.getAnimations({ subtree: true }).filter((a) => a.effect.target.closest(".ssi g")).length]; }, sel);
        if (!moved?.[1]) idle.push(moved?.[0] || `at ${Math.round(x)},${Math.round(y)}`);
      }
      return idle;
    };
    assert.deepEqual(await still("qs-guide", "button:has(.ssi)"), []);
    await p.keyboard.press("Escape");
    await b.run("journal", "annotate");
    await until("the Studio", () => p.evaluate((sel) => !!document.querySelector(`${sel} .qs-annotate-toolbar`), ROOT));
    await sleep(900);
    const tools = await p.evaluate((sel) => [...document.querySelectorAll(`${sel} .qs-annotate-toolbar button:has(> .ssi):not(:disabled)`)].filter((k) => getComputedStyle(k).pointerEvents !== "none").map((k) => { const r = k.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), ROOT);
    const idle = [];
    for (const [x, y] of tools) {
      await p.mouse.move(x, y, { steps: 2 });
      await sleep(70);
      const moved = await p.evaluate((sel) => { const k = document.querySelector(`${sel} .qs-annotate-toolbar button:hover`); return k && [k.querySelector(".ssi").dataset.i, k.getAnimations({ subtree: true }).filter((a) => a.effect.target.closest(".ssi g")).length]; }, ROOT);
      if (!moved?.[1]) idle.push(moved?.[0] || `at ${Math.round(x)},${Math.round(y)}`);
    }
    assert.ok(tools.length > 15, "the Studio's keys");
    assert.deepEqual(idle, []);
  },

  "from the clipboard a picture is dropped as a file, words where they are let go": async (b) => {
    const p = await shelfWith(b);
    await carry(p, await row(b, p, "picture"), [300, 300]);
    assert.deepEqual(await p.evaluate(() => window.got), ["Harbour.png image/png true"]);
    assert.equal(await p.evaluate(() => !!document.querySelector("#area")), false, "its drop area is closed again");
    await sleep(1300);
    await carry(p, await row(b, p, "text"), [260, 560]);
    const words = await p.evaluate(() => document.querySelector("#write").textContent);
    assert.ok(words.startsWith("Dear all,") && words.includes("slow train north") && / on end\s*$/.test(words), `all of it, not its beginning: ${words.length}`);
    assert.deepEqual((await entries(b)).sort(), ["picture", "text"], "both are still there");
  },

  "what is dragged to the trash blob is gone, whatever the page says": async (b) => {
    const p = await shelfWith(b);
    const blob = (x = 0, y = 0) => () =>
      until("the blob", () => b.own(p, "qs-clips", (root, x, y) => { const r = root.querySelector(".clip-bin:not([hidden]) .clip-bin-body")?.getBoundingClientRect(); return r?.width > 50 && [r.x + r.width / 2 + x, r.y + r.height / 2 + y]; }, x, y));
    const { w, h } = await p.evaluate(() => ({ w: document.documentElement.clientWidth, h: innerHeight }));
    let at;
    await carry(p, await row(b, p, "text"), async () => (at = await blob()()));
    assert.ok(Math.abs(at[0] - w / 2) > 200 || at[1] < h / 2, `not over a message box at the foot: ${at}`);
    await until("the words gone", async () => (await entries(b)).join() === "picture");
    await sleep(700);
    await carry(p, await row(b, p, "picture"), blob(-30, 14)); // near it is enough
    await until("the picture gone", async () => !(await entries(b)).length);
    assert.deepEqual(await p.evaluate(() => [window.got.length, !!document.querySelector("#area")]), [0, false], "the page got nothing, and closed its drop area");
    await b.set({ clipShelf: false });
  },
};
