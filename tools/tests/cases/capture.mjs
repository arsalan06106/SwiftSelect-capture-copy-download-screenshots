// Areas, elements, the last area and the visible page.
import assert from "node:assert/strict";
import { drag, near, sleep, until } from "../kit.mjs";

const LAB = "lab.example/lab.html";
const GREEN = [10, 125, 79];

export const capture = {
  "an area is saved with exactly its pixels": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    // The card sits at 100, 100 of the second band: 450 on the page.
    await drag(p, [90, 440], [350, 580]);
    const { name, bytes } = await b.saved();
    assert.match(name, /^Test lab - region.*\.png$/);
    const img = await b.look(bytes, [[5, 5], [15, 15], [245, 125], [255, 135]]);
    assert.deepEqual([img.width, img.height], [260, 140]);
    assert.ok(near(img.at[1], GREEN) && near(img.at[2], GREEN), "the card is where it was");
    assert.ok(!near(img.at[0], GREEN) && !near(img.at[3], GREEN), "and so is what surrounds it");
    assert.match(await b.status(p), /Image Saved/);
    await until("the capture in the Gallery", async () => (await b.captures()).length === 1);
  },

  "a page that takes every link for itself does not get the file": async (b) => {
    // Gmail does this: whatever link is clicked, it opens in a new tab.
    const p = await b.open(LAB);
    await p.evaluate(() => {
      window.caught = 0;
      const take = (e) => {
        const link = e.composedPath().find((n) => n.tagName === "A");
        if (!link) return;
        window.caught++;
        e.preventDefault();
        e.stopImmediatePropagation();
        open(link.href, "_blank");
      };
      for (const at of [window, document]) at.addEventListener("click", take, true);
    });
    const before = (await b.browser.pages()).length;
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [90, 440], [350, 580]);
    const { name } = await b.saved();
    assert.match(name, /\.png$/);
    await b.status(p, /Image Saved/);
    assert.equal(await p.evaluate(() => window.caught), 0, "the page heard of no link");
    assert.equal((await b.browser.pages()).length, before, "and no tab opened");
  },

  "drag, let go, copied": async (b) => {
    await b.set({ outputDestination: "clipboard" });
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [90, 440], [350, 580]);
    assert.match(await b.status(p), /Copied to Clipboard/);
    const img = await b.look(await b.clipboard(p), [[15, 15]]);
    assert.deepEqual([img.width, img.height, near(img.at[0], GREEN)], [260, 140, true]);
  },

  "Recent in the quick menu copies": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [90, 440], [350, 580]);
    await until("the capture in the Gallery", async () => (await b.captures()).length === 1);
    const menu = await b.page("popup.html");
    await menu.bringToFront();
    await (await menu.waitForSelector(".recent-item")).click();
    await menu.waitForSelector(".recent-item .ss-done");
    await menu.close();
    await p.bringToFront();
    const img = await b.look(await b.clipboard(p), [[15, 15]]);
    assert.deepEqual([img.width, img.height, near(img.at[0], GREEN)], [260, 140, true]);
  },

  "Ctrl and a click take the element under the pointer": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await p.keyboard.down("Control");
    await p.mouse.move(180, 480);
    await p.mouse.move(200, 500, { steps: 4 });
    await until("the snap", () => b.own(p, "qs-ovl", (root) => root.querySelector(".qs-ovl").classList.contains("qs-snapping")));
    await p.mouse.down();
    await p.mouse.up();
    await p.keyboard.up("Control");
    const img = await b.look((await b.saved()).bytes, [[1, 1], [238, 118]]);
    assert.deepEqual([img.width, img.height], [240, 120]);
    assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN));
  },

  "the last area can be taken again": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [90, 440], [350, 580]);
    await b.saved();
    await p.evaluate(() => (document.querySelector("#card").style.background = "rgb(200, 30, 30)"));
    await sleep(1100); // file names count in seconds
    await b.run("lab", "last");
    const img = await b.look((await b.saved()).bytes, [[15, 15]]);
    assert.deepEqual([img.width, img.height], [260, 140]);
    assert.ok(near(img.at[0], [200, 30, 30]), "from a fresh picture");
  },

  "Escape puts everything away": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await p.keyboard.press("Escape");
    await until("a clean page", () => p.evaluate(() => !document.querySelector("#qs-guide-host, [data-qs-role=qs-ovl], #qs-cursor-style")));
    await sleep(300);
    assert.equal((await b.captures()).length, 0);
  },

  "the visible page, without SwiftSelect in it": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=capture-visible]");
    const img = await b.look((await b.saved()).bytes, [[500, 5], [500, 200], [900, 25], [700, 500]]);
    assert.deepEqual([img.width, img.height], [1000, 700]);
    assert.ok(near(img.at[0], [16, 32, 48]) && near(img.at[2], [16, 32, 48]), "the page's own header");
    assert.ok(near(img.at[1], [10, 255, 0]) && near(img.at[3], [30, 235, 97]), "the bands");
  },

  "a page that forbids the clipboard, pictures and connections": async (b) => {
    await b.set({ outputDestination: "clipboard" });
    const p = await b.open("strict.example/lab.html");
    await b.run("lab", "region");
    await b.toolbar(p);
    await sleep(250);
    await drag(p, [200, 100], [500, 300]);
    await b.status(p, /^Copied to Clipboard/);
    const reader = await b.open("lab.example/lab.html");
    const img = await b.look(await b.clipboard(reader), [[150, 100]]);
    assert.deepEqual([img.width, img.height], [300, 200]);
    assert.ok(near(img.at[0], [10, 255, 0]));
  },
};
