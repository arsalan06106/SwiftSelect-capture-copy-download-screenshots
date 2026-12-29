import test from "node:test";
import assert from "node:assert/strict";
import { helvetica, layOut, paginate, richPdf } from "./pdf.js";

const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
const blocks = [
  { t: "h", n: 1, c: ["Seven valleys, one slow train"] },
  { t: "p", c: ["Prices from ", { t: "b", c: ["€49"] }, ` – “quoted” … ${long} `, { t: "a", href: "https://example.com/a(b)", c: ["a link"] }] },
  { t: "ul", items: [[{ t: "p", c: ["One"] }], [{ t: "p", c: ["Two"] }, { t: "ol", from: 3, items: [[{ t: "p", c: ["Three"] }]] }]] },
  { t: "table", head: true, rows: [[["Plan"], ["Price"]], [["Solo"], ["$7,320"]]] },
  { t: "pre", text: "const a = 1;\n\tb();", lang: "js" },
];

test("nothing stands outside the page, and nothing is lost", () => {
  const pages = paginate(layOut([...blocks, ...Array.from({ length: 60 }, () => ({ t: "p", c: [long] }))], helvetica));
  assert.ok(pages.length > 2);
  for (const page of pages) for (const o of page.ops) assert.ok(o.x >= 57 && o.x + o.w <= 539 && o.y > 50 && o.y < 790, JSON.stringify(o));
  const all = pages.flatMap((p) => p.ops.map((o) => o.text)).join(" ");
  assert.equal(all.match(/word59/g).length, 61);
});

test("a heading is never the last on its page", () => {
  const many = Array.from({ length: 30 }, (_, i) => [{ t: "h", n: 2, c: [`Head ${i}`] }, { t: "p", c: [long] }]).flat();
  for (const page of paginate(layOut(many, helvetica))) assert.doesNotMatch(page.ops.at(-1).text, /^Head/);
});

test("western text becomes a PDF of real words", async () => {
  const blob = await richPdf(blocks, { title: "Valleys", source: "https://example.com/" });
  const head = await blob.slice(0, 8).text();
  assert.match(head, /^%PDF-1\.5/);
  const body = await blob.text();
  assert.match(body, /\/BaseFont \/Helvetica-Bold/);
  assert.match(body, /\/URI \(https:\/\/example\.com\/a\\\(b\\\)\)/);
});
