// Recording a tab. It starts with a real click on the toolbar icon: without
// one, Chrome does not let an extension record.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drag, near, sleep, until } from "../kit.mjs";

const state = (b) => b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "recording-now" }));
const recorder = (b, does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: "offscreen-record", does }), does);
const badge = (b) => b.ctl.evaluate(() => chrome.action.getBadgeText({}));
export const paint = (p, colour) =>
  p.evaluate((colour) => {
    let el = document.getElementById("paint");
    if (!el) {
      el = document.body.appendChild(document.createElement("div"));
      el.id = "paint";
      el.style.cssText = "position:fixed;inset:0;z-index:9";
    }
    el.style.background = colour;
  }, colour);

/** Click the icon and choose Record: the bar that asks how is there. */
export async function askedHow(b, p) {
  await b.icon(p);
  await b.toolbar(p);
  await b.run(new URL(p.url()).host.split(".")[0] === "tally" ? "dash" : p.url().split("/").pop().split(".")[0], "record");
  await until("the question", () => b.own(p, "qs-record", (root) => !root.host.inert && !!root.querySelector(".qs-record-go"))); // one that is leaving takes no keys
}

/** From there on: the countdown, and the recording. */
async function runs(b, p) {
  await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
  await until("the recording", async () => (await state(b)).state === "recording");
}

/** All of the tab, as Enter does it. */
export async function record(b, p) {
  await askedHow(b, p);
  await p.keyboard.press("Enter");
  await runs(b, p);
}

/**
 * The newest recording (or the nth), looked at: its facts, colours at moments, and how
 * loud it is. Colours are up to 23 off here: without a graphics card Chrome
 * mixes up two colour standards when it hands over a tab. With one they are
 * exact (checked in a visible Chrome).
 */
export async function watch(b, moments = [], nth = 0) {
  await b.ctl.bringToFront(); // Chrome loads no film in a tab behind another
  return b.ctl.evaluate(async (moments, nth) => {
    const { listCaptures } = await import("/src/storage.js");
    const { openFilm, pictureAt } = await import("/src/record/video.js");
    const r = (await listCaptures())[nth];
    const { video, done } = await openFilm(r.blob);
    const at = [];
    for (const [t, x, y] of moments) {
      const canvas = await pictureAt(video, t, 4096);
      at.push([...canvas.getContext("2d").getImageData(x, y, 1, 1).data].slice(0, 3));
    }
    const facts = { type: r.type, format: r.format, mime: r.blob.type, title: r.title, duration: r.duration, plays: video.duration, width: video.videoWidth, height: video.videoHeight, thumb: !!r.thumb, at };
    done();
    const sound = await new AudioContext().decodeAudioData(await r.blob.arrayBuffer()).catch(() => null);
    facts.loud = sound ? sound.getChannelData(0).reduce((most, v) => Math.max(most, Math.abs(v)), 0) : null;
    return facts;
  }, moments, nth);
}

/** What Chrome lets the extension use, as its settings or its question would. */
const may = (b, name, setting) => b.ctl.createCDPSession().then((c) => c.send("Browser.setPermission", { origin: `chrome-extension://${b.id}`, permission: { name }, setting }));

/** The middle of the face in a film of the whole tab, 1000 × 700, at the usual size. */
const FACE = { tl: [104, 104], tr: [896, 104], bl: [104, 596], br: [896, 596] };
/** Where the person is on the page: { x, y, width, height, shape, live }, or null. */
const you = (p) =>
  p.evaluate(() => {
    const { at, live } = document.querySelector('[data-qs-role="qs-face"]')?.dataset || {};
    if (!at) return null;
    const [x, y, width, height, shape] = at.split(" ");
    return { x: +x, y: +y, width: +width, height: +height, shape, live: live === "true" };
  });
/** The keys on the page: "open", "rest" or "away", and where. */
const dock = (b, p) =>
  b.own(p, "qs-dock", (root) => {
    const { x, y, width, height } = root.querySelector(".qs-dock").getBoundingClientRect();
    return { mode: root.host.dataset.mode, x, y, width, height };
  });
const docked = (b, p, mode) => until(`the keys to be ${mode}`, async () => (await dock(b, p))?.mode === mode, 9000);

/** How many different pictures there are around a point at these moments. */
const faces = async (b, [x, y], moments) => {
  const around = [-60, -40, -20, 0, 20, 40, 60].flatMap((dx) => [-50, -25, 0, 25, 50].map((dy) => [x + dx, y + dy]));
  const { at } = await watch(b, moments.flatMap((t) => around.map(([x, y]) => [t, x, y])));
  return new Set(moments.map((_, i) => at.slice(i * around.length, (i + 1) * around.length).map((c) => c.map((v) => v >> 4).join()).join("|"))).size;
};

const kept = (b, n = 1) => until("the recording in the Gallery", async () => (await b.captures()).filter((r) => r.type === "recording").length === n, 15000);

