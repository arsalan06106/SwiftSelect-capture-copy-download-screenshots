// Choosing an area: shapes, sizes, handles, several at once, whole panels.
import assert from "node:assert/strict";
import { drag, near, sleep, until } from "../kit.mjs";

const LAB = "lab.example/lab.html";
const PANELS = "lab.example/panels.html";
const GREEN = [10, 125, 79];

const press = (p, b, label) => b.own(p, "qs-ovl", (root, label) => {
  const key = [...root.querySelectorAll(".qs-hud-keys button")].find((x) => x.getAttribute("aria-label").startsWith(label));
  key?.click();
  return !!key;
}, label);
const shown = (p, b, sel) => b.own(p, "qs-ovl", (root, sel) => {
  const el = root.querySelector(sel);
  return !!el && getComputedStyle(el).display !== "none" && (el.textContent || true);
}, sel);

const key = (p, b, label) => b.own(p, "qs-status", (root, label) => {
  const btn = [...root.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === label);
  btn?.click();
  return !!btn;
}, label);
/** Every capture there is, the Trash too. */
const all = (b) => b.ctl.evaluate(async () => (await (await import("/src/storage.js")).listCaptures()).map(({ width, height, deletedAt }) => ({ width, height, deletedAt })));

async function open(b, page = LAB, mode = "region") {
  const p = await b.open(page);
  await b.run(/(\w+)\.html/.exec(page)[1], mode);
  await b.toolbar(p);
  return p;
}
const clean = (p) => until("a clean page", () => p.evaluate(() => !document.querySelector("#qs-guide-host, [data-qs-role=qs-ovl], #qs-cursor-style, [data-swiftselect-unroll]")));

const wordsOf = async (b, id) => {
  const text = await b.ctl.evaluate(async (id) => (await import("/src/storage.js")).getText(id), id);
  const { words } = typeof text === "string" ? JSON.parse(text) : text;
  return words.map((w) => w.text ?? w[0]).join(" ");
};

