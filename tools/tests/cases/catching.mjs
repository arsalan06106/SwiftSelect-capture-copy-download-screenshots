// What the clipboard catches: drops, copies pages hide, and other programs;
// and what it lies over, and beside.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PACKED } from "../../store-assets/lib.mjs";
import { sleep, start, until } from "../kit.mjs";

const LAB = "lab.example/lab.html";
const glass = (p) =>
  p.evaluate(() => {
    const el = document.querySelector('[data-qs-role="qs-clips"]')?.shadowRoot.querySelector(".clip");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { state: el.dataset.state, side: el.dataset.side, x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2, dark: el.classList.contains("qs-theme-glass-dark"), ready: el.classList.contains("is-ready"), waits: el.classList.contains("is-awaiting") };
  });
const entries = (b) => b.ctl.evaluate(async () => (await (await import("/src/clips/store.js")).listClips()).map((c) => c.text || c.kind));
const newest = (b) => b.ctl.evaluate(async () => { const { thumb, blob, ...c } = (await (await import("/src/clips/store.js")).listClips())[0]; return c; });
const inState = (p, state) => until(`it ${state}`, async () => (await glass(p))?.state === state);
async function bare(b, more = {}) {
  await b.fresh();
  await b.ctl.evaluate(async () => {
    await chrome.storage.local.remove(["clipSides", "clipClosed"]);
    await chrome.storage.local.set({ clipPlace: { side: "right", x: 1, y: 0.5 }, clipAsked: true, clipReadAsked: true, clipUsed: Date.now() });
    const s = await import("/src/clips/store.js");
    for (const c of await s.listClips()) await s.removeClip(c.id);
  });
  await b.set({ clipShelf: true, clipAll: true, ...more });
}
/** A drag as Chrome tells the page of it: over a way of points, then let go or taken elsewhere. */
const carry = (p, way, { text = "", html = "", file = null, drop = true, pause = 30 } = {}) =>
  p.evaluate(
    async (way, { text, html, file, drop, pause }) => {
      const data = new DataTransfer();
      if (text) data.setData("text/plain", text);
      if (html) data.setData("text/html", html);
      if (file) data.items.add(new File([Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0))], file.name, { type: file.type }));
      const seen = [];
      const say = (type, x, y) => {
        const on = document.elementFromPoint(x, y) || document.body;
        const e = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: data });
        on.dispatchEvent(e);
        return e.defaultPrevented;
      };
      const [x0, y0] = way[0];
      say("dragenter", x0, y0);
      let taken = false;
      for (const [x, y] of way) {
        taken = say("dragover", x, y);
        await new Promise((r) => setTimeout(r, pause));
        const el = document.querySelector('[data-qs-role="qs-clips"]').shadowRoot.querySelector(".clip");
        seen.push({ state: el.dataset.state, taken, ready: el.classList.contains("is-ready") });
      }
      if (drop) say("drop", ...way.at(-1));
      else if (drop === false) say("dragend", ...way.at(-1));
      return seen;
    },
    way,
    { text, html, file, drop, pause },
  );
