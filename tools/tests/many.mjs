// The Gallery with 2,000 captures, each with its text: how long a person
// waits for the things they do there. In milliseconds.
//
//   node tools/tests/many.mjs [how many]
import { sleep, start, until } from "./kit.mjs";

const COUNT = Number(process.argv[2]) || 2000;
const b = await start({ w: 1280, h: 800, dpr: 1 });
await b.fresh();
await b.set({ retentionDays: 0 });

// Straight into the database: taking 2,000 captures would take an hour.
await b.ctl.evaluate(async (count) => {
  const { addCapture, listCaptures } = await import("/src/storage.js");
  const { packText, foldText } = await import("/src/words.js");
  const canvas = new OffscreenCanvas(1280, 800);
  const ctx = canvas.getContext("2d");
  const blobs = [];
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 60; n++) {
      ctx.fillStyle = `hsl(${(i * 30 + n * 7) % 360} 60% ${30 + (n % 5) * 12}%)`;
      ctx.fillRect((n * 137) % 1200, (n * 83) % 760, 220, 90);
    }
    blobs.push(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 }));
  }
  const first = await addCapture({ blob: blobs[0], title: "First", url: "https://a.example/", type: "region" });
  const db = await new Promise((ok) => (indexedDB.open("swiftselect_db").onsuccess = (e) => ok(e.target.result)));
  const vocabulary = Array.from({ length: 3000 }, (_, i) => `word${i.toString(36)}`);
  const rows = Array.from({ length: count - 1 }, (_, i) => {
    const words = Array.from({ length: 400 }, (_, n) => ({ text: vocabulary[(i * 31 + n * 17) % 3000], x: (n % 10) * 90, y: Math.floor(n / 10) * 20, width: 80, height: 16, block: Math.floor(n / 40) }));
    return { words, packed: packText({ width: 1280, height: 800, words }), plain: foldText(words.map((w) => w.text).join(" ")) };
  });
  for (let from = 0; from < rows.length; from += 200) {
    const tx = db.transaction(["screenshots", "texts"], "readwrite");
    rows.slice(from, from + 200).forEach(({ packed, plain }, k) => {
      const i = from + k;
      const { id, ...record } = first;
      const site = `site${i % 40}.example`;
      tx.objectStore("screenshots").add({
        ...record, blob: blobs[i % 12], title: `Capture ${i} of ${site}`, url: `https://${site}/page/${i}`,
        type: ["region", "visible", "fullpage", "annotated"][i % 4], favorite: i % 20 === 0, createdAt: Date.now() - i * 3600e3 * 6,
      }).onsuccess = (e) => tx.objectStore("texts").put({ id: e.target.result, plain, data: new Blob([packed]) });
    });
    await new Promise((ok, no) => ((tx.oncomplete = ok), (tx.onerror = () => no(tx.error))));
  }
  return (await listCaptures()).length;
}, COUNT);

const p = await b.browser.newPage();
await p.evaluateOnNewDocument(() => {
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true });
});
const times = {};
/** From the start of `act` until the frame after `test` holds. */
const time = async (name, act, test) => {
  await p.evaluate(() => (window.__long.length = 0));
  const ms = await p.evaluate(
    async (act, test) => {
      const from = performance.now();
      await new Function(`return (${act})()`)();
      const holds = new Function(`return (${test})()`);
      while (!holds()) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      return performance.now() - from;
    },
    act.toString(),
    test.toString(),
  );
  await sleep(700);
  const long = await p.evaluate(() => Math.max(0, ...window.__long));
  times[name] = ms;
  console.log(`${name.padEnd(34)} ${String(Math.round(ms)).padStart(6)} ms   longest block ${long} ms`);
};
await p.bringToFront();
const opened = Date.now();
await p.goto(`chrome-extension://${b.id}/gallery.html`, { waitUntil: "domcontentloaded" });
await until("the first cards", () => p.evaluate(() => !!document.querySelector(".card")).catch(() => false), 60000);
await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
console.log(`${"open".padEnd(34)} ${String(Date.now() - opened).padStart(6)} ms   longest block ${await p.evaluate(() => Math.max(0, ...window.__long))} ms`);
await sleep(1500);

const total = () => p.evaluate(() => document.querySelector("#section-count").textContent);
console.log("shows", await total(), "with", await p.evaluate(() => document.querySelectorAll(".card").length), "cards in the page");
await time("a view with fewer", () => document.querySelector('[data-filter="favorites"]').click(), () => /Favorites/.test(document.querySelector("#section-title").textContent) && document.querySelector(".card"));
await time("back to all", () => document.querySelector('[data-filter="all"]').click(), () => /All/.test(document.querySelector("#section-title").textContent) && document.querySelector(".card"));
const type = (text) => `() => { const s = document.querySelector("#search"); s.value = ${JSON.stringify(text)}; s.dispatchEvent(new Event("input", { bubbles: true })); }`;
await time("search a word in the text", type("word1f"), () => !/2,000|^$/.test(document.querySelector("#section-count").textContent));
await time("search ends", type(""), () => /2,000/.test(document.querySelector("#section-count").textContent) || document.querySelectorAll(".card").length > 100);
await time("select everything", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true })), () => /selected|\d/.test(document.querySelector("#bulk-count").textContent));
await time("select nothing", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })), () => !document.querySelector("#bulk-bar").classList.contains("is-open"));
await time("a star", () => document.querySelector(".card-fav").click(), () => true);
const scroll = await p.evaluate(async () => {
  const canvas = document.querySelector("#canvas");
  const gaps = [];
  let last = performance.now();
  for (let i = 0; i < 180; i++) {
    canvas.scrollTop += 240;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now();
    gaps.push(now - last);
    last = now;
  }
  gaps.sort((a, b) => a - b);
  return { middle: gaps[90], worst: gaps.at(-1), late: gaps.filter((g) => g > 34).length, at: canvas.scrollTop };
});
console.log(`${"scrolling, a frame".padEnd(34)} ${scroll.middle.toFixed(0).padStart(6)} ms   worst ${scroll.worst.toFixed(0)} ms, ${scroll.late} of 180 late`);
await b.close();
