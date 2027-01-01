// Full page and full width: pictures made of several parts.
import assert from "node:assert/strict";
import { near, until } from "../kit.mjs";

const band = (i) => [20 * i + 10, 255 - 20 * i, (i * 97) % 256];

export const long = {
  "a full page has every band once, in its place": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.evaluate(() => scrollTo(0, 400));
    const before = await p.evaluate(() => document.documentElement.outerHTML);
    await b.run("lab", "full");
    const points = Array.from({ length: 12 }, (_, i) => [500, 50 + i * 300 + 150]);
    const img = await b.look((await b.saved(/fullpage/, 25000)).bytes, [[500, 5], ...points, [980, 50 + 11 * 300 + 20]]);
    assert.deepEqual([img.width, img.height], [1000, 3650]);
    assert.ok(near(img.at[0], [16, 32, 48]), "the header is at the top");
    points.forEach((_, i) => assert.ok(near(img.at[i + 1], band(i)), `band ${i + 1}: ${img.at[i + 1]}`));
    assert.ok(near(img.at[13], [0, 0, 0]), "the last black corner");
    await b.status(p, /Page Saved/);
    assert.equal(await p.evaluate(() => scrollY), 400, "the page is back where it was");
    const after = await p.evaluate(() => {
      // The message, and the link that saved the file, leave by themselves.
      document.querySelectorAll(".qs-shadow-host, a[download]").forEach((el) => el.remove());
      return document.documentElement.outerHTML;
    });
    assert.equal(after, before, "and unchanged");
  },

  "a tall picture opened by itself says how far it is too, and that is not in it": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.evaluate(() => {
      document.body.innerHTML = `<svg width="800" height="3000" style="display:block">${Array.from({ length: 10 }, (_, i) => `<rect y="${i * 300}" width="800" height="300" fill="rgb(${20 * i + 10},${255 - 20 * i},${(i * 97) % 256})"/>`).join("")}</svg>`;
      document.body.style.margin = 0;
    });
    await b.run("lab", "full");
    await b.status(p, /Part 2 of/);
    // Close together, also in the middle, where the message lies.
    const points = Array.from({ length: 200 }, (_, i) => [[400, 250, 550][i % 3], 7 + i * 15]);
    const img = await b.look((await b.saved(/fullpage/, 25000)).bytes, points);
    assert.deepEqual([img.width, img.height], [800, 3000]);
    points.forEach(([x, y], i) => assert.ok(near(img.at[i], band(Math.floor(y / 300))), `at ${x}, ${y}: ${img.at[i]}`));
    await b.status(p, /Page Saved/);
  },

  "full width reaches the last column": async (b) => {
    const p = await b.open("lab.example/wide.html");
    await b.run("wide", "horizontal");
    const img = await b.look((await b.saved(/horizontal/, 20000)).bytes, Array.from({ length: 10 }, (_, i) => [i * 300 + 150, 200]));
    assert.deepEqual([img.width, img.height], [3000, 700]);
    img.at.forEach((c, i) => assert.ok(near(c, [25 * i, 250 - 25 * i, 120]), `column ${i + 1}: ${c}`));
  },

  "Escape stops a full page and puts it back": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "full");
    await b.status(p, /Part 2/);
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await until("the page as it was", () => p.evaluate(() => !document.querySelector("[data-swiftselect-unroll]") && !document.documentElement.hasAttribute("style")));
    assert.equal((await b.captures()).length, 0);
  },
};
