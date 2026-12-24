// A capture pinned to the page.
import assert from "node:assert/strict";
import { drag, near, settled, sleep, until } from "../kit.mjs";

const PIN = '[data-qs-role="qs-pin"] >>> .qs-pin';
const at = async (b, p, i = 0) => {
  await settled(p, PIN); // it swings when it is let go
  return p.evaluate((i) => {
    const el = document.querySelectorAll('[data-qs-role="qs-pin"]')[i]?.shadowRoot.querySelector(".qs-pin");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
  }, i);
};
export async function press(b, p, label, role = "qs-pin") {
  const spot = await b.own(p, role, (root, label) => {
    const r = [...root.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === label)?.getBoundingClientRect();
    return r && [r.x + r.width / 2, r.y + r.height / 2];
  }, label);
  if (spot) await p.mouse.click(...spot);
  return !!spot;
}

/** Capture an area and pin it from the message. */
export async function pinArea(b, p, { l, t, r, b: bottom }) {
  await b.run(new URL(p.url()).host.split(".")[0] === "tally" ? "dash" : p.url().split("/").pop().split(".")[0], "region");
  await b.toolbar(p);
  await sleep(250);
  await drag(p, [l, t], [r, bottom]);
  await b.status(p, /Copied|Saved/);
  await sleep(700); // it springs in
  assert.ok(await press(b, p, "Pin to page", "qs-status"), "its key");
  await until("the pin", () => at(b, p));
  await sleep(700);
  await until("the message to go", () => b.own(p, "qs-status", (root) => root.host.style.display === "none"));
}

/** Colours of the screen at some points. */
const screen = async (b, p, points) => b.look(await p.screenshot({ type: "png" }), points);

export const pinning = {
  "a capture is pinned as large as it was, moved, sized and closed": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await pinArea(b, p, { l: 100, t: 440, r: 400, b: 640 }); // the green card is in it
    let box = await at(b, p);
    assert.deepEqual([box.w, box.h, box.x, box.y], [300, 200, 1000 - 316, 16]);
    await p.mouse.move(5, 690);
    await sleep(400);
    const seen = await screen(b, p, [[box.x + 100, box.y + 70]]);
    assert.ok(near(seen.at[0], [10, 125, 79], 8), `the card in it: ${seen.at[0]}`);
    await drag(p, [box.cx, box.cy], [box.cx - 300, box.cy + 200]);
    box = await at(b, p);
    assert.deepEqual([box.x, box.y, box.w], [384, 216, 300]);
    await drag(p, [box.x + box.w, box.y + box.h], [box.x + box.w - 150, box.y + box.h - 100]);
    box = await at(b, p);
    assert.deepEqual([box.w, box.h], [150, 100], "it keeps its shape");
    await p.keyboard.press("ArrowLeft");
    assert.equal((await at(b, p)).x, 383);
    assert.equal(await p.evaluate(() => scrollY), 0, "the arrows are not for the page");
    await p.keyboard.press("Delete");
    await until("it to go", async () => !(await at(b, p)));
  },

  "it is copied and seen through, and strict pages cannot block it": async (b) => {
    const p = await b.open("strict.example/lab.html");
    await pinArea(b, p, { l: 200, t: 100, r: 500, b: 300 }); // band 1, plain
    const box = await at(b, p);
    assert.ok(await press(b, p, "Copy"));
    await sleep(1200);
    const reader = await b.open("lab.example/lab.html"); // this one may not read the clipboard
    const img = await until("the copy", () => b.clipboard(reader).catch(() => null));
    await reader.close();
    await p.bringToFront();
    const { width, height, at: [c] } = await b.look(img, [[150, 100]]);
    assert.deepEqual([width, height], [300, 200]);
    assert.ok(near(c, [10, 255, 0]));
    // Over black, a pin seen through is darker.
    await p.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<div style="position:fixed;inset:0;background:#000;z-index:9"></div>'));
    await press(b, p, "See through");
    await press(b, p, "See through");
    await p.mouse.move(5, 690);
    await sleep(500);
    const [faded] = (await screen(b, p, [[box.x + 50, box.cy]])).at;
    assert.ok(faded[1] > 60 && faded[1] < 190, `half there: ${faded}`);
  },

  "a pin from the panel's Gallery, and out of the way of a full page": async (b) => {
    let p = await b.open("lab.example/lab.html");
    await b.run("lab", "visible");
    await until("the capture", async () => (await b.captures()).length);
    await p.close();
    p = await b.open("northbound.example/journal.html");
    await b.run("journal", "region");
    await b.toolbar(p);
    await b.own(p, "qs-guide", (root) => root.querySelector(".qs-tile-gallery").click());
    await until("the card", () => b.own(p, "qs-guide", (root) => !!root.querySelector(".qs-peek-card:not(.is-loading)")));
    await b.own(p, "qs-guide", (root) => root.querySelector('.qs-peek-act[data-act="pin"]').click());
    const box = await until("the pin", () => at(b, p));
    assert.ok(box.w <= 450 && Math.abs(box.w / box.h - 1000 / 700) < 0.02);
    await p.keyboard.press("Escape");
    await sleep(500);
    await b.run("journal", "full");
    const { bytes } = await b.saved(/fullpage|full/);
    const [c] = (await b.look(bytes, [[box.x + 40, box.y + 80]])).at;
    assert.ok(!near(c, [10, 255, 0], 60), `the page, not the pin: ${c}`);
    assert.equal(await p.$eval('[data-qs-role="qs-pin"]', (e) => e.style.visibility), "", "and it is back");
  },
};
