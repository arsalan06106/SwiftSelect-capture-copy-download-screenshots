// The words of a page: read, copied, kept, found, put into PDFs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { drag, sleep, until } from "../kit.mjs";
import { askedHow } from "./record.mjs";

const PAGE = "lab.example/words.html";
const SEEN = ["Café", "twelve", "visiblestart", "shownchild", "veiledword", "SHOUTED", "escapedbox", "openshadow", "closedshadow", "slottedword", "typedvalue", "chosenoption", "areaword", "framedword", "SwiftSelect", "Rent"];
const NEVER = ["hiddenend", "screenreaderonly", "invisibleword", "hiddenparent", "nodisplay", "coveredword", "dottedsecret", "hunter2secret", "998877", "boxvalue", "notchosen"];

const check = (text) => {
  assert.deepEqual(SEEN.filter((w) => !text.includes(w)), [], "words that are missing");
  assert.deepEqual(NEVER.filter((w) => text.includes(w)), [], "words nobody could see");
};

const kept = (b, id) =>
  b.ctl.evaluate(async (id) => {
    const { getText } = await import("/src/storage.js");
    return getText(id);
  }, id);

const keyOn = (p, b, label) =>
  b.own(p, "qs-status", (root, label) => {
    const key = [...root.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === label);
    key?.click();
    return !!key;
  }, label);

const pdfText = (file) => execFileSync("pdftotext", [file, "-"]).toString();

/** All a key shows of itself, and of what could lie on it. The hue is made the same: only what it is made of counts. */
const madeOf = (key) => {
  key.dataset.hue = "iris";
  key.style.setProperty("--ia", "#97a6ff");
  key.style.setProperty("--ib", "#5a59f0");
  const now = getComputedStyle(key);
  const seen = {};
  for (const what of ["color", "backgroundColor", "backgroundImage", "backgroundSize", "backgroundPosition", "boxShadow", "backdropFilter", "filter", "transform", "translate", "scale", "opacity", "fontWeight", "textShadow", "borderTopWidth"]) seen[what] = now[what];
  for (const over of ["::before", "::after"]) seen[over] = getComputedStyle(key, over).content;
  return seen;
};

