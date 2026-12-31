// Reference pictures of every glass surface, in light and dark.
//
//   node tools/tests/surfaces.mjs save              keep how it looks now
//   node tools/tests/surfaces.mjs                   compare, list what moved
//   node tools/tests/surfaces.mjs compare toolbar   only surfaces so named
//   node tools/tests/surfaces.mjs flat [names]      what is flat and should be liquid glass
//   node tools/tests/surfaces.mjs keys [names]      keys whose content runs over or lies lost
//   node tools/tests/surfaces.mjs centre [names]    things to choose from whose words are not in the middle of their key
//   node tools/tests/surfaces.mjs filled [names]    filled keys that are not made and do not answer as Copy does
//   node tools/tests/surfaces.mjs drops [names]     chosen drops that are not taller than their bar, or cut off
//   node tools/tests/surfaces.mjs styles <dir>      every style of every element, against another build
//
// Pictures stay on this computer (reference/, not in git): another Chrome or
// graphics card draws glass slightly differently. To rebuild the reference
// of a release, check it out elsewhere, `npm run package`, and save there.
// A surface that moved gets a side-by-side in out/: before, after, changes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drag, settled, sleep, start, until } from "./kit.mjs";
import { pinArea } from "./cases/pin.mjs";
import { askedHow } from "./cases/record.mjs";
import { ROOT, stage, tool } from "./cases/studio.mjs";
import { flatSurfaces, looseKeys, lowDrops, oddKeys, offCentre } from "./flat.mjs";
import { compareStyles, sheetsOf } from "./styles.mjs";
import { PACKED } from "../store-assets/lib.mjs";
import { seedGallery } from "../store-assets/raw.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REFERENCE = path.join(HERE, "reference");
const OUT = path.join(HERE, "out");
const [action = "compare", ...rest] = process.argv.slice(2);
const old = action === "styles" && sheetsOf(rest.shift());
const now = old && sheetsOf(PACKED);
const only = rest;
const saving = action === "save";
// Frames differ by a hair between runs; a real change is larger than this.
const TOLERANCE = 10; // per channel, of 255
const ALLOWED = 0.0006; // share of pixels

const J = "northbound.example/journal.html";
const D = "tally.example/dash.html";
const box = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);

async function openStudio(b) {
  const p = await b.open(J);
  await b.run("journal", "annotate");
  const s = await stage(p);
  return { p, s };
}

async function extensionPage(b, url) {
  const p = await b.page(url);
  await p.setViewport({ width: 1200, height: 760, deviceScaleFactor: 1 });
  await sleep(700);
  // The mark says hello as a page opens; for a picture it lies still.
  await p.evaluate(() => document.querySelectorAll("[data-logo].is-playing").forEach((el) => el.classList.remove("is-playing")));
  return p;
}

/** The clipboard on a page, with a text, a colour, an address and code. */
async function clipboardAt(b, clipPlace, url = J) {
  await b.ctl.evaluate(async (clipPlace) => {
    const st = await import("/src/clips/store.js");
    for (const c of await st.listClips()) await st.removeClip(c.id);
    for (const text of ["Seven valleys, one slow train north. The line climbs out of the fog a little after six.", "https://northbound.example/journal/seven-valleys", "#5b6cf0", "export const near = (a, b, by = 6) => {\n  return Math.abs(a - b) <= by;\n};"]) await st.addText(text, { host: "northbound.example" });
    await chrome.storage.local.set({ clipPlace, clipShelf: true, clipAsked: true, clipReadAsked: true, clipClosed: false });
  }, clipPlace);
  const p = await b.open(url);
  await until("the clipboard", () => p.evaluate(() => !!document.querySelector("[data-qs-role=qs-clips]")?.shadowRoot.querySelector(".clip")));
  await sleep(800);
  return p;
}

/** Two collections, one with captures in it. */
const collect = (b) =>
  b.ctl.evaluate(async () => {
    const st = await import("/src/storage.js");
    for (const c of await st.listCollections()) await st.deleteCollection(c.id);
    const work = await st.addCollection("Client work");
    await st.addCollection("Ideas for the new site");
    await st.setCollected((await st.listCaptures()).slice(0, 3).map((r) => r.id), work);
  });

/** One capture and the same with a few things changed, over each other. */
async function comparing(b) {
  await b.ctl.evaluate(async () => {
    const st = await import("/src/storage.js");
    const all = await st.listCaptures();
    if (all.some((r) => r.title === "Dashboard after")) return;
    const from = all.find((r) => r.title.startsWith("Revenue"));
    const bitmap = await createImageBitmap(from.blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const k = bitmap.width / 1120;
    ctx.fillStyle = "#12b886";
    ctx.fillRect(620 * k, 60 * k, 120 * k, 40 * k);
    ctx.fillStyle = "#ffe8cc";
    ctx.fillRect(320 * k, 420 * k, 150 * k, 90 * k);
    await st.addCapture({ blob: await canvas.convertToBlob({ type: "image/png" }), title: "Dashboard after", type: "visible", createdAt: from.createdAt + 6e4 });
  });
  const p = await extensionPage(b, "gallery.html");
  await p.evaluate(() => {
    const cards = [...document.querySelectorAll(".card")];
    for (const title of ["Dashboard after", "Revenue"]) cards.find((c) => c.querySelector(".card-title").textContent.startsWith(title)).querySelector(".card-select").click();
  });
  await sleep(600);
  await p.click("[data-bulk=compare]");
  await until("the changes", () => p.evaluate(() => /marked/.test(document.querySelector(".compare-says").textContent)));
  await p.evaluate(() => document.querySelectorAll(".compare-label span").forEach((el) => (el.textContent = "Dec 23, 2026, 3:28 PM")));
  await sleep(500);
  return p;
}

/** Record a page for a moment; 0 seconds leaves the recorder running. */
async function film(b, p, seconds = 2) {
  await b.set({ saveToGallery: true, outputDestination: "none" });
  const recorder = (does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: "offscreen-record", does }), does);
  await askedHow(b, p);
  await p.keyboard.press("Enter");
  await until("the recording", async () => (await recorder("state").catch(() => null))?.state === "recording", 9000);
  if (!seconds) return;
  await sleep(seconds * 1000);
  await recorder("stop");
  await until("the recording in the Gallery", async () => (await b.captures()).some((r) => r.type === "recording"));
}