export const recording = {
  "a tab is recorded with its sound, paused, and saved": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.mouse.click(5, 690); // Chrome plays sound after a click only
    await p.evaluate(() => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      const quiet = ctx.createGain();
      quiet.gain.value = 0.02; // it comes out of the speakers too
      tone.connect(quiet).connect(ctx.destination);
      tone.start();
    });
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    assert.equal(await b.own(p, "qs-countdown-card", (root) => !!root), null, "the page is clear");
    await sleep(1500);
    assert.match(await badge(b), /^0:0\d$/);
    await recorder(b, "pause");
    await paint(p, "rgb(30, 160, 30)"); // must not be in it
    await until("the pause on the icon", async () => (await badge(b)) === "II");
    await sleep(1200);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(300);
    await recorder(b, "resume");
    await sleep(1500);
    recorder(b, "stop");
    await b.status(p, /Recording Saved/);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ss-")), "film.mp4");
    fs.writeFileSync(file, (await b.saved(/\.mp4$/)).bytes);
    if (process.env.KEEP) fs.copyFileSync(file, path.join(process.env.KEEP, "recording.mp4"));
    // What WhatsApp and phones take, and nothing in it that cannot be read.
    assert.equal(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file]).toString().trim().split(/\s+/).sort().join(), "aac,h264");
    assert.equal(execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString(), "");
    await kept(b);
    assert.deepEqual(await b.ctl.evaluate(async () => { const names = []; for await (const n of (await navigator.storage.getDirectory()).keys()) names.push(n); return names.filter((n) => n.startsWith("converted-")); }), [], "nothing is left on the disk");
    const film = await watch(b, [[0.6, 500, 300], [2.6, 500, 300]]);
    assert.deepEqual([film.type, film.format, film.mime, film.width, film.height, film.thumb], ["recording", "mp4", "video/mp4", 1000, 700, true]);
    assert.ok(film.duration > 2.6 && film.duration < 4.4, `without the pause: ${film.duration} s`);
    assert.ok(Math.abs(film.duration - film.plays) < 0.2, `the file knows its length: ${film.plays}`);
    assert.ok(near(film.at[0], [200, 30, 30], 26), `first red: ${film.at[0]}`);
    assert.ok(near(film.at[1], [30, 30, 200], 26), `then blue: ${film.at[1]}`);
    assert.ok(film.loud > 0.01 && film.loud < 0.04, `its sound: ${film.loud}`);
    assert.equal(await badge(b), "");
  },

  "while the sound of a long one is made, its page and the icon say how far it is": async (b) => {
    const p = await b.open("lab.example/lab.html");
    const says = (m) => b.ctl.evaluate(async (m, url) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      await chrome.runtime.sendMessage({ type: "record-state", tabId: tab.id, seconds: 1800, ...m });
    }, m, p.url());
    await says({ state: "saving", part: 0.4 });
    await b.status(p, /Finishing the recording/);
    await until("the icon", async () => (await badge(b)) === "40%");
    await says({ state: "saving", part: 0.7 });
    await says({ state: "idle", saved: { success: true, id: 999, seconds: 1800, size: 5e7 } });
    await b.status(p, /Recording Saved/);
    await sleep(1500);
    await b.status(p, /Recording Saved/); // and it is not said once more that it is being finished
    assert.equal(await badge(b), "");
  },

  "Voice asks Chrome once, and the microphone goes in": async (b) => {
    // The microphone here is Chrome's own pretended one, which beeps.
    await may(b, "microphone", "denied");
    await b.set({ recordSound: false, outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    const voice = () => b.own(p, "qs-record", (root) => root.querySelector("[data-with=recordVoice]").getAttribute("aria-checked"));
    assert.equal(await voice(), "false", "off until somebody wants it");
    const window = b.browser.waitForTarget((t) => t.url().endsWith("/microphone.html"), { timeout: 5000 });
    await b.tap(p, "[data-with=recordVoice]", "qs-record");
    const ask = await (await window).asPage();
    await until("what stands in the way", () => ask.$eval("#title", (t) => t.textContent === "Chrome keeps it off").catch(() => false)); // it may still be on its way
    await until("it to be off again", async () => (await voice()) === "false");
    await may(b, "microphone", "granted");
    await until("the yes", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("recordVoice")).recordVoice === true));
    await until("it on in the bar", async () => (await voice()) === "true");
    await until("the window to go", async () => !(await b.browser.targets()).some((t) => t.url().endsWith("/microphone.html")));
    await p.bringToFront();
    await p.keyboard.press("Enter");
    await runs(b, p);
    await sleep(2400);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording-mute:not([hidden])");
    await popup.click("#recording-mute");
    await until("it muted", async () => (await state(b)).voice === "muted");
    await popup.close();
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.loud > 0.005, `the voice: ${film.loud}`);
    await may(b, "microphone", "prompt");
  },

  "Camera asks Chrome once, and you are on the page as you will be in the film": async (b) => {
    // The camera here is Chrome's own pretended one: a green picture that moves.
    await may(b, "camera", "denied");
    await b.set({ recordSound: false, outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    const bar = () => b.own(p, "qs-record", (root) => [root.querySelector("[data-with=recordCamera]").getAttribute("aria-checked"), root.querySelector(".qs-record-you").hidden]);
    assert.deepEqual(await bar(), ["false", true], "off until somebody wants it");
    assert.equal(await you(p), null);
    const window = b.browser.waitForTarget((t) => t.url().endsWith("/microphone.html?for=camera"), { timeout: 5000 });
    await b.tap(p, "[data-with=recordCamera]", "qs-record");
    const ask = await (await window).asPage();
    await until("what stands in the way", () => ask.$eval("#title", (t) => t.textContent === "Chrome keeps it off").catch(() => false)); // it may still be on its way
    await until("it to be off again", async () => (await bar())[0] === "false");
    await may(b, "camera", "granted");
    await until("yourself", () => ask.$eval("#sign video", (v) => v.videoWidth > 0).catch(() => false));
    await ask.evaluate(() => document.getElementById("yes").click()).catch(() => {});
    await until("the window to go", async () => !(await b.browser.targets()).some((t) => t.url().includes("/microphone.html")));
    await until("it on in the bar", async () => (await bar()).join() === "true,false");
    await p.bringToFront();
    await until("you, live, before anything is recorded", async () => (await you(p))?.live);
    assert.equal(await p.evaluate(() => document.querySelector('[data-qs-role="qs-face"]').shadowRoot), null, "the page cannot look inside");
    await b.tap(p, '[data-shape="soft"]', "qs-record");
    await until("the other shape", async () => (await you(p)).shape === "soft");
    const from = await you(p);
    await drag(p, [from.x + from.width / 2, from.y + 40], [30, 45], { steps: 12 }); // let go near the corner, it goes into it
    await until("you in the corner", async () => { const { x, y } = await you(p); return x === 20 && y === 20; });
    await b.tap(p, ".qs-record-go", "qs-record");
    await runs(b, p);
    await until("the camera", async () => (await state(b)).face === "on");
    assert.ok((await you(p)).live, "you stay on the page");
    await sleep(2400);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording-hide:not([hidden])");
    const hiddenAt = (await state(b)).seconds;
    await popup.click("#recording-hide");
    await until("it off", async () => (await state(b)).face === "off");
    await sleep(1400);
    await popup.close();
    assert.equal(await you(p), null, "gone from the page as well");
    recorder(b, "stop");
    await kept(b);
    const gone = hiddenAt + 1.1;
    const film = await watch(b, [[1, ...FACE.tl], [1, ...FACE.tr], [1, ...FACE.br], [1, 500, 350], [gone, ...FACE.tl]]);
    assert.ok(!near(film.at[0], [200, 30, 30], 60), `a face in the corner: ${film.at[0]}`);
    for (const i of [1, 2, 3]) assert.ok(near(film.at[i], [200, 30, 30], 26), `and nowhere else: ${film.at.join(" | ")}`);
    assert.ok(near(film.at[4], [200, 30, 30], 26), `off, it is gone: ${film.at[4]}`);
    assert.ok(Math.abs(film.duration - film.plays) < 0.2);
    assert.ok((await faces(b, FACE.tl, [0.6, 1, 1.4, 1.8])) > 1, "it moves while the page stands still");
    const { recordFace } = await b.ctl.evaluate(() => chrome.storage.local.get("recordFace"));
    assert.deepEqual([recordFace.shape, recordFace.x, recordFace.y], ["soft", 0, 0], "it is remembered");
    await may(b, "camera", "prompt");
  },

  "you are carried through the film while it runs, and are never in it twice": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true, recordCount: 0 });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    await until("you", async () => (await you(p))?.live);
    await p.keyboard.press("Enter");
    await until("the recording, without a countdown", async () => (await state(b)).state === "recording");
    await sleep(1500);
    const from = await you(p);
    await drag(p, [from.x + 84, from.y + 60], [104, 560], { steps: 25 });
    await until("you on the other side", async () => (await you(p)).x === 20);
    const moved = (await state(b)).seconds;
    await sleep(1300);
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b, [[0.9, ...FACE.br], [0.9, ...FACE.bl], [moved + 0.8, ...FACE.br], [moved + 0.8, ...FACE.bl]]);
    assert.deepEqual(film.at.map((c) => near(c, [200, 30, 30], 26)), [false, true, true, false], `right, then left: ${film.at.join(" | ")}`);
    await may(b, "camera", "prompt");
  },

  "the time and the keys are on the page and not in the film": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await docked(b, p, "open");
    const open = await dock(b, p);
    assert.match(await b.own(p, "qs-dock", (root) => root.querySelector("[role=timer]").textContent), /^0:0\d$/);
    await docked(b, p, "rest");
    // The page becomes another one right under it, by a colour alone.
    await paint(p, "rgb(30, 30, 200)");
    const turned = (await state(b)).seconds;
    await sleep(1800);
    await docked(b, p, "rest");
    await p.mouse.move(500, 25, { steps: 4 });
    await docked(b, p, "open");
    await sleep(500);
    await b.tap(p, "[data-do=pause]", "qs-dock");
    await until("the pause", async () => (await state(b)).state === "paused");
    await b.tap(p, "[data-do=pause]", "qs-dock");
    await until("the rest", async () => (await state(b)).state === "recording");
    await sleep(700);
    await b.tap(p, "[data-do=stop]", "qs-dock");
    await kept(b);
    assert.equal(await dock(b, p), null, "the page is clear again");
    const { x, y, width, height } = open;
    const under = [[x + 30, y + 30], [x + 116, y + 40], [x + width / 2, y + height - 6], [500, 30], [x + width - 30, y + 24]].map((at) => at.map(Math.round));
    const all = async (times) => (await watch(b, times.flatMap((t) => under.map((at) => [t, ...at])))).at;
    const before = await all([0.4, 1.2, 2.4, turned - 0.3]);
    assert.ok(before.every((c) => near(c, [200, 30, 30], 26)), `only the page: ${before.join(" | ")}`);
    const { plays } = await watch(b);
    const after = await all([turned + 1.4, plays - 0.5, plays - 0.2]);
    assert.ok(after.every((c) => near(c, [30, 30, 200], 26)), `and what became of it: ${after.join(" | ")}`);
  },

  "scrolled, the film has the page under the keys too": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await p.evaluate(() => {
      document.body.innerHTML = '<div style="height:700px;background:rgb(200,30,30)"></div><div style="height:2400px;background:rgb(30,30,200)"></div>';
      document.body.style.margin = 0;
    });
    await record(b, p);
    await docked(b, p, "open");
    await sleep(1000);
    await p.mouse.move(500, 500);
    await p.mouse.wheel({ deltaY: 900 });
    await until("the page to be there", () => p.evaluate(() => scrollY > 800));
    const at = (await state(b)).seconds;
    await sleep(1600);
    await until("the keys to be back", async () => (await dock(b, p)).mode !== "away");
    await sleep(1500);
    recorder(b, "stop");
    await kept(b);
    const { plays } = await watch(b);
    const spots = [[800, 600], [500, 40], [320, 30]]; // the first is beside the keys: a busy computer films late
    const film = await watch(b, [at - 0.8, plays - 0.6, plays - 0.2].flatMap((t) => spots.map((spot) => [t, ...spot])));
    assert.ok(film.at.slice(0, 3).every((c) => near(c, [200, 30, 30], 26)), `before: ${film.at.join(" | ")}`);
    assert.ok(film.at.slice(3).every((c) => near(c, [30, 30, 200], 26)), `after: ${film.at.join(" | ")}`);
  },

  "drawing on the page goes into the film, the brushes do not": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await p.evaluate(() => {
      document.body.innerHTML = '<div style="height:3000px;background:#f0f0f0"><p style="position:absolute;left:100px;top:560px;margin:0;font:700 40px sans-serif">4111 1111 1111 1111</p></div>';
      document.body.style.margin = 0;
    });
    await record(b, p);
    await docked(b, p, "open");
    const tool = (id) => b.tap(p, `[data-tool=${id}]`, "qs-dock");
    await b.tap(p, "[data-do=draw]", "qs-dock");
    await until("the brushes", () => b.own(p, "qs-dock", (root) => !root.querySelector(".qs-dock-ink").hidden));
    await sleep(500);
    await drag(p, [200, 300], [600, 300], { steps: 12 });
    await tool("rect");
    await drag(p, [200, 400], [600, 500], { steps: 6 });
    await tool("blur");
    await drag(p, [90, 550], [560, 620], { steps: 6 });
    const drawn = (await state(b)).seconds;
    await sleep(900);
    assert.equal((await dock(b, p)).mode, "open", "the brushes stay open");
    await p.keyboard.press("Escape");
    await until("the brushes to go", () => b.own(p, "qs-dock", (root) => root.querySelector(".qs-dock-ink").hidden));
    // Scrolled, what is hidden is hidden in the very same picture.
    const cover = (by) => b.own(p, "qs-veils", (root, by) => {
      window.scrollBy(0, by);
      const { x, y, width, height } = root.querySelector(".qs-ink-veil").getBoundingClientRect();
      return [x, y, width, height];
    }, by);
    assert.deepEqual([await cover(0), await cover(60), await cover(-60)], [[90, 550, 470, 70], [90, 490, 470, 70], [90, 550, 470, 70]]);
    await sleep(4300);
    recorder(b, "stop");
    await kept(b);
    const [line, frame, bar, page] = [[400, 300], [400, 400], [500, 120], [800, 300]];
    const film = await watch(b, [line, frame, bar, page].map((at) => [drawn + 0.6, ...at]).concat([line, frame, page].map((at) => [drawn + 5, ...at])));
    const red = ([r, g]) => r - g > 90;
    const plain = (c) => near(c, [240, 240, 240], 26);
    assert.deepEqual([red(film.at[0]), red(film.at[1]), plain(film.at[2]), plain(film.at[3])], [true, true, true, true], `drawn: ${film.at.join(" | ")}`);
    assert.ok(film.at.slice(4).every(plain), `it faded by itself: ${film.at.slice(4).join(" | ")}`);
    // What is hidden stays hidden: no dark letter is left there.
    const letters = Array.from({ length: 40 }, (_, i) => [110 + i * 10, 584]);
    const dark = (await watch(b, [drawn + 0.6, drawn + 5].flatMap((t) => letters.map((at) => [t, ...at])))).at.filter(([r]) => r < 90);
    assert.equal(dark.length, 0, `nothing to read: ${dark.join(" | ")}`);
  },

  "in an area the face is inside it": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    await b.tap(p, '[data-way="area"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the selection", () => b.own(p, "qs-ovl", () => true));
    await p.mouse.move(200, 150);
    await p.mouse.down();
    await p.mouse.move(520, 390, { steps: 5 });
    await p.mouse.up();
    await p.keyboard.press("Enter");
    await runs(b, p);
    await sleep(1800);
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b, [[1, 280, 200], [1, 40, 40]]); // 58 wide, near the edge
    assert.deepEqual([film.width, film.height], [320, 240]);
    assert.ok(!near(film.at[0], [200, 30, 30], 60), `the face: ${film.at[0]}`);
    assert.ok(near(film.at[1], [200, 30, 30], 26), `the page: ${film.at[1]}`);
    await may(b, "camera", "prompt");
  },

  "without a camera it records all the same, and says so": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    await may(b, "camera", "denied"); // or it is in use elsewhere, or not plugged in
    await p.keyboard.press("Enter");
    await until("the word on it", () => b.own(p, "qs-countdown-card", (root) => /Without you/.test(root.querySelector(".qs-countdown-subtitle").textContent)), 3000);
    await runs(b, p);
    await sleep(1200);
    assert.equal((await state(b)).face, "lost");
    recorder(b, "stop");
    await b.status(p, /Camera missing/);
    await kept(b);
    const film = await watch(b, [[0.6, ...FACE.br]]);
    assert.ok(near(film.at[0], [200, 30, 30], 26), `only the page: ${film.at[0]}`);
    await may(b, "camera", "prompt");
  },

  "a camera that goes away does not end the film": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await until("the camera", async () => (await state(b)).face === "on");
    await sleep(1500);
    await may(b, "camera", "denied"); // Chrome ends its picture, as pulling the plug does
    await until("it to be missed", async () => (await state(b)).face === "lost");
    const at = (await state(b)).seconds;
    await sleep(1500);
    assert.equal((await state(b)).state, "recording");
    recorder(b, "stop");
    await b.status(p, /Camera missing/);
    await kept(b);
    const film = await watch(b, [[0.9, ...FACE.br], [at + 0.8, ...FACE.br]]);
    assert.ok(!near(film.at[0], [200, 30, 30], 60), `the face: ${film.at[0]}`);
    assert.ok(near(film.at[1], [200, 30, 30], 26), `and the page without it: ${film.at[1]}`);
    assert.ok(film.plays > at + 1, `to the end: ${film.plays}`);
    await may(b, "camera", "prompt");
  },

  "a still page without sound is as long as it was": async (b) => {
    await b.set({ recordSound: false, outputDestination: "clipboard" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(3000);
    recorder(b, "stop");
    await b.status(p, /Saved to Gallery/);
    await kept(b);
    const film = await watch(b);
    assert.equal(film.loud, null, "no sound");
    assert.ok(film.plays > 2.8 && film.plays < 3.8, `its length: ${film.plays}`);
  },

  "it goes on through a new page, and is kept when the tab closes": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await p.goto("http://tally.example/dash.html");
    await paint(p, "rgb(30, 160, 30)");
    await sleep(1500);
    await p.close();
    await kept(b);
    const film = await watch(b, [[1.6, 500, 300]]);
    assert.ok(near(film.at[0], [30, 160, 30], 26), `the second page: ${film.at[0]}`);
    assert.equal((await state(b)).state, "idle");
  },

  "Esc calls it off, and without a click Chrome refuses": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "record");
    await b.status(p, /Click the SwiftSelect icon first/);
    assert.equal(await b.own(p, "qs-record", () => true), null, "it is not asked in vain");
    await askedHow(b, p);
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await askedHow(b, p);
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await until("the recorder to let go", async () => (await state(b)).state === "idle");
    assert.equal((await b.captures()).length, 0);
  },

  "the icon opens the controls, and the shortcut stops it": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    const popup = await b.page("popup.html?view=recording"); // what the icon opens now
    const opens = () => b.ctl.evaluate(async () => chrome.action.getPopup({ tabId: (await chrome.tabs.query({ url: "*://lab.example/*" }))[0].id }));
    assert.match(await opens(), /view=recording/);
    await popup.waitForSelector("#recording:not([hidden])");
    const time = () => popup.$eval("#recording-time", (el) => el.textContent);
    await until("a second", async () => (await time()) >= "0:01");
    await popup.click("#recording-pause");
    await until("the pause", async () => (await state(b)).state === "paused");
    const stood = await time();
    await sleep(1200);
    assert.equal(await time(), stood, "time stands still");
    await popup.click("#recording-pause");
    await until("the rest", async () => (await state(b)).state === "recording");
    await popup.close();
    // The same mode again stops it: that is what the shortcut asks for.
    await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "run-capture", mode: "record" }));
    await kept(b);
    await until("the icon to be itself again", async () => !/recording/.test(await opens()));
  },

  "a recording that was cut short is finished later": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(3200);
    // A busy computer writes late, and what is not on the disk yet is lost.
    await until("some of it on the disk", () => b.ctl.evaluate(async () => (await (await import("/src/record/parts.js")).readParts())?.blob.size > 5000));
    await b.ctl.evaluate(() => chrome.offscreen.closeDocument()); // as a crash would
    await sleep(300);
    assert.equal((await b.captures()).length, 0);
    await b.page("gallery.html");
    await kept(b);
    const film = await watch(b, [[1, 500, 300]]);
    assert.ok(film.plays > 1.8, `most of it: ${film.plays} s`);
    assert.ok(near(film.at[0], [200, 30, 30], 26));
  },

  "where the screen has no sound to give, that of the tab goes in": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await p.mouse.click(5, 690); // Chrome plays sound after a click only
    await p.evaluate(() => {
      const ctx = new AudioContext();
      const [tone, quiet] = [ctx.createOscillator(), ctx.createGain()];
      quiet.gain.value = 0.02;
      tone.connect(quiet).connect(ctx.destination);
      tone.start();
    });
    // A test has no screen, and the pretended one beeps. One as Linux gives it: a picture alone.
    await b.ctl.evaluate(() => chrome.offscreen.closeDocument().catch(() => {}));
    await b.ctl.evaluate(() => chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["USER_MEDIA"], justification: "a test" }));
    const page = await (await b.browser.waitForTarget((t) => t.url().endsWith("/offscreen.html"))).asPage();
    await page.evaluate(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
        const ctx = canvas.getContext("2d");
        setInterval(() => ((ctx.fillStyle = `hsl(${(performance.now() / 20) % 360} 80% 50%)`), ctx.fillRect(0, 0, 1280, 720)), 50);
        const stream = canvas.captureStream(30);
        const [picture] = stream.getVideoTracks();
        const settings = picture.getSettings.bind(picture);
        picture.getSettings = () => ({ ...settings(), displaySurface: "monitor" });
        return stream;
      };
    });
    await recordScreen(b, p);
    assert.deepEqual([(await state(b)).of, (await state(b)).sound], ["monitor", true]);
    await sleep(2200);
    recorder(b, "stop");
    await kept(b);
    const { loud } = await watch(b);
    assert.ok(loud > 0.01 && loud < 0.04, `what the tab plays: ${loud}`);
  },

  "the Gallery plays it, and saves the part between the handles": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(1000);
    await paint(p, "rgb(30, 160, 30)");
    await sleep(1100);
    // Soon after the cut below, which begins while the page stands still.
    await paint(p, "rgb(30, 30, 200)");
    await sleep(2500);
    recorder(b, "stop");
    await kept(b);
    const g = await b.page("gallery.html");
    const card = await g.waitForSelector(".card.is-film");
    assert.equal(await card.$('[data-action="copy"], [data-action="annotate"]'), null, "nothing a film cannot do");
    await card.$eval(".card-thumb", (el) => el.click());
    await until("the strip", () => g.$$eval(".film-stills canvas", (all) => all.length === 12));
    await g.keyboard.press(" ");
    await until("it to play", () => g.$eval(".film video", (v) => v.currentTime > 0.3));
    await g.keyboard.press(" ");
    assert.ok(await g.$eval(".film video", (v) => v.paused));
    const strip = await g.$eval(".film-strip", (el) => el.getBoundingClientRect().toJSON());
    const at = (part) => [strip.x + strip.width * part, strip.y + 24];
    await g.mouse.move(strip.x - 6, strip.y + 24);
    await g.mouse.down();
    await g.mouse.move(at(0.4)[0] - 6, at(0.4)[1], { steps: 4 });
    await g.mouse.up();
    await g.mouse.move(strip.x + strip.width + 6, strip.y + 24);
    await g.mouse.down();
    await g.mouse.move(at(0.6)[0] + 6, at(0.6)[1], { steps: 4 });
    await g.mouse.up();
    await g.click(".film-save");
    await kept(b, 2);
    const film = await watch(b, [[0.05, 500, 300], [0.9, 500, 300]]);
    const [part, whole] = (await b.captures()).map((r) => r.duration);
    assert.ok(Math.abs(part - whole * 0.2) < 0.15, `a fifth of it: ${part} of ${whole}`);
    assert.ok(Math.abs(film.plays - part) < 0.1, `it plays that long: ${film.plays}`);
    // A busy computer paints late: the first film says what belongs there.
    const first = await watch(b, [0.05, 0.9].map((t) => [whole * 0.4 + t, 500, 300]), 1);
    assert.ok(film.at.every((colour, i) => near(colour, first.at[i], 12)), `the same pictures: ${film.at} | ${first.at}`);
  },

  "silences and gaps are cut out, come back, and what is left is saved": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await p.mouse.click(5, 690); // Chrome plays sound after a click only
    await p.evaluate(() => {
      const ctx = new AudioContext();
      const [tone, loud] = [ctx.createOscillator(), ctx.createGain()];
      loud.gain.value = 0.02; // it comes out of the speakers too
      tone.connect(loud).connect(ctx.destination);
      tone.start();
      window.speak = (on) => (loud.gain.value = on ? 0.02 : 0);
    });
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(1500);
    await p.evaluate(() => speak(false));
    await paint(p, "rgb(30, 160, 30)"); // green while nobody speaks
    await sleep(2400);
    await p.evaluate(() => speak(true));
    await paint(p, "rgb(30, 30, 200)");
    await sleep(1800);
    recorder(b, "stop");
    await kept(b);
    const g = await b.page("gallery.html");
    await (await g.waitForSelector(".card.is-film .card-thumb")).evaluate((el) => el.click());
    await until("the line of its sound", () => g.$eval(".film", (el) => el.classList.contains("has-sound")));
    await sleep(200);
    const gaps = () => g.$$eval(".film-gap", (all) => all.map((el) => [...el.querySelectorAll(".film-edge")].map((e) => Number(e.getAttribute("aria-valuenow")))));
    const press = (sel) => g.$eval(sel, (el) => el.click());
    await press(".film-quiet");
    const [gap, more] = await gaps();
    assert.ok(gap && !more && gap[1] - gap[0] > 1.4 && gap[1] - gap[0] < 2.6, `the pause in the middle: ${gap}`);

    // Playing jumps over it.
    const seen = await g.evaluate(async ([a, b]) => {
      const v = document.querySelector(".film video");
      document.querySelector(".film-play").click();
      let inside = 0;
      for (let i = 0; i < 400 && !(v.paused && i > 20); i++) {
        await new Promise((r) => setTimeout(r, 15));
        if (!v.seeking && v.currentTime > a + 0.12 && v.currentTime < b - 0.1) inside++;
      }
      return { inside, at: v.currentTime, length: v.duration };
    }, gap);
    assert.ok(seen.inside === 0 && seen.at > seen.length - 0.3, `it plays over the gap to the end: ${JSON.stringify(seen)}`);

    // Back, away again, and back by its own key.
    await g.keyboard.down("Control");
    await g.keyboard.press("z");
    await g.keyboard.up("Control");
    assert.equal((await gaps()).length, 0, "undone");
    await press(".film-redo");
    assert.equal((await gaps()).length, 1);
    await press(".film-heal");
    assert.equal((await gaps()).length, 0, "brought back");
    await press(".film-undo");

    // One more by hand, near the start, its edge pulled with a key.
    await g.focus(".film-play");
    const strip = await g.$eval(".film-strip", (el) => el.getBoundingClientRect().toJSON());
    await g.mouse.click(strip.x + (strip.width * 0.5) / seen.length, strip.y + 20);
    await press(".film-cut");
    const [mine] = await gaps();
    assert.ok(Math.abs(mine[0] - 0.5) < 0.12 && mine[1] > mine[0] + 0.3, `a gap where the film stands: ${mine}`);
    await g.keyboard.press("ArrowRight");
    assert.ok((await gaps())[0][1] > mine[1], "its end goes on");

    // Looking at something else loses none of it.
    await g.keyboard.press("Escape");
    await (await g.waitForSelector(".card.is-film .card-thumb")).evaluate((el) => el.click());
    await until("the cuts again", async () => (await gaps()).length === 2);
    const left = (await gaps()).reduce((sum, [a, b]) => sum - (b - a), seen.length);
    await press(".film-save");
    await kept(b, 2);
    const film = await watch(b, [[0.2, 500, 300], [left - 0.3, 500, 300]]);
    assert.ok(Math.abs(film.duration - left) < 0.25 && Math.abs(film.plays - film.duration) < 0.1, `as long as what is left: ${film.duration}, ${film.plays} of ${left}`);
    assert.ok(near(film.at[0], [200, 30, 30], 30) && near(film.at[1], [30, 30, 200], 30), `red, then blue: ${film.at}`);
    assert.ok(film.loud > 0.01, `with its sound: ${film.loud}`);
    // Nothing green is left in it but a moment at the joint.
    const green = await b.ctl.evaluate(async () => {
      const { listCaptures } = await import("/src/storage.js");
      const { openFilm, pictureAt } = await import("/src/record/video.js");
      const { video, done } = await openFilm((await listCaptures())[0].blob);
      let count = 0;
      for (let t = 0.05; t < video.duration - 0.05; t += 0.1) {
        const [r, g, b] = (await pictureAt(video, t, 400)).getContext("2d").getImageData(200, 120, 1, 1).data;
        if (g > r + 40 && g > b + 40) count++;
      }
      done();
      return count;
    });
    assert.ok(green <= 6, `the breath on each side, no more: ${green}`);

    await press(".film-sound");
    await press(".film-save");
    await kept(b, 3);
    assert.ok(!(await watch(b)).loud, "and once without its sound");
  },

  "a part of it leaves as a GIF, and one picture of it as a capture": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(900);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(900);
    recorder(b, "stop");
    await kept(b);
    const g = await b.page("gallery.html");
    await (await g.waitForSelector(".card.is-film .card-thumb")).evaluate((el) => el.click());
    await until("the strip", () => g.$$eval(".film-stills canvas", (all) => all.length === 12));
    await g.click(".film-speed");
    assert.deepEqual(await g.$eval(".film", (el) => [el.querySelector("video").playbackRate, el.querySelector(".film-speed").textContent]), [1.5, "1.5×"]);
    await g.click(".film-still");
    await until("the picture", async () => (await b.captures()).length === 2);
    await g.click(".film-gif");
    await until("the GIF", async () => (await b.captures()).some((r) => r.format === "gif"), 20000);
    await b.ctl.bringToFront(); // Chrome loads no film in a tab behind another
    const seen = await b.ctl.evaluate(async () => {
      const { listCaptures } = await import("/src/storage.js");
      const all = await listCaptures();
      const gif = all.find((r) => r.format === "gif");
      const decoder = new ImageDecoder({ data: await gif.blob.arrayBuffer(), type: "image/gif" });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack.frameCount;
      const at = async (frameIndex) => {
        const { image } = await decoder.decode({ frameIndex });
        const canvas = new OffscreenCanvas(gif.width, gif.height);
        canvas.getContext("2d").drawImage(image, 0, 0);
        return [...canvas.getContext("2d").getImageData(300, 200, 1, 1).data].slice(0, 3);
      };
      const still = all.find((r) => r.type === "visible");
      // A busy computer paints late: the film says what belongs in it.
      const { openFilm, pictureAt } = await import("/src/record/video.js");
      const { video, done } = await openFilm(all.find((r) => r.type === "recording").blob);
      const film = [];
      for (let t = 0.05; t < video.duration; t += 0.2) film.push([...(await pictureAt(video, t, 4096)).getContext("2d").getImageData(500, 300, 1, 1).data].slice(0, 3).join(" "));
      done();
      return { film, size: [gif.width, gif.height], count, first: await at(0), last: await at(count - 1), still: [still.format, still.width, still.height] };
    });
    assert.deepEqual([seen.size, seen.still], [[720, 504], ["png", 1000, 700]]);
    assert.ok(seen.count > 1 && seen.count < 12, `only what changed: ${seen.count} pictures of ${seen.film.join(" | ")}`);
    assert.ok(near(seen.first, [200, 30, 30], 30) && near(seen.last, [30, 30, 200], 30), `red, then blue: ${seen.first} | ${seen.last}`);
  },

  "the question opens where it stays": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    // Its motion taken back to a moment half way: only its size may differ.
    const middles = await b.own(p, "qs-record", (root) => {
      const el = root.querySelector(".qs-record");
      const middle = () => { const { left, right } = el.getBoundingClientRect(); return Math.round((left + right) / 2); };
      const moves = el.getAnimations();
      const early = moves.map((a) => { a.pause(); a.currentTime = 200; return middle(); });
      moves.forEach((a) => a.finish());
      return [...early, middle(), innerWidth / 2];
    });
    assert.ok(middles.length > 2 && middles.every((x) => Math.abs(x - middles.at(-1)) <= 1), `always the middle: ${middles}`);
    await p.keyboard.press("Escape");
  },

  "the question goes away when something else begins": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.run("lab", "visible");
    assert.equal(await b.own(p, "qs-record", () => true), null, "it is not in the picture");
    await until("the picture", async () => (await b.captures()).length === 1);
    await askedHow(b, p);
    await b.icon(p);
    await b.toolbar(p);
    assert.equal(await b.own(p, "qs-record", () => true), null, "nor under the toolbar");
    assert.doesNotMatch((await b.own(p, "qs-status", (root) => root.querySelector(".qs-status-text")?.textContent)) || "", /Canceled/);
  },

  "an area is recorded, with its frame and keys outside of it": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    await b.tap(p, '[data-way="area"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the selection", () => b.own(p, "qs-ovl", () => true));
    await p.mouse.move(200, 150);
    await p.mouse.down();
    await p.mouse.move(520, 390, { steps: 5 });
    await p.mouse.up();
    await p.keyboard.press("Enter");
    await runs(b, p);
    const box = (sel) => b.own(p, "qs-film", (root, sel) => root.querySelector(sel)?.getBoundingClientRect().toJSON() || null, sel);
    await docked(b, p, "open");
    assert.deepEqual(await box(".qs-film-frame").then((r) => [r.x, r.y, r.width, r.height]), [200, 150, 320, 240]);
    assert.ok((await dock(b, p)).y > 392, "the keys are under it");
    await sleep(1200);
    assert.equal((await dock(b, p)).mode, "open", "they are in nobody's way");
    await b.tap(p, "[data-do=pause]", "qs-dock");
    await until("the pause", async () => (await state(b)).state === "paused");
    await b.tap(p, "[data-do=pause]", "qs-dock");
    await until("the rest", async () => (await state(b)).state === "recording");
    await sleep(600);
    await b.tap(p, "[data-do=stop]", "qs-dock");
    await kept(b);
    assert.equal(await box(".qs-film-frame"), null, "the page is clear again");
    // The very edges: the frame is not in it.
    const film = await watch(b, [[0.5, 1, 1], [0.5, 318, 238], [0.5, 160, 120]]);
    assert.deepEqual([film.width, film.height], [320, 240]);
    for (const colour of film.at) assert.ok(near(colour, [200, 30, 30], 26), `only the page: ${film.at.join(" | ")}`);
  },

  "clicks show as rings, also on the next page": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(240, 240, 240)");
    await record(b, p);
    const press = async () => {
      await p.mouse.move(400, 300);
      await p.mouse.down();
      await sleep(700);
      const there = await b.own(p, "qs-film", (root) => !!root.querySelector(".qs-film-click"));
      await p.mouse.up();
      return there;
    };
    assert.ok(await press(), "a ring under the pointer");
    await until("it to fade", async () => !(await b.own(p, "qs-film", (root) => !!root.querySelector(".qs-film-click"))));
    await p.goto("http://tally.example/dash.html");
    await until("the next page to know", () => b.own(p, "qs-film", () => true));
    assert.ok(await press(), "and there as well");
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b, [[0.1, 379, 300], [0.6, 379, 300]]);
    assert.ok(film.at.some(([r, g]) => r - g > 60), `it is in the film: ${film.at.join(" | ")}`);
  },

  "one that went wrong is thrown away": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(1300);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    await popup.click("#recording-drop");
    assert.equal((await state(b)).state, "recording", "the first press only asks");
    await popup.click("#recording-drop");
    await until("the end", async () => (await state(b)).state === "idle");
    await sleep(500);
    assert.equal((await b.captures()).length, 0, "nothing is kept");
    assert.equal(await badge(b), "");
  },

  "a recording goes into a backup and comes back": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(1500);
    recorder(b, "stop");
    await kept(b);
    const back = await b.ctl.evaluate(async () => {
      const { makeBackup, restoreBackup } = await import("/src/gallery/backup.js");
      const { listCaptures, deleteCaptures } = await import("/src/storage.js");
      const [was] = await listCaptures();
      const { blob } = await makeBackup(() => {});
      await deleteCaptures([was.id]);
      const done = await restoreBackup(blob);
      const [now] = await listCaptures();
      return { added: done.added, same: now.blob.size === was.blob.size, type: now.blob.type, kind: now.type, length: now.duration === was.duration, thumb: !!now.thumb };
    });
    assert.deepEqual(back, { added: 1, same: true, type: "video/mp4", kind: "recording", length: true, thumb: true });
  },
};

