// Hiding private details: what is covered is gone everywhere.
import assert from "node:assert/strict";
import { sleep, until } from "../kit.mjs";
import { ROOT, stage } from "./studio.mjs";

const SECRETS = ["robin.vale", "mail.example", "7946", "4111", "sk_demo", "Op56", "203.0.113"];
const HIDE = `${ROOT} [data-act="hide-private"]`;
const rows = (p) => p.$$eval(`${ROOT} .qs-hide-row`, (all) => all.map((r) => ({ text: r.querySelector("b").textContent, kind: r.querySelector("small").textContent, on: r.getAttribute("aria-checked") === "true" })));

async function open(b) {
  const p = await b.open("lab.example/private.html");
  await b.run("private", "annotate");
  await stage(p);
  await p.click(HIDE);
  await p.waitForSelector(`${ROOT} .qs-hide-pop.is-open`);
  return p;
}
const press = (p, label) => p.$$eval(`${ROOT} .qs-hide-foot button`, (all, l) => all.find((x) => x.textContent.startsWith(l)).click(), label);
const kept = (b, id) => b.ctl.evaluate(async (id) => (await import("/src/storage.js")).getText(id), id);
const save = async (p, b) => {
  await p.click(`${ROOT} .qs-annotate-actions > button:nth-last-child(2)`);
  return until("the capture in the gallery", async () => (await b.captures()).find((r) => r.type === "annotated"));
};
const pdf = async (p, b) => {
  await p.click(`${ROOT} .qs-dl-caret-btn`);
  await sleep(300);
  await p.click(`${ROOT} [data-format=pdf]`);
  return b.saved(/\.pdf$/);
};

export const hiding = {
  "private details: covered in the picture, gone from text, links, title and PDF": async (b) => {
    const p = await open(b);
    const list = await rows(p);
    assert.deepEqual(list.map((r) => r.kind), ["Email", "Phone", "Card number", "Key or password", "IP address"]);
    assert.ok(list.every((r) => r.on));
    await press(p, "Cover 5");
    await sleep(300);

    const record = await save(p, b);
    const text = await kept(b, record.id);
    const all = JSON.stringify([text, record.title, record.url]);
    for (const s of SECRETS) assert.ok(!all.includes(s), `"${s}" was kept`);
    const words = text.words.map((w) => w.text);
    for (const s of ["Order", "20418", "Paid", "help"]) assert.ok(words.includes(s), `"${s}" is still there`);
    assert.deepEqual([...new Set(text.words.map((w) => w.href).filter(Boolean))], ["https://help.example/orders"]);
    assert.equal(record.title, "Order for …");

    // The picture: where the words stood there is one colour, that of the box.
    const spots = await p.evaluate(() => {
      const out = [];
      for (const a of document.querySelectorAll("section:first-child a, section:first-child span, .key")) for (const r of a.getClientRects()) out.push([r.x, r.y, r.width, r.height].map(Math.round));
      return out;
    });
    const plain = await b.ctl.evaluate(
      async (id, spots) => {
        const { getCapture } = await import("/src/storage.js");
        const bitmap = await createImageBitmap((await getCapture(id)).blob);
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        return spots.map((s) => {
          const d = ctx.getImageData(...s).data;
          let dark = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 2] < 250) dark++;
          return dark;
        });
      },
      record.id,
      spots,
    );
    assert.deepEqual(plain, spots.map(() => 0), "nothing of the letters is left");

    const file = await pdf(p, b);
    assert.ok(!/robin/.test(file.name));
    const raw = file.bytes.toString("latin1");
    assert.ok(!/robin|mailto/.test(raw) && raw.includes("help.example/orders"));
    const read = await b.readPdf(file.name);
    for (const s of SECRETS) assert.ok(!read.includes(s), `"${s}" is in the PDF`);
    assert.ok(read.includes("Order 20418"));
  },

  "private details: what is dropped stays, undo brings all back": async (b) => {
    const p = await open(b);
    await p.click(`${ROOT} .qs-hide-row:nth-child(2)`); // the phone
    await press(p, "Cover 4");
    await sleep(200);
    await p.click(HIDE);
    assert.deepEqual((await rows(p)).map((r) => r.on), [true, false, true, true, true], "the choice is remembered");
    await p.click(HIDE);
    const phone = await save(p, b);
    const words = (await kept(b, phone.id)).words.map((w) => w.text);
    assert.ok(words.includes("7946") && !words.includes("4111"));
    await p.keyboard.down("Control");
    await p.keyboard.press("z");
    await p.keyboard.up("Control");
    await sleep(200);
    await p.click(HIDE);
    assert.ok((await rows(p)).every((r) => r.on), "as at the first time");
  },

  "a picture without text says why, and offers to cover by hand": async (b) => {
    const id = await b.ctl.evaluate(async () => {
      const { addCapture } = await import("/src/storage.js");
      const c = new OffscreenCanvas(400, 300);
      c.getContext("2d").fillRect(0, 0, 400, 300);
      return (await addCapture({ blob: await c.convertToBlob(), title: "Old", type: "imported" })).id;
    });
    const p = await b.page(`gallery.html#annotate/${id}`);
    await stage(p);
    await p.click(HIDE);
    const says = await p.$eval(`${ROOT} .qs-hide-pop`, (el) => el.textContent);
    assert.match(says, /This picture has no text/);
    await press(p, "Cover by hand");
    await until("the blur tool", () => p.$eval(`${ROOT} [data-tool="blur"]`, (el) => el.classList.contains("active")));
  },
};
