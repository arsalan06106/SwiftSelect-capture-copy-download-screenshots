// The Studio's marks and looks: what they draw, and what is kept of them.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drag, near, sleep, until } from "../kit.mjs";
import { ROOT, stage, tool } from "./studio.mjs";

async function open(b) {
  const p = await b.open("lab.example/lab.html");
  await b.run("lab", "annotate");
  return { p, s: await stage(p) };
}
const save = async (p, b) => {
  const before = new Set((await b.captures()).map((r) => r.id));
  await p.click(`${ROOT} .qs-annotate-actions > button:nth-last-child(2)`);
  return until("the capture in the gallery", async () => (await b.captures()).find((r) => !before.has(r.id)));
};
// (Headless Chrome gives what an extension page saves a name of its own.)
const picture = async (b, p, points) => {
  await p.click(`${ROOT} .qs-dl-main`);
  return b.look((await b.saved()).bytes, points);
};
const badge = (p) => p.evaluate((r) => document.querySelector(`${r} .qs-wing-badge`).textContent, ROOT);
const chord = async (p, key) => {
  await p.keyboard.down("Control");
  await p.keyboard.press(key);
  await p.keyboard.up("Control");
};
/** The kept document of a capture, and colours of the pictures under it. */
const under = (b, id, points = []) =>
  b.ctl.evaluate(
    async (id, points) => {
      const { marks } = await (await import("/src/storage.js")).getCapture(id);
      if (!marks) return null;
      const pictures = [];
      for (const blob of Object.values(marks.pictures)) {
        const bitmap = await createImageBitmap(blob);
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        pictures.push({ width: bitmap.width, height: bitmap.height, at: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3)) });
      }
      return { doc: marks.doc, layers: marks.doc.layers.map((l) => l.type), pictures };
    },
    id,
    points,
  );
const RED = [255, 51, 51];