/** The question, with the camera on: a made up one (see the arguments of Chrome). */
async function withYou(b, size) {
  const allow = await b.ctl.createCDPSession();
  for (const name of ["camera", "microphone"]) await allow.send("Browser.setPermission", { origin: `chrome-extension://${b.id}`, permission: { name }, setting: "granted" });
  await b.set({ recordCamera: true, recordVoice: true, recordFace: { x: 1, y: 1, size: 0.24, shape: "round", mirror: true } });
  const p = await b.open(J);
  if (size) await p.setViewport(size);
  await askedHow(b, p);
  await until("you", () => p.evaluate(() => document.querySelector('[data-qs-role="qs-face"]')?.dataset.live === "true"), 9000);
  return p;
}
async function openDock(b, p) {
  const mode = () => b.own(p, "qs-dock", (root) => root.host.dataset.mode);
  await until("the keys", async () => ["rest", "open"].includes(await mode()), 12000);
  const [x, y] = await b.own(p, "qs-dock", (root) => {
    const r = root.querySelector(".qs-dock").getBoundingClientRect();
    return [r.x + r.width / 2, r.y + 12];
  });
  await p.mouse.move(x, y, { steps: 3 });
  await until("the open keys", async () => (await mode()) === "open");
}

/** Each leaves a page looking as it should be photographed. */
const SURFACES = {
  async toolbar(b) {
    const p = await b.open(J);
    await b.run("journal", "region");
    await b.toolbar(p);
    return p;
  },
  async selection(b) {
    const p = await b.open(J);
    await b.run("journal", "region");
    await b.toolbar(p);
    await drag(p, [140, 160], [620, 470], { release: false });
    return p;
  },
  async "selection-adjust"(b) {
    const p = await b.open(J);
    await b.run("journal", "region");
    await b.toolbar(p);
    await p.keyboard.down("Alt");
    await drag(p, [140, 160], [620, 470]);
    await p.keyboard.up("Alt");
    await p.mouse.move(400, 300);
    return p;
  },
  async "selection-several"(b) {
    const p = await b.open(J);
    await b.run("journal", "several");
    await b.toolbar(p);
    await drag(p, [60, 120], [520, 240]);
    await sleep(300);
    await drag(p, [60, 300], [360, 420]);
    return p;
  },
  async "selection-panel"(b) {
    const p = await b.open("lab.example/panels.html");
    await b.run("panels", "panel");
    await b.toolbar(p);
    await p.mouse.move(400, 400);
    await p.mouse.move(420, 420, { steps: 3 });
    return p;
  },
  async "panel-size"(b) {
    const p = await b.open(D);
    await b.set({ areaShape: "exact" });
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, ".qs-fold-line");
    return p;
  },
  async "panel-capture"(b) {
    const p = await b.open(D);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    return p;
  },
  async "panel-several"(b) {
    const p = await SURFACES["panel-capture"](b);
    await b.tap(p, "[data-mode=several]");
    return p;
  },
  async "text-pointer"(b) {
    const p = await b.open(J);
    await b.run("journal", "text");
    await b.toolbar(p);
    await p.mouse.move(300, 300);
    return p;
  },
  async "text-message"(b) {
    const p = await b.open(J);
    await b.run("journal", "text");
    await b.toolbar(p);
    await drag(p, [40, 120], [620, 470]);
    await b.status(p, /Copied/);
    await p.evaluate(() => document.querySelector("[data-qs-role=qs-status]").shadowRoot.querySelector(".qs-save-btn").focus());
    await sleep(500);
    return p;
  },
  async "panel-gallery"(b) {
    const p = await b.open(D);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, "[data-tab=gallery]");
    return p;
  },
  async "panel-card"(b) {
    const p = await SURFACES["panel-gallery"](b);
    await sleep(700);
    const [x, y] = await b.own(p, "qs-guide", (root) => {
      const narrow = [...root.querySelectorAll(".qs-peek-card")].sort((a, c) => a.offsetWidth - c.offsetWidth)[0].getBoundingClientRect();
      return [narrow.x + narrow.width / 2, narrow.y + 60];
    });
    await p.mouse.move(x, y);
    return p;
  },
  async "panel-settings"(b) {
    const p = await b.open(D);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, "[data-tab=settings]");
    return p;
  },
  async "panel-page"(b) {
    await b.set({ hideLive: true, videoSpeed: true, hideKinds: ["emails", "phones", "cards", "codes", "names"], hideWords: ["Northwind", "Harbour Lane"] });
    const p = await b.open(D);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, ".qs-fold-line");
    await sleep(500);
    await b.tap(p, "[data-open=hideLive]");
    return p;
  },
  async "panel-speed"(b) {
    const p = await this["panel-page"](b);
    await sleep(500);
    await b.tap(p, "[data-pane=hideLive] [data-do=back]");
    await sleep(500);
    await b.tap(p, "[data-tab=settings]");
    await sleep(500);
    await b.tap(p, ".qs-set-all [data-open=videoSpeed]");
    return p;
  },
  async "panel-hide-off"(b) {
    const p = await SURFACES["panel-page"](b);
    await b.set({ hideLive: false });
    await sleep(400);
    return p;
  },
  async "panel-speed-off"(b) {
    const p = await SURFACES["panel-speed"](b);
    await b.set({ videoSpeed: false });
    await sleep(400);
    return p;
  },
  async "panel-speed-now"(b) {
    await b.set({ hideLive: false });
    const p = await SURFACES["speed-badge"](b);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, "[data-tab=settings]");
    await sleep(500);
    await b.tap(p, ".qs-set-all [data-open=videoSpeed]");
    return p;
  },
  async "speed-badge"(b) {
    await b.set({ videoSpeed: true, speedOpacity: 1 });
    const p = await b.open(D);
    await p.evaluate(async () => {
      const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
      const g = c.getContext("2d");
      const film = (x) => {
        const f = g.createLinearGradient(x, 0, 640, 360);
        f.addColorStop(0, "#f7b267"); f.addColorStop(0.4, "#d64f8c"); f.addColorStop(1, "#2a3a9e");
        g.fillStyle = f; g.fillRect(0, 0, 640, 360);
        g.fillStyle = "#fff"; for (let i = 0; i < 9; i++) g.fillRect(20 + i * 74, 18, 34, 12);
      };
      film(0);
      setInterval(() => film(0), 60);
      const one = (left, keys) => {
        const box = Object.assign(document.createElement("div"), { innerHTML: `<video muted style="width:100%;height:100%;object-fit:cover"></video>${keys}` });
        box.style.cssText = `position:fixed;z-index:99;top:60px;left:${left}px;width:440px;height:260px`;
        document.body.append(box);
        const v = box.querySelector("video");
        v.srcObject = c.captureStream(20);
        return v.play();
      };
      const key = (at) => `<div role="button" style="position:absolute;${at};width:34px;height:34px;border-radius:50%;background:#0008;color:#fff;display:grid;place-items:center">♪</div>`;
      await one(60, key("left:10px;top:10px"));
      await one(560, key("left:10px;top:10px") + key("right:10px;top:10px"));
    });
    await until("both badges", () => b.own(p, "qs-speed", (r) => r.querySelectorAll(".speed:not([hidden])").length === 2));
    await sleep(500);
    const at = await b.own(p, "qs-speed", (r) => { const x = r.querySelectorAll(".speed")[1].getBoundingClientRect(); return [x.x + 24, x.y + 15]; });
    await p.mouse.move(...at);
    return p;
  },
  async "speed-badge-white"(b) {
    const p = await SURFACES["speed-badge"](b);
    await b.set({ speedOpacity: 0.55 });
    await p.evaluate(() => { for (const v of document.querySelectorAll("video")) v.style.filter = "grayscale(1) brightness(4)"; });
    await p.mouse.move(5, 600);
    await sleep(500);
    return p;
  },
  async "drop-hint"(b) {
    await b.ctl.evaluate(() => chrome.storage.local.set({ clipShelf: true, clipAsked: true, clipReadAsked: true, clipClosed: false }));
    const p = await b.open(J);
    await sleep(900);
    await p.evaluate(() => {
      const data = new DataTransfer();
      data.setData("text/plain", "Seven valleys, one slow train north");
      const go = (x) => document.body.dispatchEvent(new DragEvent("dragover", { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: 300, dataTransfer: data }));
      let x = 500;
      setInterval(() => go((x = Math.min(820, x + 6))), 40);
    });
    await sleep(1600);
    return p;
  },
  async "toolbar-text"(b) {
    const p = await b.open(J);
    await b.run("journal", "text");
    await b.toolbar(p);
    await p.mouse.move(300, 500);
    return p;
  },
  async message(b) {
    await b.set({ outputDestination: "clipboard" });
    const p = await b.open(J);
    await b.run("journal", "visible");
    await b.status(p, /Copied/);
    await p.evaluate(() => document.querySelector("[data-qs-role=qs-status]").shadowRoot.querySelector(".qs-save-btn").focus());
    await sleep(500);
    return p;
  },
  async progress(b) {
    const p = await b.open(J);
    await b.run("journal", "full");
    await b.status(p, /Part 3/);
    await sleep(250);
    p.now = true; // later it would be part 4
    return p;
  },
  async countdown(b) {
    await b.set({ captureDelay: 5 });
    const p = await b.open(J);
    await b.run("journal", "timer");
    await until("the countdown", () => p.$("[data-qs-role=qs-countdown-card]"));
    return p;
  },
  async pin(b) {
    const p = await b.open(J);
    await pinArea(b, p, { l: 60, t: 200, r: 460, b: 420 });
    const r = await b.own(p, "qs-pin", (root) => { const x = root.querySelector(".qs-pin").getBoundingClientRect(); return [x.x + 150, x.y + 150]; });
    await p.mouse.move(...r);
    return p;
  },
  async "pin-small"(b) {
    const p = await b.open(D);
    await pinArea(b, p, { l: 60, t: 200, r: 190, b: 280 });
    await b.own(p, "qs-pin", (root) => root.querySelector(".qs-pin").focus());
    await p.keyboard.press("ArrowDown");
    for (let i = 0; i < 6; i++) { await p.keyboard.down("Shift"); await p.keyboard.press("ArrowDown"); await p.keyboard.up("Shift"); }
    return p;
  },
  async "clipboard-edge"(b) {
    return clipboardAt(b, { side: "right", x: 1, y: 0.5 });
  },
  async "clipboard-link"(b) {
    const p = await clipboardAt(b, { side: "", x: 0.8, y: 0.5 });
    await b.ctl.evaluate(async () => (await import("/src/clips/store.js")).addText("https://northbound.example/journal"));
    // What it says for a moment, held for the picture.
    await b.own(p, "qs-clips", (root) => void setInterval(() => root.querySelector(".clip").classList.add("is-news"), 40));
    await sleep(900);
    return p;
  },
  // On a plain white page, where glass has nothing behind it to show.
  async "clipboard-edge-white"(b) {
    return clipboardAt(b, { side: "right", x: 1, y: 0.5 }, D);
  },
  async "clipboard-drop-white"(b) {
    const p = await clipboardAt(b, { side: "", x: 0.62, y: 0.8 }, D);
    await b.ctl.evaluate(async () => { const st = await import("/src/clips/store.js"); for (let i = 1; i < 23; i++) await st.addText(`line ${i}`); });
    await sleep(3000);
    return p;
  },
  async "clipboard-pinned-white"(b) {
    return clipboardAt(b, { side: "right", x: 1, y: 0.5, pinned: true }, D);
  },
  async "clipboard-pinned"(b) {
    return clipboardAt(b, { side: "right", x: 1, y: 0.5, pinned: true });
  },
  async "clipboard-drop"(b) {
    return clipboardAt(b, { side: "", x: 0.8, y: 0.5 });
  },
  async clipboard(b) {
    const p = await clipboardAt(b, { side: "right", x: 1, y: 0.5 });
    await b.run("journal", "clipboard");
    await sleep(900);
    await p.mouse.move(900, 230);
    return p;
  },
  async studio(b) {
    const { p, s } = await openStudio(b);
    await tool(p, "rect");
    await drag(p, s.at(120, 200), s.at(420, 420));
    await p.mouse.move(5, 5);
    return p;
  },
  async "studio-start"(b) {
    await b.ctl.evaluate(async () => {
      const [c] = (await (await import("/src/storage.js")).listCaptures()).filter((r) => r.type === "region");
      await (await import("/src/clips/store.js")).addPicture((await (await import("/src/storage.js")).getCapture(c.id)).blob);
    });
    const p = await extensionPage(b, "gallery.html#annotate");
    await until("the start box", () => p.evaluate(() => !!document.querySelector(".qs-start-ways .has-picture img")));
    await sleep(800);
    return p;
  },
  async "studio-unsaved"(b) {
    const { p, s } = await openStudio(b);
    await tool(p, "rect");
    await drag(p, s.at(120, 200), s.at(420, 420));
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await p.mouse.move(5, 5);
    return p;
  },
  async "studio-layers"(b) {
    const { p, s } = await openStudio(b);
    await tool(p, "arrow");
    await drag(p, s.at(120, 200), s.at(420, 420));
    await p.click(`${ROOT} [data-wing-left=layers]`);
    return p;
  },
  async "studio-design"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} [data-wing-right=frame]`);
    return p;
  },
  async "studio-adjust"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} [data-wing-right=filters]`);
    return p;
  },
  async "studio-style"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} .qs-style-chip`);
    return p;
  },
  async "studio-hide"(b) {
    const p = await b.open("lab.example/private.html");
    await b.run("private", "annotate");
    await stage(p);
    await p.click(`${ROOT} [data-act="hide-private"]`);
    await sleep(500);
    await p.click(`${ROOT} .qs-hide-row:nth-child(2)`);
    await p.mouse.move(5, 5);
    await sleep(300);
    return p;
  },
  async "studio-blur"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} [data-tool="blur"]`);
    await p.click(`${ROOT} .qs-style-chip`);
    await p.mouse.move(5, 5);
    await sleep(500);
    return p;
  },
  async "studio-export"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} .qs-dl-caret-btn`);
    return p;
  },
  async "studio-crop"(b) {
    const { p } = await openStudio(b);
    await tool(p, "crop");
    return p;
  },
  async "studio-marks"(b) {
    const { p, s } = await openStudio(b);
    await tool(p, "arrow");
    await drag(p, s.at(560, 330), s.at(800, 450));
    await drag(p, s.at(680, 390), s.at(640, 460)); // bent by its middle
    await tool(p, "measure");
    await drag(p, s.at(60, 600), s.at(420, 600));
    await tool(p, "magnify");
    await drag(p, s.at(60, 230), s.at(230, 290));
    await p.mouse.move(5, 5);
    return p;
  },
  async "studio-snap"(b) {
    const { p, s } = await openStudio(b);
    await tool(p, "rect");
    await drag(p, s.at(120, 120), s.at(360, 260));
    await drag(p, s.at(520, 400), s.at(700, 520));
    await tool(p, "select");
    await drag(p, s.at(560, 400), s.at(162, 440), { release: false, steps: 14 });
    return p;
  },
  async "studio-looks"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} [data-wing-right=frame]`);
    await sleep(400);
    for (const [n, name] of [[3, "Weekly notes"], [6, "Bug report"]]) {
      await p.click(`${ROOT} [data-template-id]:nth-child(${n})`);
      await p.click(`${ROOT} #qs-look-save`);
      await p.keyboard.type(name);
      await p.keyboard.press("Enter");
      await sleep(300);
    }
    await p.click(`${ROOT} #qs-look-save`);
    await sleep(6000); // the messages go
    await p.mouse.move(5, 5);
    return p;
  },
  async "studio-style-magnify"(b) {
    const { p } = await openStudio(b);
    await tool(p, "magnify");
    await p.click(`${ROOT} .qs-style-chip`);
    return p;
  },
  async "studio-style-measure"(b) {
    const { p } = await openStudio(b);
    await tool(p, "measure");
    await p.click(`${ROOT} .qs-style-chip`);
    return p;
  },
  gallery: (b) => extensionPage(b, "gallery.html"),
  async "gallery-wide"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.setViewport({ width: 1500, height: 760, deviceScaleFactor: 1 });
    return p;
  },
  async "gallery-narrow"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.setViewport({ width: 760, height: 700, deviceScaleFactor: 1 });
    return p;
  },
  async "gallery-tall"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.setViewport({ width: 1300, height: 960, deviceScaleFactor: 1 });
    await sleep(500);
    return p;
  },
  async "gallery-trash"(b) {
    const p = await extensionPage(b, "gallery.html#trash");
    return p;
  },
  async "gallery-selected"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.evaluate(() => [...document.querySelectorAll(".card-select")].slice(0, 2).forEach((x) => x.click()));
    return p;
  },
  async "gallery-hover"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.hover(".card + .card .card-thumb");
    await sleep(700);
    return p;
  },
  async "gallery-preview"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click(".card-thumb");
    return p;
  },
  async "gallery-collections"(b) {
    await collect(b);
    const p = await extensionPage(b, "gallery.html");
    await p.evaluate(() => [...document.querySelectorAll(".card-select")].slice(0, 2).forEach((x) => x.click()));
    await sleep(500);
    await p.click("[data-bulk=collect]");
    return p;
  },
  async "gallery-collection-new"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click("#new-collection");
    await sleep(300);
    await p.keyboard.type("Client work");
    await p.addStyleTag({ content: "* { caret-color: transparent !important; }" });
    return p;
  },
  async compare(b) {
    const p = await comparing(b);
    return p;
  },
  async "compare-side"(b) {
    const p = await comparing(b);
    await p.click("[data-way=side]");
    return p;
  },
  async "settings-storage"(b) {
    const p = await extensionPage(b, "gallery.html#settings");
    await p.evaluate(() => document.querySelector("#backup-save").scrollIntoView({ block: "center", behavior: "instant" }));
    return p;
  },
  settings: (b) => extensionPage(b, "gallery.html#settings"),
  async "settings-smart"(b) {
    const p = await extensionPage(b, "gallery.html#settings/set-smart");
    await p.setViewport({ width: 1280, height: 1900 });
    await sleep(1200);
    return p;
  },
  async "settings-more"(b) {
    const p = await extensionPage(b, "gallery.html#settings/set-more");
    await sleep(1200);
    return p;
  },
  async "settings-end"(b) {
    const p = await extensionPage(b, "gallery.html#settings");
    await p.evaluate(() => document.querySelector("#g-shortcuts").scrollIntoView({ block: "center", behavior: "instant" }));
    return p;
  },
  converter: (b) => extensionPage(b, "gallery.html#convert"),
  async tooltip(b) {
    const p = await SURFACES.toolbar(b);
    await settled(p, "[data-qs-role=qs-guide] >>> .qs-guide");
    await b.own(p, "qs-guide", (root) => root.querySelector("[data-action=full], .qs-guide-btn").focus());
    await p.keyboard.press("ArrowRight"); // focus shows it, and the mouse cannot wander off
    await p.mouse.move(...(await b.own(p, "qs-guide", (root) => {
      const r = root.querySelectorAll(".qs-guide-btn")[1].getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })));
    await until("the tooltip", () => b.own(p, "qs-guide", (root) => !!root.querySelector(".qs-tooltip-visible")));
    return p;
  },
  async "studio-picker"(b) {
    const { p } = await openStudio(b);
    await p.click(`${ROOT} #qs-wing-add-btn`);
    await sleep(500);
    await p.click(`${ROOT} [data-add-source=gallery]`);
    await sleep(1200);
    await p.evaluate((root) => [...document.querySelectorAll(`${root} .qs-gp-card`)].slice(0, 2).forEach((c) => c.click()), ROOT);
    return p;
  },
  async "studio-tooltip"(b) {
    const { p } = await openStudio(b);
    await p.hover(`${ROOT} [data-tool="arrow"]`);
    return p;
  },
  async "gallery-list"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click("[data-view=list]");
    await p.mouse.move(5, 5);
    return p;
  },
  async "gallery-toast"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.evaluate(async () => {
      const { toast } = await import("./src/pageKit.js");
      toast("2 captures moved to Trash", { action: "Undo", onAction: () => {}, duration: 60000 });
      toast("This part could not be saved", { error: true, duration: 60000 });
    });
    return p;
  },
  async tour(b) {
    const p = await extensionPage(b, "welcome.html");
    await p.setViewport({ width: 1200, height: 1500, deviceScaleFactor: 1 });
    await sleep(500);
    return p;
  },
  async "gallery-about"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click("#cv-info-btn");
    return p;
  },
  ...Object.fromEntries(["page", "gallery", "clips", "media", "hide", "set"].map((view) => [`side-${view}`, async (b) => {
    if (view === "hide") await b.set({ hideLive: true, videoSpeed: true, hideWords: ["Northwind"] });
    const p = await extensionPage(b, "sidepanel.html");
    await p.setViewport({ width: 380, height: 820 });
    await p.click(`[data-view="${view === "hide" ? "set" : view}"]`);
    if (view === "hide") {
      await p.waitForSelector('[data-go="hide:hideLive"]', { visible: true });
      await p.click('[data-go="hide:hideLive"]');
    }
    await sleep(1400);
    if (view === "gallery" || view === "set") await p.evaluate((v) => (document.querySelector(`#view-${v}`).scrollTop = 170), view);
    if (view === "gallery") await p.mouse.move(280, 390);
    if (view === "page") await p.evaluate(() => { document.querySelector("#side-can").inert = false; document.querySelector("#side-closed").hidden = true; });
    await sleep(400);
    return p;
  }])),
  async "gallery-capture"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click("#open-capture");
    await until("the open pages", () => p.evaluate(() => document.querySelectorAll(".capture-pop .popup-tab").length > 1));
    return p;
  },
  async "gallery-feedback"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.click("#open-feedback");
    return p;
  },
  async "gallery-tooltip"(b) {
    const p = await extensionPage(b, "gallery.html");
    await p.hover("[data-view=list]");
    return p;
  },
  async "gallery-notices"(b) {
    await b.ctl.evaluate(async () => {
      const { recordIssue } = await import("/src/issues.js");
      await recordIssue({ title: "The copy was refused", detail: "The page does not let anything be copied. The capture was saved as a file.", source: "northbound.example" });
    });
    const p = await extensionPage(b, "gallery.html");
    await p.click("#issues-btn");
    return p;
  },
  async "converter-images"(b) {
    const ids = await b.ctl.evaluate(async () => (await (await import("/src/storage.js")).listCaptures()).slice(0, 3).map((r) => r.id));
    const p = await extensionPage(b, `gallery.html#convert/${ids.join(",")}`);
    await sleep(2500);
    return p;
  },
  async popup(b) {
    const under = await b.open(J);
    const p = await b.browser.newPage();
    await p.evaluateOnNewDocument(() => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = async () => (await query({})).filter((x) => x.url.includes("journal"));
    });
    await p.setViewport({ width: 380, height: 600, deviceScaleFactor: 1 }); // what Chrome gives it
    await p.goto(`chrome-extension://${b.id}/popup.html`);
    p.under = under;
    return p;
  },
  // On a page of Chrome, with as many pages open as people have.
  async "popup-tabs"(b) {
    const p = await b.browser.newPage();
    await p.evaluateOnNewDocument(() => {
      const dot = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="190" fill="${c}"/></svg>`)}`;
      const names = [["Gemini", "gemini.google.com", "#4285f4"], ["Messenger | Facebook", "facebook.com", "#0866ff"], ["Loom Pricing | Start Recording Your Screen For Free", "loom.com", "#625df5"], ["WhatsApp", "web.whatsapp.com", ""], ["Google Keep", "keep.google.com", "#fbbc04"], ["Northbound Journal", "northbound.example", "#e2553d"], ["Tally", "tally.example", "#159f7f"], ["Inbox (4)", "mail.google.com", "#ea4335"]];
      const own = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = async (q) => (q.active ? own(q) : names.map(([title, host, c], i) => ({ id: 900 + i, windowId: 1, incognito: false, discarded: true, title, url: `https://${host}/`, favIconUrl: c && dot(c), lastAccessed: 100 - i })));
    });
    await p.setViewport({ width: 336, height: 600, deviceScaleFactor: 1 });
    await p.goto(`chrome-extension://${b.id}/popup.html?view=restricted`);
    return p;
  },
  async "record-bar"(b) {
    const p = await b.open(J);
    await askedHow(b, p);
    await b.tap(p, "[data-with=recordClicks]", "qs-record");
    return p;
  },
  async "record-bar-narrow"(b) {
    const p = await b.open(J);
    await p.setViewport({ width: 390, height: 660 });
    await askedHow(b, p);
    return p;
  },
  async "record-area"(b) {
    const p = await b.open(J);
    await askedHow(b, p);
    await b.tap(p, "[data-way=area]", "qs-record");
    await p.keyboard.press("Enter");
    await drag(p, [540, 110], [1070, 512]);
    await p.keyboard.press("Enter");
    await openDock(b, p);
    await b.tap(p, "[data-tray=more]", "qs-dock");
    return p;
  },
  async "record-you"(b) {
    const p = await withYou(b);
    await p.mouse.move(1020, 570);
    return p;
  },
  async "record-you-narrow"(b) {
    const p = await withYou(b, { width: 390, height: 660 });
    await b.tap(p, "[data-shape=soft]", "qs-record");
    await b.tap(p, ".qs-record-more", "qs-record");
    return p;
  },
  async "record-low"(b) {
    return withYou(b, { width: 900, height: 360 });
  },
  async "record-draw"(b) {
    const p = await withYou(b);
    await p.keyboard.press("Enter");
    await openDock(b, p);
    await b.tap(p, "[data-do=draw]", "qs-dock");
    await drag(p, [240, 200], [520, 330]);
    await openDock(b, p);
    return p;
  },
  async "record-paint"(b) {
    const p = await SURFACES["record-draw"](b);
    await b.tap(p, "[data-tray=paint]", "qs-dock");
    return p;
  },
  async "record-dock"(b) {
    const p = await withYou(b);
    await p.keyboard.press("Enter");
    await openDock(b, p);
    return p;
  },
  async "record-rest"(b) {
    const p = await withYou(b);
    await p.keyboard.press("Enter");
    await openDock(b, p);
    await p.mouse.move(300, 560);
    await until("the drop", async () => (await b.own(p, "qs-dock", (root) => root.host.dataset.mode)) === "rest");
    return p;
  },
  async "record-countdown"(b) {
    const p = await b.open(J);
    await askedHow(b, p);
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => {
      const n = root.querySelector(".qs-countdown-num");
      if (n?.textContent) n.textContent = "3"; // whatever it is by now
      return !!n?.textContent;
    }));
    return p;
  },
  async "record-controls"(b) {
    const p = await b.open(J);
    await film(b, p, 0);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    await popup.click("#recording-pause");
    await sleep(300);
    await popup.evaluate(() => (document.getElementById("recording-time").outerHTML = '<b>1:24</b><b id="recording-time" hidden></b>'));
    return popup;
  },
  async "record-saved"(b) {
    const p = await b.open(J);
    await film(b, p);
    await p.bringToFront();
    await b.status(p, /Gallery|Saved/);
    await b.own(p, "qs-status", (root) => (root.querySelector("small > :last-child").textContent = "1.2 MB"));
    return p;
  },
  async "panel-film"(b) {
    const p = await b.open(D);
    await film(b, p);
    await b.run("dash", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await sleep(300);
    await b.tap(p, "[data-tab=gallery]");
    await sleep(700);
    const at = await b.own(p, "qs-guide", (root) => {
      const r = root.querySelector(".qs-peek-card").getBoundingClientRect();
      return [r.x + r.width / 2, r.y + 60];
    });
    await p.mouse.move(...at);
    return p;
  },
  async "gallery-film"(b) {
    await film(b, await b.open(D));
    const p = await extensionPage(b, "gallery.html");
    return p;
  },
  async "clipboard-gallery"(b) {
    const p = await SURFACES.clipboard(b);
    await b.own(p, "qs-clips", (root) => root.querySelector('[data-tab="gallery"]').click());
    await until("the captures", () => b.own(p, "qs-clips", (root) => !!root.querySelector(".clip-all")));
    return p;
  },
  async "gallery-player"(b) {
    const page = await b.open(D);
    await page.mouse.click(4, 300); // Chrome plays sound after a click only
    // Somebody talks, with a pause in the middle.
    await page.evaluate(() => {
      const ctx = new AudioContext();
      const [tone, loud] = [ctx.createOscillator(), ctx.createGain()];
      tone.frequency.value = 220;
      tone.connect(loud).connect(ctx.destination);
      loud.gain.value = 0;
      for (let t = 0; t < 40; t += 0.13) loud.gain.setTargetAtTime(t % 5 > 2.6 && t % 5 < 4.4 ? 0 : 0.006 + 0.024 * Math.abs(Math.sin(t * 7) * Math.cos(t * 3)), ctx.currentTime + t, 0.02);
      tone.start();
    });
    await film(b, page, 7);
    const p = await extensionPage(b, "gallery.html");
    await p.click(".card.is-film .card-thumb");
    await until("the strip", () => p.$$eval(".film-stills canvas", (all) => all.length === 12));
    await until("the sound", () => p.$eval(".film-quiet", (el) => !el.hidden));
    await sleep(300);
    await p.click(".film-quiet");
    await p.focus('.film-end[data-side="to"]');
    for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowLeft");
    return p;
  },
  "popup-protected": (b) => b.page("popup.html?view=restricted"),
};