// ─── The screen, a window or a tab through Chrome's own picker ───────

const REAL = !!process.env.SHOW; // a screen there is something on
const command = (b, does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: "offscreen-record", does }), does);
/** Are the keys where they can be seen? */
const keys = async (b, p) => ["open", "rest"].includes((await dock(b, p))?.mode);
const front = async (b, p) => {
  await p.bringToFront();
  await until("the tab to be in front", () => p.evaluate(() => document.visibilityState === "visible"));
  await sleep(300);
};

/** Choose Screen or window in the bar, and let the countdown run. */
async function recordScreen(b, p) {
  await askedHow(b, p);
  await b.tap(p, '[data-way="screen"]', "qs-record");
  await p.keyboard.press("Enter");
  await runs(b, p);
}

export const screens = {
  "the screen is recorded from tab to tab, and the keys come along": async (b) => {
    await b.set({ outputDestination: "none" });
    const other = await b.open("tally.example/dash.html");
    await paint(other, "rgb(30, 160, 30)");
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await recordScreen(b, p);
    assert.equal(await b.own(p, "qs-countdown-card", (root) => !!root), null, "the page is clear");
    await until("the keys", () => keys(b, p));
    await sleep(1600);
    await front(b, other);
    await until("the next tab to have them", () => keys(b, other));
    assert.equal((await dock(b, p)).mode, "away", "and only that one");
    await sleep(1500);
    await b.tap(other, "[data-do=pause]", "qs-dock");
    await until("the pause", async () => (await state(b)).state === "paused");
    await front(b, p);
    await until("the keys to come along", () => keys(b, p));
    await sleep(600);
    await b.tap(p, "[data-do=pause]", "qs-dock");
    await until("the rest", async () => (await state(b)).state === "recording");
    await sleep(1200);
    await command(b, "stop");
    await b.status(p, /Saved to Gallery/);
    await kept(b);
    const now = await state(b);
    assert.equal(now.state, "idle");
    const film = await watch(b, [[0.6, 500, 400], [2.9, 500, 400]]);
    assert.equal(film.title, "Screen recording");
    assert.ok(film.width >= 800 && film.height >= 600, `${film.width} × ${film.height}`);
    assert.ok(film.duration > 3.9 && film.duration < 7.5, `without the pause: ${film.duration}`);
    assert.ok(Math.abs(film.duration - film.plays) < 0.2);
    if (REAL) assert.ok(film.at[0][0] - film.at[0][1] > 90, `first red: ${film.at[0]}`);
    if (REAL) assert.ok(film.at[1][1] - film.at[1][0] > 60, `then green: ${film.at[1]}`);
    assert.equal(await badge(b), "");
    assert.equal(await b.own(other, "qs-film", () => true), null, "the other tab is clear too");
    assert.equal(await dock(b, other), null);
  },

  "a still screen is as long as it was, with the voice, and what was cut short is kept": async (b) => {
    await may(b, "microphone", "granted");
    await b.set({ outputDestination: "none", recordVoice: true });
    const p = await b.open("lab.example/lab.html");
    await recordScreen(b, p);
    await sleep(3600);
    assert.equal((await state(b)).voice, "on");
    await until("some of it on the disk", () => b.ctl.evaluate(async () => (await (await import("/src/record/parts.js")).readParts())?.about.seconds > 2.5));
    await b.ctl.evaluate(() => chrome.offscreen.closeDocument()); // as a crash would
    await b.page("gallery.html");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.plays > 2.4, `most of it: ${film.plays}`);
    assert.ok(film.loud > 0.005, `the voice: ${film.loud}`);
  },

  "you are in the film of the screen too, also when nothing on it moves": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true, recordFace: { shape: "round", size: 0.24, x: 0, y: 1, mirror: true } });
    const p = await b.open("lab.example/lab.html");
    await recordScreen(b, p);
    await until("the camera", async () => (await state(b)).face === "on");
    await sleep(2600);
    await command(b, "stop");
    await kept(b);
    const { width, height, plays, duration } = await watch(b);
    assert.ok(Math.abs(plays - duration) < 0.2 && duration > 2.4, `its length: ${duration}, ${plays}`);
    const short = Math.min(width, height) * 0.24 * 0.64; // to its middle
    assert.ok((await faces(b, [Math.round(short), Math.round(height - short)], [0.8, 1.2, 1.6, 2])) > 1, "it moves");
  },

  "start over keeps the picture and drops the first try": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await recordScreen(b, p);
    await sleep(2500);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(400);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    assert.match(await popup.$eval("#recording-facts", (el) => el.textContent), /Whole screen/);
    await popup.click("#recording-again");
    await popup.click("#recording-again");
    await until("it to begin anew", async () => (await state(b)).seconds < 1.5);
    await front(b, p);
    await sleep(1500);
    await command(b, "stop");
    await kept(b);
    const film = await watch(b, [[1.3, 500, 400]]);
    assert.ok(film.duration < 4, `only the second try: ${film.duration}`);
    if (REAL) assert.ok(film.at[0][2] - film.at[0][0] > 90, `blue: ${film.at[0]}`);
  },

  "the menu that stops it is not in the film": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await recordScreen(b, p);
    await sleep(2000);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    const opened = (await state(b)).seconds;
    await sleep(2500);
    await popup.click("#recording-stop");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.duration <= opened + 0.1 && film.plays <= opened + 0.3, `it ends where the menu came: ${film.duration} of ${opened}`);
  },

  "Enter skips the countdown, and the next time it asks for the same": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Enter");
    await until("the recording", async () => (await state(b)).state === "recording", 1500);
    await until("the keys", () => keys(b, p));
    await askedHowNext(b, p);
  },

  "from a page Chrome protects, it begins by itself": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const popup = await b.page("popup.html?view=restricted");
    await until("the way in", () => popup.$$eval(".ss-notice-main b", (all) => all.some((el) => el.textContent === "Record the screen")));
    await popup.$$eval(".ss-notice-main", (all) => all.find((el) => /Record the screen/.test(el.textContent)).click());
    await until("the count on the icon", async () => /^[123]$/.test(await badge(b)));
    await until("the recording", async () => (await state(b)).state === "recording");
    await sleep(1200);
    await command(b, "stop");
    await kept(b);
  },

  "Esc in the countdown lets go of the screen": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await sleep(3500);
    assert.equal((await state(b)).state, "idle");
    assert.equal((await b.captures()).length, 0);
  },
};