export const marks = {
  "an arrow is bent by its middle, and undo makes it straight": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "arrow");
    await drag(p, s.at(200, 550), s.at(600, 550));
    await tool(p, "select");
    await p.mouse.click(...s.at(300, 550));
    await sleep(150);
    await drag(p, s.at(400, 550), s.at(400, 450));
    await sleep(150);
    let img = await picture(b, p, [[400, 450], [400, 550]]);
    assert.ok(near(img.at[0], RED, 12), `the bow: ${img.at[0]}`);
    assert.ok(!near(img.at[1], RED, 60), "nothing left on the straight line");
    await chord(p, "z");
    await sleep(150);
    img = await picture(b, p, [[400, 450], [400, 550]]);
    assert.ok(near(img.at[1], RED, 12) && !near(img.at[0], RED, 60));
  },

  "a measuring line catches the edges of what it measures": async (b) => {
    const { p, s } = await open(b);
    // The green card of band 2 stands at 100…340: started and let go a few pixels off.
    const card = await p.evaluate(() => { const r = document.querySelector("#card").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    await tool(p, "measure");
    await drag(p, s.at(card[0] + 3, card[1] + 60), s.at(card[0] + card[2] - 3, card[1] + 62));
    await sleep(150);
    const { doc } = await under(b, (await save(p, b)).id);
    const [m] = doc.layers;
    assert.deepEqual([m.type, Math.round(m.x1), Math.round(m.x2), m.y1 === m.y2], ["measure", card[0], card[0] + card[2], true]);
  },

  "the magnifier shows its place twice as large": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "magnify");
    // Around the black corner of band 1 (960…1000, 50…90).
    await drag(p, s.at(940, 50), s.at(1000, 100));
    await sleep(200);
    const { doc } = await under(b, (await save(p, b)).id);
    const [m] = doc.layers;
    assert.ok(near([m.from.width, m.from.height], [60, 50], 1));
    assert.deepEqual([m.width, m.height], [m.from.width * 2, m.from.height * 2]);
    const img = await picture(b, p, [[m.x + 20, m.y + 50], [m.x + 70, m.y + 40]]);
    assert.ok(near(img.at[0], [10, 255, 0], 12), `the band: ${img.at[0]}`);
    assert.ok(near(img.at[1], [0, 0, 0], 12), `its corner: ${img.at[1]}`);
  },

  "a mark lines up with another, unless Ctrl is held": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "rect");
    await drag(p, s.at(200, 200), s.at(400, 300));
    await drag(p, s.at(520, 420), s.at(700, 500));
    await tool(p, "select");
    const move = async (from, to, free) => {
      if (free) await p.keyboard.down("Control");
      await drag(p, s.at(...from), s.at(...to), { steps: 12 });
      if (free) await p.keyboard.up("Control");
      await sleep(150);
      return (await under(b, (await save(p, b)).id)).doc.layers.map((l) => Math.round(l.x));
    };
    // Its left edge ends 3 pixels right of the other's: it catches.
    assert.deepEqual(await move([520, 460], [203, 460]), [200, 200]);
    assert.deepEqual(await move([200, 460], [205, 463], true), [200, 205]);
  },

  "marks can still be changed after saving, also from the Gallery": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "rect");
    await drag(p, s.at(300, 200), s.at(600, 400));
    const first = await save(p, b);
    assert.equal((await under(b, first.id)).pictures.length, 1);
    const g = await b.page(`gallery.html#annotate/${first.id}`);
    const t = await stage(g);
    assert.equal(await badge(g), "1", "the mark is loose");
    await tool(g, "select");
    await g.mouse.click(...t.at(300, 300));
    await sleep(150);
    await g.keyboard.press("Delete");
    await until("no mark", async () => (await badge(g)) !== "1");
    const img = await picture(b, g, [[300, 300], [450, 200]]);
    assert.ok(near(img.at[0], [10, 255, 0]) && near(img.at[1], [10, 255, 0]), "the page as it was");
  },

  "what was hidden is not kept underneath": async (b) => {
    const { p, s } = await open(b);
    const card = await p.evaluate(() => { const r = document.querySelector("#card").getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
    await tool(p, "blur");
    await drag(p, s.at(card[0] - 20, card[1] - 20), s.at(card[0] + card[2] + 20, card[1] + card[3] + 20));
    await tool(p, "arrow");
    await drag(p, s.at(600, 500), s.at(700, 560));
    await sleep(150);
    const record = await save(p, b);
    const spots = Array.from({ length: 30 }, (_, i) => [card[0] + 5 + (i % 6) * 40, card[1] + 5 + Math.floor(i / 6) * 25]);
    const kept = await under(b, record.id, spots);
    assert.deepEqual(kept.layers, ["arrow"]);
    assert.equal(kept.pictures.length, 1);
    const finished = await b.ctl.evaluate(async (id, points) => {
      const bitmap = await createImageBitmap((await (await import("/src/storage.js")).getCapture(id)).blob);
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3));
    }, record.id, spots);
    assert.deepEqual(kept.pictures[0].at, finished, "the picture under the marks is covered just as the finished one");
  },

  "cropping throws away what is outside, kept marks included": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "rect");
    await drag(p, s.at(400, 300), s.at(600, 400));
    await tool(p, "crop");
    await sleep(300);
    const c = await stage(p); // the frame starts a little inside the picture
    await drag(p, c.at(960, 672), c.at(650, 500));
    await sleep(200);
    await p.keyboard.press("Enter");
    await sleep(400);
    const record = await save(p, b);
    const kept = await under(b, record.id);
    assert.equal(kept.pictures.length, 1);
    assert.deepEqual([kept.pictures[0].width, kept.pictures[0].height], [record.width, record.height]);
    assert.ok(record.width < 700, `cut to ${record.width}`);
  },

  "marks go through a backup": async (b) => {
    const { p, s } = await open(b);
    await tool(p, "ellipse");
    await drag(p, s.at(300, 200), s.at(600, 400));
    const before = await under(b, (await save(p, b)).id, [[300, 300], [5, 5]]);
    const g = await b.page("gallery.html#settings");
    await g.waitForSelector("#backup-save");
    await sleep(400);
    await g.click("#backup-save");
    const { bytes } = await b.saved(/\.zip$/);
    await b.fresh();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-"));
    fs.writeFileSync(path.join(dir, "b.zip"), bytes);
    await (await g.$("#backup-file")).uploadFile(path.join(dir, "b.zip"));
    const back = await until("the capture", async () => (await b.captures())[0]);
    fs.rmSync(dir, { recursive: true, force: true });
    assert.deepEqual(await under(b, back.id, [[300, 300], [5, 5]]), before);
  },

  "a look is saved under a name and worn by the next capture": async (b) => {
    let { p } = await open(b);
    await p.click(`${ROOT} [data-wing-right=frame]`);
    await sleep(400);
    await p.click(`${ROOT} [data-template-id]:nth-child(5)`);
    await sleep(300);
    const size = (await stage(p)).width;
    assert.ok(size > 1000);
    await p.click(`${ROOT} #qs-look-save`);
    await p.keyboard.type("Weekly notes");
    await p.keyboard.press("Enter");
    await until("the look", () => p.$(`${ROOT} .qs-own-look`));
    await p.close();

    ({ p } = await open(b));
    assert.equal((await stage(p)).width, 1000);
    await p.click(`${ROOT} [data-wing-right=frame]`);
    await sleep(400);
    await p.click(`${ROOT} [data-own-look]`);
    await sleep(300);
    assert.equal((await stage(p)).width, size);
    assert.equal(await p.$eval(`${ROOT} [data-own-look]`, (e) => e.getAttribute("aria-pressed")), "true");
    await p.hover(`${ROOT} .qs-own-look`);
    await p.click(`${ROOT} .qs-own-drop`);
    await until("it to go", async () => !(await p.$(`${ROOT} .qs-own-look`)));
    assert.deepEqual(await b.ctl.evaluate(async () => (await chrome.storage.local.get("studioLooks")).studioLooks), []);
  },
};