const line = ([ax, ay], [bx, by], n = 12) => Array.from({ length: n + 1 }, (_, i) => [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);

/** A Chrome of its own, in which reading the clipboard was allowed. */
async function withReading(work, options = {}) {
  const packed = fs.mkdtempSync(path.join(os.tmpdir(), "swiftselect-catches-"));
  fs.cpSync(PACKED, packed, { recursive: true });
  const at = path.join(packed, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(at));
  manifest.permissions.push(...manifest.optional_permissions.splice(0));
  fs.writeFileSync(at, JSON.stringify(manifest));
  const b = await start({ ...options, packed });
  try {
    await bare(b);
    await work(b);
  } finally {
    await b.close();
    fs.rmSync(packed, { recursive: true, force: true });
  }
}

export const catching = {
  "a drag that comes to it is caught, one that goes by is left alone": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    const g = await glass(p);
    // Past it, down the middle of the page: nothing of it moves.
    let seen = await carry(p, line([300, 80], [320, 620]), { text: "elsewhere", drop: false });
    assert.ok(seen.every((s) => s.state === "ear" && !s.taken), `left alone: ${JSON.stringify(seen)}`);
    // To it: it comes out before it is there, and only then takes hold.
    seen = await carry(p, [...line([500, 300], [g.x - 20, g.cy]), ...line([g.x - 20, g.cy], [990, g.cy], 5)], { text: "The <b>slow</b> train", html: "<p>The <strong>slow</strong> train</p>" });
    assert.ok(!seen[0].taken && seen[0].state === "ear", "not at once");
    assert.ok(seen.at(-1).state === "drop" && seen.at(-1).taken && seen.at(-1).ready, JSON.stringify(seen.at(-1)));
    await until("the words", async () => (await entries(b)).length === 1);
    const clip = await newest(b);
    assert.ok(clip.rich && /<strong>slow<\/strong>/.test(clip.html), `with their form: ${clip.html}`);
    await inState(p, "ear");
  },

  "open, it makes way for a drag as a blob; pinned, it stays and can be dropped on": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    await carry(p, line([200, 200], [240, 300], 4), { text: "x", drop: null });
    assert.equal((await glass(p)).state, "drop", "a blob, while something is dragged");
    await p.evaluate(() => document.dispatchEvent(new DragEvent("dragend", { bubbles: true })));
    await inState(p, "ear");
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipPlace: { side: "right", x: 1, y: 0.4, pinned: true } }));
    await inState(p, "open");
    await sleep(700);
    const g = await glass(p);
    const png = await b.ctl.evaluate(async () => { const c = new OffscreenCanvas(60, 40); const x = c.getContext("2d"); x.fillStyle = "#e64"; x.fillRect(0, 0, 60, 40); return btoa(String.fromCharCode(...new Uint8Array(await (await c.convertToBlob()).arrayBuffer()))); });
    await carry(p, line([300, 300], [g.cx, g.cy], 8), { file: { data: png, name: "sunset.png", type: "image/png" }, drop: null });
    const over = await glass(p);
    assert.ok(over.state === "open" && over.ready && over.waits, JSON.stringify(over));
    await carry(p, [[g.cx, g.cy]], { file: { data: png, name: "sunset.png", type: "image/png" } });
    await until("the picture", async () => (await entries(b)).join() === "picture");
    assert.equal((await newest(b)).name, "sunset");
    // What it cannot keep it says no to.
    await carry(p, [[g.cx, g.cy]], { file: { data: btoa("PK"), name: "archive.zip", type: "application/zip" } });
    await sleep(400);
    assert.deepEqual(await entries(b), ["picture"]);
  },

  "text is caught on a page that keeps the copy event to itself": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    await p.evaluate(() => {
      const el = document.body.appendChild(document.createElement("p"));
      el.id = "chat";
      el.textContent = "See you at the harbour";
      el.addEventListener("copy", (e) => e.stopPropagation());
      getSelection().selectAllChildren(el);
    });
    await p.keyboard.down("Control");
    await p.keyboard.press("c");
    await p.keyboard.up("Control");
    await until("the words", async () => (await entries(b)).join() === "See you at the harbour");
  },

  "it lies over what has the highest place, and beside it": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    const y = (await glass(p)).cy;
    await p.evaluate((y) => {
      // As other extensions do it: their own root, at the very edge, highest of all.
      const other = document.documentElement.appendChild(document.createElement("div"));
      const inner = other.attachShadow({ mode: "closed" }).appendChild(document.createElement("div"));
      inner.style.cssText = `position:fixed;right:0;top:${y - 26}px;width:44px;height:52px;background:#e33;z-index:2147483647`;
      dispatchEvent(new Event("resize"));
    }, y);
    const g = await until("it to go beside", async () => { const g = await glass(p); return Math.abs(g.cy - y) > 40 && g; });
    await sleep(700);
    const now = await glass(p);
    assert.ok(now.y > y + 26 || now.y + now.h < y - 26, `beside it: ${JSON.stringify([g, now])}`);
    const over = await p.evaluate(() => document.querySelector('[data-qs-role="qs-clips"]').matches(":popover-open"));
    assert.ok(over, "in the top layer");
    // Its own place is not forgotten: only this page has something there.
    const place = await b.ctl.evaluate(async () => (await chrome.storage.local.get("clipPlace")).clipPlace);
    assert.equal(place.y, 0.5);
  },

  "it is as light or dark as the page, and changes with it": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    await p.evaluate(() => (document.body.style.background = "#fff"));
    await until("light", async () => !(await glass(p)).dark);
    // A dark spot right where it lies does not make it dark.
    await p.evaluate(() => {
      const spot = document.body.appendChild(document.createElement("div"));
      spot.style.cssText = "position:fixed;right:0;top:0;width:180px;height:100%;background:#111";
      document.body.classList.add("changed");
    });
    await sleep(400);
    assert.equal((await glass(p)).dark, false);
    // Nor does a page that only says so and is painted white.
    await p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
    await sleep(400);
    assert.equal((await glass(p)).dark, false);
    await p.evaluate(() => { document.documentElement.style.background = document.body.style.background = "#111"; document.querySelectorAll("body *").forEach((e) => (e.style.background = "#111")); });
    await until("dark", async () => (await glass(p)).dark);
    await b.set({ userTheme: "light" });
    await until("light, as it is set", async () => !(await glass(p)).dark);
  },

  "its menu holds its settings": async (b) => {
    await bare(b);
    const p = await b.open(LAB);
    await inState(p, "ear");
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    const press = (sel) => b.own(p, "qs-clips", (root, sel) => root.querySelector(sel).click(), sel);
    await press(".clip-more");
    await sleep(400);
    await press('[data-key="clipMost"] [data-value="120"]');
    await press('[data-key="clipDays"] [data-value="30"]');
    await press('[data-do="clipOutside"]');
    await until("the settings", () => b.ctl.evaluate(async () => { const s = await chrome.storage.local.get(["clipMost", "clipDays", "clipOutside"]); return s.clipMost === 120 && s.clipDays === 30 && s.clipOutside === false; }));
    await sleep(500);
    const r = await b.own(p, "qs-clips", (root) => { const r = root.querySelector(".clip-menu").getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom]; });
    assert.ok(r.every((d) => d >= 7), `all of it is seen: ${r}`);
  },

  "a long address stays in its entry": async (b) => {
    await bare(b);
    await b.ctl.evaluate(async () => {
      const s = await import("/src/clips/store.js");
      await s.addText("A paragraph that is long enough to have its age and its place beneath the words.", { host: "d3a9f1c0b7e24c55a1.eu-central-1.elb.internal-tools.example-company-name.com" });
      await s.addText("One more of them, from SwiftSelect's own page, long enough for a line beneath.", { host: chrome.runtime.id });
    });
    const p = await b.open(LAB);
    await b.run("lab", "clipboard");
    await inState(p, "open");
    await sleep(700);
    // A headless Chrome has no pointer that can hover: as with one.
    await b.own(p, "qs-clips", (root) => { for (const sheet of root.adoptedStyleSheets) for (let i = sheet.cssRules.length; i--; ) if (sheet.cssRules[i].media?.mediaText.includes("any-hover")) sheet.deleteRule(i); });
    const infos = await b.own(p, "qs-clips", (root) => [...root.querySelectorAll(".clip-row")].map((row) => { const [r, i] = [row, row.querySelector(".clip-info")].map((el) => el.getBoundingClientRect()); return { text: i.width && row.querySelector(".clip-info").textContent, in: i.left >= r.left && i.right <= r.right - 6 }; }));
    assert.ok(infos.length === 2 && infos.every((i) => i.in), JSON.stringify(infos));
    assert.ok(infos[0].text.startsWith("SwiftSelect"), infos[0].text);
    assert.ok(infos[1].text.includes("example-company-name.com") && infos[1].text.length < 40, infos[1].text);
  },

  "what is copied in another program comes in, once, and no card number": async () => {
    await withReading(async (b) => {
      const p = await b.open(LAB);
      await inState(p, "ear");
      // Another program: nothing on the page hears of it.
      const outside = (text) => b.ctl.evaluate((text) => chrome.runtime.sendMessage({ type: "write-text-to-clipboard", text }), text);
      const back = () => p.evaluate(() => dispatchEvent(new Event("focus")));
      await outside("Written in the editor");
      await back();
      await until("it", async () => (await entries(b)).join() === "Written in the editor");
      assert.equal((await newest(b)).host, "Another app");
      await sleep(900);
      await back();
      await sleep(900);
      assert.equal((await entries(b)).length, 1, "once");
      await outside("4111 1111 1111 1111");
      await back();
      await sleep(1500);
      assert.equal((await entries(b)).length, 1, "a card number is nobody's business");
      // Switched off it only waits, for whoever wants it.
      await b.set({ clipOutside: false });
      await outside("Only when I say so");
      await back();
      await sleep(1200);
      assert.equal((await entries(b)).length, 1);
      await b.run("lab", "clipboard");
      await inState(p, "open");
      await until("the offer", () => b.own(p, "qs-clips", (root) => root.querySelector(".clip-waits:not([hidden])")?.textContent.includes("Only when I say so")));
      await b.own(p, "qs-clips", (root) => root.querySelector(".clip-waits-key").click());
      await until("it is in", async () => (await entries(b))[0] === "Only when I say so");
      await until("the offer to go", () => b.own(p, "qs-clips", (root) => root.querySelector(".clip-waits").hidden));
    });
  },

  "a picture that is here already is not offered again, kept as a JPG or only in the Gallery": async () => {
    await withReading(async (b) => {
      await b.set({ clipOutside: false });
      const p = await b.open(LAB);
      await inState(p, "ear");
      // Photographs. `kept`: it is here as a JPG, as when a page's picture is copied, on the shelf or in the Gallery;
      // the system's clipboard gives it back as a PNG.
      const outside = (which, kept) => b.ctl.evaluate(async (which, kept) => {
        const c = Object.assign(document.createElement("canvas"), { width: 640, height: 420 });
        const g = c.getContext("2d");
        const sky = g.createLinearGradient(0, 0, 640, 420);
        for (const [at, colour] of which) sky.addColorStop(at, colour);
        g.fillStyle = sky;
        g.fillRect(0, 0, 640, 420);
        g.fillStyle = which[0][1];
        g.arc(420, 260, 90, 0, 7);
        g.fill();
        if (kept) {
          const blob = await (await fetch(c.toDataURL("image/jpeg", 0.8))).blob();
          if (kept === "shelf") await (await import("/src/clips/store.js")).addPicture(blob, { copied: true });
          else await (await import("/src/storage.js")).addCapture({ blob, width: 640, height: 420, type: "imported", title: "Wood" });
          const again = await createImageBitmap(blob);
          g.drawImage(again, 0, 0);
        }
        return chrome.runtime.sendMessage({ type: "write-image-to-clipboard", dataUrl: c.toDataURL("image/png") });
      }, which, kept);
      const hill = [[0, "#204060"], [1, "#e0a060"]];
      const wood = [[0, "#e8f0d0"], [1, "#205030"]];
      const offer = () => b.own(p, "qs-clips", (root) => { const w = root.querySelector(".clip-waits"); return !!w && !w.hidden; });
      const openIt = async () => { await b.run("lab", "clipboard"); await inState(p, "open"); };
      const lake = [[0, "#103050"], [1, "#90d0e0"]];
      const dusk = [[0, "#402050"], [1, "#f08060"]];
      await outside(hill);
      await openIt();
      await until("the offer", offer);
      await b.own(p, "qs-clips", (root) => root.querySelector(".clip-waits-key").click());
      await until("it is in", async () => (await entries(b)).join() === "picture");
      await until("the offer to go", async () => !(await offer()));
      // The page is loaded anew: the card asks again, and about others.
      for (const [which, kept] of [[hill, ""], [lake, "shelf"], [wood, "gallery"], [dusk, null]]) {
        await outside(which, kept);
        await p.reload();
        await until("the clipboard", async () => !!(await glass(p)));
        if ((await glass(p)).state !== "open") await openIt();
        if (kept === null) await until("a new one to be offered", offer);
        else { await sleep(3200); assert.equal(await offer(), false, `offered again, though here: ${kept || "the same"}`); }
      }
      assert.equal((await entries(b)).length, 2);
    });
  },
};