/** What differs between two pictures, and a picture of it. */
function compare(b, before, after) {
  return b.ctl.evaluate(
    async (before, after, tolerance) => {
      const read = async (data) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        return { bitmap, w: bitmap.width, h: bitmap.height, px: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
      };
      const [a, c] = await Promise.all([read(before), read(after)]);
      if (a.w !== c.w || a.h !== c.h) return { share: 1, where: `the size: ${a.w}×${a.h} became ${c.w}×${c.h}` };
      const marks = new ImageData(a.w, a.h);
      let n = 0;
      let [l, t, r, bt] = [a.w, a.h, 0, 0];
      for (let i = 0; i < a.px.length; i += 4) {
        const d = Math.max(Math.abs(a.px[i] - c.px[i]), Math.abs(a.px[i + 1] - c.px[i + 1]), Math.abs(a.px[i + 2] - c.px[i + 2]));
        const changed = d > tolerance;
        marks.data.set(changed ? [255, 0, 80, 255] : [c.px[i] / 4, c.px[i + 1] / 4, c.px[i + 2] / 4, 255], i);
        if (!changed) continue;
        n++;
        const x = (i / 4) % a.w;
        const y = Math.floor(i / 4 / a.w);
        l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); bt = Math.max(bt, y);
      }
      const sheet = new OffscreenCanvas(a.w * 3 + 20, a.h);
      const ctx = sheet.getContext("2d");
      ctx.drawImage(a.bitmap, 0, 0);
      ctx.drawImage(c.bitmap, a.w + 10, 0);
      ctx.putImageData(marks, (a.w + 10) * 2, 0);
      const bytes = new Uint8Array(await (await sheet.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer());
      let out = "";
      for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { share: n / (a.w * a.h), where: n ? `${l},${t} to ${r},${bt}` : "", sheet: btoa(out) };
    },
    before.toString("base64"),
    after.toString("base64"),
    TOLERANCE,
  );
}