export const select = {
  "a drag can be held to a shape, and Shift lets it go": async (b) => {
    await b.set({ areaShape: "16:9" });
    const p = await open(b);
    await drag(p, [100, 300], [420, 310]);
    let img = await b.look((await b.saved()).bytes);
    assert.deepEqual([img.width, img.height], [320, 180]);
    await sleep(1100);
    await b.run("lab", "region");
    await b.toolbar(p);
    await p.keyboard.down("Shift");
    await drag(p, [100, 300], [400, 350]);
    await p.keyboard.up("Shift");
    img = await b.look((await b.saved()).bytes);
    assert.deepEqual([img.width, img.height], [300, 50]);
  },

  "an exact size is set down with one press": async (b) => {
    await b.set({ areaShape: "exact", areaSize: "300x200" });
    const p = await open(b);
    await p.mouse.move(90, 440);
    await until("the frame", () => shown(p, b, ".qs-box"));
    await p.mouse.down();
    await p.keyboard.press("ArrowRight");
    await p.mouse.up();
    const img = await b.look((await b.saved()).bytes, [[8, 9], [9, 10], [248, 129], [249, 130]]);
    assert.deepEqual([img.width, img.height], [300, 200]);
    assert.ok(near(img.at[1], GREEN) && near(img.at[2], GREEN) && !near(img.at[0], GREEN) && !near(img.at[3], GREEN), "one pixel to the right of where it was put");
  },

  "a size the window has no room for says so": async (b) => {
    await b.set({ areaShape: "exact", areaSize: "1920x1080" });
    const p = await open(b);
    await p.mouse.move(300, 400);
    await until("the reason", async () => /1920 × 1080 does not fit/.test((await shown(p, b, ".qs-hud-purpose")) || ""));
    await drag(p, [90, 440], [350, 580]);
    assert.equal((await b.look((await b.saved()).bytes)).width, 260, "and a plain drag still works");
  },

  "Adjust first: handles, arrows and Enter": async (b) => {
    await b.set({ adjustFirst: true });
    const p = await open(b);
    await drag(p, [90, 440], [350, 580]);
    await until("the handles", () => shown(p, b, ".qs-grip"));
    await sleep(200);
    assert.equal((await b.captures()).length, 0, "nothing is taken yet");
    await drag(p, [350, 580], [340, 570]); // the corner
    await p.keyboard.press("ArrowRight");
    await p.keyboard.down("Shift");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.up("Shift");
    await p.keyboard.press("Enter");
    const img = await b.look((await b.saved()).bytes, [[8, 9], [9, 10]]);
    assert.deepEqual([img.width, img.height], [250, 131]);
    assert.ok(!near(img.at[0], GREEN) && near(img.at[1], GREEN));
    await clean(p);
  },

  "Alt while letting go adjusts once; the keys and a double click work": async (b) => {
    const p = await open(b);
    await p.keyboard.down("Alt");
    await drag(p, [90, 440], [350, 580]);
    await p.keyboard.up("Alt");
    await until("the handles", () => shown(p, b, ".qs-grip"));
    await p.mouse.click(200, 500, { count: 2 });
    assert.equal((await b.look((await b.saved()).bytes)).width, 260);
    await clean(p);
    await b.run("lab", "region");
    await b.toolbar(p);
    await p.keyboard.down("Alt");
    await drag(p, [90, 440], [350, 580]);
    await p.keyboard.up("Alt");
    await until("the keys", () => press(p, b, "Cancel"));
    await clean(p);
    await sleep(300);
    assert.equal((await b.captures()).length, 1);
  },

  "several areas become one picture, across a scroll": async (b) => {
    const p = await open(b, LAB, "several");
    await drag(p, [100, 450], [340, 570]); // the green card, exactly
    await until("the first mark", () => shown(p, b, ".qs-area-mark"));
    await drag(p, [500, 200], [600, 260]);
    await until("two areas", async () => /^2 areas/.test(await shown(p, b, ".qs-hud-keys")));
    await p.keyboard.press("Backspace");
    await until("one area", async () => /^1 area/.test(await shown(p, b, ".qs-hud-keys")));
    await p.evaluate(() => scrollTo(0, 950)); // band 4 begins at 950
    await sleep(700); // Chrome allows two pictures a second
    await drag(p, [400, 100], [500, 150]);
    await until("two areas", async () => /^2 areas/.test(await shown(p, b, ".qs-hud-keys")), 4000);
    await p.keyboard.press("Enter");
    const img = await b.look((await b.saved()).bytes, [[2, 2], [237, 117], [120, 126], [2, 134], [97, 179], [200, 160]]);
    assert.deepEqual([img.width, img.height], [240, 120 + 12 + 50]);
    assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN), "the first area");
    assert.ok(near(img.at[2], [255, 255, 255]) && near(img.at[5], [255, 255, 255]), "the page's own colour between and beside");
    assert.ok(near(img.at[3], [70, 195, 35]) && near(img.at[4], [70, 195, 35]), "the second, from further down");
    await clean(p);
  },

  "each of several areas can be moved, pulled and taken away, and follows the page": async (b) => {
    const p = await open(b, LAB, "several");
    const marks = () => b.own(p, "qs-ovl", (root) => [...root.querySelectorAll(".qs-area-mark")].filter((m) => m.style.display !== "none").map((m) => { const r = m.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }));
    const are = (...want) => until(`the areas at ${want.join(" and ")}`, async () => (await marks())?.join(" ") === want.join(" "));
    const free = () => until("the last cut", () => b.own(p, "qs-ovl", (root) => root.querySelector(".qs-hud-keys").style.display !== "none"));
    await drag(p, [110, 460], [340, 570]);
    await are("110,460,230,110");
    await free();
    await drag(p, [500, 200], [600, 260]);
    await are("110,460,230,110", "500,200,100,60");
    await free();
    // Pull the corner of the first, so that it is the green card exactly.
    await drag(p, [110, 460], [100, 450]);
    await are("100,450,240,120", "500,200,100,60");
    await free();
    // Move the second: by hand, then with the keys.
    await drag(p, [550, 230], [560, 240]);
    await free();
    await p.keyboard.press("ArrowLeft");
    await are("100,450,240,120", "509,210,100,60");
    // A third, taken away with the key on it.
    await drag(p, [700, 300], [760, 360]);
    await are("100,450,240,120", "509,210,100,60", "700,300,60,60");
    await free();
    await p.mouse.move(730, 330);
    const x = await until("its key", () => b.own(p, "qs-ovl", (root) => { const r = root.querySelector(".qs-area-mark.is-held .qs-area-x")?.getBoundingClientRect(); return r?.width && [r.x + r.width / 2, r.y + r.height / 2]; }));
    await p.mouse.click(...x);
    await are("100,450,240,120", "509,210,100,60");
    // The right button in the middle of a drag only calls that drag off.
    await p.mouse.move(650, 400);
    await p.mouse.down();
    await p.mouse.move(700, 450, { steps: 3 });
    await p.mouse.down({ button: "right" });
    await p.mouse.move(705, 455, { steps: 2 });
    await p.mouse.up({ button: "right" });
    await p.mouse.up();
    await are("100,450,240,120", "509,210,100,60");
    await p.evaluate(() => scrollTo(0, 100));
    await are("100,350,240,120", "509,110,100,60");
    await p.keyboard.press("Enter");
    const img = await b.look((await b.saved()).bytes, [[2, 2], [237, 117], [120, 126]]);
    assert.deepEqual([img.width, img.height], [240, 120 + 12 + 60]);
    assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN) && !near(img.at[2], GREEN), "the green card, exactly");
    await clean(p);

    // Back to the same areas, from the message: one of them is dropped.
    await b.status(p, /Saved|Copied/);
    await until("the first one kept", async () => (await b.captures()).length === 1);
    assert.ok(await key(p, b, "Adjust the area"));
    await are("100,350,240,120", "509,110,100,60");
    await until("the keys", async () => /^2 areas/.test((await shown(p, b, ".qs-hud-keys")) || ""));
    await p.keyboard.press("Backspace");
    await p.keyboard.press("Enter");
    assert.equal((await b.look((await b.saved()).bytes)).height, 120);
    await until("the first one in the Trash", async () => (await all(b)).map((r) => [r.height, r.deletedAt > 0].join()).sort().join(" ") === "120,false 192,true");
  },

  "a first try that was starred stays": async (b) => {
    const p = await open(b);
    await drag(p, [110, 460], [340, 570]);
    await b.saved();
    await b.status(p, /Saved/);
    await until("it in the Gallery", async () => (await all(b)).length === 1);
    await b.ctl.evaluate(async () => { const s = await import("/src/storage.js"); await s.setFavorite((await s.listCaptures()).map((r) => r.id), true); });
    assert.ok(await key(p, b, "Adjust the area"));
    await until("the handles", () => shown(p, b, ".qs-grip"));
    await p.keyboard.press("Enter");
    await b.saved();
    await until("both", async () => (await all(b)).length === 2);
    await sleep(300);
    assert.ok((await all(b)).every((r) => !r.deletedAt));
  },

  "what was just taken can be adjusted, and takes the place of the first try": async (b) => {
    await b.set({ clipShelf: true });
    const p = await open(b);
    await drag(p, [110, 460], [340, 570]);
    assert.equal((await b.look((await b.saved()).bytes)).width, 230);
    await b.status(p, /Saved|Copied/);
    // The page changes meanwhile: the second try is still cut from the first picture.
    await p.evaluate(() => document.body.style.setProperty("filter", "invert(1)"));
    assert.ok(await key(p, b, "Adjust the area"));
    await until("the handles", () => shown(p, b, ".qs-grip"));
    await sleep(300);
    await drag(p, [110, 460], [100, 450]);
    await p.keyboard.press("Enter");
    let img = await b.look((await b.saved()).bytes, [[2, 2], [237, 117]]);
    assert.deepEqual([img.width, img.height], [240, 120]);
    assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN));
    await until("only the second in the Gallery", async () => (await all(b)).map((r) => [r.width, r.deletedAt > 0].join()).sort().join(" ") === "230,true 240,false");
    const clips = () => b.ctl.evaluate(async () => (await (await import("/src/clips/store.js")).listClips()).map((c) => c.width).join());
    await until("only the second on the clipboard", async () => ["240", ""].includes(await clips()));

    // Once the page has moved, the area goes along and is photographed anew.
    await b.status(p, /Saved|Copied/);
    await p.evaluate(() => scrollTo(0, 100));
    await sleep(600);
    assert.ok(await key(p, b, "Adjust the area"));
    await until("the area where the card is now", () => b.own(p, "qs-ovl", (root) => { const r = root.querySelector(".qs-box")?.getBoundingClientRect(); return r?.width && [r.x, r.y].map(Math.round).join() === "100,350"; }));
    await p.keyboard.press("Enter");
    img = await b.look((await b.saved()).bytes, [[2, 2]]);
    assert.ok(near(img.at[0], GREEN.map((v) => 255 - v)), "as the page looks now");

    // Never mind: nothing is lost.
    await b.status(p, /Saved|Copied/);
    await until("the third kept", async () => (await all(b)).length === 3);
    assert.ok(await key(p, b, "Adjust the area"));
    await until("the handles", () => shown(p, b, ".qs-grip"));
    await p.keyboard.press("Escape");
    await b.status(p, /Left as it was/);
    await clean(p);
    assert.equal((await all(b)).filter((r) => !r.deletedAt).length, 1);
  },

  "Ctrl over a panel offers all of it": async (b) => {
    const p = await open(b, PANELS);
    await p.keyboard.down("Control");
    await p.mouse.move(400, 300);
    await p.mouse.move(420, 320, { steps: 3 });
    await until("the offer", async () => /^Whole panel/.test((await shown(p, b, ".qs-hud-keys")) || ""));
    await p.keyboard.press("Enter");
    await p.keyboard.up("Control");
    const { name, bytes } = await b.saved();
    assert.match(name, /panel/);
    // 40 for the heading, 40 messages of 50, a border of 4 all round.
    const at = (n) => [300, 4 + 40 + (n - 1) * 50 + 40];
    const img = await b.look(bytes, [[1, 1], [300, 20], at(1), at(2), at(20), at(39), at(40), [498, 2046], [60, 600]]);
    assert.deepEqual([img.width, img.height], [500, 2048]);
    assert.ok(near(img.at[0], [192, 0, 0]) && near(img.at[7], [192, 0, 0]), "its frame, all round");
    assert.ok(near(img.at[1], [255, 208, 0]), "the heading once, at the top");
    const odd = [0, 160, 90];
    const row = [img.at[2], img.at[3], img.at[4], img.at[5], img.at[6]].map((c) => (near(c, [255, 255, 255]) ? 0 : near(c, odd) ? 1 : 2));
    assert.ok(row[0] !== row[1] && row[2] === row[4] && row[3] === row[0] && !row.includes(2), `every message in its place (${row})`);
    assert.ok(!near(img.at[8], [0, 0, 255]), "what floats over the page is not in it");
    await clean(p);
    assert.deepEqual(await p.evaluate(() => [getComputedStyle(reply).visibility, chat.getAttribute("style"), document.body.getAttribute("style"), chat.scrollTop]), ["visible", null, null, 0]);
    const kept = await until("the capture", async () => (await b.captures())[0]);
    assert.equal(kept.type, "panel");
    const words = await wordsOf(b, kept.id);
    assert.ok(words.startsWith("Channel Message 1 ") && words.endsWith("Message 40"), "with its words, and only its words");
  },

  "a list that only draws the rows in view is captured whole": async (b) => {
    const p = await open(b, PANELS, "panel");
    await p.mouse.move(850, 200);
    await p.mouse.move(860, 210, { steps: 3 });
    await until("the offer", async () => /^Whole panel/.test((await shown(p, b, ".qs-hud-keys")) || ""));
    await p.mouse.down();
    await p.mouse.up();
    const rows = [0, 9, 10, 25, 50, 75, 98, 99];
    const img = await b.look((await b.saved(/panel/, 30000)).bytes, rows.map((n) => [200, n * 30 + 25]));
    assert.equal(img.height, 3000);
    rows.forEach((n, i) => assert.ok(near(img.at[i], [n * 2, 80, 250 - n * 2], 4), `row ${n} is ${img.at[i]}`));
    await clean(p);
    assert.equal(await p.evaluate(() => list.scrollTop), 0);
    const [kept] = await b.captures();
    assert.equal(await wordsOf(b, kept.id), Array.from({ length: 100 }, (_, n) => `Row ${n}`).join(" "), "every row's words once");
  },

  "a code box opens sideways as well": async (b) => {
    const p = await open(b, PANELS, "panel");
    await p.mouse.move(850, 500);
    await p.mouse.move(860, 510, { steps: 3 });
    await until("the offer", async () => /^Whole panel/.test((await shown(p, b, ".qs-hud-keys")) || ""));
    await p.keyboard.press("Enter");
    const img = await b.look((await b.saved(/panel/)).bytes);
    assert.equal(img.height, 1200);
    assert.ok(img.width > 1080, `as wide as its longest line (${img.width})`);
    await clean(p);
  },

  "the panel says in one line how things are set, and opens it into the switches": async (b) => {
    await b.set({ outputDestination: "clipboard", saveToGallery: true, magnifier: "off", adjustFirst: false, hideLive: false, areaShape: "free", outputFormat: "jpg", outputQuality: 0.9, capturePointer: false });
    const p = await open(b);
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-action="expand"]').click());
    const says = (id) => b.own(p, "qs-guide", (r, id) => { const f = r.querySelector(`[data-fold="${id}"]`); return f && [f.querySelector("b").textContent, f.querySelector(".qs-fold-also").textContent, f.querySelectorAll(".qs-fold-on > .is-on").length, f.lastElementChild.checkVisibility()]; }, id);
    const press = (q) => b.own(p, "qs-guide", (r, q) => r.querySelector(q).click(), q);
    await until("the line", async () => (await says("capture"))?.[2] === 2);
    assert.deepEqual(await says("capture"), ["Copy, Gallery", "Free shape", 2, false]);
    await press('[data-fold="capture"] > .qs-fold-line');
    await press('[data-toggle="download"]');
    await press('[data-toggle="magnifier"]');
    await press('[data-value="16:9"]');
    await until("it to follow what is switched", async () => JSON.stringify(await says("capture")) === JSON.stringify(["Copy, Save, Gallery", "16:9, Magnifier", 4, true]));
    await press('[data-fold="capture"] > .qs-fold-line');
    assert.equal((await says("capture"))[3], false);
    // What works on every page is in view under it, and its options lead back here.
    const bare = '[data-fold="capture"] + section ';
    assert.deepEqual(await b.own(p, "qs-guide", (r, q) => [...r.querySelectorAll(`${q}:is([data-toggle], [data-open])`)].map((e) => e.checkVisibility()), bare), Array(7).fill(true));
    const before = await b.ctl.evaluate(async () => (await chrome.storage.local.get("imageKey")).imageKey ?? false);
    await press(`${bare}[data-toggle="imageKey"]`);
    await until("it to be switched, in the one place it has", () => b.own(p, "qs-guide", (r, was) => [...r.querySelectorAll('[data-toggle="imageKey"]')].map((e) => e.getAttribute("aria-checked")).join() === String(!was), before));
    await press(`${bare}[data-open="videoSpeed"]`);
    await until("its options", async () => !(await b.own(p, "qs-guide", (r, q) => r.querySelector(q).checkVisibility(), bare)));
    await press('[data-tab="settings"]');
    // Settings has nothing folded: every control of it is in view.
    const seen = () => b.own(p, "qs-guide", (r) => [...r.querySelectorAll(".qs-set-all :is([data-toggle], [data-key], [data-range], [data-do])")].map((e) => e.checkVisibility() && e.getBoundingClientRect().width > 20));
    await until("the other tab", async () => (await seen()).length === 19);
    assert.ok((await seen()).every(Boolean));
    await press('[data-key="captureDelay"] > [data-value="3"]');
    await until("the delay to be kept", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("captureDelay")).captureDelay === 3));
  },

  "the menu leaves with the first press, and Space moves the area": async (b) => {
    const p = await open(b);
    // The panel is open and one of its keys was used last.
    await b.own(p, "qs-guide", (root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900); // unfolded
    await b.own(p, "qs-guide", (root) => root.querySelector(".qs-fold-line").click());
    await sleep(600);
    const at = await b.own(p, "qs-guide", (root) => {
      const r = root.querySelector('[data-toggle="magnifier"]').getBoundingClientRect();
      return [r.x + 20, r.y + r.height / 2];
    });
    await p.mouse.click(...at);
    await p.keyboard.press(" "); // still on the switch: it answers
    await p.mouse.move(100, 300);
    await p.keyboard.down(" "); // on the page: it does not
    await p.keyboard.up(" ");
    assert.equal(await p.evaluate(() => scrollY), 0, "and the page stays where it is");
    await drag(p, [90, 440], [350, 580], { release: false });
    await until("the menu gone", () => p.evaluate(() => !document.querySelector("#qs-guide-host")), 600);
    await p.keyboard.down(" ");
    await p.mouse.move(360, 590, { steps: 3 });
    await until("the word Move", async () => /Move/.test(await shown(p, b, ".qs-hud")));
    await p.keyboard.up(" ");
    await p.mouse.up();
    const img = await b.look((await b.saved()).bytes, [[0, 0], [239, 119], [241, 60]]);
    assert.deepEqual([img.width, img.height], [260, 140]);
    assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN) && !near(img.at[2], GREEN), "ten pixels on, both ways");
    await clean(p);
  },

  "while adjusting, Space moves and the keys show a hand": async (b) => {
    await b.set({ adjustFirst: true });
    const p = await open(b);
    await drag(p, [90, 440], [350, 580]);
    await until("the keys", () => shown(p, b, ".qs-hud-keys"));
    await sleep(400);
    const key = await b.own(p, "qs-ovl", (root) => {
      const r = root.querySelector(".qs-hud-keys button").getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    const cursor = () => p.evaluate((x, y) => {
      const root = document.elementFromPoint(x, y).shadowRoot;
      return getComputedStyle(root.elementFromPoint(x, y)).cursor;
    }, ...key);
    await p.mouse.move(...key);
    assert.equal(await cursor(), "pointer");
    await p.mouse.move(700, 200); // away from the area
    await p.keyboard.down(" ");
    await drag(p, [700, 200], [710, 210]);
    await p.keyboard.up(" ");
    await p.keyboard.press("Enter");
    const img = await b.look((await b.saved()).bytes, [[0, 0], [241, 60]]);
    assert.deepEqual([img.width, img.height], [260, 140]);
    assert.ok(near(img.at[0], GREEN) && !near(img.at[1], GREEN));
  },

  "an adjusted area can be pinned where it is, or annotated": async (b) => {
    await b.set({ adjustFirst: true });
    const p = await open(b);
    await drag(p, [90, 440], [350, 580]);
    await until("the pin key", () => press(p, b, "Pin"));
    const box = await until("the pin", () => b.own(p, "qs-pin", (root) => root.querySelector("canvas")?.getBoundingClientRect().toJSON()));
    await sleep(700);
    const now = await b.own(p, "qs-pin", (root) => root.querySelector("canvas").getBoundingClientRect().toJSON());
    assert.deepEqual([now.x, now.y, now.width, now.height].map(Math.round), [90, 440, 260, 140], JSON.stringify(box));
    await b.status(p, /Pinned/);
    await sleep(600);
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [500, 200], [700, 300]);
    await until("the Studio key", () => press(p, b, "Annotate"));
    await until("the Studio", () => p.evaluate(() => !!document.querySelector("#swiftselect-annotate-root canvas")), 12000);
  },

  "the magnifier shows the pixel and its colour": async (b) => {
    const p = await open(b);
    await p.mouse.move(110, 460);
    await sleep(200);
    assert.ok(!(await shown(p, b, ".qs-lens")), "not unless it is asked for");
    await b.set({ magnifier: "on" });
    await p.mouse.move(110, 460);
    await p.mouse.move(120, 470, { steps: 2 });
    await until("the lens", async () => /^120, 470#0A7D4F$/.test((await shown(p, b, ".qs-lens")) || ""));
    await p.mouse.move(500, 20);
    await until("the header's colour", async () => /#102030/.test((await shown(p, b, ".qs-lens")) || ""));
    await b.set({ magnifier: "off" });
    await p.mouse.move(120, 470, { steps: 2 });
    await until("no lens", async () => !(await shown(p, b, ".qs-lens")));
    await p.keyboard.press("Escape");
  },

  "pinned, the toolbar stays in its tab while that is on the site: after a reload and on its next page; another site ends it": async (b) => {
    const p = await open(b);
    const bar = (what, on = p) => b.own(on, "qs-guide", what).catch(() => null);
    const none = (on = p) => on.evaluate(() => !document.querySelector("#qs-guide-host"));
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(700);
    await bar((root) => root.querySelector('[data-tab="media"]').click());
    await bar((root) => root.querySelector(".qs-peek-stay").click());
    await sleep(900);
    assert.ok(await bar((root) => !!root.querySelector(".qs-grow-in")), "the media are used beside the page: they stay open");
    const from = await bar((root) => { const r = root.querySelector(".qs-guide-buttons").getBoundingClientRect(); return [r.x + 3, r.y + r.height / 2, r.x]; });
    await drag(p, from.slice(0, 2), [from[0] - 150, from[1] + 40]);
    await sleep(500);
    const at = () => bar((root) => { const r = root.querySelector(".qs-guide").getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; });
    const was = await at();
    const there = () => until("the toolbar with its panel", () => bar((root) => !!root.querySelector(".qs-grow-in") && !root.querySelector(".qs-stay.is-away") && root.querySelector('.qs-panel-tab[aria-selected="true"]')?.dataset.tab === "media"));
    const same = async () => { await sleep(900); const now = await at(); assert.ok(near(now, was, 3), `${now}, was ${was}`); };
    await p.reload();
    await there();
    await same();
    assert.ok(await p.evaluate(() => !document.querySelector("[data-qs-role=qs-ovl], #qs-cursor-style")), "at rest");
    await p.goto("http://lab.example/words.html");
    await there();
    await same();
    const second = await b.open("lab.example/media.html");
    await sleep(700);
    assert.ok(await none(second), "another tab of the site is not pinned");
    await second.close();
    await p.bringToFront();
    await p.goto("http://strict.example/lab.html");
    await sleep(900);
    assert.ok(await none(), "not on another site");
    await p.goBack();
    await sleep(1200);
    assert.ok(await none(), "back again it is forgotten");
    await p.goto("http://lab.example/lab.html");
    await sleep(900);
    assert.ok(await none());
  },

  "pinned from the Capture tab the panel folds; opened again it stays until the page is pressed, the media until they are shut": async (b) => {
    const p = await open(b);
    const bar = (what) => b.own(p, "qs-guide", what).catch(() => null);
    const opened = () => bar((root) => !!root.querySelector(".qs-grow-in"));
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(700);
    await bar((root) => root.querySelector('[data-tab="capture"]').click());
    await bar((root) => root.querySelector(".qs-peek-stay").click());
    await until("the panel to fold", async () => (await opened()) === false);
    await sleep(700);
    assert.ok(await bar((root) => !!root.querySelector(".qs-select") && !root.querySelector(".qs-stay.is-away")), "and the bar is pinned");
    await p.reload();
    await until("the bar", () => bar((root) => !!root.querySelector(".qs-select")));
    await sleep(700);
    assert.equal(await opened(), false, "folded it was, folded it comes");
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await until("the panel", opened);
    await p.mouse.click(200, 560);
    await until("a press on the page to fold it", async () => (await opened()) === false);
    await sleep(700);
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await until("the panel", opened);
    await bar((root) => root.querySelector('[data-tab="media"]').click());
    await sleep(400);
    await p.mouse.click(200, 560);
    const other = await b.open("lab.example/words.html");
    await sleep(300);
    await other.close();
    await p.bringToFront();
    await p.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
    await sleep(600);
    assert.ok(await opened(), "a press on the page and another tab leave the media open");
    await p.reload();
    await until("the panel again", opened);
    await bar((root) => root.querySelector('[data-action="stay"]').click());
    await until("it gone", () => p.evaluate(() => !document.querySelector("#qs-guide-host")));
    await p.reload();
    await sleep(900);
    assert.ok(await p.evaluate(() => !document.querySelector("#qs-guide-host")), "let go, it does not come again");
  },

  "a pinned toolbar leaves the page alone, keeps its panel, and chooses an area by its Select key": async (b) => {
    const p = await open(b);
    const bar = (what, ...args) => b.own(p, "qs-guide", what, ...args);
    const back = () => until("the toolbar again, with its panel", () => bar((root) => !root.host.inert && !root.querySelector(".qs-hiding") && !root.querySelector(".qs-stay.is-away") && !!root.querySelector(".qs-grow-in")).catch(() => false)).then(() => sleep(900)); // the media are a frame that loads anew: a click sent meanwhile gets lost in it
    const gone = () => until("no toolbar", () => p.evaluate(() => !document.querySelector("#qs-guide-host")));
    const atRest = () => p.evaluate(() => !document.querySelector("[data-qs-role=qs-ovl], #qs-cursor-style"));
    const lit = () => bar((root) => [...root.querySelectorAll('.qs-guide-buttons > [data-mode][aria-pressed="true"]')].map((k) => k.dataset.action).join());
    const tab = () => bar((root) => root.querySelector('.qs-panel-tab[aria-selected="true"]')?.dataset.tab);
    assert.ok(await bar((root) => !root.querySelector(".qs-select")), "an open toolbar chooses by itself");
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900);
    await bar((root) => root.querySelector('[data-tab="media"]').click());
    await bar((root) => root.querySelector(".qs-peek-stay").click());
    assert.equal(await bar((root) => root.querySelector(".qs-peek-stay").getAttribute("aria-pressed")), "true");
    assert.ok(await atRest(), "no crosshair and nothing over the page");
    assert.equal(await bar((root) => root.querySelector('[data-action="capture-visible"]').nextElementSibling.dataset.action), "select");
    // The page is the person's: its presses and keys go through, and the panel stays.
    await p.evaluate(() => { window.heard = []; for (const type of ["click", "keydown"]) document.addEventListener(type, (e) => window.heard.push(e.key || type)); });
    await p.mouse.click(200, 500);
    await p.keyboard.press("a");
    await p.keyboard.press("Escape");
    assert.deepEqual(await p.evaluate(() => window.heard), ["click", "a", "Escape"]);
    await sleep(700);
    assert.equal(await tab(), "media", "still open");
    // One area after another, neither the toolbar nor the message in them.
    for (const to of [[350, 580], [330, 560]]) {
      await b.tap(p, "[data-action=select]");
      await until("the crosshair", async () => !(await atRest()));
      assert.equal(await lit(), "select");
      await drag(p, [90, 440], to);
      const img = await b.look((await b.saved()).bytes, [[10, 10], [200, 100]]);
      assert.deepEqual([img.width, img.height], [to[0] - 90, to[1] - 440]);
      assert.ok(near(img.at[0], GREEN) && near(img.at[1], GREEN));
      await back();
      assert.equal(await tab(), "media", "on the tab it was on");
      assert.ok(await atRest());
      assert.equal(await lit(), "");
    }
    // Put down again by its key, and by Escape; Text works the same way.
    for (const off of [() => b.tap(p, "[data-action=select]"), () => p.keyboard.press("Escape")]) {
      await b.tap(p, "[data-action=select]");
      await until("the crosshair", async () => !(await atRest()));
      await off();
      await until("rest", atRest);
      assert.equal(await tab(), "media");
    }
    await bar((root) => root.querySelector('[data-action="capture-text"]').click());
    await until("text", async () => (await lit()) === "capture-text");
    await p.keyboard.press("Escape");
    await until("rest", atRest);
    await back();
    // The window as it is: nothing of ours is in it.
    await sleep(300);
    await bar((root) => root.querySelector('[data-action="capture-visible"]').click());
    const whole = await b.saved(/visible/);
    await back();
    const plain = await b.look(whole.bytes, [[700, 60], [640, 660]]);
    // Shut by hand it stays shut; the pin on the bar puts it all away.
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await until("the bar alone", () => bar((root) => !root.querySelector(".qs-grow")));
    await bar((root) => root.querySelector('[data-action="capture-visible"]').click());
    await b.saved(/visible/);
    await until("the toolbar again", () => bar((root) => !!root.querySelector(".qs-select")).catch(() => false));
    await sleep(500);
    assert.ok(await bar((root) => !root.querySelector(".qs-grow")), "without the panel");
    await bar((root) => root.querySelector('[data-action="stay"]').click());
    await gone();
    await sleep(700);
    await gone();
    await b.run("lab", "visible");
    const other = await b.look((await b.saved(/visible/)).bytes, [[700, 60], [640, 660]]);
    assert.deepEqual(plain.at, other.at);
    await sleep(600);
    await gone();
    await clean(p);
  },

  "the toolbar is arranged by hand, only when asked for, and set back": async (b) => {
    const p = await open(b);
    const bar = (what, ...args) => b.own(p, "qs-guide", what, ...args);
    const keys = () => bar((root) => [...root.querySelectorAll(".qs-bar-key")].map((k) => k.dataset.action));
    const kept = () => b.ctl.evaluate(async () => (await chrome.storage.local.get("barKeys")).barKeys);
    const at = (sel) => bar((root, sel) => {
      const r = root.querySelector(sel).getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, sel);
    const click = (sel) => bar((root, sel) => root.querySelector(sel).click(), sel);
    const START = ["capture-visible", "capture-full", "capture-text", "annotate", "images", "videos", "record"];
    // By accident: a drag that begins on a key moves the bar, no key.
    const [x, y] = await at('[data-action="annotate"]');
    await drag(p, [x, y], [x - 200, y + 60]);
    assert.deepEqual(await keys(), START);
    await click('[data-action="expand"]');
    await sleep(900);
    assert.ok(await bar((root) => root.querySelectorAll('[data-key="side"]').length === 1 && !root.querySelector('[data-key="gallery"]') && root.querySelector(".qs-peek-side").checkVisibility()), "the side panel's key and the Gallery's tab are there already");
    assert.deepEqual(await bar((root) => [...root.querySelectorAll(".qs-pn-area b")].map((x) => x.textContent)), ["Own Picture", "Gallery", "Converter", "Arrange"], "places to go to come last");
    await click('[data-do="arrange"]');
    await sleep(700);
    assert.ok(await bar((root) => !!root.querySelector('[data-key="convert"]') && !!root.querySelector('[data-key="gallery"]')), "now they can be put on the bar");
    // Up from the panel, before the Studio.
    const to = await at('[data-action="annotate"]');
    await drag(p, await at('[data-key="convert"]'), [to[0] - 12, to[1]], { steps: 12 });
    await sleep(500);
    const now = ["capture-visible", "capture-full", "capture-text", "convert", "annotate", "images", "videos", "record"];
    assert.deepEqual(await keys(), now);
    assert.deepEqual(await kept(), now);
    assert.ok(await bar((root) => !root.querySelector('[data-key="convert"]')), "it left the panel");
    // Let go over the page, it goes back; the locked one does not move at all.
    await drag(p, await at('[data-action="record"]'), [100, 650], { steps: 8 });
    await sleep(500);
    await drag(p, await at('[data-action="capture-visible"]'), await at('[data-key="several"]'), { steps: 8 });
    await sleep(500);
    assert.deepEqual(await keys(), now);
    // Down into the panel, and by a press.
    await drag(p, await at('[data-action="annotate"]'), await at('[data-key="several"]'), { steps: 12 });
    await sleep(500);
    await p.mouse.click(...(await at('[data-action="capture-full"]')));
    await sleep(500);
    assert.deepEqual(await keys(), ["capture-visible", "capture-text", "convert", "images", "videos", "record"]);
    assert.ok(await bar((root) => !!root.querySelector('[data-key="annotate"]') && !!root.querySelector('[data-key="capture-full"]')));
    assert.ok(await p.evaluate(() => !document.querySelector("#swiftselect-annotate-root")), "no key did its work");
    // Esc leaves arranging, then the panel; the next toolbar has the same keys.
    await p.keyboard.press("Escape");
    await sleep(600);
    assert.ok(await bar((root) => !!root.querySelector(".qs-peek-drawer") && !root.querySelector(".qs-arrange, .qs-move-mark")));
    assert.equal(await bar((root) => root.activeElement?.dataset.do), "arrange", "the key that began it has the focus again");
    await p.keyboard.press("Escape");
    await sleep(600);
    await p.keyboard.press("Escape");
    await until("no toolbar", () => p.evaluate(() => !document.querySelector("#qs-guide-host")));
    await b.run("lab", "region");
    await b.toolbar(p);
    assert.deepEqual(await keys(), ["capture-visible", "capture-text", "convert", "images", "videos", "record"]);
    await click('[data-action="expand"]');
    await sleep(900);
    await click('[data-do="arrange"]');
    await sleep(500);
    // The small minus takes its key off, the plus puts it on: also where they stick out of it.
    const corner = (sel) => bar((root, sel) => {
      const r = root.querySelector(sel).getBoundingClientRect();
      return [r.right - 2, r.top + 3];
    }, sel);
    await p.mouse.click(...(await corner('[data-action="record"] > .qs-move-mark')));
    await sleep(600);
    assert.ok(!(await keys()).includes("record"), "the minus");
    await p.mouse.click(...(await corner('[data-key="record"] > .qs-move-mark')));
    await sleep(600);
    assert.equal((await keys()).at(-1), "record", "the plus");
    // The Gallery's key stands there as every other one, also with the panel open.
    await click('[data-set="teach"]');
    await sleep(500);
    await p.mouse.click(...(await corner('[data-key="gallery"] > .qs-move-mark')));
    await sleep(600);
    assert.equal((await keys()).at(-1), "gallery");
    await click('[data-do="done"]');
    await sleep(700);
    assert.ok(await bar((root) => root.querySelector('[data-action="gallery"]').offsetWidth > 40), "the Gallery is on the bar");
    await click('[data-do="arrange"]');
    await sleep(700);
    await click('[data-set="design"]');
    await sleep(500);
    assert.deepEqual(await keys(), ["capture-visible", "capture-full", "images", "videos", "annotate", "convert"], "a bar ready made");
    assert.deepEqual(await kept(), await keys());
    await click('[data-set="all"]');
    await sleep(500);
    assert.deepEqual(await keys(), START);
    for (let i = 0; i < 3; i++) {
      await p.keyboard.press("Escape"); // arranging, the panel, the toolbar
      await sleep(600);
    }
    await clean(p);
  },

  "the toolbar opens as it stays: nothing in it comes, goes or slides": async (b) => {
    const p = await b.open("lab.example/lab.html");
    const opens = async (keys) => {
      await p.evaluate(() => {
        window.layouts = new Set();
        const until = performance.now() + 1100;
        (function look() {
          const bar = document.querySelector("#qs-guide-host")?.shadowRoot.querySelector(".qs-guide-buttons");
          if (bar) window.layouts.add([...bar.children].filter((k) => k.offsetWidth).map((k) => `${k.dataset.action} ${k.offsetLeft} ${k.offsetWidth}`).join(", "));
          if (performance.now() < until) requestAnimationFrame(look);
        })();
      });
      await b.run("lab", "region");
      await sleep(1300);
      const seen = await p.evaluate(() => [...window.layouts]);
      assert.equal(seen.length, 1, seen.join("\n"));
      if (keys) assert.deepEqual(seen[0].split(", ").map((k) => k.split(" ")[0]), keys);
      await p.keyboard.press("Escape");
      await sleep(400);
    };
    const usual = ["capture-visible", "capture-full", "capture-text", "annotate", "images", "videos", "record", "expand"];
    await opens(usual);
    await b.ctl.evaluate(() => chrome.storage.local.set({ steps: Array(2).fill({ do: "picture", rect: { x: 90, y: 440, width: 260, height: 140 }, at: Date.now() }) }));
    await opens(["again", "again-off", ...usual.filter((k) => k !== "record")]); // half of the window has no room for the last
    await p.setViewport({ width: 420, height: 700 });
    await b.ctl.evaluate(() => chrome.storage.local.remove("steps"));
    await opens(null); // some of them: what has room in half of it
  },

  "the bar: two words at most, never more than half of the window, and the offered spot can be put away": async (b) => {
    await b.ctl.evaluate(() => chrome.storage.local.remove("steps"));
    const p = await b.open("lab.example/lab.html");
    const bar = (fn) => b.own(p, "qs-guide", fn);
    const now = () => bar((r) => ({ wide: r.querySelector(".qs-guide").offsetWidth, words: [...r.querySelectorAll(".qs-guide-buttons > *")].filter((k) => k.offsetWidth && (k.matches(".qs-wide:not(.is-lent)") || k.matches(".is-told"))).map((k) => k.dataset.action) }));
    const holds = async (what, width) => {
      await sleep(700);
      const { wide, words } = await now();
      assert.ok(wide <= width / 2 + 1, `${what} at ${width}: ${wide}`);
      assert.ok(words.length <= 2, `${what} at ${width}: ${words}`);
      return words;
    };
    const opens = async () => (await b.run("lab", "region"), await b.toolbar(p));
    for (const width of [1864, 1280, 1000, 760, 500]) {
      await p.setViewport({ width, height: 700 });
      await opens();
      await holds("plain", width);
      await b.tap(p, "[data-action=capture-text]");
      await holds("text", width);
      await p.keyboard.press("Escape");
      await sleep(400);
      await b.ctl.evaluate(() => chrome.storage.local.set({ steps: Array(2).fill({ do: "picture", rect: { x: 90, y: 200, width: 160, height: 140 }, at: Date.now() }) }));
      await opens();
      const words = await holds("offered", width);
      assert.ok(!words.length || words.join() === "again", `only the offer speaks: ${words}`);
      await bar((r) => r.querySelector(".qs-again-off").click());
      await until("it to go", () => bar((r) => !r.querySelector(".qs-again, .qs-again-off")));
      await holds("put away", width);
      assert.equal(await b.ctl.evaluate(async () => (await chrome.storage.local.get("steps")).steps?.length || 0), 0);
      await p.keyboard.press("Escape");
      await sleep(400);
      await opens();
      assert.ok(await bar((r) => !r.querySelector(".qs-again")), "nor is it offered again");
      await p.keyboard.press("Escape");
      await sleep(400);
    }
  },

  "a spot taken twice is offered as one key, does the same again, and goes when something else is done": async (b) => {
    await b.ctl.evaluate(() => chrome.storage.local.remove("steps"));
    const p = await b.open(LAB);
    const again = () => b.own(p, "qs-guide", (root) => root.querySelector(".qs-again")?.getAttribute("aria-label") || "");
    for (let i = 0; i < 2; i++) {
      await b.run("lab", "region");
      await b.toolbar(p);
      await sleep(400);
      assert.equal(await again(), "", `not after ${i}`);
      await drag(p, [90 + i, 440], [350, 580 - i]);
      await b.saved();
      await sleep(300);
    }
    await b.run("lab", "region");
    await b.toolbar(p);
    assert.equal(await until("the key", again), "Same Spot Again");
    await b.own(p, "qs-guide", (root) => root.querySelector(".qs-again").click());
    const img = await b.look((await b.saved()).bytes, [[10, 10]]);
    assert.deepEqual([img.width, img.height], [259, 139]);
    assert.ok(near(img.at[0], GREEN));
    // Anything else, even another way to capture done twice, and it is gone.
    await sleep(300);
    for (let i = 0; i < 2; i++) {
      await b.run("lab", "visible");
      await b.saved();
      await sleep(300);
    }
    await b.run("lab", "region");
    await b.toolbar(p);
    await sleep(500);
    assert.equal(await again(), "");
    await b.ctl.evaluate(() => chrome.storage.local.remove("steps"));
    await p.keyboard.press("Escape");
    await clean(p);
  },

  "a pinned toolbar waits for the Studio, for a selection called off, and is let go on the bar": async (b) => {
    const p = await open(b);
    const bar = (what, ...args) => b.own(p, "qs-guide", what, ...args);
    const there = () => p.evaluate(() => !!document.querySelector("#qs-guide-host"));
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900);
    await bar((root) => root.querySelector(".qs-peek-stay").click()); // from the Capture tab: its panel folds by itself
    await sleep(900);
    await b.run("lab", "annotate");
    const studio = () => p.evaluate(() => !!document.querySelector("#swiftselect-annotate-root canvas"));
    await until("the Studio", studio, 12000);
    await sleep(900);
    assert.ok(!(await there()), "not over the Studio");
    await p.keyboard.press("Escape");
    await until("the toolbar after it", there);
    await sleep(500);
    // Esc in the middle of an area is about the area.
    await b.tap(p, "[data-action=select]");
    await drag(p, [90, 440], [350, 580], { release: false });
    await p.keyboard.press("Escape");
    await p.mouse.up();
    await b.status(p, /Canceled/);
    await until("the toolbar after that", there);
    await sleep(500);
    // Pinned: two keys in two parts, and only those two have their words, where half of the window has room for them.
    const pairs = () => bar((root) => [...root.querySelectorAll(".is-paired")].map((k) => k.dataset.action));
    const worded = () => bar((root) => [...root.querySelectorAll(".qs-guide-buttons > .qs-wide")].map((k) => k.dataset.action));
    assert.deepEqual(await pairs(), ["capture-visible", "images", "stay"]);
    const size = await p.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    await p.setViewport({ ...size, width: 1600 });
    await until("their words", async () => (await worded()).join() === "capture-visible,select");
    await p.setViewport(size);
    await sleep(400);
    // Let go with a tool in use, the tool and the toolbar go on.
    await b.tap(p, "[data-action=capture-text]");
    await sleep(600);
    await b.tap(p, "[data-action=stay]");
    await sleep(900);
    assert.ok(await bar((root) => root.querySelector('[data-action="capture-text"]').getAttribute("aria-pressed") === "true" && !root.querySelector(".qs-select") && !!root.querySelector('[data-action="text-main"]')), "Text goes on");
    await b.tap(p, "[data-action=capture-text]");
    await sleep(500);
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900);
    await bar((root) => root.querySelector(".qs-peek-stay").click());
    await until("pinned again", () => bar((root) => !!root.querySelector(".qs-select") && !root.querySelector(".qs-grow")));
    await sleep(500);
    // Let go in its panel, it is an open toolbar like any other: a drag takes an area.
    await bar((root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900);
    await bar((root) => root.querySelector(".qs-peek-stay").click());
    await until("its two keys to go", () => bar((root) => root.querySelector(".qs-stay").matches(".is-away") && !root.querySelector(".qs-select")));
    await sleep(500);
    await drag(p, [90, 440], [350, 580]);
    await b.saved();
    await sleep(900);
    assert.ok(!(await there()), "once let go it stays away");
    await clean(p);
  },

  "every tab of the panel fits in it, a long row of captures too": async (b) => {
    await b.ctl.evaluate(async () => {
      const { addCapture } = await import("/src/storage.js");
      for (let i = 0; i < 9; i++) {
        const c = new OffscreenCanvas(900, 400);
        c.getContext("2d").fillRect(0, 0, 90 * i, 400);
        await addCapture({ blob: await c.convertToBlob(), title: `Capture ${i}`, url: "https://x.example", type: "visible", width: 900, height: 400, createdAt: Date.now() - i });
      }
    });
    const p = await b.open("northbound.example/journal.html");
    await b.run("journal", "region");
    await b.toolbar(p);
    await b.peek(p);
    await until("the captures", () => b.own(p, "qs-guide", (root) => root.querySelectorAll(".qs-peek-card:not(.is-loading)").length > 5));
    for (const tab of ["gallery", "capture", "settings", "gallery"]) {
      await b.own(p, "qs-guide", (root, tab) => root.querySelector(`[data-tab="${tab}"]`).click(), tab);
      await sleep(900);
      const out = await b.own(p, "qs-guide", (root) => {
        const panel = root.querySelector(".qs-guide").getBoundingClientRect();
        return [...root.querySelectorAll(".qs-panel-tab, .qs-peek-open, .qs-pane:not([hidden]) :is(.qs-pn-tool, .qs-pn-sheet)")]
          .filter((x) => x.offsetWidth)
          .filter((x) => x.getBoundingClientRect().right > panel.right - 8 || x.getBoundingClientRect().left < panel.left + 8)
          .map((x) => x.textContent.trim());
      });
      assert.deepEqual(out, [], `on ${tab}`);
    }
  },

  "the picture in the message is dragged into the page": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.evaluate(() => {
      window.got = [];
      addEventListener("dragover", (e) => e.preventDefault());
      addEventListener("drop", (e) => (e.preventDefault(), got.push(...e.dataTransfer.files)));
    });
    await b.run("lab", "region");
    await b.toolbar(p);
    await drag(p, [100, 100], [300, 220]);
    await b.saved();
    await b.status(p, /Saved/);
    const tile = await until("the picture on it", () => b.own(p, "qs-status", (root) => {
      const r = root.querySelector(".ss-toast-tile.has-picture")?.getBoundingClientRect();
      return r && [r.x + r.width / 2, r.y + r.height / 2];
    }));
    await drag(p, tile, [500, 200], { steps: 10 });
    const file = await until("the file on the page", () => p.evaluate(async () => {
      if (!got[0]) return null;
      const { width, height } = await createImageBitmap(got[0]);
      return [got.length, got[0].name, got[0].type, width, height];
    }));
    assert.match(file[1], /\.png$/);
    assert.deepEqual([file[0], ...file.slice(2)], [1, "image/png", 200, 120]);
    await until("the message to go", () => b.own(p, "qs-status", (root) => root.host.style.display === "none"));
  },
};