/** What was recorded last is chosen the next time. */
async function askedHowNext(b, p) {
  await command(b, "stop");
  await kept(b);
  await until("the icon to be itself again", () => b.ctl.evaluate(async () => !/recording/.test(await chrome.action.getPopup({ tabId: (await chrome.tabs.query({ url: "*://lab.example/*" }))[0].id }))));
  await askedHow(b, p);
  assert.equal(await b.own(p, "qs-record", (root) => root.querySelector("[aria-checked=true][data-way]").dataset.way), "screen");
  await p.keyboard.press("Escape");
}

export const sharedTabs = {
  "the page is found in a film Chrome gave, and only you are added to it": async (b) => {
    await may(b, "camera", "granted");
    await b.set({ outputDestination: "none", recordSound: false, recordCamera: true });
    const other = await b.open("tally.example/dash.html");
    await other.evaluate(() => (document.title = "Tally"));
    await paint(other, "rgb(200, 30, 30)"); // the pretended camera is green
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("you in the countdown", () => you(p));
    await until("the recording", async () => (await state(b)).state === "recording", 12000);
    await sleep(900);
    await front(b, other);
    await until("nobody on the page left behind", async () => !(await you(p)));
    await docked(b, other, "open");
    const { x, y, width, height } = await dock(b, other);
    await until("you there", async () => (await you(other))?.live);
    await sleep(1500);
    await docked(b, other, "rest");
    await sleep(500);
    await b.tap(other, "[data-do=stop]", "qs-dock");
    await kept(b);
    const { plays } = await watch(b);
    const times = Array.from({ length: 24 }, (_, i) => 0.2 + (i * (plays - 0.4)) / 23);
    const spots = [[x + 116, y + 40], [x + width / 2, y + height - 6], [500, 30], [800, 500]].map((at) => at.map(Math.round));
    const film = await watch(b, times.flatMap((t) => [...spots, FACE.br].map((at) => [t, ...at])));
    const page = film.at.map((c) => near(c, [200, 30, 30], 30));
    for (let i = 0; i < times.length; i++) {
      assert.deepEqual(page.slice(i * 5, i * 5 + 4), [true, true, true, true], `only the page at ${times[i].toFixed(2)}: ${film.at.slice(i * 5, i * 5 + 4).join(" | ")}`);
      assert.ok(i < 2 || !page[i * 5 + 4], `and you at ${times[i].toFixed(2)}: ${film.at[i * 5 + 4]}`);
    }
    await may(b, "camera", "prompt");
  },

  "a tab chosen in Chrome's window: it stands still, sounds once, and is kept when it closes": async (b) => {
    await b.set({ outputDestination: "none" });
    const other = await b.open("tally.example/dash.html");
    await other.evaluate(() => (document.title = "Tally"));
    await other.mouse.click(5, 690);
    await other.evaluate(() => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      const quiet = ctx.createGain();
      quiet.gain.value = 0.02;
      tone.connect(quiet).connect(ctx.destination);
      tone.start();
    });
    await paint(other, "rgb(30, 160, 30)");
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the recording", async () => (await state(b)).state === "recording", 12000);
    assert.deepEqual([(await state(b)).of, (await state(b)).sound], ["browser", true]);
    await sleep(1600);
    await paint(other, "rgb(30, 30, 200)");
    await sleep(1800);
    await other.close(); // as "Stop sharing" ends it: Chrome ends the picture
    await kept(b);
    const film = await watch(b, [[0.8, 500, 300], [2.9, 500, 300]]);
    assert.deepEqual([film.width, film.height], [1000, 700]);
    assert.ok(near(film.at[0], [30, 160, 30], 30), `the tab: ${film.at[0]}`);
    assert.ok(near(film.at[1], [30, 30, 200], 30), `and what became of it: ${film.at[1]}`);
    assert.ok(film.loud > 0.01 && film.loud < 0.04, `its sound: ${film.loud}`);
  },
};
