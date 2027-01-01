// The bar's newer ways: text by the page, names that slide out, the pointer
// in the picture, and drawing on the page itself.
import assert from "node:assert/strict";
import { drag, settled, sleep, until } from "../kit.mjs";

const PAGE = "northbound.example/journal.html";
const key = (b, p, id) =>
  b.own(p, "qs-guide", (r, id) => {
    const k = r.querySelector(`[data-action="${id}"]`).getBoundingClientRect();
    return [k.x + k.width / 2, k.y + k.height / 2, k.width];
  }, id);
const shown = (b, p) => b.own(p, "qs-guide", (r) => [...r.querySelectorAll(".qs-bar-key")].map((k) => k.dataset.action));
const drawn = (b, p) => b.own(p, "qs-ink", (r) => {
  const c = r.querySelector("canvas");
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
  return n;
});
const press = (b, p, sel) => b.own(p, "qs-draw", (r, sel) => r.querySelector(sel).click(), sel);

export const bar = {
  "Text makes room for the ways to have it, and gives the bar back": async (b) => {
    const p = await b.open(PAGE);
    await b.run("journal", "region");
    await b.toolbar(p);
    const before = await shown(b, p);
    assert.deepEqual(before.slice(0, 3), ["capture-visible", "capture-full", "capture-text"]);
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-action="expand"]').click());
    await until("the panel", () => b.own(p, "qs-guide", (r) => !!r.querySelector(".qs-peek-drawer")));
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-action="capture-text"]').click());
    await until("the panel to close", () => b.own(p, "qs-guide", (r) => !r.querySelector(".qs-peek-drawer")));
    assert.deepEqual(await shown(b, p), ["capture-visible", "capture-full", "capture-text", "text-main", "text-all", "text-view"]);
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-action="capture-text"]').click());
    assert.deepEqual(await shown(b, p), before);
  },

  "Main text: the article with its form, without the menus": async (b) => {
    const p = await b.open(PAGE);
    const menu = await p.evaluate(() => document.querySelector("nav a, header a")?.textContent.trim());
    const [head, words] = await p.evaluate(() => [document.querySelector("h1").textContent.trim(), document.querySelector("p").textContent.trim().slice(0, 30)]);
    await b.run("journal", "text");
    await b.toolbar(p);
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-action="text-main"]').click());
    await b.status(p, /Main Text Copied/);
    const copied = await b.clipboardText(p);
    assert.ok(copied.includes(head) && copied.length > 200, copied.slice(0, 200));
    if (menu) assert.ok(!copied.split("\n").includes(menu), `the menu came along: ${menu}`);
    const html = await p.evaluate(async () => (await (await navigator.clipboard.read())[0].getType("text/html")).text());
    assert.match(html, /<h1[^>]*>/);
    assert.ok(words);
  },

  "A chat is read whole: what is scrolled away, and what a site takes out": async (b) => {
    for (const how of ["", "?far"]) {
      const p = await b.open(`lab.example/chat.html${how}`);
      await p.evaluate(() => (document.querySelector("infinite-scroller").scrollTop = 1e6));
      await sleep(200);
      const stood = await p.evaluate(() => { const s = document.querySelector("infinite-scroller"); return s.scrollHeight - s.scrollTop; });
      await b.run("chat", "article");
      await b.status(p, /Whole Chat Copied/, 40000);
      const text = await b.clipboardText(p);
      const at = Array.from({ length: 24 }, (_, i) => [text.indexOf(`Question ${i}:`), text.indexOf(`Answer ${i} begins`)]).flat();
      assert.ok(at.every((n) => n >= 0), `${how} all are there: ${at}`);
      assert.deepEqual(at, at.toSorted((x, y) => x - y), "in their order");
      assert.equal(text.match(/Answer 7 begins/g).length, 1);
      assert.match(text, /^Trains in Norway/);
      assert.match(text, /next\?\n+And its second line 3/);
      assert.match(text, /for stop in line:\n    print\(stop\)/);
      assert.match(text, /The rule is `?a\^2\+b\^2`?\./);
      assert.doesNotMatch(text, /more_vert|expand_more|You said|older chat|Ask something|Show thinking/);
      assert.ok(Math.abs((await p.evaluate(() => { const s = document.querySelector("infinite-scroller"); return s.scrollHeight - s.scrollTop; })) - stood) < 60, "and it stands where it stood");
      await b.run("chat", "page");
      await b.status(p, /Whole Page Copied/, 40000);
      const all = await b.clipboardText(p);
      assert.match(all, /Question 0:/);
      assert.match(all, /An older chat about bread/);
      assert.doesNotMatch(all, /more_vert/);
      await p.close();
    }
  },

  "Saved as Markdown, PDF and a page from the text's window": async (b) => {
    const p = await b.open(PAGE);
    await b.run("journal", "article");
    await b.status(p, /Main Text Copied/);
    await b.own(p, "qs-status", (r) => [...r.querySelectorAll("button")].find((x) => /PDF/.test(x.ariaLabel || x.textContent)).click());
    const on = (sel) => b.own(p, "qs-text", (r, sel) => (r.querySelector(sel)?.click(), !!r.querySelector(sel)), sel);
    await until("the ways to save", () => b.own(p, "qs-text", (r) => r.querySelector(".ss-read-files")?.offsetHeight > 30));
    assert.ok(await b.own(p, "qs-text", (r) => !!r.querySelector(".ss-read-form h1")));
    await on('[data-ext="md"]');
    assert.match((await b.saved(/\.md$/)).bytes.toString(), /^# .+/);
    await on('[data-ext="pdf"]');
    const pdf = await b.saved(/\.pdf$/);
    assert.match(pdf.bytes.subarray(0, 8).toString(), /^%PDF/);
    await on('[data-ext="html"]');
    assert.match((await b.saved(/\.html$/)).bytes.toString(), /<h1>/);
    await on('[data-ext="txt"]');
    assert.ok((await b.saved(/\.txt$/)).bytes.length > 200);
  },

  "No key's sign is cut or off its middle while another key says its name": async (b) => {
    const p = await b.open(PAGE);
    const bar = (fn, ...a) => b.own(p, "qs-guide", fn, ...a);
    const faults = () => bar((r) => [...r.querySelectorAll(".qs-guide-buttons > *")].filter((k) => k.offsetWidth).flatMap((k) => {
      const [all, sign] = [k, k.querySelector(".ssi, svg") || k].map((e) => e.getBoundingClientRect());
      const word = k.querySelector(".qs-key-name");
      const its = word && word.checkVisibility() && getComputedStyle(word).opacity > 0.9 && word.getBoundingClientRect();
      return [
        (sign.left < all.left + 1 || sign.right > all.right - 1) && "its sign is cut",
        all.width < all.height + 3 && Math.abs(sign.left + sign.right - all.left - all.right) > 3 && !k.matches(".qs-again-off") && "its sign is off the middle",
        its && (its.right > all.right - 4 || its.left < sign.right) && "its word is cut",
      ].filter(Boolean).map((x) => `${k.dataset.action}: ${x}`);
    }));
    for (const width of [1864, 1280, 760]) {
      await p.setViewport({ width, height: 800 });
      await p.keyboard.press("Escape");
      await sleep(300);
      await p.mouse.move(60, 600);
      await b.run("journal", "region");
      await b.toolbar(p);
      await sleep(800);
      assert.deepEqual(await faults(), [], `${width}, at rest`);
      for (const id of await bar((r) => [...r.querySelectorAll(".qs-guide-buttons > *")].filter((k) => k.offsetWidth).map((k) => k.dataset.action))) {
        const at = await key(b, p, id).catch(() => null);
        if (!at) continue;
        await p.mouse.move(at[0] - 3, at[1]);
        await p.mouse.move(at[0], at[1], { steps: 3 });
        await sleep(750);
        assert.deepEqual(await faults(), [], `${width}, over ${id}`);
      }
    }
  },

  "A key without a word says its name to a pointer that rests, not to one that passes": async (b) => {
    const p = await b.open(PAGE);
    await p.setViewport({ width: 1600, height: 800 }); // the bar takes half of it at most
    await b.run("journal", "region");
    await b.toolbar(p);
    await settled(p, '[data-qs-role="qs-guide"] >>> .qs-guide');
    const [x, y, w] = await key(b, p, "record");
    await p.mouse.move(x - 200, y);
    await p.mouse.move(x + 60, y, { steps: 8 });
    await p.mouse.move(x, y + 200, { steps: 4 });
    await sleep(500);
    assert.equal(await b.own(p, "qs-guide", (r) => r.querySelectorAll(".is-told").length), 0);
    await p.mouse.move(x, y, { steps: 3 });
    await until("its name", () => b.own(p, "qs-guide", (r) => !!r.querySelector('[data-action="record"].is-told')));
    await sleep(500);
    const now = await key(b, p, "record");
    assert.ok(now[2] > w + 30, `${now[2]} from ${w}`);
    const name = await b.own(p, "qs-guide", (r) => {
      const k = r.querySelector(".is-told");
      const [a, n] = [k.getBoundingClientRect(), k.querySelector(".qs-key-name").getBoundingClientRect()];
      return [n.left - a.left, a.right - n.right];
    });
    assert.ok(name[0] > 40 && name[1] >= 10, `the name is cut: ${name}`);
    await p.mouse.move(400, 500);
    await until("it to fold", async () => (await key(b, p, "record"))[2] < w + 2);
  },

  "The pointer is in the picture when that is wanted": async (b) => {
    for (const capturePointer of [false, true]) {
      await b.set({ capturePointer });
      await sleep(400);
      const p = await b.open("lab.example/words.html");
      await p.mouse.move(500, 400);
      await p.mouse.move(503, 403);
      await b.run("words", "visible");
      const { bytes } = await b.saved(/\.png$/);
      const { at } = await b.look(bytes, [[505, 410], [506, 412], [508, 412]]);
      assert.equal(at.some(([r, g, bl]) => r < 60 && g < 60 && bl < 70), capturePointer, JSON.stringify(at));
      await p.close();
    }
  },

  "Drawing on the page: brush, pointer, eraser, and on to the next page": async (b) => {
    const p = await b.open(PAGE);
    await b.run("journal", "draw");
    await until("the brushes", () => b.own(p, "qs-draw", (r) => !!r.querySelector('[data-tool="pen"][aria-checked="true"]')));
    await sleep(500);
    await drag(p, [300, 400], [500, 480]);
    await sleep(120);
    const some = await drawn(b, p);
    assert.ok(some > 300, `${some} points drawn`);
    // With the pointer the page is itself again.
    await press(b, p, '[data-tool="mouse"]');
    await p.evaluate(() => document.addEventListener("click", () => (window.hit = true), { once: true }));
    await p.mouse.click(400, 440);
    assert.equal(await p.evaluate(() => window.hit), true);
    assert.ok((await drawn(b, p)) > 300, "it stays while the page is used");
    await press(b, p, '[data-tool="erase"]');
    await drag(p, [400, 380], [400, 500], { steps: 20 });
    await sleep(120);
    assert.equal(await drawn(b, p), 0);
    await press(b, p, '[data-tool="mouse"]');
    await p.goto("http://tally.example/dash.html");
    await until("the bar on the next page", () => b.own(p, "qs-draw", (r) => !!r.querySelector('[data-tool="mouse"][aria-checked="true"]')));
    await press(b, p, '[data-do="close"]');
    await until("it to go", () => p.evaluate(() => !document.querySelector('[data-qs-role="qs-draw"], [data-qs-role="qs-ink"]')));
    await p.reload();
    await sleep(900);
    assert.equal(await p.evaluate(() => !!document.querySelector('[data-qs-role="qs-draw"]')), false);
  },

  "What is drawn is in the picture, the bar is not": async (b) => {
    const p = await b.open("lab.example/words.html");
    await b.run("words", "draw");
    await until("the brushes", () => b.own(p, "qs-draw", (r) => !!r.querySelector('[data-tool="pen"]')));
    await sleep(400);
    await press(b, p, '[data-board="light"]');
    await drag(p, [300, 400], [500, 400]);
    await sleep(150);
    await press(b, p, '[data-do="picture"]');
    const { bytes } = await b.saved(/\.png$/);
    const { at } = await b.look(bytes, [[400, 400], [500, 30], [400, 600]]);
    assert.ok(at[0][0] > 200 && at[0][1] < 90, `red: ${at[0]}`);
    assert.deepEqual(at[1], at[2], "the bar is in it");
    await until("the bar again", () => p.evaluate(() => document.querySelector('[data-qs-role="qs-draw"]').style.visibility !== "hidden"));
  },

  "However long Chrome takes for a picture, the bar stays out of it": async (b) => {
    const worker = await (await b.browser.waitForTarget((t) => t.type() === "service_worker" && t.url().includes(b.id))).worker();
    await worker.evaluate(() => {
      const take = chrome.tabs.captureVisibleTab.bind(chrome.tabs);
      self.__take = take;
      chrome.tabs.captureVisibleTab = async (...a) => (await new Promise((r) => setTimeout(r, 1800)), take(...a));
    });
    try {
      const p = await b.open("lab.example/words.html");
      await b.run("words", "draw");
      await until("the brushes", () => b.own(p, "qs-draw", (r) => !!r.querySelector('[data-tool="pen"]')));
      await sleep(400);
      await press(b, p, '[data-board="light"]');
      await press(b, p, '[data-do="picture"]');
      const { bytes } = await b.saved(/\.png$/);
      const { at } = await b.look(bytes, [[500, 30], [400, 600]]);
      assert.deepEqual(at[0], at[1], "the bar is in it");
    } finally {
      await worker.evaluate(() => { chrome.tabs.captureVisibleTab = self.__take; });
    }
  },
};
