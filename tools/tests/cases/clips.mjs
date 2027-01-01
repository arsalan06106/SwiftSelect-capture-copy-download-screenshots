// The clipboard at the edge of the page.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PACKED } from "../../store-assets/lib.mjs";
import { drag, near, sleep, start, until } from "../kit.mjs";
import { pinArea, press } from "./pin.mjs";

const LAB = "lab.example/lab.html";
const glass = (p) =>
  p.evaluate(() => {
    const host = document.querySelector('[data-qs-role="qs-clips"]');
    const el = host?.shadowRoot.querySelector(".clip");
    if (!el || host.style.display === "none") return null;
    const r = el.getBoundingClientRect();
    return { state: el.dataset.state, side: el.dataset.side, x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2, seen: host.style.visibility !== "hidden" };
  });
const entries = (b) => b.ctl.evaluate(async () => (await (await import("/src/clips/store.js")).listClips()).map((c) => c.text || c.kind));
const add = (b, text) => b.ctl.evaluate(async (text) => (await import("/src/clips/store.js")).addText(text), text);
const inState = (p, state) => until(`it ${state}`, async () => (await glass(p))?.state === state);
const at = (b, p, sel) => b.own(p, "qs-clips", (root, sel) => { const r = root.querySelector(sel)?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
const click = async (b, p, sel) => p.mouse.click(...(await until(sel, () => at(b, p, sel))));

/** Chrome's own question cannot be answered here: this is what it answered. */
async function answer(b, granted) {
  const worker = await (await b.browser.waitForTarget((t) => t.type() === "service_worker")).worker();
  await worker.evaluate((granted) => {
    chrome.permissions.request = async () => (self.asked = granted);
  }, granted);
}
async function bare(b) {
  await b.fresh();
  await answer(b, false);
  await b.set({ clipShelf: false, clipAll: false });
  await b.ctl.evaluate(async () => {
    await chrome.storage.local.remove(["clipSides", "clipAsked", "clipReadAsked", "clipClosed"]);
    await chrome.storage.local.set({ clipPlace: { side: "right", x: 1, y: 0.5 } }); // as if put there
    const s = await import("/src/clips/store.js");
    for (const c of await s.listClips()) await s.removeClip(c.id);
  });
}
async function openIt(b, p) {
  const { cx, cy } = await glass(p);
  await p.mouse.move(cx, cy);
  await inState(p, "drop");
  await sleep(600);
  await p.mouse.click(...Object.values(await glass(p)).slice(6, 8));
  await inState(p, "open");
  await sleep(700);
}

export const clipboard = {
  "a pin is on the clipboard too, slips onto it at the side, and comes back": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await pinArea(b, p, { l: 100, t: 440, r: 400, b: 640 });
    await until("the glass", () => glass(p));
    assert.deepEqual(await entries(b), ["picture"]);
    const pin = await b.own(p, "qs-pin", (root) => { const r = root.querySelector(".qs-pin").getBoundingClientRect(); return [r.x + 60, r.y + 150]; });
    await drag(p, pin, [3, 400]);
    await until("the pin to go", () => p.evaluate(() => !document.querySelector('[data-qs-role="qs-pin"]')));
    await until("it on that side", async () => (await glass(p)).side === "left");
    assert.deepEqual(await entries(b), ["picture"], "once, not twice");
    await p.mouse.move(500, 300);
    // It may step out once more, to show what has just come.
    const ear = await until("it to rest at the side", async () => {
      await inState(p, "ear");
      await sleep(900);
      const g = await glass(p);
      return g.state === "ear" && g;
    });
    assert.ok(ear.w <= 19.5 && ear.x === 0, `only a sliver of it is there: ${JSON.stringify(ear)}`);
    await openIt(b, p);
    await p.mouse.move(...(await at(b, p, ".clip-row")));
    await sleep(300);
    await click(b, p, '.clip-key[aria-label="Pin it on the page"]');
    await until("the pin", () => p.evaluate(() => !!document.querySelector('[data-qs-role="qs-pin"]')));
  },

  "an entry is copied, and written where someone was typing": async (b) => {
    await bare(b);
    await add(b, "slow train north");
    const p = await b.open(LAB);
    await p.evaluate(() => {
      const field = document.body.appendChild(document.createElement("textarea"));
      field.style.cssText = "position:fixed;left:40px;top:40px;width:300px;height:80px;z-index:99999";
      field.value = "The  climbs";
      field.focus();
      field.setSelectionRange(4, 4);
    });
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    await click(b, p, ".clip-take");
    await until("the text in the field", () => p.evaluate(() => document.querySelector("textarea").value === "The slow train north climbs"));
    assert.equal(await b.clipboardText(p), "slow train north");
    await p.mouse.click(300, 600);
    await until("it to tuck away", async () => (await glass(p)).state !== "open");
  },

  "a press on an entry leaves the cursor in the page's field, which hears nothing of it; a picture is pasted, too": async (b) => {
    await bare(b);
    await add(b, "slow train");
    const p = await b.open(LAB);
    // As chats are built: a label over the field, and a box that shuts when the field loses the keys.
    await p.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;left:40px;top:40px;width:300px;height:60px;z-index:99999;background:#fff"><div id="write" contenteditable="true" style="position:absolute;inset:0"></div><span id="label" style="position:absolute;inset:0">Write a message</span></div>`);
      const field = document.querySelector("#write");
      window.lost = 0;
      window.got = [];
      document.querySelector("#label").addEventListener("mousedown", (e) => { e.preventDefault(); field.focus(); });
      for (const type of ["blur", "focusout"]) document.addEventListener(type, () => window.lost++, true);
      field.addEventListener("paste", (e) => { if (e.clipboardData.files.length) { e.preventDefault(); window.got.push(e.clipboardData.files[0].type); } });
    });
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    await p.mouse.click(120, 70); // on the label
    await sleep(300);
    assert.equal((await glass(p)).state, "open", "a press to write does not put it away");
    const says = () => p.evaluate(() => [document.querySelector("#write").textContent, document.activeElement.id, window.lost]);
    await click(b, p, ".clip-take");
    await until("the words", async () => (await says())[0] === "slow train");
    await sleep(300);
    await click(b, p, ".clip-take");
    await until("them once more, after the first", async () => (await says())[0] === "slow trainslow train");
    await p.keyboard.type("!");
    assert.deepEqual(await says(), ["slow trainslow train!", "write", 0]);
    // Found by its search first: the words go to the page, not into the search.
    await click(b, p, ".clip-seek");
    await p.keyboard.type("slow");
    await sleep(300);
    await click(b, p, ".clip-take");
    await until("them a third time", async () => (await says())[0] === "slow trainslow train!slow train");
    await b.ctl.evaluate(async () => {
      const c = new OffscreenCanvas(300, 200);
      c.getContext("2d").fillRect(0, 0, 300, 200);
      const blob = await c.convertToBlob();
      await (await import("/src/clips/store.js")).addPicture(blob, { width: 300, height: 200 });
    });
    await click(b, p, ".clip-stop").catch(() => {});
    await click(b, p, ".clip-row.is-picture .clip-take");
    await until("the picture", () => p.evaluate(() => window.got.join() === "image/png"));
    assert.equal((await says())[1], "write");
  },

  "Nothing chosen yet: the clipboard is on the page; the open version remembers copies, the one in Chrome's store asks first": async (b) => {
    await bare(b);
    const from = await b.ctl.evaluate(async () => (await import("/src/edition.js")).REMEMBERS);
    await b.ctl.evaluate(() => chrome.storage.local.remove(["clipShelf", "clipAll", "clipAsked", "clipReadAsked"]));
    await sleep(600);
    const p = await b.open(LAB);
    await until("the clipboard on the page", () => b.own(p, "qs-clips", (root) => !!root.querySelector(".clip-ask")));
    const copy = (text) => p.evaluate((text) => {
      const el = document.body.appendChild(document.createElement("p"));
      el.textContent = text;
      getSelection().selectAllChildren(el);
      document.execCommand("copy");
    }, text);
    await copy("Nine lanterns");
    await sleep(900);
    assert.deepEqual(await entries(b), from ? ["Nine lanterns"] : []);
    if (from) return;
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await until("the question", () => b.own(p, "qs-clips", (root) => !root.querySelector(".clip-ask").hidden));
    await sleep(700); // it has come to rest, as for a hand
    await click(b, p, ".clip-yes");
    await until("the setting", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("clipAll")).clipAll === true));
    await copy("Ten lanterns");
    await until("the text", async () => (await entries(b)).includes("Ten lanterns"));
  },

  "who switched it off keeps it off, and it keeps as many as is chosen": async (b) => {
    await bare(b);
    const said = (raw) => b.ctl.evaluate(async (raw) => { const { normalizeSettings } = await import("/src/settings.js"); const { clipShelf, clipAll, clipMost, clipDays } = normalizeSettings(raw); return [clipShelf, clipAll, clipMost, clipDays]; }, raw);
    assert.deepEqual(await said({}), [true, await b.ctl.evaluate(async () => (await import("/src/edition.js")).REMEMBERS), 60, 7]);
    assert.deepEqual(await said({ clipShelf: false }), [false, false, 60, 7]);
    assert.deepEqual(await said({ clipAll: false, clipMost: 200, clipDays: 0 }), [true, false, 200, 0]);
    await b.ctl.evaluate(async () => {
      const s = await import("/src/clips/store.js");
      for (let i = 0; i < 34; i++) await s.addText(`Entry ${i}`);
    });
    assert.equal((await entries(b)).length, 34);
    const g = await b.page("gallery.html#settings");
    await g.waitForSelector('[data-key="clipMost"] [data-value="60"][aria-checked="true"]');
    await g.evaluate(() => document.querySelector('[data-key="clipMost"] [data-value="30"]').click());
    await until("the oldest to go", async () => (await entries(b)).length === 30);
    await g.evaluate(() => document.querySelector('[data-key="clipDays"] [data-value="0"]').click());
    await until("for good", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("clipDays")).clipDays === 0));
    await b.fresh();
  },

  "its papers lie at the side, and the same thing turns into the sign in the drop": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true, clipUsed: Date.now() + 20000 }); // awake for all of this
    const p = await b.open(LAB);
    await inState(p, "ear");
    await sleep(700);
    const body = () => b.own(p, "qs-clips", (root) => { const s = getComputedStyle(root.querySelector(".clip-board")); return [getComputedStyle(root.querySelector(".cb-body")).d, s.rotate, s.scale].join(); });
    const lying = await body();
    const at = await glass(p);
    assert.ok(Math.abs(at.w - 19) < 0.6, String(at.w));
    await p.mouse.move(at.x + at.w / 2, at.y + at.h / 2);
    await inState(p, "drop");
    await sleep(900);
    assert.notEqual(await body(), lying);
    assert.ok((await glass(p)).w > 50, "large enough to hit");
    await p.mouse.move(300, 600);
    await inState(p, "ear");
    await sleep(900);
    assert.equal(await body(), lying);
    await b.fresh();
  },

  "with a yes it is on every page and remembers what is copied: keys half covered, no password fields and no card numbers": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    const say = (text) =>
      p.evaluate((text) => {
        const el = document.body.appendChild(document.createElement("p"));
        el.textContent = text;
        getSelection().selectAllChildren(el);
        document.execCommand("copy");
      }, text);
    await say("before it was asked");
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    await say("still not asked");
    await sleep(300);
    assert.deepEqual(await entries(b), []);
    await click(b, p, ".clip-yes");
    await until("the setting", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("clipAll")).clipAll === true));
    await until("the question to go", () => b.own(p, "qs-clips", (root) => root.querySelector(".clip-ask").hidden));
    await click(b, p, ".clip-more");
    await until("its switch in the menu", () => at(b, p, '.clip-menu:popover-open [data-do="clipAll"][aria-checked="true"]'));
    await p.keyboard.press("Escape");
    await sleep(400);
    await say("Seven valleys");
    await until("the text", async () => (await entries(b)).includes("Seven valleys"));
    const key = "vendor_test_9hT4kQm2WxYb7ZpLc3VnRd";
    await say(key);
    await until("the key", async () => (await entries(b)).includes(key));
    const shown = await until("the key covered", () => b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-row p")].map((e) => e.textContent).find((t) => t.includes("•"))));
    assert.match(shown, /^vendor_test•+$/);
    if (process.env.SHOTS) await sleep(900), await p.screenshot({ path: `${process.env.SHOTS}/covered.png` });
    assert.ok(!(await b.own(p, "qs-clips", (root) => root.innerHTML)).includes("9hT4kQm2"), "the rest of it is nowhere on the page");
    await say("4111 1111 1111 1111");
    await until("it to say no", () => b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-no-thanks")].some((e) => /Card/.test(e.textContent) && e.checkVisibility())));
    await p.evaluate(() => {
      const field = document.body.appendChild(document.createElement("input"));
      field.type = "password";
      field.value = "swordfish";
      field.select();
      document.execCommand("copy");
    });
    await say("Seven valleys");
    await sleep(500);
    assert.deepEqual((await entries(b)).sort(), ["Seven valleys", key]);
    const other = await b.open("tally.example/dash.html");
    await until("it on another page", () => glass(other));
    await b.set({ clipShelf: false });
    await until("it gone there", async () => !(await glass(other)));
    await until("and here", async () => !(await glass(p)));
    assert.equal(await b.ctl.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).filter((s) => s.id === "swiftselect-clipboard").length), 0, "no script is left for new pages");
  },

  "it is dragged, flicked to a side, and in no capture": async (b) => {
    await bare(b);
    await b.set({ outputDestination: "clipboard", clipShelf: true });
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipPlace: { side: "", x: 0.5, y: 0.5 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await sleep(600);
    let now = await glass(p);
    assert.equal(now.state, "drop", "away from the sides it stays a drop");
    const [before] = (await b.look(await p.screenshot(), [[now.cx, now.cy - 14]])).at;
    await b.run("lab", "visible");
    await b.status(p, /Copied/);
    const [taken] = (await b.look(await b.clipboard(p), [[now.cx, now.cy - 14]])).at;
    assert.ok(!near(before, taken, 20), "it is not in the picture");
    await until("it to come back", async () => (await glass(p)).seen);
    now = await glass(p);
    await drag(p, [now.cx, now.cy], [985, 200]);
    await until("it tucked in", async () => (await glass(p)).side === "right");
    await p.mouse.move(300, 500);
    await inState(p, "ear");
    await b.set({ clipShelf: false });
  },

  "each entry is as tall as what is in it, and the card as all of them": async (b) => {
    await bare(b);
    for (const text of ["export const near = (a, b) => {\n  return Math.abs(a - b);\n};", "https://northbound.example/journal/seven-valleys/and/a/longer/way", "slow train"]) await add(b, text);
    const p = await b.open(LAB);
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(900);
    const tall = await b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-row")].map((r) => r.offsetHeight));
    assert.ok(tall[0] < 44 && tall[1] < 44 && tall[2] > 70, `one line, one line, three lines: ${tall}`);
    const card = (await glass(p)).h;
    await add(b, "another one");
    await until("the card to grow", async () => (await glass(p)).h > card + 30).catch(async (e) => { throw new Error(`${e.message} ${card} ${JSON.stringify(await glass(p))} ${JSON.stringify(await entries(b))} rows ${await b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-row")].map((r) => r.offsetHeight))} ask ${await b.own(p, "qs-clips", (root) => root.querySelector(".clip-ask").offsetHeight + " " + innerHeight + " " + root.querySelector(".clip-ask").innerText)}`); });
  },

  "one key puts it to the side it shows; its menu closes it everywhere, and it comes back": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true });
    await add(b, "slow train north");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipPlace: { side: "", x: 0.3, y: 0.5 } }));
    const other = await b.open("tally.example/dash.html");
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(900);
    const [dock, more] = [await at(b, p, ".clip-dock"), await at(b, p, ".clip-more")];
    assert.ok(dock[0] < more[0], "it lies on the left, so the key that puts it there does, too");
    const close = async () => {
      await click(b, p, ".clip-more");
      await sleep(500);
      await click(b, p, '[data-do="close"]');
    };
    await p.mouse.move(...dock, { steps: 3 });
    const ghost = await until("where it will stick", () => b.own(p, "qs-clips", (root) => { const g = root.querySelector(".clip-goo.is-near"); return g && [g.getBoundingClientRect().x]; }));
    assert.ok(ghost[0] < 5, "at the left edge");
    await p.mouse.click(...dock);
    await p.mouse.move(600, 300);
    await inState(p, "ear");
    assert.equal((await glass(p)).side, "left");

    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(900);
    await close();
    await until("it gone elsewhere", async () => !(await glass(other)));
    await sleep(500);
    await click(b, p, ".clip-bye button");
    await inState(p, "open");
    await until("it back elsewhere", () => glass(other));
    await sleep(900);
    await close();
    await until("it gone here", async () => !(await glass(p)), 9000);
    const later = await b.open("northbound.example/journal.html");
    await sleep(500);
    assert.ok(!(await glass(later)), "and on no new page");
    await b.run("journal", "clipboard");
    await inState(later, "open");
    await until("it everywhere again", () => glass(p));

    // Settings says that it is closed, and brings it back.
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipClosed: true }));
    await until("it gone again", async () => !(await glass(p)));
    const g = await b.page("gallery.html#settings");
    const row = () => g.evaluate(() => [document.querySelector("#clip-shelf")?.getAttribute("aria-checked"), document.querySelector("#clip-closed")?.checkVisibility()]);
    await until("the word about it", async () => String(await row()) === "false,true");
    await g.evaluate(() => document.querySelector("#clip-shelf").click());
    await until("it back", () => glass(p));
    await until("the switch on", async () => String(await row()) === "true,false");
  },

  "pinned it stays open on every page, until it is let go": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true });
    await add(b, "slow train north");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipPlace: { side: "", x: 0.7, y: 0.5 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(800);
    await click(b, p, ".clip-pin");
    await p.mouse.click(120, 620);
    await p.keyboard.press("Escape");
    await sleep(400);
    assert.equal((await glass(p)).state, "open", "neither the page nor Escape puts it away");
    const other = await b.open("tally.example/dash.html");
    await inState(other, "open");
    await click(b, other, ".clip-pin");
    await other.mouse.click(120, 620);
    await inState(other, "drop");
    await p.bringToFront();
    await until("it let go here, too", async () => (await glass(p)).state !== "open");
    await b.set({ clipShelf: false });
  },

  "it is thrown away into the trash blob, and undone": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true });
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipPlace: { side: "", x: 0.5, y: 0.3 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await sleep(600);
    const bin = () => b.own(p, "qs-clips", (root) => { const r = root.querySelector(".clip-bin-body")?.getBoundingClientRect(); return r?.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; });
    const { cx, cy } = await glass(p);
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(cx + 30, cy + 60, { steps: 5 });
    const mouth = await until("the blob to come up", bin);
    await sleep(500);
    await p.mouse.move(...mouth, { steps: 12 });
    await until("its lid open", () => b.own(p, "qs-clips", (root) => !!root.querySelector(".clip-bin.is-near")));
    await p.mouse.up();
    await inState(p, "bye");
    assert.equal(await b.ctl.evaluate(async () => (await chrome.storage.local.get("clipClosed")).clipClosed), true);
    const kept = await b.ctl.evaluate(async () => (await chrome.storage.local.get("clipPlace")).clipPlace);
    assert.deepEqual([kept.side, kept.x, kept.y], ["", 0.5, 0.3], "its place is not lost");
    await sleep(700);
    await click(b, p, ".clip-bye button");
    await inState(p, "open");
    await sleep(700);

    // An entry goes the same way, and only the entry.
    await add(b, "slow train north");
    await until("the entry", () => at(b, p, ".clip-row"));
    await sleep(700);
    await b.own(p, "qs-clips", (root) => {
      const data = new DataTransfer();
      const send = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data }));
      send(root.querySelector(".clip-row"), "dragstart");
      send(root.querySelector(".clip-bin"), "dragover");
      send(root.querySelector(".clip-bin"), "drop");
      send(root.querySelector(".clip-row"), "dragend");
    });
    await until("it gone", async () => !(await entries(b)).length);
    assert.equal((await glass(p)).state, "open");
    await b.set({ clipShelf: false });
  },

  "dragged out, words keep their lines": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true });
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipPlace: { side: "", x: 0.8, y: 0.3 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    const text = "First line\nSecond line\n\nAfter a gap";
    await add(b, text);
    await p.evaluate(() => (document.body.insertAdjacentHTML("afterbegin", '<div id="rich" contenteditable="true" style="position:fixed;z-index:9;left:10px;top:10px;width:260px;height:120px;background:#fff"></div><textarea id="plain" style="position:fixed;z-index:9;left:10px;top:150px;width:260px;height:120px"></textarea>')));
    await openIt(b, p);
    await until("the entry", () => b.own(p, "qs-clips", (root) => !!root.querySelector(".clip-row")));
    for (const id of ["rich", "plain"]) {
      await b.own(p, "qs-clips", (root, id) => {
        const data = new DataTransfer();
        const send = (el, type, at = {}) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, ...at }));
        const to = document.getElementById(id);
        const r = to.getBoundingClientRect();
        const at = { clientX: r.x + 20, clientY: r.y + 14 };
        send(root.querySelector(".clip-row"), "dragstart");
        send(to, "dragover", at);
        send(to, "drop", at);
        send(root.querySelector(".clip-row"), "dragend");
      }, id);
    }
    assert.equal(await p.evaluate(() => document.querySelector("#plain").value), text);
    const lines = await p.evaluate(() => document.querySelector("#rich").innerText.split("\n").map((l) => l.trim()).filter(Boolean));
    assert.deepEqual(lines, ["First line", "Second line", "After a gap"]);
    await b.set({ clipShelf: false });
  },

  "what is captured falls in as a drop, from where it was taken": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true, clipAll: true, outputDestination: "clipboard" });
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipReadAsked: true, clipPlace: { side: "", x: 0.9, y: 0.2 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await sleep(500);
    await p.evaluate(() => {
      window.seen = [];
      const root = document.querySelector('[data-qs-role="qs-clips"]').shadowRoot;
      new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains("clip-fall") && window.seen.push(n.querySelector(".clip-fall-face")?.getBoundingClientRect().x)))).observe(root, { childList: true });
    });
    await b.run("lab", "region");
    await sleep(500);
    await drag(p, [100, 460], [380, 640]);
    await until("the drop", () => p.evaluate(() => window.seen.length === 1));
    await until("it there", async () => (await entries(b)).join() === "picture");
    await until("the drop to be gone", () => p.evaluate(() => !document.querySelector('[data-qs-role="qs-clips"]').shadowRoot.querySelector(".clip-fall")));
    await b.set({ clipShelf: false, clipAll: false });
  },

  "a copied link is shown as a link, and nothing flies when that is switched off": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true, clipAll: true, clipFly: false, outputDestination: "clipboard" });
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipAsked: true, clipReadAsked: true, clipPlace: { side: "", x: 0.9, y: 0.2 } }));
    const p = await b.open(LAB);
    await until("the glass", () => glass(p));
    await sleep(500);
    const sign = () => b.own(p, "qs-clips", (root) => root.querySelector(".clip.is-news .clip-news .ssi")?.dataset.i);
    await add(b, "https://northbound.example/journal");
    await until("the link's sign", async () => (await sign()) === "link");
    await sleep(2200);
    await add(b, "slow train north");
    await until("the sign of words", async () => (await sign()) === "words");
    await p.evaluate(() => {
      window.flew = 0;
      const root = document.querySelector('[data-qs-role="qs-clips"]').shadowRoot;
      new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains("clip-fall") && window.flew++))).observe(root, { childList: true });
    });
    await b.run("lab", "region");
    await sleep(500);
    await drag(p, [100, 460], [380, 640]);
    await until("it there", async () => (await entries(b)).includes("picture"));
    await sleep(900);
    assert.equal(await p.evaluate(() => window.flew), 0);
    await b.set({ clipShelf: false, clipAll: false, clipFly: true });
  },

  "the Gallery is one press away, on a page and in the clipboard's own window": async (b) => {
    await bare(b);
    await add(b, "slow train north");
    const galleries = () => b.browser.targets().filter((t) => t.type() === "page" && t.url().includes("/gallery.html"));
    const opened = async () => {
      const [target] = await until("the Gallery", () => galleries().length && galleries());
      const page = await target.page();
      assert.match(page.url(), /#all$/);
      await page.close();
      await until("it closed", () => !galleries().length);
    };
    const p = await b.open(LAB);
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    // Nothing in the head is squeezed out of it.
    for (const width of [1000, 340]) {
      await p.setViewport({ width, height: 700 });
      await sleep(700);
      const out = await b.own(p, "qs-clips", (root) => {
        const card = root.querySelector(".clip-card").getBoundingClientRect();
        return [...root.querySelectorAll(".clip-head button")].filter((k) => { const r = k.getBoundingClientRect(); return r.width < 30 || r.left < card.left || r.right > card.right; }).map((k) => k.title);
      });
      assert.deepEqual(out, [], `${width} wide`);
    }
    await click(b, p, '[data-tab="gallery"]');
    await until("the way there", () => at(b, p, ".clip-all"));
    await click(b, p, ".clip-all");
    await opened();
    const w = await b.page("clipboard.html");
    await w.waitForSelector(".clips-inside");
    await until("its key", () => w.evaluate(() => { const root = document.querySelector(".clips-inside").shadowRoot; const tab = root.querySelector('[data-tab="gallery"]'); if (tab?.ariaSelected !== "true") tab?.click(); const key = root.querySelector(".clip-all"); key?.click(); return !!key; }));
    await opened();
  },

  "the newest captures are on it, to copy, drag and annotate": async (b) => {
    await bare(b);
    await b.ctl.evaluate(async () => {
      const { addCapture } = await import("/src/storage.js");
      for (const [i, colour] of ["#c81e1e", "#1ea01e", "#1e1ec8"].entries()) {
        const c = new OffscreenCanvas(600, 400);
        const ctx = c.getContext("2d");
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 600, 400);
        await addCapture({ blob: await c.convertToBlob(), title: ["Red fox", "Green hill", "Blue lake"][i], url: "https://x.example", type: "visible", width: 600, height: 400, createdAt: Date.now() - 9000 + i * 1000 });
      }
    });
    await add(b, "slow train north");
    const p = await b.open(LAB);
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    await click(b, p, '[data-tab="gallery"]');
    const names = () => b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-shots .clip-row")].filter((r) => r.checkVisibility()).map((r) => r.querySelector(".clip-act, button").ariaLabel.split(", ").at(-1)));
    await until("the captures", async () => (await names())?.join() === "Blue lake,Green hill,Red fox");
    // They are on their way out of the Gallery, not on the clipboard.
    assert.equal((await entries(b)).length, 1);
    // A press copies it, as it is.
    await b.own(p, "qs-clips", (root) => root.querySelectorAll(".clip-shots .clip-row")[1].querySelector("button").click());
    const copied = () => p.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const picture = await createImageBitmap(await item.getType("image/png"));
      const c = new OffscreenCanvas(1, 1);
      c.getContext("2d").drawImage(picture, 0, 0);
      return [picture.width, picture.height, ...c.getContext("2d").getImageData(0, 0, 1, 1).data].slice(0, 5);
    });
    await b.browser.defaultBrowserContext().overridePermissions("http://lab.example", ["clipboard-read", "clipboard-write"]).catch(() => {});
    // What an earlier case copied lies there until this one has landed.
    let got = null;
    const landed = await until("the picture on the clipboard", async () => (got = await copied().catch(() => null))?.[0] === 600).catch(() => false);
    if (got) assert.ok(landed, `still ${got}`);
    if (landed) assert.deepEqual(got, [600, 400, 30, 160, 30]);
    // Into the Studio, from its own keys.
    await b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-shots .clip-row")[2].querySelectorAll("button")].find((k) => /annotate/i.test(k.dataset.tip || k.ariaLabel)).click());
    await until("the Studio", () => p.evaluate(() => !!document.querySelector("#swiftselect-annotate-root canvas")), 12000);
  },

  "on SwiftSelect's own pages its board lies on its side at the edge, as on any other": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true, clipAll: true });
    await add(b, "slow train north");
    const p = await b.page("gallery.html");
    await until("the glass", () => glass(p));
    const turned = await p.evaluate(() => {
      const find = (r) => r.querySelector(".clip-board") || [...r.querySelectorAll("*")].map((e) => e.shadowRoot && find(e.shadowRoot)).find(Boolean);
      const el = find(document);
      const probe = Object.assign(document.createElement("i"), { style: "rotate: var(--turn)" });
      el.parentElement.append(probe);
      const got = getComputedStyle(probe).rotate;
      probe.remove();
      return got;
    });
    assert.match(turned, /^-?90deg$/);
  },

  "where Chrome lets nothing in, it is in the menu and in a window of its own": async (b) => {
    await bare(b);
    await add(b, "slow train north");
    await add(b, "https://northbound.example/journal");
    const p = await b.page("popup.html?view=restricted");
    await p.waitForSelector("#notice:not([hidden])");
    // It swells into the menu's place: full from the first frame, and then still.
    const seen = await p.evaluate(async () => {
      const seen = new Set();
      document.querySelector("#open-clipboard").click();
      for (let i = 0; i < 110; i++) {
        await new Promise(requestAnimationFrame);
        const glass = document.querySelector(".clips-inside")?.shadowRoot.querySelector(".clip");
        const r = glass?.getBoundingClientRect();
        seen.add(document.querySelector("#notice").checkVisibility() ? "menu" : `${glass?.querySelectorAll(".clip-row").length} entries, ${r?.width} wide, ${glass?.getAnimations({ subtree: true }).length} moving`);
      }
      return [...seen].filter((s) => s !== "menu");
    });
    assert.ok(seen.every((s) => s.startsWith("2 entries")), `never empty: ${seen[0]}`);
    assert.equal(seen.at(-1), "2 entries, 368 wide, 0 moving");
    const inside = (work, ...args) => p.evaluate(`(${work})(document.querySelector(".clips-inside")?.shadowRoot, ${JSON.stringify(args)})`);
    await until("the entries", () => inside((root) => root?.querySelectorAll(".clip-row").length === 2));
    await inside((root) => root.querySelector(".clip-seek").click());
    await p.keyboard.type("train");
    await until("only what fits", () => inside((root) => [...root.querySelectorAll(".clip-row")].filter((r) => r.checkVisibility()).length === 1));
    await p.keyboard.press("Escape");
    await inside((root) => root.querySelector(".clip-back").click());
    await until("the menu again", () => p.evaluate(() => document.querySelector("#notice").checkVisibility() && !document.querySelector("#clips").checkVisibility()));
    const w = await b.page("clipboard.html");
    await until("the window's entries", () => w.evaluate(() => document.querySelector(".clips-inside")?.shadowRoot.querySelectorAll(".clip-row").length === 2));
    await add(b, "another one");
    await until("the new one", () => w.evaluate(() => document.querySelector(".clips-inside").shadowRoot.querySelectorAll(".clip-row").length === 3));
  },

  "with the permission, copied pictures and Copy buttons get there too": async () => {
    await withReading({}, async (b) => {
      const p = await b.open("northbound.example/journal.html");
      await until("the glass", () => glass(p));
      await p.evaluate(() => {
        const key = document.body.appendChild(document.createElement("button"));
        key.id = "copy";
        key.style.cssText = "position:fixed;left:0;top:0;width:90px;height:50px;z-index:99999";
        key.onclick = () => key.write();
        window.picture = async (hue) => {
          const c = new OffscreenCanvas(300, 180);
          const x = c.getContext("2d");
          x.fillStyle = `hsl(${hue} 80% 50%)`;
          x.fillRect(0, 0, 300, 180);
          await navigator.clipboard.write([new ClipboardItem({ "image/png": c.convertToBlob() })]);
        };
      });
      const press = async (write) => {
        await p.evaluate((src) => (document.querySelector("#copy").write = new Function(`return (${src})()`)), write.toString());
        await p.mouse.click(40, 20);
      };
      await press(() => window.picture(20));
      await until("the button's picture", async () => (await entries(b)).join() === "picture");
      await press(() => navigator.clipboard.writeText("npm install seven-valleys"));
      await until("the button's text", async () => (await entries(b)).includes("npm install seven-valleys"));
      await press(() => navigator.clipboard.writeText("xK9$mQ2vLp7!"));
      await until("the password, kept", async () => (await entries(b)).includes("xK9$mQ2vLp7!"));
      await b.ctl.evaluate(async () => { const { listClips, removeClip } = await import("/src/clips/store.js"); await removeClip((await listClips())[0].id); });
      // Put on the clipboard once more, as a paste from the system's history does.
      await press(() => window.picture(20));
      await sleep(900);
      await press(() => navigator.clipboard.writeText("npm  install seven-valleys\n"));
      await sleep(900);
      assert.deepEqual(await entries(b), ["npm install seven-valleys", "picture"], "what is here already stays where it is");

      // Chrome's own menu: the page only sees that it was opened on a picture.
      const img = await p.evaluate(() => { const i = [...document.images].find((i) => i.offsetWidth > 100); i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return [r.x + 40, r.y + 40]; });
      await p.mouse.click(...img, { button: "right" });
      await p.evaluate(() => window.picture(200));
      await until("the menu's picture", async () => (await entries(b)).length === 3);
      const [named] = await b.ctl.evaluate(async () => (await import("/src/clips/store.js")).listClips());
      assert.ok(named.kind === "picture" && named.width === 300 && named.name, `with a name: ${named.name}`);

      // The same again, and SwiftSelect's own copies: once each.
      await p.mouse.click(700, 600);
      await press(() => window.picture(200));
      await sleep(700);
      assert.equal((await entries(b)).length, 3, "copied twice, there once");
      await b.set({ outputDestination: "clipboard" });
      await b.run("journal", "visible");
      await b.status(p, /Copied/);
      await until("the capture", async () => (await entries(b)).length === 4);
      await sleep(1000);
      assert.equal((await entries(b)).length, 4, "a capture is there once");
    });
  },

  "a page that stops the copy, chooses nothing and writes a moment later, as WhatsApp does; a password too": async () => {
    await withReading({}, async (b) => {
      const p = await b.open("northbound.example/journal.html");
      await until("the glass", () => glass(p));
      await p.evaluate(() => {
        document.addEventListener("copy", (e) => { e.preventDefault(); e.stopImmediatePropagation(); setTimeout(() => navigator.clipboard.writeText(window.says), 90); }, true);
        document.body.insertAdjacentHTML("beforeend", `<p id="code" style="position:fixed;left:0;bottom:0">Your code is Xk9#mQ2vLp</p>`);
      });
      const copy = async (says) => {
        await p.evaluate((says) => (getSelection().removeAllRanges(), (window.says = says)), says);
        await p.mouse.click(500, 8);
        await p.keyboard.down("Control");
        await p.keyboard.press("c");
        await p.keyboard.up("Control");
      };
      // Chrome sends no copy where nothing is chosen, unless the page asks for it.
      const ask = (says) => p.evaluate((says) => { getSelection().removeAllRanges(); window.says = says; document.execCommand("copy"); }, says);
      await copy("See you at the lake");
      await ask("See you at the lake");
      await until("the message", async () => (await entries(b)).includes("See you at the lake"));
      for (const n of [1, 2, 3, 4]) {
        await p.mouse.click(500, 8);
        await ask(`Message ${n}`);
        await until(`message ${n}`, async () => (await entries(b)).includes(`Message ${n}`));
      }
      await ask("Xk9#mQ2vLp");
      await until("the code that stands there", async () => (await entries(b)).includes("Xk9#mQ2vLp"));
      await ask("Tz4!rW8bNq");
      await until("one that stands nowhere", async () => (await entries(b)).includes("Tz4!rW8bNq"));
    });
  },

  "without the permission, Copy image brings the picture all the same": async (b) => {
    await bare(b);
    await b.set({ clipShelf: true, clipAll: true });
    const p = await b.open("northbound.example/journal.html");
    await until("the glass", () => glass(p));
    const img = await p.evaluate(() => { const i = [...document.images].find((i) => i.offsetWidth > 100); i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return [r.x + 40, r.y + 40, i.naturalWidth]; });
    await p.mouse.click(img[0], img[1], { button: "right" });
    await sleep(200);
    await p.evaluate(async () => {
      const c = new OffscreenCanvas(30, 20);
      c.getContext("2d").fillRect(0, 0, 30, 20);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": c.convertToBlob() })]);
    });
    await until("the picture", async () => (await entries(b)).join() === "picture");
    const [clip] = await b.ctl.evaluate(async () => (await import("/src/clips/store.js")).listClips());
    assert.equal(clip.width, img[2], "the one on the page, whole");
  },

  "on an http page, where Chrome tells nothing, Copy image is noticed all the same": async () => {
    await withReading({ args: ["--unsafely-treat-insecure-origin-as-secure="] }, async (b) => {
      const p = await b.open("northbound.example/journal.html");
      await until("the glass", () => glass(p));
      assert.equal(await p.evaluate(() => isSecureContext), false);
      const img = await p.evaluate(() => { const i = [...document.images].find((i) => i.offsetWidth > 100); i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return [r.x + 40, r.y + 40]; });
      const write = (hue) =>
        b.ctl.evaluate(async (hue) => {
          const c = new OffscreenCanvas(300, 180);
          const x = c.getContext("2d");
          x.fillStyle = `hsl(${hue} 80% 50%)`;
          x.fillRect(0, 0, 300, 180);
          const bytes = new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
          return chrome.runtime.sendMessage({ type: "write-image-to-clipboard", dataUrl: `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}` });
        }, hue);
      await write(10);
      await p.mouse.click(...img, { button: "right" });
      await sleep(400);
      await p.mouse.move(img[0] + 60, img[1] + 60);
      await sleep(700);
      assert.deepEqual(await entries(b), [], "nothing new was copied");
      await p.mouse.click(...img, { button: "right" });
      await sleep(400);
      await write(120);
      await p.mouse.move(img[0] + 90, img[1] + 60);
      await until("the picture", async () => (await entries(b)).join() === "picture");
    });
  },

  "left in the middle and not used, it goes to the nearest side": async (b) => {
    await bare(b);
    await add(b, "something");
    await b.set({ clipShelf: true });
    const lie = (ago) => b.ctl.evaluate((ago) => chrome.storage.local.set({ clipPlace: { side: "", x: 0.7, y: 0.6, at: Date.now() - ago } }), ago);
    await lie(0);
    const p = await b.open(LAB);
    await inState(p, "drop");
    await sleep(2500);
    assert.equal((await glass(p)).state, "drop", "not while it was used a moment ago");
    // Under the pointer it is wanted, however long it lies there.
    const { cx, cy } = await glass(p);
    await p.mouse.move(cx, cy);
    await lie(180000);
    await sleep(2500);
    assert.equal((await glass(p)).state, "drop", "nor under the pointer");
    await p.mouse.move(20, 20);
    await sleep(500);
    await lie(180000);
    await inState(p, "ear");
    await sleep(900);
    const g = await glass(p);
    assert.equal(g.side, "right");
    assert.ok(Math.abs(g.cy - cy) < 3, "as high as it lay");
  },

  "nobody put it anywhere: it lies at the side the pointer visits less, and stays where it is put": async (b) => {
    await bare(b);
    const sides = (clipSides) => b.ctl.evaluate(async (clipSides) => (await chrome.storage.local.remove(["clipPlace", "clipSides"]), clipSides && chrome.storage.local.set({ clipSides })), clipSides);
    const side = async () => {
      const p = await b.open(LAB);
      await inState(p, "ear");
      return (await glass(p)).side;
    };
    await sides(null);
    await b.set({ clipShelf: true });
    assert.equal(await side(), "left");
    await sides({ left: 900, right: 200, side: "left" });
    assert.equal(await side(), "right");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipPlace: { side: "left", x: 0, y: 0.5 } }));
    assert.equal(await side(), "left", "put there by hand");
  },

  "put away it is flat against its side before it is short, never a ball on its way": async (b) => {
    await bare(b);
    await add(b, "slow train");
    await b.set({ clipShelf: true });
    const p = await b.open(LAB);
    await openIt(b, p);
    await p.mouse.move(300, 300);
    const seen = await b.own(p, "qs-clips", async (root) => {
      const clip = root.querySelector(".clip");
      root.querySelector(".clip-dock").click();
      const all = [];
      for (const end = performance.now() + 800; performance.now() < end; await new Promise(requestAnimationFrame)) all.push([clip.offsetWidth, clip.offsetHeight]);
      return all;
    });
    const mid = seen.filter(([w, h]) => w < 120 && h > 70);
    assert.ok(mid.length > 2, "it was seen on its way");
    for (const [w, h] of mid) assert.ok(h > w * 1.6, `${w} by ${h}`);
    assert.deepEqual(seen.at(-1), [19, 50]);
  },

  "left alone for half a minute it sinks to its handle, and what comes wakes it": async (b) => {
    await bare(b);
    await add(b, "slow train");
    const ago = (ms) => b.ctl.evaluate((ms) => chrome.storage.local.set({ clipPlace: { side: "right", x: 1, y: 0.5 }, clipUsed: Date.now() - ms }), ms);
    await b.set({ clipShelf: true });
    await ago(-20000); // awake
    const p = await b.open(LAB);
    await p.mouse.move(300, 300);
    await inState(p, "ear");
    await sleep(900);
    const hill = (await glass(p)).w;
    await ago(31000);
    const q = await b.open(LAB);
    await q.mouse.move(300, 300);
    await inState(q, "ear");
    await sleep(900);
    const handle = await glass(q);
    assert.ok(handle.w < 13 && hill > 15, `${handle.w} of ${hill}`);
    // Passing at some distance does not wake it.
    await q.mouse.move(handle.cx - 75, handle.cy + 20, { steps: 5 });
    await sleep(500);
    assert.ok((await glass(q)).w < 13, "it sleeps on while the pointer is not close");
    // The pointer is near, not on it, and stays there: its papers look out once
    // and go straight in again. Every frame of that is looked at.
    const watch = b.own(q, "qs-clips", async (r) => {
      const all = [];
      const clip = r.querySelector(".clip");
      for (const from = performance.now(); performance.now() < from + 3500; await new Promise(requestAnimationFrame)) {
        const s = getComputedStyle(r.querySelector(".clip-board"));
        all.push({ at: performance.now() - from, w: clip.offsetWidth, sheet: s.clipPath, turned: s.rotate });
      }
      return all;
    });
    await sleep(200);
    await q.mouse.move(handle.cx - 32, handle.cy + 20, { steps: 5 });
    const seen = await watch;
    const [first] = seen;
    const awake = seen.filter((f) => f.w > 13);
    assert.ok(Math.max(...seen.map((f) => f.w)) >= Math.round(hill) - 1, "it looked out");
    assert.ok(awake.some((f) => f.sheet !== first.sheet) && seen.every((f) => f.turned === first.turned), "the same sheet, seen whole, and never turned");
    const long = awake.at(-1).at - awake[0].at;
    if (process.env.SHOTS) console.log(`awake for ${Math.round(long)} ms`);
    assert.ok(long < 1500 && seen.at(-1).w < 13, `asleep again with the pointer still near: ${Math.round(long)} ms`);
    // The pointer comes close: it is there, and afterwards it sleeps at once.
    await q.mouse.move(handle.cx - 12, handle.cy, { steps: 4 });
    await inState(q, "drop");
    await q.mouse.move(300, 300);
    await inState(q, "ear");
    await until("the handle at once", async () => (await glass(q)).w < 13);
    // Asleep once more, and something is copied into it.
    await ago(31000);
    await q.reload();
    await inState(q, "ear");
    await sleep(900);
    assert.ok((await glass(q)).w < 13, "asleep on a new page too");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipUsed: Date.now() })); // as another page says it
    await until("the hill", async () => (await glass(q)).w === hill);
  },

  "at the side it lies beside the page's own buttons, not on them": async (b) => {
    await bare(b);
    await add(b, "slow train");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipPlace: { side: "left", x: 0, y: 0.5 }, clipUsed: Date.now() - 60000 }));
    await b.set({ clipShelf: true });
    const p = await b.open(LAB);
    await p.evaluate(() => {
      const nav = '<nav style="position:fixed;inset:0 auto 0 0;width:64px;background:#e8eaf4;display:grid;align-content:start;gap:8px;padding:8px">';
      document.body.insertAdjacentHTML("beforeend", nav + '<button class="own" style="height:48px">x</button>'.repeat(9) + "</nav>");
      dispatchEvent(new Event("resize"));
    });
    await until("room", async () => {
      const g = await glass(p);
      const keys = await p.evaluate(() => [...document.querySelectorAll(".own")].map((k) => [k.getBoundingClientRect().top, k.getBoundingClientRect().bottom]));
      return g?.w < 13 && keys.every(([top, bottom]) => g.y >= bottom || g.y + g.h <= top);
    });
  },

  "a text of several lines is written into an editor with its lines": async (b) => {
    await bare(b);
    await add(b, "one\n\n  two\nthree");
    await b.set({ clipShelf: true });
    const p = await b.open(LAB);
    await p.evaluate(() => {
      document.body.insertAdjacentHTML("afterbegin", '<div id="own" contenteditable style="min-height:40px;white-space:pre-wrap"></div>');
      const own = document.querySelector("#own");
      own.addEventListener("paste", (e) => { e.preventDefault(); window.got = e.clipboardData.getData("text/plain"); });
      own.focus();
    });
    await openIt(b, p);
    await click(b, p, ".clip-take");
    await until("the paste", () => p.evaluate(() => window.got));
    assert.equal(await p.evaluate(() => window.got), "one\n\n  two\nthree");
  },
  "on the Gallery's own page an entry opens too, by the page itself": async (b) => {
    await bare(b);
    await add(b, "The heron waits at the edge of the water.");
    await b.set({ clipShelf: true });
    const g = await b.page("gallery.html#convert");
    const wrong = [];
    g.on("pageerror", (e) => wrong.push(e.message));
    await until("the clipboard", () => g.evaluate(() => !!window.__swiftClips));
    await g.evaluate(() => window.__swiftClips.show({ open: true }));
    await inState(g, "open");
    await until("the key", () => b.own(g, "qs-clips", (root) => { const k = root.querySelector('[aria-label="Read and edit it"]'); k?.click(); return !!k; }));
    await until("the text", () => g.evaluate(() => document.querySelector(".ss-read[open]")?.innerText.includes("Copy")));
    assert.match(await g.evaluate(() => [...document.querySelectorAll(".ss-read textarea, .ss-read [contenteditable]")].filter((e) => e.checkVisibility()).map((e) => e.value ?? e.innerText).join()), /heron waits/);
    assert.deepEqual(wrong, []);
  },
};

/** A Chrome of its own, in which reading the clipboard was allowed. */
async function withReading(options, work) {
  const packed = fs.mkdtempSync(path.join(os.tmpdir(), "swiftselect-reads-"));
  fs.cpSync(PACKED, packed, { recursive: true });
  const at = path.join(packed, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(at));
  manifest.permissions.push(...manifest.optional_permissions.splice(0));
  fs.writeFileSync(at, JSON.stringify(manifest));
  const b = await start({ ...options, packed });
  try {
    await bare(b);
    await b.set({ clipShelf: true, clipAll: true });
    await work(b);
  } finally {
    await b.close();
    fs.rmSync(packed, { recursive: true, force: true });
  }
}