const jobs = ["light", "dark"].flatMap((theme) =>
  Object.keys(SURFACES).filter((n) => !only.length || only.some((o) => n.startsWith(o))).map((name) => ({ name, theme })),
);
fs.mkdirSync(REFERENCE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const moved = [];
const missing = [];
const HUNTS = { centre: offCentre, flat: flatSurfaces, keys: looseKeys, drops: lowDrops, filled: oddKeys };
const flat = new Map(); // what lies flat → where
const began = Date.now();

await Promise.all(
  Array.from({ length: 5 }, async () => {
    const b = await start({ w: 1120, h: 660, dpr: 1, sound: true, args: ["--force-prefers-reduced-motion", "--use-fake-device-for-media-stream"] });
    await b.fresh();
    // Fixed dates, so "5 min ago" and the calendar read the same every day.
    await b.browser.on("targetcreated", async (t) => {
      const p = t.type() === "page" && (await t.page().catch(() => null));
      await p?.emulateMediaFeatures?.([{ name: "prefers-reduced-motion", value: "reduce" }])?.catch(() => {});
    });
    await seedGallery(b);
    await b.set({ saveToGallery: false, retentionDays: 0, uiColour: "dynamic" });
    for (let job; (job = jobs.shift()); ) {
      const name = `${job.name}-${job.theme}`;
      try {
        await b.ctl.evaluate(() => chrome.storage.local.remove("studioLooks"));
        await b.set({ userTheme: job.theme, outputDestination: "download", saveToGallery: false, captureDelay: 0, areaShape: "free", ssLook: { name: "ocean", at: Date.now() } });
        const p = await SURFACES[job.name](b);
        if (!p.now) await sleep(900);
        if (HUNTS[action]) {
          for (const found of await p.evaluate(HUNTS[action])) flat.set(found, [...(flat.get(found) || []), name]);
          await b.closePages();
          continue;
        }
        if (old) {
          const { sheets, elements, length, out } = await compareStyles(p, now, old);
          if (process.env.V) console.log(name, sheets.join(" "), elements, length);
          for (const o of out.slice(0, 6)) moved.push(`${name}${o.state ? ` (${o.state})` : ""}  ${o.el}\n      ${o.changed.join("\n      ")}`);
          if (out.length > 6) moved.push(`${name}  and ${out.length - 6} more`);
          await b.closePages();
          continue;
        }
        const shot = await p.screenshot({ type: "png", captureBeyondViewport: false });
        const file = path.join(REFERENCE, `${name}.png`);
        fs.writeFileSync(path.join(OUT, `${name}.png`), shot);
        if (saving) fs.writeFileSync(file, shot);
        else if (!fs.existsSync(file)) missing.push(name);
        else {
          const diff = await compare(b, fs.readFileSync(file), Buffer.from(shot));
          fs.rmSync(path.join(OUT, `${name}.moved.jpg`), { force: true });
          if (diff.share > ALLOWED) {
            moved.push(`${name.padEnd(24)} ${(diff.share * 100).toFixed(2)} % of it, ${diff.where}`);
            if (diff.sheet) fs.writeFileSync(path.join(OUT, `${name}.moved.jpg`), Buffer.from(diff.sheet, "base64"));
          }
        }
      } catch (err) {
        moved.push(`${name.padEnd(24)} could not be shown: ${err.message}`);
      }
      await b.closePages();
      if (/^record|film|player/.test(job.name)) {
        await b.set({ recordCamera: false, recordVoice: false });
        await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "offscreen-record", does: "stop" }).catch(() => null));
        await until("the recorder to stop", async () => (await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "recording-now" }))).state === "idle");
        await b.ctl.evaluate(async () => {
          const st = await import("/src/storage.js");
          await st.deleteCaptures((await st.listCaptures()).filter((r) => r.type === "recording").map((r) => r.id));
        });
      }
      if (/^(clipboard|pin)/.test(job.name)) await b.ctl.evaluate(async () => {
        await chrome.storage.local.set({ clipShelf: false, clipAll: false });
        await chrome.storage.local.remove("clipPlace");
        const st = await import("/src/clips/store.js");
        for (const c of await st.listClips()) await st.removeClip(c.id);
      });
      if (job.name === "gallery-list") await b.ctl.evaluate(() => Object.keys(localStorage).filter((k) => /view|layout/i.test(k)).forEach((k) => localStorage.removeItem(k)));
      if (/^gallery-notices/.test(job.name)) await b.ctl.evaluate(async () => (await import("/src/issues.js")).clearIssues());
      if (/^(gallery-coll|compare)/.test(job.name)) await b.ctl.evaluate(async () => {
        const st = await import("/src/storage.js");
        for (const c of await st.listCollections()) await st.deleteCollection(c.id);
        await st.deleteCaptures((await st.listCaptures()).filter((r) => r.title === "Dashboard after").map((r) => r.id));
      });
    }
    await b.close();
  }),
);
const time = `${((Date.now() - began) / 1000).toFixed(0)} s`;
if (HUNTS[action]) for (const [found, where] of [...flat].sort()) console.log(`${found}\n      ${where.slice(0, 4).join(", ")}${where.length > 4 ? ` and ${where.length - 4} more` : ""}`);
if (old) console.log(moved.length ? `looks different (${time}):\n  ${moved.sort().join("\n  ")}` : `every style is as it was (${time})`);
else if (saving) console.log(`saved in tools/tests/reference (${time})`);
else {
  if (missing.length) console.log(`no reference yet: ${missing.join(", ")}`);
  console.log(moved.length ? `moved (${time}), see tools/tests/out/*.moved.jpg:\n  ${moved.sort().join("\n  ")}` : `nothing moved (${time})`);
}
if (saving && moved.length) console.log(moved.join("\n"));
process.exit(moved.length && !saving ? 1 : 0);