export const text = {
  "Copy Text copies the words of an area, laid out, and no hidden ones": async (b) => {
    const p = await b.open(PAGE);
    await p.setViewport({ width: 1000, height: 960, deviceScaleFactor: 1 });
    await b.run("words", "text");
    await b.toolbar(p);
    await p.mouse.move(400, 300);
    await until("the label beside the pointer", () => b.own(p, "qs-ovl", (root) => root.querySelector(".qs-hud-purpose")?.textContent.includes("copy")));
    await drag(p, [4, 4], [980, 950]);
    assert.match(await b.status(p), /Copied \d+ words/);
    const copied = await b.clipboardText(p);
    check(copied);
    assert.match(copied, /Café prices rose twelve percent today/);
    assert.match(copied, /Rent\t1,200\nPower\t84/);
    assert.match(copied, /یہ اردو کا ایک جملہ ہے جس میں SwiftSelect بھی ہے/);
    assert.match(copied, /first areaword\nsecond areaword/);
    assert.equal(copied.match(/日.*す/)?.[0], "日本語の文章は空白なしで折り返します");
    const [one, ...more] = await until("the text in the Gallery", async () => { const c = await b.captures(); return c.length && c; });
    assert.deepEqual([one.type, one.format, more.length], ["text", "txt", 0]);
  },

  "the words of a page open in a window: picked, changed, copied and kept": async (b) => {
    const p = await b.open("northbound.example/journal.html");
    const inside = (fn, ...args) => b.own(p, "qs-text", fn, ...args);
    const press = (label) => inside((root, label) => { const k = [...root.querySelectorAll("button")].find((x) => !x.hidden && !x.disabled && (x.getAttribute("aria-label") === label || x.innerText.trim() === label)); k?.click(); return !!k; }, label);
    const now = () => inside((root) => root.querySelector("textarea").value);
    await p.evaluate(() => { window.heard = []; document.addEventListener("keydown", (e) => window.heard.push(e.key)); });
    await b.run("northbound", "visible");
    await b.status(p, /Saved|Copied/);
    assert.ok(await keyOn(p, b, "Copy text"));
    await b.status(p, /Copied \d+ words/);
    await until("the key", () => b.own(p, "qs-status", (root) => { const k = [...root.querySelectorAll("button")].find((x) => x.textContent.trim() === "View & edit"); k?.click(); return !!k; }));
    // It opens with what the page is about; the menu is one press away.
    await until("the text", async () => /Seven valleys/.test(await now()));
    assert.doesNotMatch(await now(), /Field notes|robin@/);
    assert.ok(await press("Everything"));
    assert.match(await now(), /Field notes/);
    await press("Main text");
    // Only a part of it
    await inside((root) => { const a = root.querySelector("textarea"); const at = a.value.indexOf("A week"); a.focus(); a.setSelectionRange(at, at + 30); a.dispatchEvent(new Event("select")); });
    assert.ok(await press("Copy selection"));
    await until("the part", async () => (await b.clipboardText(p)) === "A week on the coastal line, wi");
    assert.ok(await press("Keep only this"));
    assert.equal(await now(), "A week on the coastal line, wi");
    await p.keyboard.type("Oh! ");
    assert.equal(await now(), "Oh! A week on the coastal line, wi");
    assert.deepEqual(await p.evaluate(() => window.heard), [], "the page heard what was typed");
    // Changes that were not kept are offered again.
    await p.keyboard.press("Escape");
    await b.status(p, /Closed with your changes/);
    await until("the key", () => b.own(p, "qs-status", (root) => { const k = [...root.querySelectorAll("button")].find((x) => x.textContent.trim() === "Open again"); k?.click(); return !!k; }));
    await until("the changes", async () => (await now()) === "Oh! A week on the coastal line, wi");
    assert.ok(await press("Save to Gallery"));
    const mine = () => b.captures().then((all) => all.find((c) => c.type === "text"));
    await until("the text in the Gallery", mine);
    await until("the key to say so", () => press("Copy"));
    await p.keyboard.type("Ah. ");
    assert.ok(await press("Save changes"));
    const id = (await mine()).id;
    await until("the change", () => b.ctl.evaluate(async (id) => (await (await (await import("/src/storage.js")).getCapture(id)).blob.text()).startsWith("Ah. Oh!"), id));
    assert.equal((await b.captures()).filter((c) => c.type === "text").length, 1);
    await p.keyboard.press("Escape");
    await until("it to be gone", () => p.evaluate(() => !document.querySelector("[data-qs-role=qs-text]")));
  },

  "a kept text is found, read, copied, saved and backed up in the Gallery": async (b) => {
    const add = (text, title) => b.ctl.evaluate(async (text, title) => (await import("/src/storage.js")).addText({ text, title, url: "http://lab.example/a" }), text, title);
    await add("The heron waits.\nSecond line about Zürich", "Birds");
    await add("Another note", "Notes");
    const g = await b.page("gallery.html");
    await until("the cards", () => g.evaluate(() => document.querySelectorAll(".card.is-text").length === 2));
    assert.equal(await g.evaluate(() => document.querySelector('.nav-item[data-filter="text"]').hidden), false);
    await g.type("#search", "zurich");
    await until("the one that says it", () => g.evaluate(() => document.querySelectorAll(".card").length === 1 && document.querySelector(".card-title").textContent === "Birds"));
    await g.evaluate(() => document.querySelector(".card-thumb").click());
    const area = await until("the window", () => g.$(".ss-read textarea"));
    assert.equal(await area.evaluate((a) => a.value), "The heron waits.\nSecond line about Zürich");
    await area.evaluate((a) => a.setSelectionRange(0, 0));
    await area.type("Note: ");
    await g.keyboard.down("Control");
    await g.keyboard.press("s");
    await g.keyboard.up("Control");
    await until("the change", () => g.evaluate(() => document.querySelector(".card-words").textContent.startsWith("Note: The heron")));
    await g.keyboard.press("Escape");
    await until("it to be gone", () => g.evaluate(() => !document.querySelector(".ss-read")));
    // A backup brings it back as it was.
    const back = await b.ctl.evaluate(async () => {
      const [{ makeBackup, restoreBackup }, store] = await Promise.all([import("/src/gallery/backup.js"), import("/src/storage.js")]);
      const { blob } = await makeBackup();
      const again = await restoreBackup(blob);
      await store.deleteCaptures((await store.listCaptures()).map((r) => r.id));
      const out = await restoreBackup(blob);
      const [first] = (await store.listCaptures()).filter((r) => r.title === "Birds");
      return { again, out, first: [first.type, first.excerpt, first.wordCount, await first.blob.text(), first.thumb], hits: (await store.searchTexts(["heron"])).size, words: await store.countTexts() };
    });
    assert.deepEqual([back.again.already, back.out.added, back.out.damaged], [2, 2, 0]);
    const words = "Note: The heron waits.\nSecond line about Zürich";
    assert.deepEqual(back.first, ["text", words, 8, words, null]);
    assert.deepEqual([back.hits, back.words], [1, 0]);
  },

  "the picture can be taken instead": async (b) => {
    const p = await b.open(PAGE);
    await b.run("words", "text");
    await b.toolbar(p);
    await drag(p, [10, 10], [410, 60]);
    await b.status(p, /Copied/);
    assert.ok(await keyOn(p, b, "Take the picture instead"));
    const img = await b.look((await b.saved()).bytes);
    assert.deepEqual([img.width, img.height], [400, 50]);
  },

  "an area with no text says so": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "text");
    await b.toolbar(p);
    await drag(p, [600, 460], [800, 560]);
    assert.match(await b.status(p), /No text here/);
  },

  "a capture offers its text and keeps it": async (b) => {
    const p = await b.open(PAGE);
    await b.run("words", "region");
    await b.toolbar(p);
    await drag(p, [10, 10], [410, 60]);
    await b.status(p, /Saved/);
    assert.ok(await keyOn(p, b, "Copy text"));
    await until("the text", async () => /twelve percent today/.test(await b.clipboardText(p)));
    const [one] = await until("the capture", async () => { const c = await b.captures(); return c.length && c; });
    const t = await kept(b, one.id);
    assert.deepEqual([t.width, t.height], [400, 50]);
    const w = t.words.find((x) => x.text === "twelve");
    const real = await p.evaluate(() => { const r = document.createRange(); const n = document.querySelector("#plain a").firstChild; r.setStart(n, 0); r.setEnd(n, 6); const { x, y, width } = r.getBoundingClientRect(); return [x, y, width]; });
    [w.x + 10, w.y + 10, w.width].forEach((v, i) => assert.ok(Math.abs(v - real[i]) < 1.5, `${v} is ${real[i]}`));
    assert.equal(w.href, "https://example.com/a(b)?q=1&r=two");
  },

  "nothing is kept with the setting off, and kept text can be deleted": async (b) => {
    await b.set({ keepText: false });
    const p = await b.open(PAGE);
    await b.run("words", "visible");
    const [one] = await until("the capture", async () => { const c = await b.captures(); return c.length && c; });
    assert.equal(await kept(b, one.id), null);
    await b.set({ keepText: true });
    await b.run("words", "visible");
    await until("two captures", async () => (await b.captures()).length === 2);
    const g = await b.page("gallery.html#settings");
    await until("the button", () => g.evaluate(() => document.querySelector("#delete-texts")?.hidden === false));
    await g.evaluate(() => document.querySelector("#delete-texts").click());
    const ok = await until("the question", () => g.evaluateHandle(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Delete text") || null).then((h) => h.asElement()));
    await ok.click();
    await until("no texts", () => b.ctl.evaluate(async () => (await (await import("/src/storage.js")).countTexts()) === 0));
    assert.equal((await b.captures()).length, 2);
  },

  "a full page keeps the words of all of it, in place": async (b) => {
    const p = await b.open(`${PAGE}?n=60`);
    await b.run("words", "full");
    const { bytes } = await b.saved(/fullpage.*\.png$/, 25000);
    const [one] = await until("the capture", async () => { const c = await b.captures(); return c.length && c; });
    const t = await kept(b, one.id);
    const all = t.words.map((w) => w.text).join(" ");
    for (const w of ["Café", "closedshadow", "bold0", "bold59", "number31"]) assert.ok(all.includes(w), w);
    for (const w of ["screenreaderonly", "hunter2secret", "hiddenend"]) assert.ok(!all.includes(w), w);
    const last = t.words.find((w) => w.text === "bold59");
    const dark = await b.look(bytes, Array.from({ length: Math.round(last.width) }, (_, i) => [Math.round(last.x) + i, Math.round(last.y + last.height / 2)]));
    assert.ok(dark.at.some(([r]) => r < 120), "letters are where the text says");
    assert.equal(dark.height, t.height);
  },

  "the PDF has the words, in order, and links that open": async (b) => {
    const p = await b.open(`${PAGE}?n=60`);
    await b.run("words", "full");
    await b.saved(/fullpage.*\.png$/, 25000);
    await until("the PDF key", () => keyOn(p, b, "Save as PDF"));
    const { name, bytes } = await b.saved(/\.pdf$/);
    const read = (await b.readPdf(name)).replace(/\r/g, "");
    assert.match(pdfText(b.file(name)), /Paragraph number59 bold59 and a few more words/, "another reader agrees");
    assert.match(read, /Café prices rose twelve percent today/);
    assert.match(read, /Paragraph number59 bold59 and a few more words/);
    assert.match(read, /یہ اردو کا ایک جملہ ہے جس میں SwiftSelect بھی ہے/);
    assert.ok(!read.includes("hunter2secret"));
    const raw = bytes.toString("latin1");
    assert.ok(raw.includes("/URI (https://example.com/a\\(b\\)?q=1&r=two)"));
  },

  "the Gallery finds a capture by a word in it and marks it": async (b) => {
    const p = await b.open(PAGE);
    await b.run("words", "visible");
    const [one] = await until("the capture", async () => { const c = await b.captures(); return c.length && c; });
    const g = await b.page("gallery.html");
    await g.type("#search", "cafe twelve");
    await sleep(300);
    assert.equal(await g.evaluate(() => document.querySelectorAll(".card").length), 1);
    await g.click(".card-thumb");
    const marks = await until("the marks", () => g.evaluate(() => {
      const m = [...document.querySelectorAll("#lb-marks i")];
      const img = document.querySelector("#lb-marks").getBoundingClientRect();
      const r = m[0]?.getBoundingClientRect();
      return m.length ? { n: m.length, x: (r.x + 3 - img.x) / img.width, inside: r.right < img.right } : null;
    }));
    const w = (await kept(b, one.id)).words[0];
    assert.equal(marks.n, 2);
    assert.ok(marks.inside && Math.abs(marks.x - w.x / 1000) < 0.02, `at ${marks.x}`);
    await g.keyboard.press("Escape");
    await g.evaluate(() => { document.querySelector("#search").value = "cafe nowhere"; document.querySelector("#search").dispatchEvent(new Event("input")); });
    await until("no cards", () => g.evaluate(() => !document.querySelector(".card")));
  },

  "from the Gallery the page opens at the place that was captured": async (b) => {
    const p = await b.open(PAGE);
    await p.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", '<div style="height:3000px"></div><p id="far" style="font:20px sans-serif">The far-off paragraph, that nobody finds, at the very end.</p><div style="height:1500px"></div>');
      document.querySelector("#far").scrollIntoView({ block: "center" });
    });
    const at = await p.$eval("#far", (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.bottom]; });
    await b.run("words", "region");
    await b.toolbar(p);
    await drag(p, [Math.max(2, at[0] - 6), at[1] - 6], [at[0] + 700, at[2] + 6]);
    await b.saved();
    await until("it to be kept", async () => (await b.captures()).length === 1);
    const g = await b.page("gallery.html");
    await g.waitForSelector(".card");
    await g.evaluate(() => document.querySelector(".card-thumb").click());
    const href = await until("the way back", () => g.$eval("#lb-url", (a) => a.href.includes(":~:text=") && a.href));
    assert.match(href, /words\.html#:~:text=The%20far%2Doff%20paragraph%2C%20that%20nobody%20finds/);
  },

  "copied text keeps its blank lines, its indents and the rows of a table": async (b) => {
    const p = await b.open(PAGE);
    await p.setViewport({ width: 1000, height: 900 });
    await p.evaluate(() => {
      document.body.innerHTML = `<div style="width:420px">
        <p>A paragraph so long that it does not fit on one line of this narrow column at all.</p>
        <div>Dear Robin,<br><br>thank you.<br>See you soon.</div>
        <div style="white-space:pre-wrap">message one\n\nmessage two\nlast line</div>
        <pre><i>if (x) {</i>\n  <b>run();</b>\n\n  <b>stop();</b>\n}</pre>
        <textarea rows="4" cols="30">typed one\n\n  typed two</textarea>
        <table style="border-spacing:0 18px"><tr><td>Rent</td><td style="padding-left:80px">1,200</td></tr><tr><td>Power</td><td style="padding-left:80px">84</td></tr></table></div>`;
    });
    await b.run("words", "text");
    await b.toolbar(p);
    await drag(p, [4, 4], [600, 890]);
    await b.status(p, /Copied/);
    const copied = await b.clipboardText(p);
    for (const part of ["one line of this narrow column", "Dear Robin,\n\nthank you.\nSee you soon.", "message one\n\nmessage two\nlast line", "if (x) {\n  run();\n\n  stop();\n}", "typed one\n\n  typed two", "Rent\t1,200\nPower\t84"]) assert.ok(copied.includes(part), `${JSON.stringify(part)} in ${JSON.stringify(copied)}`);
  },

  "main keys: each is made of what Copy is made of, also under the pointer": async (b) => {
    await b.ctl.evaluate(async () => (await import("/src/storage.js")).addText({ text: "The heron waits.", title: "Birds", url: "http://lab.example/a" }));
    const g = await b.page("gallery.html");
    await g.setViewport({ width: 1440, height: 900 });
    /** At rest, and with the pointer on it. */
    const both = async (p, el) => {
      await p.mouse.move(2, 2);
      await sleep(900);
      const rest = await el.evaluate(madeOf);
      const at = await el.boundingBox();
      // And on the way there: whatever moves in it would be seen as a flash.
      const way = await el.evaluateHandle((el) => {
        const seen = new Set();
        const look = () => { const s = getComputedStyle(el); seen.add(`${s.backgroundPosition} ${s.filter} ${s.backgroundImage.length} ${getComputedStyle(el, "::before").content} ${getComputedStyle(el, "::after").content}`); if (seen.on !== false) requestAnimationFrame(look); };
        look();
        return seen;
      });
      await p.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await sleep(900);
      assert.equal(await way.evaluate((seen) => { seen.on = false; return seen.size; }), 1, "nothing in it moves under the pointer");
      return { rest, hot: await el.evaluate(madeOf) };
    };
    const like = {};
    for (const theme of ["light", "dark"]) {
      await b.set({ userTheme: theme });
      await until("the theme", () => g.evaluate((theme) => (document.documentElement.dataset.theme === "dark") === (theme === "dark"), theme));
      await g.evaluate(() => document.querySelector('.nav-item[data-filter="all"]').click());
      await until("the text", () => g.$(".card.is-text"));
      await g.evaluate(() => document.querySelector(".card.is-text .card-thumb").click());
      like[theme] = await both(g, await until("Copy", () => g.$(".ss-read .is-main")));
      const glow = () => g.$eval(".ss-read .is-main", (el) => parseFloat(getComputedStyle(el).backgroundSize.split(" ")[1]));
      const shot = async (name) => process.env.SHOTS && (await (await g.$(".ss-read .is-main")).screenshot({ path: `${process.env.SHOTS}/glow-${theme}-${name}.png` }));
      const hovered = await glow();
      await shot("2-hover");
      await g.mouse.down();
      await sleep(500);
      const pressed = await glow();
      await shot("3-press");
      await g.mouse.move(2, 2); // let go beside it: nothing is copied
      await g.mouse.up();
      await sleep(900);
      const rested = await glow();
      await shot("1-rest");
      assert.ok(rested === 100 && hovered > rested && pressed > hovered, `the glow answers: ${rested}, ${hovered}, ${pressed}`);
      assert.notEqual(like[theme].rest.boxShadow, like[theme].hot.boxShadow, "and its shadow deepens");
      // Jelly: soft walls of its own colour inside, and on the ground only a plain shade.
      const shades = like[theme].rest.boxShadow.split(/,(?![^(]*\))/).map((x) => x.trim());
      assert.ok(shades.filter((x) => !x.includes("inset")).every((x) => /^rgba?\(16, 20, 50/.test(x)), `no light of its colour under it: ${shades.join(" | ")}`);
      assert.ok(shades.filter((x) => x.includes("inset")).every((x) => !/ 0px -?[1-9.]+px 0px/.test(x)), `and no drawn line in it: ${shades.join(" | ")}`);
      await g.keyboard.press("Escape");
      await until("it to be gone", () => g.evaluate(() => !document.querySelector(".ss-read")));
      assert.deepEqual(await both(g, await g.$('#open-capture')), like[theme], `Region, ${theme}`);
      await g.evaluate(() => (location.hash = "convert"));
      const add = await until("the Converter", async () => { const el = await g.$("span.btn-primary"); return (await el?.boundingBox()) && el; });
      assert.deepEqual(await both(g, add), like[theme], `Add images, ${theme}`);
      // And as large, with its sign in the same place.
      const size = (el) => { const [k, i] = [getComputedStyle(el), getComputedStyle(el.querySelector("svg"))]; return [k.height, k.paddingLeft, k.paddingRight, k.columnGap, k.fontSize, k.letterSpacing, i.width, i.marginLeft].join(" "); };
      assert.equal(await add.evaluate(size), "40px 4px 18px 8px 13.5px normal 40px 0px");
    }
    // On a page, in the light: the toolbar's Done, and the recorder's red one.
    await b.set({ userTheme: "light" });
    const p = await b.open(PAGE);
    const onPage = async (role, sel) => {
      const read = () => b.own(p, role, (root, sel, madeOf) => new Function(`return ${madeOf}`)()(root.querySelector(sel)), sel, madeOf.toString());
      await p.mouse.move(2, 2);
      await b.own(p, role, (root) => root.activeElement?.blur()); // the keyboard lights it as the pointer does
      await read(); // in that hue from now on: it fades over
      await sleep(900);
      const rest = await read();
      const [x, y] = await b.own(p, role, (root, sel) => { const r = root.querySelector(sel).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
      await p.mouse.move(x, y);
      await sleep(900);
      return { rest, hot: await read() };
    };
    await b.run("words", "region");
    await b.toolbar(p);
    await b.own(p, "qs-guide", (root) => root.querySelector('[data-action="expand"]').click());
    await sleep(900);
    await b.own(p, "qs-guide", (root) => root.querySelector('[data-do="arrange"]').click());
    await sleep(700);
    assert.deepEqual(await onPage("qs-guide", ".qs-pn-do.is-main"), like.light, "Done");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await askedHow(b, p);
    assert.deepEqual(await onPage("qs-record", ".qs-record-go"), like.light, "the recorder's");
  },
};
